import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { requireAccount, service } from "@/lib/supabase";
import { uuidPattern } from "@/lib/guard";
import { gatewayReady } from "@/lib/commerce";
import { money, statusName } from "@/lib/types";
import { orderAction } from "../actions";
import { Countdown } from "@/components/countdown";
import { DiscordLink } from "@/components/discord-link";
import { settings } from "@/lib/catalog";
import { deliveredAccess } from "@/lib/access-delivery";

export const metadata={title:"Order details",robots:{index:false,follow:false}};
export default async function OrderPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{error?:string}>}) {
  const {id}=await params;
  if (!uuidPattern.test(id)) notFound();
  const {error}=await searchParams;
  const {client}=await requireAccount("/orders/"+id);
  const [{data:order}, {data:config}, site]=await Promise.all([
    client.from("orders").select("*,order_items(*),order_events(*),payments(*),service_deliveries(*),bookings(*,booking_slots(start_at,end_at))").eq("id",id).maybeSingle(),
    service().from("payment_settings").select("enabled,manual_utr").eq("id",1).single(),
    settings()
  ]);
  if (!order) notFound();
  const payment=Array.isArray(order.payments)?order.payments[0]:order.payments;
  const access=payment?.status==="verified" && payment.provider_payment_id && ["payment_confirmed","processing","delivered","active"].includes(order.status)?await deliveredAccess(id):[];
  const delivery=Array.isArray(order.service_deliveries)?order.service_deliveries[0]:order.service_deliveries;
  const booking=Array.isArray(order.bookings)?order.bookings[0]:order.bookings;
  const slot=booking?.booking_slots;
  // eslint-disable-next-line react-hooks/purity -- request-time server rendering
  const canPay=order.status==="pending_payment" && Date.parse(order.expires_at)>Date.now();
  return <div className="wrap inner"><Link href="/dashboard?tab=orders">My orders</Link><h1>Order {order.order_number}</h1>
    <p className="chip">{statusName(order.status)}</p>
    {typeof error==="string" && <p className="notice error" role="alert">{error}</p>}
    <div className="split detail-panel"><section className="panel stack"><h2>Order summary</h2>
      <ul>{(order.order_items as {id:string;title:string;plan:string;quantity:number;price:number}[]).map(item=><li key={item.id}>{item.title} · {item.plan} × {item.quantity} · {money(item.price*item.quantity)}</li>)}</ul>
      {order.discount>0 && <p>Coupon {order.coupon} · −{money(order.discount)}</p>}
      <strong>Total {money(order.total)}</strong>
      {slot?.start_at && slot?.end_at && <Countdown start={slot.start_at} end={slot.end_at}/>}
      {delivery && <div className="notice"><h3>Delivery instructions</h3><p className="preline">{delivery.instructions}</p>{delivery.expires_at && <p>Available until {new Date(delivery.expires_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p>}</div>}
      {access.length>0 && <div className="notice stack"><h3>Your access details</h3>{access.map((entry,index)=><div key={index}><strong>{entry.title}</strong><p>Username: {entry.username}</p><p>Password: {entry.password}</p></div>)}</div>}
      <div className="actions"><Link className="button subtle" href={"/dashboard?tab=support&order="+id}>Get order support</Link>{order.paid_at && <Link className="button subtle" href={"/orders/"+id+"/receipt"}>Download receipt</Link>}</div>
    </section><section className="panel stack"><h2>{canPay?"Payment":"Order timeline"}</h2>
      {canPay && payment?.qr_url && config?.enabled && <><Image src={payment.qr_url} alt="Merchant payment QR code" width={250} height={250} unoptimized/><p className="muted">{payment.mode==="test"?"Sandbox QR. Use provider test facilities.":"Scan the merchant QR in your UPI app."}</p>
        {config.manual_utr && <form className="form" action={orderAction}><input type="hidden" name="id" value={id}/><input type="hidden" name="action" value="utr"/><label>Transaction reference<input name="reference" required minLength={8} maxLength={32} pattern="[A-Za-z0-9]{8,32}"/></label><button className="button subtle">Submit for review</button></form>}
        <Link className="button subtle" href={"/orders/"+id}>Check payment status</Link></>}
      {canPay && !payment?.qr_url && config?.enabled && gatewayReady && <form action={orderAction}><input type="hidden" name="id" value={id}/><input type="hidden" name="action" value="qr"/><button className="button primary">Generate payment QR</button></form>}
      {canPay && !payment && <form action={orderAction}><input type="hidden" name="id" value={id}/><input type="hidden" name="action" value="cancel"/><button className="button subtle">Cancel reservation</button></form>}
      {canPay && (!config?.enabled || !gatewayReady) && <><p className="muted">Merchant payments are unavailable.</p><DiscordLink invite={site.discord_url}>Ask about your order on Discord</DiscordLink></>}
      <ol>{(order.order_events as {id:number;status:string;created_at:string}[]).toSorted((a,b)=>a.id-b.id).map(event=><li key={event.id}>{statusName(event.status)} · <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</time></li>)}</ol>
    </section></div>
  </div>;
}
