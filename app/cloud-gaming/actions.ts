"use server";
import { redirect } from "next/navigation";
import { requireAccount } from "@/lib/supabase";
import { formValue, limit, uuidPattern } from "@/lib/guard";
import { gatewayReady, publicError } from "@/lib/commerce";

export async function book(form:FormData) {
  const key=formValue(form,"slot");
  const requestId=formValue(form,"request");
  const fail=(error:string)=>redirect("/cloud-gaming?error="+encodeURIComponent(error));
  if (!uuidPattern.test(key) || !uuidPattern.test(requestId)) return fail("Choose an available slot.");
  const {client,user}=await requireAccount("/cloud-gaming");
  if (!gatewayReady) return fail("Merchant bookings are currently unavailable.");
  if (!await limit("booking",user.id,12,300)) return fail("Try again shortly.");
  const {data,error}=await client.rpc("reserve_slot",{slot_key:key,request_key:requestId});
  if (error) return fail(publicError(error.message));
  redirect("/orders/"+data);
}
