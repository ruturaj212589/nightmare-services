"use client";
import Link from "next/link";
import { DiscordLink } from "@/components/discord-link";
import {useRouter} from "next/navigation";
import { useRef, useState } from "react";
import { useBag, BagLines } from "./shell";
import { money } from "@/lib/types";
export function BagView({checkout,signedIn,enabled,invite}:{checkout:boolean;signedIn:boolean;enabled:boolean;invite:string}) {
  const {items,set}=useBag();
  const router=useRouter();
  const [coupon,setCoupon]=useState("");
  const [discount,setDiscount]=useState<{amount:number;key:string}|null>(null);
  const [error,setError]=useState("");
  const [pending,setPending]=useState(false);
  const request=useRef<{id:string;key:string}|null>(null);
  const total=items.reduce((sum,line)=>sum+line.price*line.quantity,0);
  const lines=items.map(line=>({plan_id:line.planId,quantity:line.quantity}));
  const key=JSON.stringify([lines,coupon]);
  const activeDiscount=discount?.key===key?discount.amount:0;
  async function action(submit:boolean) {
    if (!signedIn) {router.push("/login?next="+encodeURIComponent(checkout?"/checkout":"/bag"));return;}
    setPending(true);
    setError("");
    try {
      if (submit && request.current?.key!==key) request.current={id:crypto.randomUUID(),key};
      const response=await fetch("/api/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({lines,promo:coupon,requestId:submit?request.current?.id:undefined})});
      const result=await response.json();
      if (!response.ok) throw new Error(result.error);
      if (submit) {set([]);router.push("/orders/"+result.orderId);return;}
      setDiscount({amount:result.quote.discount,key});
    } catch (error) {setError(error instanceof Error?error.message:"Checkout is unavailable.");}
    finally {setPending(false);}
  }
  return <section className="wrap inner"><h1>{checkout?"Checkout":"Shopping bag"}</h1>
    {!items.length?<BagLines/>:<div className="split"><BagLines/><div className="panel stack"><h2>Order summary</h2>
      <div className="actions"><span>Subtotal</span><strong>{money(total)}</strong></div>
      <form className="form" onSubmit={event=>{event.preventDefault();void action(false);}}>
        <label>Coupon code<input value={coupon} onChange={event=>setCoupon(event.target.value)} maxLength={32} autoComplete="off"/></label>
        <button className="button subtle" disabled={pending || !coupon}>Apply coupon</button>
      </form>
      {activeDiscount>0 && <div className="actions"><span>Discount</span><strong>−{money(activeDiscount)}</strong></div>}
      <div className="actions"><span>Total</span><strong>{money(total-activeDiscount)}</strong></div>
      {error && <p className="notice error" role="alert">{error}</p>}
      {checkout ? signedIn?<button className="button primary" disabled={pending || !enabled} onClick={()=>void action(true)}>Create payment order</button>:<Link className="button primary" href="/login?next=/checkout">Sign in to continue</Link> : <Link className="button primary" href="/checkout">Checkout</Link>}
      {checkout && !enabled && <p className="muted">Merchant checkout is currently unavailable.</p>}
    </div></div>}
    <div className="detail-panel"><DiscordLink invite={invite}/></div>
  </section>;
}
