import { notFound } from "next/navigation";
import Link from "next/link";
import { Gallery, ProductCard, ProductPurchase } from "@/components/catalog";
import { storefront,settings } from "@/lib/catalog";
import { DiscordLink } from "@/components/discord-link";
import { configured, db, account } from "@/lib/supabase";
import { cover, availablePlans, type Review } from "@/lib/types";

const find=async (slug:string)=>(await storefront()).products.find(product=>product.slug===slug);
export async function generateMetadata({params}:{params:Promise<{slug:string}>}) {
  const product=await find((await params).slug);
  if (!product) return {title:"Product unavailable"};
  const image=cover(product,"banner") || cover(product);
  return {title:product.title,description:product.description,openGraph:{title:product.title,description:product.description,images:image?[image.url]:[]}};
}
export default async function ProductPage({params}:{params:Promise<{slug:string}>}) {
  const {slug}=await params;
  const product=await find(slug);
  if (!product) notFound();
  const [session,store,site,reviewResult]=await Promise.all([account(),storefront(),settings(),configured && !product.example ? db().then(client=>client.from("reviews").select("id,rating,body,created_at").eq("product_id",product.id).eq("published",true).order("created_at",{ascending:false})) : Promise.resolve({data:[]})]);
  const related=store.products.filter(item=>item.category===product.category && item.id!==product.id).slice(0,4);
  const plan=availablePlans(product)[0];
  const image=cover(product);
  const structured={"@context":"https://schema.org","@type":"Product",name:product.title,description:product.description,image:image?.url,...(plan?{offers:{"@type":"Offer",price:plan.price/100,priceCurrency:"INR",availability:"https://schema.org/InStock"}}:{})};
  return <div className="wrap inner">
    <Link className="muted" href="/products">All products</Link>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(structured).replaceAll("<","\\u003c")}}/>
    <section className="product-detail">
      <Gallery product={product}/>
      <div><p className="eyebrow">{product.platform}</p><h1>{product.title}</h1><p className="preline muted">{product.description}</p><ProductPurchase product={product}/><div className="detail-panel"><DiscordLink invite={site.discord_url}/></div></div>
    </section>
    {[["System requirements",product.requirements],["Delivery",product.delivery],["Product terms",product.terms]].map(([title,value])=>value && <section className="panel detail-panel" key={title}><h2>{title}</h2><p className="preline">{value}</p></section>)}
    <section className="panel detail-panel"><h2>Customer reviews</h2>{(reviewResult.data as Review[] | null)?.length ? (reviewResult.data as Review[]).map(review=><article key={review.id}><strong>{review.rating} / 5</strong><p>{review.body}</p></article>) : <p className="muted">No customer reviews yet.</p>}</section>
    {related.length>0 && <section><div className="section-heading"><h2>Related products</h2><Link href="/products">All products</Link></div><div className="cards">{related.map(item=><ProductCard key={item.id} product={item} signedIn={!!session}/>)}</div></section>}
  </div>;
}
