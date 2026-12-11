import Link from "next/link";
import {redirect} from "next/navigation";
import { requireAccount } from "@/lib/supabase";
import {formValue} from "@/lib/guard";
async function track(form:FormData){
  "use server";
  const {client}=await requireAccount("/track-order");
  const order=formValue(form,"order").toUpperCase();
  if (!/^NM-[A-F0-9]{16}$/.test(order)) redirect("/track-order?missing=1");
  const {data}=await client.from("orders").select("id").eq("order_number",order).maybeSingle();
  if (!data) redirect("/track-order?missing=1");
  redirect("/orders/"+data.id);
}
export default async function Page({searchParams}:{searchParams:Promise<{missing?:string}>}){
  const {missing}=await searchParams;
  return <div className="wrap inner narrow"><h1>Track your order</h1>{missing && <p className="notice error">That order could not be found in your account.</p>}
  <form className="panel form" action={track}><label>Order number<input name="order" placeholder="NM-…" required maxLength={19}/></label><button className="button primary">Find order</button><Link href="/dashboard?tab=orders">View my orders</Link></form></div>;
}
