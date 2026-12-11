"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { requireAccount, service } from "@/lib/supabase";
import { formValue, limit, uuidPattern } from "@/lib/guard";
import { gatewayReady, paymentMode, paymentRequest, publicError } from "@/lib/commerce";

export async function orderAction(form:FormData) {
  const id=formValue(form,"id");
  if (!uuidPattern.test(id)) redirect("/dashboard");
  const path="/orders/"+id;
  const action=formValue(form,"action");
  const session=await requireAccount(path);
  const fail=(message:string)=>redirect(path+"?error="+encodeURIComponent(message));
  if (!await limit("order",session.user.id,25,300)) return fail("Try again shortly.");
  if (action==="qr") {
    if (!gatewayReady) return fail("Merchant payments are unavailable.");
    const {data,error}=await session.client.rpc("claim_payment",{order_key:id,payment_mode:paymentMode});
    if (error) return fail(publicError(error.message));
    if (!data.qr_url) {
      let problem="";
      try {
        const result=await paymentRequest("payments/qr_codes",{
          type:"upi_qr",name:data.order_number,usage:"single_use",fixed_amount:true,payment_amount:data.amount,
          close_by:Math.floor(new Date(data.expires_at).getTime()/1000), notes:{order_id:id}
        });
        const qr=z.object({id:z.string().regex(/^qr_/),image_url:z.url()}).parse(result);
        const url=new URL(qr.image_url);
        if (url.protocol!=="https:" || url.hostname!=="cdn.razorpay.com") throw new Error("Invalid payment QR location.");
        const {error:saveError}=await service().from("payments").update({qr_id:qr.id,qr_url:qr.image_url,claim_until:null}).eq("order_id",id).is("qr_id",null);
        if (saveError) throw saveError;
      } catch {
        problem="The merchant could not create a payment QR. Try again shortly.";
      }
      if (problem) return fail(problem);
    }
  } else if (action==="utr") {
    const {error}=await session.client.rpc("payment_form",{order_key:id,reference:formValue(form,"reference")});
    if (error) return fail(error.code==="23505"?"This transaction reference has already been submitted.":publicError(error.message));
  } else if (action==="cancel") {
    const {error}=await session.client.rpc("update_order",{order_key:id,next_status:"cancelled"});
    if (error) return fail(publicError(error.message));
  } else return fail("Invalid order action.");
  redirect(path);
}
