import { account } from "@/lib/supabase";
import { uuidPattern } from "@/lib/guard";
import { money, statusName } from "@/lib/types";

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}) {
  const session=await account();
  const {id}=await params;
  if (!session || !uuidPattern.test(id)) return new Response("Receipt unavailable.",{status:404});
  const {data:order}=await session.client.from("orders").select("order_number,paid_at,total,discount,status,order_items(title,plan,price,quantity)").eq("id",id).maybeSingle();
  if (!order?.paid_at) return new Response("Receipt unavailable.",{status:404});
  const text=["Nightmare Services","Payment receipt",order.order_number,"Paid on: "+new Date(order.paid_at).toISOString(),"Status: "+statusName(order.status),"",
    ...order.order_items.map(item=>item.title+" | "+item.plan+" × "+item.quantity+" | "+money(item.price*item.quantity)),
    "Discount: "+money(order.discount),"Total: "+money(order.total)].join("\n");
  return new Response(text,{headers:{"Content-Type":"text/plain; charset=utf-8","Content-Disposition":'attachment; filename="'+order.order_number+'.txt"',"Cache-Control":"private, no-store"}});
}
