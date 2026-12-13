import Link from "next/link";
import { requireAccount, staff, admins, service } from "@/lib/supabase";
import { uuidPattern } from "@/lib/guard";
import { ProductEditor, type AdminProduct } from "@/components/admin-products";
import { Overview,Orders,Customers,Audit } from "@/components/admin-operations";
import { Site,Offers,Coupons,Payments,Bookings,Support,Reviews } from "@/components/admin-settings";

const tabs=[["overview","Overview"],["products","Products"],["offers","Special offers"],["orders","Orders"],["customers","Customers"],["site","Website"],["coupons","Coupons"],["payments","Payments"],["bookings","Cloud bookings"],["support","Support"],["reviews","Reviews"],["audit","Audit log"]];
type Search={tab?:string;id?:string;q?:string;status?:string;error?:string;saved?:string;order?:string;page?:string};
export const metadata={title:"Management",robots:{index:false,follow:false}};
export default async function AdminPage({searchParams}:{searchParams:Promise<Search>}){
  const params=await searchParams;
  const {client,profile}=await requireAccount("/admin",staff);
  const allowed=admins.includes(profile.role);
  const canManage=profile.role==="super_admin";
  const tab=allowed?(tabs.some(([key])=>key===params.tab)?params.tab:"overview"):"support";
  const search=typeof params.q==="string"?params.q.slice(0,120):"";
  return <div className="wrap inner"><h1>Management</h1><div className="account-layout">
    <nav className="side-nav" aria-label="Management navigation">{tabs.filter(([key])=>allowed || key==="support").map(([key,label])=><Link href={"/admin?tab="+key} aria-current={tab===key?"page":undefined} key={key}>{label}</Link>)}</nav>
    <section className="stack"><h2>{tabs.find(([key])=>key===tab)?.[1]}</h2>
      {params.saved && <p className="notice" role="status">Saved.</p>}
      {typeof params.error==="string" && <p className="notice error" role="alert">{params.error}</p>}
      {tab==="overview" && <Overview client={client}/>}
      {tab==="products" && <Products client={client} id={params.id} search={search}/>}
      {tab==="orders" && <Orders client={client} search={search} status={params.status}/>}
      {tab==="customers" && <Customers client={client} search={search} selected={params.id} canManage={canManage}/>}
      {tab==="site" && <Site/>}
      {tab==="offers" && <Offers client={client}/>}
      {tab==="coupons" && <Coupons client={client}/>}
      {tab==="payments" && <Payments client={client} canManage={canManage}/>}
      {tab==="bookings" && <Bookings client={client}/>}
      {tab==="support" && <Support client={client} order={params.order} search={search} status={params.status} page={params.page}/>}
      {tab==="reviews" && <Reviews client={client}/>}
      {tab==="audit" && <Audit client={client}/>}
    </section>
  </div></div>;
}
async function Products({client,id,search}:{client:Awaited<ReturnType<typeof requireAccount>>["client"];id?:string;search:string}){
  const [result,selected,access]=await Promise.all([
    client.from("products").select("*,product_plans(*)").order("position").limit(250),
    id && uuidPattern.test(id)?client.from("products").select("*,product_images(*),product_plans(*)").eq("id",id).maybeSingle():Promise.resolve({data:null,error:null}),
    id && uuidPattern.test(id)?service().from("product_access_inventory").select("id,reserved_order_item,assigned_order_item").eq("product_id",id).order("created_at"):Promise.resolve({data:[],error:null})
  ]);
  if (result.error || selected.error) return <p className="notice error">The database could not load products.</p>;
  return <ProductEditor products={(result.data as AdminProduct[]).filter(product=>product.title.toLowerCase().includes(search.toLowerCase()))} product={(selected.data || undefined) as AdminProduct | undefined} access={access.data || []} search={search}/>;
}
