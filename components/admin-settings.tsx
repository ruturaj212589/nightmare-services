import Link from "next/link";
import { settings } from "@/lib/catalog";
import { gatewayReady,paymentMode } from "@/lib/commerce";
import { money,statusName } from "@/lib/types";
import { uuidPattern } from "@/lib/guard";
import { CategorySelect, Hidden, ProductSelect } from "./admin-products";
import { formatDate,QueryError,type DB } from "./admin-operations";
import { adminAction } from "@/app/admin/actions";
const inputDate=(value:string|null)=>value?new Date(Date.parse(value)+19800000).toISOString().slice(0,16):undefined;
const settingFields=[["name","Website name"],["tagline","Tagline"],["heading","Homepage heading"],["heading_accent","Heading accent"],["description","Homepage description"],["announcement","Announcement"],["accent","Accent color"],["secondary","Secondary accent"],["logo_url","Logo URL"],["favicon_url","Favicon URL"],["discord_url","Discord invite URL"],["support_email","Support email"],["contact","Contact information"]] as const;

export async function Site(){
  const site=await settings();
  return <><form className="panel form" action={adminAction}><Hidden action="site"/><div className="form-grid">{settingFields.map(([key,label])=><label key={key}>{label}<input name={key} defaultValue={site[key]} required={key==="name"}/></label>)}</div>
    <label>FAQ (JSON with question and answer)<textarea name="faq" defaultValue={JSON.stringify(site.faq,null,2)} required/></label>
    <label>Footer links (JSON with label and href)<textarea name="footer_links" defaultValue={JSON.stringify(site.footer_links,null,2)} required/></label>
    <label><input type="checkbox" name="maintenance" defaultChecked={site.maintenance}/> Maintenance mode</label><button className="button primary">Save website settings</button></form></>;
}
export async function Offers({client}:{client:DB}){
  const [banners,products]=await Promise.all([client.from("banners").select("*").order("position"),client.from("products").select("id,title").order("title")]);
  if (banners.error || products.error) return <QueryError/>;
  return <><p className="muted">Create or edit homepage special offers here. To sell an offer, create a product in the Special Offers category and set its price under Products → Plans & inventory. Choose that product below to show its artwork.</p><Link className="button subtle" href="/admin?tab=products&new=1">Create offer product</Link>
    {[null,...banners.data].map(banner=><form className="panel form" key={banner?.id || "new"} action={adminAction}><Hidden action="banner" id={banner?.id}/>
      <h3>{banner?"Edit special offer":"Add special offer"}</h3><label>Title<input name="title" required defaultValue={banner?.title}/></label><label>Body<textarea name="body" defaultValue={banner?.body}/></label>
      <label>Destination<input name="href" defaultValue={banner?.href || "/products"} required/></label><label>Artwork product<ProductSelect optional products={products.data} initial={banner?.product_id}/></label>
      <label>Position<input name="position" type="number" min={0} defaultValue={banner?.position ?? 0}/></label><label><input type="checkbox" name="published" defaultChecked={banner?.published}/> Published</label><button className="button subtle">Save special offer</button>
    </form>)}
  </>;
}
export async function Coupons({client}:{client:DB}){
  const [coupons,products]=await Promise.all([client.from("coupons").select("*").order("code"),client.from("products").select("id,title").order("title")]);
  if (coupons.error || products.error) return <QueryError/>;
  return <>{[null,...coupons.data].map(coupon=><details className="panel" open={!coupon} key={coupon?.code || "new"}><summary>{coupon?.code || "Create coupon"}</summary><form className="form detail-panel" action={adminAction}><Hidden action="coupon"/>
    <div className="form-grid"><label>Code<input name="code" maxLength={32} defaultValue={coupon?.code} readOnly={!!coupon} required/></label>
    <label>Kind<select name="kind" defaultValue={coupon?.kind || "percent"}><option value="percent">Percentage</option><option value="fixed">Fixed INR amount</option></select></label>
    <label>Discount value<input name="amount" type="number" min=".01" step=".01" required defaultValue={coupon?.kind==="fixed"?coupon.amount/100:coupon?.amount}/></label>
    <label>Minimum order (₹)<input name="minimum" type="number" min={0} step=".01" defaultValue={(coupon?.minimum ?? 0)/100}/></label>
    <label>Maximum uses<input name="max_uses" type="number" min={1} defaultValue={coupon?.max_uses ?? undefined}/></label>
    <label>Expires at (IST)<input name="expires_at" type="datetime-local" defaultValue={inputDate(coupon?.expires_at)}/></label>
    <label>Category<CategorySelect optional initial={coupon?.category || ""}/></label><label>Product<ProductSelect optional products={products.data} initial={coupon?.product_id}/></label></div>
    <label><input type="checkbox" name="enabled" defaultChecked={coupon?.enabled ?? true}/> Enabled</label><button className="button primary">Save coupon</button></form></details>)}</>;
}
export async function Payments({client,canManage}:{client:DB;canManage:boolean}){
  const [setting,result]=await Promise.all([client.from("payment_settings").select("*").eq("id",1).single(),client.from("payments").select("*,orders(order_number,total)").order("created_at",{ascending:false}).limit(100)]);
  if (setting.error || result.error) return <QueryError/>;
  return <><div className="panel stack"><h3>Merchant settings</h3><p>{gatewayReady?"Server credentials configured":"Server credentials unavailable"} · {paymentMode} mode</p>
    {canManage && <form className="form" action={adminAction}><Hidden action="payment"/><label><input type="checkbox" name="enabled" defaultChecked={setting.data.enabled}/> Enable merchant checkout</label><label><input type="checkbox" name="manual_utr" defaultChecked={setting.data.manual_utr}/> Accept UTR submissions</label><button className="button primary">Save payment settings</button></form>}</div>
    <div className="panel data-scroll"><table><thead><tr><th>Order</th><th>Status</th><th>Amount</th><th>Merchant reference</th></tr></thead><tbody>{result.data.map(payment=>{
      const order=payment.orders as unknown as {order_number:string;total:number}|null;
      return <tr key={payment.order_id}><td><Link href={"/orders/"+payment.order_id}>{order?.order_number}</Link></td><td>{statusName(payment.status)}</td><td>{order?money(order.total):"—"}</td><td>{payment.refund_reference || payment.provider_payment_id || payment.utr || "Pending"}</td></tr>;
    })}</tbody></table>{!result.data.length && <p>No transactions recorded.</p>}</div>
  </>;
}
export async function Bookings({client}:{client:DB}){
  const [products,slots,bookings]=await Promise.all([client.from("products").select("id,title").eq("cloud",true).eq("authorized",true).order("title"),client.from("booking_slots").select("*").order("start_at",{ascending:false}).limit(100),client.from("bookings").select("*,orders(order_number,status)").order("created_at",{ascending:false}).limit(100)]);
  if (products.error || slots.error || bookings.error) return <QueryError/>;
  return <><details className="panel" open={!products.data.length}><summary>Add cloud game manually</summary><form className="form detail-panel" action={adminAction}><Hidden action="cloudProduct"/>
    <p className="muted">Create a cloud game here first, then select it below to add a host slot. Use Products to edit the listing or add artwork later.</p>
    <div className="form-grid"><label>Game name<input name="title" required maxLength={160} placeholder="Game title"/></label><label>Platform<input name="platform" defaultValue="PC" maxLength={300}/></label></div>
    <label>Description<textarea name="description" maxLength={6000}/></label>
    <label>Provider authorization record<textarea name="authorization_record" required minLength={10} maxLength={6000} placeholder="Record your rights to offer this hosted game"/></label>
    <button className="button subtle">Add cloud game</button></form></details>
    {!products.data.length && <p className="notice">No authorized cloud games are available yet. Add one above, or edit an existing product under <Link href="/admin?tab=products">Products</Link> and enable Cloud gaming and Provider authorized.</p>}
    <form className="panel form" action={adminAction}><Hidden action="slot"/><h3>New host availability</h3>
    <div className="form-grid"><label>Authorized cloud game<ProductSelect products={products.data}/></label><label>Host or seat ID<input name="host" required placeholder="host-a / seat-1"/></label>
    <label>Starts at (IST)<input name="start_at" type="datetime-local" required/></label><label>Ends at (IST)<input name="end_at" type="datetime-local" required/></label><label>Session price (₹)<input type="number" name="price" min={1} step=".01" required/></label></div>
    <label><input type="checkbox" name="enabled" defaultChecked/> Publish available slot</label><button className="button primary" disabled={!products.data.length}>Create availability</button></form>
    {slots.data.map(slot=><article className="panel stack" key={slot.id}>
      <div className="actions"><div><h3>{products.data.find(product=>product.id===slot.product_id)?.title || slot.host}</h3><p>{formatDate(slot.start_at)} · {slot.host} · {money(slot.price)}</p></div>
      {slot.enabled ? <form action={adminAction}><Hidden action="disableSlot" id={slot.id}/><button className="button subtle">Unpublish slot</button></form> : <span className="chip">Unpublished</span>}</div>
      {bookings.data.some(booking=>booking.slot_id===slot.id && !booking.cancelled_at) ? <p className="muted">This slot has a reservation. Manage it in booking history.</p> : <details>
        <summary>Edit slot</summary><form className="form detail-panel" action={adminAction}><Hidden action="slot" id={slot.id}/>
        <div className="form-grid"><label>Game<ProductSelect products={products.data} initial={slot.product_id}/></label>
        <label>Host or seat ID<input name="host" defaultValue={slot.host} required/></label>
        <label>Starts at (IST)<input name="start_at" type="datetime-local" defaultValue={inputDate(slot.start_at)} required/></label>
        <label>Ends at (IST)<input name="end_at" type="datetime-local" defaultValue={inputDate(slot.end_at)} required/></label>
        <label>Session price (₹)<input name="price" type="number" min={1} step=".01" defaultValue={slot.price/100} required/></label></div>
        <label><input name="enabled" type="checkbox" defaultChecked={slot.enabled}/> Publish slot</label>
        <button className="button subtle">Save slot</button></form>
      </details>}
    </article>)}
    <section className="panel stack"><h3>Booking history</h3>{bookings.data.length?bookings.data.map(booking=>{
      const order=booking.orders as unknown as {order_number:string;status:string}|null;
      return <Link key={booking.id} href={"/orders/"+booking.order_id}>{order?.order_number} · {booking.cancelled_at?"Cancelled":statusName(order?.status || "pending_payment")}</Link>;
    }):<p>No bookings yet.</p>}</section>
  </>;
}
export async function Support({client,order,search,status,page}:{client:DB;order?:string;search:string;status?:string;page?:string}){
  const selected=typeof status==="string" && ["open","pending","resolved"].includes(status)?status:"";
  const current=typeof page==="string" && /^\d{1,6}$/.test(page)?Math.max(1,Number(page)):1;
  const perPage=40;
  let query=client.from("support_tickets").select("id,subject,status,priority,created_at",{count:"exact"}).order("created_at",{ascending:false}).order("id");
  if (order && uuidPattern.test(order)) query=query.eq("order_id",order);
  if (selected) query=query.eq("status",selected);
  if(search) query=query.ilike("subject","%"+search.replace(/[\\%_]/g,"")+"%");
  const {data,error,count}=await query.range((current-1)*perPage,current*perPage-1);
  if (error) return <QueryError/>;
  const nextPage=(number:number)=>"/admin?"+new URLSearchParams({tab:"support",q:search,status:selected,page:String(number),...(order?{order}:{})});
  return <>
    <form className="form-grid" action="/admin"><input type="hidden" name="tab" value="support"/>{order && <input type="hidden" name="order" value={order}/>}
      <label>Subject<input name="q" defaultValue={search}/></label>
      <label>Ticket status<select name="status" defaultValue={selected}><option value="">All statuses</option><option value="open">Open</option><option value="pending">Pending</option><option value="resolved">Resolved</option></select></label>
      <button className="button subtle">Filter tickets</button>
    </form>
    {data.length?data.map(item=><Link className="panel actions" href={"/support/"+item.id} key={item.id}><strong>{item.subject}</strong><span className="chip">{statusName(item.status)} · {statusName(item.priority)}</span></Link>):<p className="notice">No matching support tickets.</p>}
    <nav className="pagination" aria-label="Support ticket pages">{current>1 && <Link className="button subtle" href={nextPage(current-1)}>Previous</Link>}<span>{count ?? 0} tickets</span>{(count ?? 0)>current*perPage && <Link className="button subtle" href={nextPage(current+1)}>Next</Link>}</nav>
  </>;
}
export async function Reviews({client}:{client:DB}){
  const {data,error}=await client.from("reviews").select("id,rating,body,published,products(title)").order("created_at",{ascending:false}).limit(100);
  if (error) return <QueryError/>;
  return <>{data.length?data.map(review=><form className="panel form" action={adminAction} key={review.id}><Hidden action="review" id={review.id}/><h3>{(review.products as unknown as {title:string}|null)?.title} · {review.rating}/5</h3><p>{review.body}</p><label><input type="checkbox" name="published" defaultChecked={review.published}/> Published</label><button className="button subtle">Save moderation decision</button></form>):<p className="notice">No reviews to moderate.</p>}</>;
}
