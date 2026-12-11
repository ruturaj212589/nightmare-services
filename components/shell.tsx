"use client";
import Link from "next/link";
import { DiscordLink } from "@/components/discord-link";
import Image from "next/image";
import { Gamepad2, Menu, X, Minus, Plus, ShoppingBag, UserRound, Trash2 } from "lucide-react";
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { Settings } from "@/lib/types";
import { money, safeLink } from "@/lib/types";
import { Picture } from "./picture";
import type { Artwork } from "@/lib/types";

export type Line = {planId:string; slug:string; title:string; plan:string; price:number; stock:number; quantity:number; image?:Artwork};
const storageKey = "nightmare-bag-v1";
const empty:Line[] = [];
let previous:string|null = null;
let snapshot:Line[] = empty;
function readBag() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw !== previous) {
      previous=raw;
      const values:unknown=JSON.parse(raw || "[]");
      snapshot=Array.isArray(values) ? values.filter(item=>item && typeof item.planId==="string" && typeof item.quantity==="number") : empty;
    }
  } catch { return empty; }
  return snapshot;
}
function subscribe(listener:()=>void) {
  addEventListener("storage",listener);
  addEventListener("nightmare-bag",listener);
  return () => { removeEventListener("storage",listener); removeEventListener("nightmare-bag",listener); };
}
function writeBag(items:Line[]) {
  localStorage.setItem(storageKey,JSON.stringify(items));
  dispatchEvent(new Event("nightmare-bag"));
}
const BagContext = createContext({items:empty,add:(_line:Line,_show=true)=>{void _line;void _show;},set:(_items:Line[])=>{void _items;},open:()=>{}});
export const useBag = () => useContext(BagContext);

export function Brand({site}:{site:Settings}) {
  return <Link className="brand" href="/" aria-label={site.name+" home"}>
    <Image src={site.logo_url || "/icon.svg"} alt="" width={36} height={36}/>
    <span>{site.name}</span>
  </Link>;
}

export function BagLines() {
  const {items,set} = useBag();
  if (!items.length) return <div className="empty"><ShoppingBag size={34}/><h2>Your bag is empty</h2><Link href="/products" className="button">Explore the catalog</Link></div>;
  const change=(line:Line,quantity:number)=>set(items.flatMap(item=>item.planId !== line.planId ? [item] : quantity > 0 ? [{...item,quantity:Math.min(quantity,line.stock,20)}] : []));
  return <div className="bag-lines">{items.map(item=><article key={item.planId} className="bag-line">
    {item.image && <div className="bag-image"><Picture image={item.image} sizes="72px"/></div>}
    <div><Link href={"/products/"+item.slug}><strong>{item.title}</strong></Link><p className="muted">{item.plan}</p><span>{money(item.price)} each</span></div>
    <div className="line-actions">
      <div className="stepper"><button aria-label={"Decrease "+item.title} onClick={()=>change(item,item.quantity-1)}><Minus size={14}/></button><span aria-label="Quantity">{item.quantity}</span><button aria-label={"Increase "+item.title} disabled={item.quantity>=Math.min(item.stock,20)} onClick={()=>change(item,item.quantity+1)}><Plus size={14}/></button></div>
      <button className="icon-btn" aria-label={"Remove "+item.title} onClick={()=>change(item,0)}><Trash2 size={15}/></button>
    </div>
  </article>)}</div>;
}

export function Shell({site,signedIn,manage,children}:{site:Settings;signedIn:boolean;manage:boolean;children:ReactNode}) {
  const items=useSyncExternalStore(subscribe,readBag,()=>empty);
  const [drawer,setDrawer]=useState(false);
  const [menu,setMenu]=useState(false);
  const reduce=useReducedMotion();
  const count=items.reduce((sum,line)=>sum+line.quantity,0);
  const add=(line:Line,show=true)=>{
    const current=readBag();
    const found=current.find(item=>item.planId===line.planId);
    writeBag(found ? current.map(item=>item.planId===line.planId ? {...line,quantity:Math.min(item.quantity+1,line.stock,20)}:item) : [...current,line]);
    if(show)setDrawer(true);
  };
  useEffect(()=>{
    if (!drawer) return;
    const old = document.body.style.overflow;
    document.body.style.overflow="hidden";
    const escape=(event:KeyboardEvent)=>{if(event.key==="Escape") setDrawer(false);};
    window.addEventListener("keydown",escape);
    return ()=>{document.body.style.overflow=old;window.removeEventListener("keydown",escape);};
  },[drawer]);
  return <BagContext.Provider value={{items,add,set:writeBag,open:()=>setDrawer(true)}}>
    <a className="skip" href="#main-content">Skip to content</a>
    {site.announcement && <div className="announcement">{site.announcement}</div>}
    <header className="site-top"><nav className="topbar" aria-label="Main navigation">
      <Brand site={site}/>
      <div className="top-links"><Link href="/products">Catalog</Link><Link href="/products?category=pc-games">PC Games</Link><Link href="/cloud-gaming">Cloud Gaming</Link><Link href="/products?category=software">Software</Link></div>
      <div className="top-actions">
        <button className="bag-trigger" onClick={()=>setDrawer(true)}><ShoppingBag size={17}/> <span>Bag ({count})</span></button>
        <div className="account-menu">
          <button className="icon-btn" aria-label="Account menu" aria-expanded={menu} onClick={()=>setMenu(!menu)}><UserRound size={18}/></button>
          {menu && <div className="dropdown" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setMenu(false);}}>
            <Link onClick={()=>setMenu(false)} href={signedIn?"/dashboard":"/login"}>{signedIn?"Dashboard":"Sign in"}</Link>
            {manage && <Link onClick={()=>setMenu(false)} href="/admin">Management</Link>}
            {!signedIn && <Link onClick={()=>setMenu(false)} href="/register">Create account</Link>}
          </div>}
        </div>
      </div>
    </nav></header>
    <main id="main-content">{children}</main>
    <footer>
      <div className="wrap footer-grid"><div><Brand site={site}/><p className="muted">{site.tagline}</p></div>
      <nav aria-label="Footer"><DiscordLink invite={site.discord_url} className="footer-discord">Nightmare Hub Discord</DiscordLink><Link href="/art/credits.txt">Artwork credits</Link>{site.footer_links.map(link=>{const href=safeLink(link.href);return href && <Link key={link.label} href={href}>{link.label}</Link>;})}</nav>
      <div className="muted">© {new Date().getFullYear()} {site.name}</div></div>
    </footer>
    <AnimatePresence>{drawer && <motion.div className="drawer-overlay" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={{duration:reduce?0:.2}} onClick={()=>setDrawer(false)}>
      <motion.aside className="drawer" role="dialog" aria-modal="true" aria-label="Shopping bag" initial={{x:"100%"}} animate={{x:0}} exit={{x:"100%"}} transition={{duration:reduce?0:.25}} onClick={event=>event.stopPropagation()}>
        <div className="section-heading"><h2>Your bag</h2><button autoFocus className="icon-btn" aria-label="Close shopping bag" onClick={()=>setDrawer(false)}><X size={20}/></button></div>
        <div onClick={event=>{if((event.target as HTMLElement).closest("a"))setDrawer(false);}}><BagLines/></div>
        {!!items.length && <div className="drawer-bottom"><div>Total <strong>{money(items.reduce((sum,line)=>sum+line.price*line.quantity,0))}</strong></div><Link className="button primary" href="/bag" onClick={()=>setDrawer(false)}>View bag</Link></div>}
        <div className="detail-panel"><DiscordLink invite={site.discord_url}/></div>
      </motion.aside>
    </motion.div>}</AnimatePresence>
  </BagContext.Provider>;
}

export function Community({site}:{site:Settings}) {
  const discord=safeLink(site.discord_url);
  return <section className="community panel"><Gamepad2 size={32}/><h2>Play together</h2><p className="muted">{discord?"Join the Nightmare Services Discord community.":"Explore cloud gaming and check for upcoming sessions."}</p><Link className="button primary" href={discord || "/cloud-gaming"}>{discord?"Join Discord":"View cloud gaming"}</Link></section>;
}

export function MobileFilters({children}:{children:ReactNode}) {
  return <details className="filter-panel"><summary><Menu size={16}/> Sort and filter</summary>{children}</details>;
}
