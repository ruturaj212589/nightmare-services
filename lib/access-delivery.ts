import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { service } from "@/lib/supabase";

type Access = { username: string; password: string };
function key() {
  const value=process.env.FULFILLMENT_ENCRYPTION_KEY;
  if (!value || !/^[a-fA-F0-9]{64}$/.test(value)) throw new Error("Configure a 32-byte FULFILLMENT_ENCRYPTION_KEY before saving access details.");
  return Buffer.from(value,"hex");
}
export function encryptAccess(access:Access) {
  const iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key(),iv);
  const data=Buffer.concat([cipher.update(JSON.stringify(access),"utf8"),cipher.final()]);
  return [iv,cipher.getAuthTag(),data].map(part=>part.toString("base64url")).join(".");
}
export function decryptAccess(value:string):Access {
  const [iv,tag,data]=value.split(".").map(part=>Buffer.from(part,"base64url"));
  if (!iv || !tag || !data) throw new Error("Invalid delivery record.");
  const decipher=createDecipheriv("aes-256-gcm",key(),iv);
  decipher.setAuthTag(tag);
  const parsed=JSON.parse(Buffer.concat([decipher.update(data),decipher.final()]).toString("utf8"));
  if (typeof parsed.username!=="string" || typeof parsed.password!=="string") throw new Error("Invalid delivery record.");
  return parsed as Access;
}

export async function deliveredAccess(orderId:string) {
  const db=service();
  const {data:items,error:itemsError}=await db.from("order_items").select("id,title").eq("order_id",orderId);
  if (itemsError) throw itemsError;
  const ids=(items || []).map(item=>item.id);
  if (!ids.length) return [];
  const {data,error}=await db.from("product_access_inventory").select("assigned_order_item,ciphertext").in("assigned_order_item",ids);
  if (error) throw error;
  return (data || []).map(row=>({title:items!.find(item=>item.id===row.assigned_order_item)?.title || "Product",...decryptAccess(row.ciphertext)}));
}

export async function emailDeliveredAccess(orderId:string) {
  const apiKey=process.env.RESEND_API_KEY;
  const from=process.env.FULFILLMENT_FROM_EMAIL;
  if (!apiKey || !from) return;
  const db=service();
  const {data:order,error}=await db.from("orders").select("customer_id,order_number,status,payments(status,provider_payment_id)").eq("id",orderId).single();
  if (error || !order) throw error || new Error("Order unavailable.");
  const payment=Array.isArray(order.payments)?order.payments[0]:order.payments;
  if (!payment || payment.status!=="verified" || !payment.provider_payment_id || !["payment_confirmed","processing","delivered"].includes(order.status)) throw new Error("Payment is not verified.");
  const access=await deliveredAccess(orderId);
  if (!access.length) return;
  const {data:user,error:userError}=await db.auth.admin.getUserById(order.customer_id);
  if (userError || !user.user?.email) throw userError || new Error("Customer email unavailable.");
  const text=[`Nightmare Services order ${order.order_number}`,"","Your purchased access details:",...access.flatMap((entry,index)=>["",`${index+1}. ${entry.title}`,`Username: ${entry.username}`,`Password: ${entry.password}`]),"","Keep these details private. You can also view them in your order page."].join("\n");
  const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:`Bearer ${apiKey}`,"Content-Type":"application/json","Idempotency-Key":`delivery-${orderId}`},body:JSON.stringify({from,to:[user.user.email],subject:`Your Nightmare Services order ${order.order_number}`,text}),cache:"no-store"});
  if (!response.ok) throw new Error(`Delivery email failed (${response.status}).`);
}
