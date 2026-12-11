"use client";

import { useState } from "react";
import { Tag, X } from "lucide-react";
import Link from "next/link";
import { safeLink, type Banner } from "@/lib/types";

const guides = [
  { title:"Steam free-to-play", body:"Browse games Steam offers for free. Offline play and multiplayer depend on each title.", href:"https://store.steampowered.com/genre/Free%20to%20Play/", label:"Browse Steam" },
  { title:"Grand Theft Auto VI", body:"See Rockstar’s official platform and edition information.", href:"https://support.rockstargames.com/articles/4QfG4FmZCf5W1gS8jy4UVT/grand-theft-auto-vi-platform-editions-and-versions", label:"Check platforms" }
];

export function SpecialOffers({offers,discord}:{offers:Banner[];discord:string}) {
  const [open,setOpen]=useState(false);
  const community=safeLink(discord);
  return <aside className="floating-offers" aria-label="Store offers" onKeyDown={event=>{if(event.key==="Escape")setOpen(false);}}>
    <button className="button primary offers-trigger" onClick={()=>setOpen(!open)} aria-expanded={open} aria-controls="store-offers">
      <Tag size={17}/> Special offers
    </button>
    {open && <section id="store-offers" className="panel stack offers-body">
      <div className="actions"><h2>Special offers</h2><button className="icon-btn" onClick={()=>setOpen(false)} aria-label="Close offers"><X size={18}/></button></div>
      {offers.length===0 && <p className="muted">No store deals right now.</p>}
      {[...offers.flatMap(offer=>{const href=safeLink(offer.href);return href?[{...offer,href,label:"View offer"}]:[];}),...guides].map(offer=>
        <article className="offer-row" key={offer.title+"-"+offer.href}>
          <h3>{offer.title}</h3><p className="muted">{offer.body}</p><Link href={offer.href} className="button subtle" onClick={()=>setOpen(false)}>{offer.label}</Link>
        </article>
      )}
      {community && <Link href={community} className="button primary">Join Discord</Link>}
    </section>}
  </aside>;
}
