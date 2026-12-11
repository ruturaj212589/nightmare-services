import { account,admins } from "@/lib/supabase";
import { csvCell } from "@/lib/csv";
export async function GET(request:Request){
  const session=await account();
  if (!session || !admins.includes(session.profile.role)) return new Response("Export unavailable.",{status:403});
  const params=new URL(request.url).searchParams;
  const q=params.get("q") || "",status=params.get("status") || "";
  let query=session.client.from("orders").select("order_number,status,subtotal,discount,total,paid_at,created_at").order("created_at",{ascending:false});
  if (/^[A-Za-z0-9-]{1,120}$/.test(q)) query=query.ilike("order_number","%"+q+"%");
  if (["pending_payment","payment_verification","payment_confirmed","processing","delivered","active","expired","cancelled","refunded"].includes(status)) query=query.eq("status",status);
  const {data,error}=await query.limit(1000);
  if (error) return new Response("Export unavailable.",{status:500});
  const csv=["Order number,Status,Subtotal paise,Discount paise,Total paise,Paid at,Created at",...data.map(row=>[row.order_number,row.status,row.subtotal,row.discount,row.total,row.paid_at,row.created_at].map(csvCell).join(","))].join("\r\n");
  return new Response(csv,{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="nightmare-orders.csv"',"Cache-Control":"private, no-store"}});
}
