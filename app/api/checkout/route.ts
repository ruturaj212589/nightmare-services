import { NextResponse } from "next/server";
import { account, service } from "@/lib/supabase";
import { limit, sameOrigin } from "@/lib/guard";
import { checkoutInput, gatewayReady, publicError } from "@/lib/commerce";

export async function POST(request:Request) {
  if (!sameOrigin(request)) return NextResponse.json({error:"Invalid request origin."},{status:403});
  const session=await account();
  if (!session) return NextResponse.json({error:"Sign in to continue."},{status:401});
  const data=checkoutInput.safeParse(await request.json().catch(()=>null));
  if (!data.success) return NextResponse.json({error:"Choose valid quantities for your bag."},{status:400});
  if (!await limit("checkout",session.user.id,30,300)) return NextResponse.json({error:"Try again in a few minutes."},{status:429});
  const {lines,promo,requestId}=data.data;
  if (requestId && !gatewayReady) return NextResponse.json({error:"Merchant payments are unavailable."},{status:503});
  const {error:expiryError}=await service().rpc("expire_orders");
  if (expiryError) return NextResponse.json({error:"Could not review inventory."},{status:503});
  const result=requestId ? await session.client.rpc("create_order",{lines,promo,request_key:requestId}) : await session.client.rpc("quote_order",{lines,promo});
  if (result.error) return NextResponse.json({error:publicError(result.error.message)},{status:409});
  return NextResponse.json(requestId?{orderId:result.data}:{quote:result.data});
}
