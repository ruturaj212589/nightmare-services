import { timingSafeEqual } from "node:crypto";
import { service } from "@/lib/supabase";
export async function GET(request:Request) {
  const key=process.env.CRON_SECRET;
  const provided=Buffer.from(request.headers.get("authorization") || "");
  const expected=Buffer.from("Bearer "+(key || ""));
  if (!key || expected.length!==provided.length || !timingSafeEqual(expected,provided)) return new Response(null,{status:401});
  const {data,error}=await service().rpc("expire_orders");
  return error?Response.json({error:"Reservation expiry failed."},{status:500}):Response.json({expired:data});
}
