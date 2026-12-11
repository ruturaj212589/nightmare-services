import { NextResponse } from "next/server";
import { account } from "@/lib/supabase";
import { limit,sameOrigin,uuidPattern } from "@/lib/guard";
export async function POST(request:Request) {
  if (!sameOrigin(request)) return NextResponse.json({error:"Invalid request origin."},{status:403});
  const session=await account();
  if (!session) return NextResponse.json({error:"Sign in to continue."},{status:401});
  const input=await request.json().catch(()=>null);
  if (typeof input?.productId!=="string" || !uuidPattern.test(input.productId)) return NextResponse.json({error:"Invalid product."},{status:400});
  if (!await limit("wishlist",session.user.id,45,300)) return NextResponse.json({error:"Try again shortly."},{status:429});
  const {data,error}=await session.client.rpc("toggle_wishlist",{product_key:input.productId});
  return error ? NextResponse.json({error:"Wishlist is unavailable."},{status:409}) : NextResponse.json({saved:data});
}
