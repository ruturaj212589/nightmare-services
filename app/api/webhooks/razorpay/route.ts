import { NextResponse } from "next/server";
import { z } from "zod";
import { paymentMode, validSignature } from "@/lib/commerce";
import { service } from "@/lib/supabase";
import { emailDeliveredAccess } from "@/lib/access-delivery";
const payloadSchema=z.object({
  event:z.literal("qr_code.credited"),payload:z.object({
    payment:z.object({entity:z.object({id:z.string().regex(/^pay_/),amount:z.number().int().positive(),currency:z.literal("INR"),status:z.literal("captured")})}),
    qr_code:z.object({entity:z.object({id:z.string().regex(/^qr_/),notes:z.object({order_id:z.uuid()})})})
  })
});
export async function POST(request:Request) {
  const secret=process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({error:"Webhook unavailable."},{status:503});
  const raw=await request.text();
  if (raw.length>262144 || !validSignature(raw,request.headers.get("x-razorpay-signature"),secret)) return NextResponse.json({error:"Invalid signature."},{status:401});
  let event;
  try {event=JSON.parse(raw);} catch {return NextResponse.json({error:"Invalid event."},{status:400});}
  if (event?.event!=="qr_code.credited") return NextResponse.json({accepted:true});
  const parsed=payloadSchema.safeParse(event);
  if (!parsed.success) return NextResponse.json({error:"Invalid event data."},{status:400});
  const qr=parsed.data.payload.qr_code.entity;
  const payment=parsed.data.payload.payment.entity;
  const {error}=await service().rpc("confirm_payment",{order_key:qr.notes.order_id,qr:qr.id,transaction_id:payment.id,paise:payment.amount,currency:payment.currency,payment_mode:paymentMode});
  if (error) return NextResponse.json({error:"Payment requires reconciliation."},{status:409});
  const fulfillment=await service().rpc("fulfill_paid_order",{order_key:qr.notes.order_id});
  if (fulfillment.error) return NextResponse.json({error:"Payment verified; delivery is pending inventory review."},{status:503});
  try {await emailDeliveredAccess(qr.notes.order_id);} catch {return NextResponse.json({error:"Payment verified; delivery email will be retried."},{status:503});}
  return NextResponse.json({accepted:true});
}
