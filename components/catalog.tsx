"use client";
import Link from "next/link";
import {useRouter} from "next/navigation";
import { Heart, Search, Layers3, ShieldCheck, MessagesSquare, Monitor, Cloud, PackageOpen } from "lucide-react";
import { useRef, useState } from "react";
import { availablePlans, categories, cover, money, safeLink, type Banner, type Category, type Product, type Settings } from "@/lib/types";
import { Community, MobileFilters, useBag } from "./shell";
import { Picture } from "./picture";
import { HomeSpotlight } from "./home-spotlight";
import gameStyles from "./game-card.module.css";
import sky from "./night-sky.module.css";

export function Buy({product,planId,buyNow=false}:{product:Product;planId?:string;buyNow?:boolean}) {
  const bag=useBag();
  const router=useRouter();
  const plan=availablePlans(product).find(item=>!planId || item.id===planId);
  if (product.cloud && product.authorized && !product.example) return <Link className="button primary" href={"/cloud-gaming?game="+product.slug}>Book now</Link>;
  if (!plan) return null;
  return <button className="button primary" onClick={()=>{
    bag.add({planId:plan.id,slug:product.slug,title:product.title,plan:plan.name,price:plan.price,stock:plan.stock,quantity:1,image:cover(product)},!buyNow);
    if (buyNow) router.push("/checkout");
  }}>{buyNow?"Buy now":"Add to bag"}</button>;
}

function ReferencePrice({product}:{product:Product}) {
  const ref = product.reference;
  if (!ref) return null;
  return <div className={gameStyles.price}>
    <small>Reference price</small>
    <div>{ref.original && <del>{money(ref.original)}</del>}
      <strong>{money(ref.price)}{ref.period && " / "+ref.period}</strong>
    </div>
  </div>;
}

export function ProductCard({product,signedIn,priority=false}:{product:Product;signedIn:boolean;priority?:boolean}) {
  const img=cover(product);
  const plans=availablePlans(product);
  const price=plans[0]?.price;
  const original=plans[0]?.list_price;
  const saving=price && original && original>price ? Math.round(100*(1-price/original)) : 0;
  const [saved,setSaved]=useState<boolean|null>(null);
  const [message,setMessage]=useState("");
  const path="/products/"+product.slug;
  async function toggle() {
    setMessage("");
    const response=await fetch("/api/wishlist",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({productId:product.id})});
    if (!response.ok) {setMessage("Could not save the title. Try again.");return;}
    setSaved((await response.json()).saved);
  }
  const tint = product.reference?.color ?? (product.slug==="ea-sports-fc-27" ? "#64ec91" : undefined);
  const ratio=img?.width && img?.height ? img.width/img.height : undefined;
  return <article className={"product-card "+(tint ? gameStyles.tinted : "")+(ratio && ratio>1.35 ? " landscape-card" : "")}
    style={tint ? {"--game-color":tint} as React.CSSProperties : undefined}>
    <div className={img?"art "+gameStyles.cover:"text-art"} style={ratio ? {aspectRatio:String(ratio)} : undefined}>
      <Link href={path} aria-label={"View "+product.title}>{img && <Picture image={img} priority={priority}/>}</Link>
      {!!saving && <span className="saving">−{saving}%</span>}
      {!product.example && (signedIn ? <button className={"wish "+(saved?"saved":"")} onClick={toggle} aria-label={"Toggle "+product.title+" in wishlist"} aria-pressed={saved ?? undefined}><Heart size={17}/></button> : <Link className="wish" aria-label={"Sign in to save "+product.title} href={"/login?next="+encodeURIComponent(path)}><Heart size={17}/></Link>)}
    </div>
    <div className="card-copy">
      <div className="card-meta"><span>{product.platform}</span>{product.badge && <span className="chip">{product.badge}</span>}</div>
      <h3><Link href={path}>{product.title}</Link></h3>
      {product.reference?.period && <small>Cloud gaming</small>}
      {product.slug==="forza-horizon-6" && product.reference && <small>Online activation</small>}
      <div className="card-bottom">
        {product.reference ? <ReferencePrice product={product}/> : <div>{price && !product.cloud ? <>{original && original>price && <del>{money(original)}</del>}<strong>{money(price)}</strong></> : <span className="muted">{product.example?"Catalog example":product.cloud && product.authorized?"Check sessions":"Unavailable"}</span>}</div>}
        <Buy product={product}/>
        {(!price && (!product.cloud || !product.authorized || product.example)) && <Link className="button subtle" href={path}>Details</Link>}
      </div>
      {message && <p role="status">{message}</p>}
    </div>
  </article>;
}

export function Catalog({products,banners,categoryList,site,q,category:initialCategory,signedIn,home=true}:{products:Product[];banners:Banner[];categoryList:Category[];site:Settings;q:string;category:string;signedIn:boolean;home?:boolean}) {
  const categoryOptions=categoryList.length?categoryList:categories;
  const [query,setQuery]=useState(q);
  const [category,setCategory]=useState(initialCategory);
  const [platform,setPlatform]=useState("");
  const [availability,setAvailability]=useState("");
  const [sort,setSort]=useState("");
  const [maximum,setMaximum]=useState("");
  const [page,setPage]=useState(1);
  const [suggest,setSuggest]=useState(false);
  const store=useRef<HTMLElement>(null);
  const platforms=[...new Set(products.map(product=>product.platform).filter(Boolean))].sort();
  const term=query.trim().toLowerCase();
  const matches=products.filter(product=>[product.title,product.reference?.title ?? "",product.platform,product.category].some(value=>value.toLowerCase().includes(term)));
  const planPrice=(product:Product)=>availablePlans(product)[0]?.price ?? product.reference?.price ?? Infinity;
  const filtered=matches.filter(product=>{
    const plans=availablePlans(product);
    const purchasable=Boolean(plans.length || product.cloud && product.authorized && !product.example);
    return (!category || product.category===category) && (!platform || product.platform===platform) &&
      (!availability || (availability==="available" ? purchasable : !purchasable)) &&
      (!maximum || planPrice(product)<=Number(maximum)*100);
  });
  const discount=(product:Product)=>{
    const plan=availablePlans(product)[0];
    const ref=product.reference;
    if (ref?.original) return 1-ref.price/ref.original;
    return plan?.list_price ? 1-plan.price/plan.list_price : 0;
  };
  if (sort==="popular") filtered.sort((a,b)=>b.popularity-a.popularity);
  if (sort==="newest") filtered.sort((a,b)=>b.created_at.localeCompare(a.created_at));
  if (sort==="price") filtered.sort((a,b)=>planPrice(a)-planPrice(b));
  if (sort==="discount") filtered.sort((a,b)=>discount(b)-discount(a));
  const pageSize=12;
  const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
  const currentPage=Math.min(page,pageCount);
  const showResults=()=>store.current?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
  const suggestions=term ? matches.slice(0,6) : [];
  return <>
    {home && <div className={sky.sky} aria-hidden="true">
      <span/><span/><span/>
    </div>}
    <section className={home ? "hero home-hero "+sky.hero : "hero hero-compact"}>
      <div className="hero-inner">
        <p className="eyebrow"><span/>{site.tagline}</p>
        <h1>{home?site.heading:"All products"}{home && <span>{site.heading_accent}</span>}</h1>
        {home && <p className="lead">{site.description}</p>}
        <div className="search-block">
          <form className="search" onSubmit={event=>{event.preventDefault();setSuggest(false);showResults();}}>
            <Search size={21}/>
            <input value={query} onFocus={()=>setSuggest(true)} onChange={event=>{setQuery(event.target.value);setPage(1);setSuggest(true);}} onKeyDown={event=>{if(event.key==="Escape")setSuggest(false);}} placeholder="Search games, software and more…" aria-label="Search catalog" type="search"/>
            <button className="button primary">Explore</button>
          </form>
          {suggest && suggestions.length>0 && <ul className="suggestions" aria-label="Search suggestions">{suggestions.map(product=><li key={product.id}><Link href={"/products/"+product.slug}>{cover(product) ? <span className="suggest-thumb"><Picture image={cover(product)!} sizes="40px"/></span> : <Search size={14}/>}<span>{product.title}</span><small>{product.platform}</small></Link></li>)}</ul>}
        </div>
        <div className="categories" aria-label="Product categories">
          {[{name:"All Products",slug:""},...categoryOptions].map(item=><button key={item.slug} className={category===item.slug?"selected":""} aria-pressed={category===item.slug} onClick={()=>{setCategory(item.slug);setPage(1);setSuggest(false);showResults();}}>{item.name}</button>)}
        </div>
      </div>
    </section>
    {home && <HomeSpotlight discord={site.discord_url}/>}
    <section className="wrap catalog" id="catalog" ref={store}>
      <div className="section-heading"><h2>{categoryOptions.find(item=>item.slug===category)?.name || "Games, software & subscriptions"}</h2><span className="chip" aria-live="polite">{filtered.length} {filtered.length===1?"item":"items"}</span></div>
      <MobileFilters><div className="filters">
        <label>Platform<select value={platform} onChange={event=>{setPlatform(event.target.value);setPage(1);}}><option value="">All platforms</option>{platforms.map(name=><option key={name}>{name}</option>)}</select></label>
        <label>Availability<select value={availability} onChange={event=>{setAvailability(event.target.value);setPage(1);}}><option value="">All listings</option><option value="available">Available</option><option value="unavailable">Unavailable and examples</option></select></label>
        <label>Maximum price (₹)<input type="number" min="1" value={maximum} onChange={event=>{setMaximum(event.target.value);setPage(1);}} placeholder="Any price"/></label>
        <label>Sort by<select value={sort} onChange={event=>{setSort(event.target.value);setPage(1);}}><option value="">Featured</option><option value="newest">Newest</option><option value="popular">Popularity</option><option value="price">Lowest price</option><option value="discount">Discount</option></select></label>
        <button className="button subtle" type="button" onClick={()=>{setQuery("");setCategory("");setPlatform("");setAvailability("");setSort("");setMaximum("");setPage(1);}}>Clear filters</button>
      </div></MobileFilters>
      {filtered.length ? <div className="cards">{filtered.slice((currentPage-1)*pageSize,currentPage*pageSize).map((product,index)=><ProductCard product={product} key={product.id} signedIn={signedIn} priority={index<4}/>)}</div> : <div className="empty"><PackageOpen size={34}/><h3>No matching products</h3><p className="muted">Try changing the search or filters.</p></div>}
      {pageCount>1 && <nav className="pagination" aria-label="Catalog pagination"><button className="button subtle" disabled={currentPage===1} onClick={()=>{setPage(currentPage-1);showResults();}}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="button subtle" disabled={currentPage===pageCount} onClick={()=>{setPage(currentPage+1);showResults();}}>Next</button></nav>}
    </section>
    {home && <div className="wrap lower">
      {banners.map(banner=>{
        const product=products.find(item=>item.id===banner.product_id);
        const image=product && (cover(product,"banner") || cover(product));
        return <section className="promo panel" key={banner.title}>{image && <div className="promo-image"><Picture image={image} sizes="100vw"/></div>}<div><h2>{banner.title}</h2><p>{banner.body}</p><Link className="button primary" href={safeLink(banner.href) || "/products"}>Explore</Link></div></section>;
      })}
      <section><h2>Why choose {site.name}?</h2><div className="benefits">
        <article className="panel"><Layers3/><h3>Clear access options</h3><p>See plans, availability and delivery on each product page.</p></article>
        <article className="panel"><ShieldCheck/><h3>Verified checkout</h3><p>Follow payment updates and keep receipts in your account.</p></article>
        <article className="panel"><MessagesSquare/><h3>Order support</h3><p>Open a ticket and follow the conversation in your dashboard.</p></article>
      </div></section>
      <section className="platforms panel"><div><h2>Find your platform</h2><p className="muted">Browse PC and console examples or check cloud gaming sessions.</p></div><div><Link className="button subtle" href="/products?category=pc-games"><Monitor size={18}/> PC games</Link><Link className="button subtle" href="/cloud-gaming"><Cloud size={18}/> Cloud gaming</Link></div></section>
      <section className="faq"><h2>Frequently asked questions</h2>{site.faq.map((item,index)=><details key={item.question} open={index===0}><summary>{item.question}</summary><p>{item.answer}</p></details>)}</section>
      <Community site={site}/>
    </div>}
  </>;
}

export function ProductPurchase({product}:{product:Product}) {
  const plans=availablePlans(product);
  const [chosen,setChosen]=useState(plans[0]?.id || "");
  const plan=plans.find(item=>item.id===chosen);
  if (product.cloud && product.authorized && !product.example) return <Buy product={product}/>;
  if (product.reference) return <div className="notice">
    <p>{product.reference.title}</p>
    <ReferencePrice product={product}/>
    <p>Catalog example. This title is unavailable for purchase.</p>
  </div>;
  if (!plans.length) return <div className="notice">{product.example?"Catalog example. This title is unavailable for purchase.":"No plans are currently available."}</div>;
  return <div className="purchase"><label>Choose a plan<select value={chosen} onChange={event=>setChosen(event.target.value)}>{plans.map(item=><option key={item.id} value={item.id}>{item.name} · {money(item.price)}</option>)}</select></label>
    {plan && <p className="muted">{plan.stock} available{plan.duration_minutes ? " · "+plan.duration_minutes+" minutes of access":""}</p>}
    <div className="actions"><Buy product={product} planId={chosen}/><Buy product={product} planId={chosen} buyNow/></div></div>;
}

export function Gallery({product}:{product:Product}) {
  const images=product.product_images.filter(item=>item.approved!==false).sort((a,b)=>a.position-b.position);
  const [shown,setShown]=useState(cover(product,"banner") || cover(product) || images[0]);
  if (!shown) return null;
  return <div className="gallery"><div className="gallery-main"><Picture image={shown} sizes="(max-width: 700px) 100vw, 50vw" priority/></div>
    {images.length>1 && <div className="thumbs">{images.map(image=><button key={image.url} aria-pressed={shown.url===image.url} onClick={()=>setShown(image)} aria-label={"Show "+image.kind}><Picture image={image} sizes="120px"/></button>)}</div>}
  </div>;
}
