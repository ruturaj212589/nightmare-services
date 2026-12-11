import Link from "next/link";
import { requireAccount,staff } from "@/lib/supabase";
import { money, statusName } from "@/lib/types";
import { logout } from "@/app/auth/actions";
import { Live } from "@/components/live";
import { dashboardAction } from "./actions";
import { ProfileEditor } from "@/components/profile-editor";

export const metadata={title:"My dashboard",robots:{index:false,follow:false}};
const sections=[
  ["profile","Profile"],["orders","My orders"],["active","Active services"],["expired","Expired services"],["bookings","Cloud bookings"],
  ["payments","Payments & receipts"],["wishlist","Wishlist"],["support","Support tickets"],["notifications","Notifications"],["settings","Account settings"]
];
export default async function Dashboard({searchParams}:{searchParams:Promise<{tab?:string;error?:string;saved?:string;order?:string;message?:string}>}){
  const requested=await searchParams;
  const tab=sections.some(([value])=>value===requested.tab)?requested.tab:"profile";
  const session=await requireAccount("/dashboard"+(tab?"?tab="+tab:""));
  const {client,user}=session;
  const result=await client.from("orders").select("id,order_number,status,total,paid_at,created_at,order_items(id,title,product_id),bookings(id,cancelled_at)").eq("customer_id",user.id).order("created_at",{ascending:false});
  const orders=result.data || [];
  const list=orders.filter(order=>{
    if (tab==="active") return order.status==="active";
    if (tab==="expired") return order.status==="expired";
    if (tab==="bookings") return !!order.bookings?.length;
    if (tab==="payments") return !!order.paid_at || order.status==="payment_verification";
    return true;
  });
  const [wishlist,tickets,notes]=await Promise.all([
    tab==="wishlist"?client.from("wishlists").select("product_id,products(title,slug)").eq("customer_id",user.id):Promise.resolve({data:null}),
    tab==="support"?client.from("support_tickets").select("id,subject,status,support_messages(author_id,created_at),ticket_reads(reader_id,read_at)").eq("customer_id",user.id).order("created_at",{ascending:false}):Promise.resolve({data:null}),
    tab==="notifications"?client.from("notifications").select("*").eq("customer_id",user.id).order("created_at",{ascending:false}):Promise.resolve({data:null})
  ]);
  return <div className="wrap inner"><h1>My dashboard</h1>{staff.includes(session.profile.role) && <div className="detail-panel"><Link href="/admin" className="button primary">Open admin panel</Link></div>}<div className="account-layout">
    <nav className="side-nav" aria-label="Account navigation">{sections.map(([value,label])=><Link key={value} href={"/dashboard?tab="+value} aria-current={tab===value?"page":undefined}>{label}</Link>)}</nav>
    <section className="stack"><h2>{sections.find(([value])=>value===tab)?.[1]}</h2>
      {requested.saved && <p className="notice" role="status">Saved.</p>}
      {typeof requested.message==="string" && <p className="notice" role="status">{requested.message}</p>}
      {typeof requested.error==="string" && <p className="notice error" role="alert">{requested.error}</p>}
      {tab==="profile" && <ProfileEditor session={session}/>}
      {tab==="settings" && <div className="panel stack"><div>Email address <strong>{user.email}</strong></div><Link className="button subtle" href="/forgot-password">Change password</Link><form action={logout}><button className="button primary">Sign out</button></form></div>}
      {["orders","active","expired","bookings","payments"].includes(tab || "") && (result.error ? <p className="notice error">Order history is unavailable.</p> : !list.length ? <p className="notice">No records yet.</p> : <div className="stack">{list.map(order=><article className="panel stack" key={order.id}><div className="actions"><Link href={"/orders/"+order.id}><strong>{order.order_number}</strong></Link><span className="chip">{statusName(order.status)}</span></div><p>{order.order_items.map(item=>item.title).join(", ")}</p><div className="actions"><span>{money(order.total)}</span>{order.paid_at && <Link className="button subtle" href={"/orders/"+order.id+"/receipt"}>Receipt</Link>}</div>
        {tab==="orders" && ["delivered","active","expired"].includes(order.status) && order.order_items.filter(item=>item.product_id).map(item=><details key={item.id}><summary>Review {item.title}</summary><form className="form" action={dashboardAction}><input type="hidden" name="action" value="review"/><input type="hidden" name="id" value={item.product_id}/><label>Rating<select name="rating">{[5,4,3,2,1].map(star=><option key={star}>{star}</option>)}</select></label><label>Review<textarea name="body" required maxLength={2000}/></label><button className="button subtle">Submit for moderation</button></form></details>)}</article>)}</div>)}
      {tab==="wishlist" && (wishlist.data?.length ? (wishlist.data as unknown as {product_id:string;products:{slug:string;title:string}|null}[]).map(item=><article className="panel actions" key={item.product_id}>{item.products?<Link href={"/products/"+item.products.slug}>{item.products.title}</Link>:<span>Unavailable listing</span>}<form action={dashboardAction}><input type="hidden" name="action" value="unwish"/><input type="hidden" name="id" value={item.product_id}/><button className="button subtle">Remove</button></form></article>) : <p className="notice">Your wishlist is empty.</p>)}
      {tab==="support" && <><form className="form panel" action={dashboardAction}><h3>Open a ticket</h3><input type="hidden" name="action" value="ticket"/><label>Subject<input name="subject" required maxLength={150}/></label>
        <label>Category<select name="category">{["General","Order","Payment","Technical"].map(category=><option key={category}>{category}</option>)}</select></label>
        <label>Related order<select name="order" defaultValue={requested.order || ""}><option value="">None</option>{orders.map(order=><option key={order.id} value={order.id}>{order.order_number}</option>)}</select></label><label>Message<textarea required name="body" maxLength={5000}/></label><button className="button primary">Create ticket</button></form>
        {tickets.data?.map(ticket=>{const read=ticket.ticket_reads.find(row=>row.reader_id===user.id)?.read_at;const unread=ticket.support_messages.filter(row=>row.author_id!==user.id && (!read || row.created_at>read)).length;return <Link className="panel actions" href={"/support/"+ticket.id} key={ticket.id}><strong>{ticket.subject}</strong><span className="chip">{statusName(ticket.status)}{unread?" · "+unread+" unread":""}</span></Link>;})}</>}
      {tab==="notifications" && <><Live table="notifications" column="customer_id" id={user.id}/>{notes.data?.length ? <><form action={dashboardAction}><input type="hidden" name="action" value="read"/><button className="button subtle">Mark all as read</button></form>{notes.data.map(note=><article className="panel actions" key={note.id}>{note.message}{!note.read_at && <span className="chip">Unread</span>}</article>)}</>:<p className="notice">No notifications.</p>}</>}
    </section></div>
  </div>;
}
