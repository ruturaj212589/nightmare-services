import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
export const paymentMode=process.env.PAYMENT_MODE==="live"?"live":"test";
const key=process.env.RAZORPAY_KEY_ID;
const secret=process.env.RAZORPAY_KEY_SECRET;
export const gatewayReady=Boolean(key?.startsWith("rzp_"+paymentMode+"_") && secret && process.env.RAZORPAY_WEBHOOK_SECRET && (paymentMode==="test" || process.env.ALLOW_LIVE_PAYMENTS==="true"));
export const checkoutInput=z.object({
  lines:z.array(z.object({plan_id:z.uuid(),quantity:z.number().int().min(1).max(20)})).min(1).max(30),
  promo:z.string().max(32).optional().default(""),
  requestId:z.uuid().optional()
});
export async function paymentRequest(path:string,body?:object) {
  if (!gatewayReady) throw new Error("Merchant payments are unavailable.");
  const response=await fetch("https://api.razorpay.com/v1/"+path,{
    method:body?"POST":"GET",
    headers:{Authorization:"Basic "+Buffer.from(key+":"+secret).toString("base64"),"Content-Type":"application/json"},
    body:body?JSON.stringify(body):undefined,cache:"no-store",signal:AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("The payment provider did not accept the request.");
  return response.json() as Promise<unknown>;
}
export function validSignature(raw:string,signature:string|null,secret:string) {
  if (!signature || !/^[\da-f]{64}$/i.test(signature)) return false;
  const digest=createHmac("sha256",secret).update(raw).digest();
  return timingSafeEqual(digest,Buffer.from(signature,"hex"));
}
export function publicError(message:string) {
  const known=/^(Sign in|Coupon unavailable|This bag|One or more|A selected|Invalid or duplicate|Checkout is paused|Bookings are paused|Slot unavailable|Slot already reserved|Payments are unavailable|This order cannot|Payment QR is being prepared|Manual verification|Enter a valid transaction|You cannot update|A delivered purchase)/;
  return known.test(message)?message:"The request could not be completed. Please try again.";
}
