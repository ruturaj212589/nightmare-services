import Link from "next/link";
import { settings } from "@/lib/catalog";
import { DiscordLink } from "@/components/discord-link";
import { randomUUID } from "node:crypto";
import { Cloud, CalendarDays } from "lucide-react";
import { account, configured, db } from "@/lib/supabase";
import { gatewayReady } from "@/lib/commerce";
import { money } from "@/lib/types";
import { book } from "./actions";
export const metadata={title:"Cloud gaming"};
type Slot={id:string;slug:string;title:string;starts_at:string;ends_at:string;price:number};
const day=new Intl.DateTimeFormat("en-IN",{dateStyle:"full",timeZone:"Asia/Kolkata"});
const time=new Intl.DateTimeFormat("en-IN",{timeStyle:"short",timeZone:"Asia/Kolkata"});
export default async function CloudGaming({searchParams}:{searchParams:Promise<{game?:string;error?:string}>}) {
  const {game,error}=await searchParams;
  const [session,site,result]=await Promise.all([account(),settings(),configured?db().then(client=>client.rpc("list_slots",{game:typeof game==="string"?game:null})):Promise.resolve({data:[],error:null})]);
  const slots=(result.data || []) as Slot[];
  const groups=Object.groupBy(slots,slot=>day.format(new Date(slot.starts_at)));
  return <section className="wrap inner"><div className="eyebrow"><Cloud size={17}/> Cloud gaming</div><h1>Book a gaming session</h1>
    <p className="muted">Browse the calendar for authorized sessions. Times are shown in IST.</p>
    {game && <Link className="button subtle" href="/cloud-gaming">View all games</Link>}
    {typeof error==="string" && <p className="notice error" role="alert">{error}</p>}
    {result.error && <p className="notice error">The session calendar could not be loaded.</p>}
    {!slots.length && !result.error && <div className="empty panel"><CalendarDays size={34}/><h2>No sessions available</h2><Link href="/products" className="button">Browse the catalog</Link></div>}
    <div className="stack">{Object.entries(groups).map(([date,list])=><section className="panel detail-panel" key={date}><h2>{date}</h2><div className="stack">{list?.map(slot=><article className="bag-line" key={slot.id}><div><h3>{slot.title}</h3><p>{time.format(new Date(slot.starts_at))} – {time.format(new Date(slot.ends_at))} · {money(slot.price)}</p></div>
      <div className="line-actions">{session?<form action={book}><input type="hidden" name="slot" value={slot.id}/><input type="hidden" name="request" value={randomUUID()}/><button className="button primary" disabled={!gatewayReady}>Reserve session</button></form>:<Link className="button primary" href="/login?next=/cloud-gaming">Sign in to book</Link>}</div></article>)}</div></section>)}</div>
    <div className="detail-panel"><DiscordLink invite={site.discord_url}>Ask about cloud gaming on Discord</DiscordLink></div>
  </section>;
}
