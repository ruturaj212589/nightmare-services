import Link from "next/link";
import { db } from "@/lib/supabase";
import { money,statusName } from "@/lib/types";
import { uuidPattern } from "@/lib/guard";
import { Hidden } from "./admin-products";
import { adminAction } from "@/app/admin/actions";
export type DB=Awaited<ReturnType<typeof db>>;
export const statuses=["pending_payment","payment_verification","payment_confirmed","processing","delivered","active","expired","cancelled","refunded"];
export const formatDate=(value:string)=>new Date(value).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST";
export function QueryError(){return <p className="notice error">The database could not load this section.</p>;}
const transitions:Record<string,string[]>={pending_payment:["cancelled"],payment_verification:["payment_confirmed","pending_payment","cancelled"],payment_confirmed:["processing","delivered","active","refunded"],processing:["delivered","active","refunded"],delivered:["refunded"],active:["expired","refunded"],expired:["refunded"]};

export async function Overview({client}:{client:DB}){
  const [{data,error},{data:recent,error:activityError}]=await Promise.all([client.rpc("admin_metrics"),client.from("audit_logs").select("*").order("created_at",{ascending:false}).limit(10)]);
  if (error || activityError || !data) return <QueryError/>;
  const chart=data.chart as {day:string;revenue:number}[];
  const peak=Math.max(1,...chart.map(row=>row.revenue));
  const stats=[
    ["Total revenue",money(data.total_revenue)],["Today’s revenue",money(data.today_revenue)],["Monthly revenue",money(data.month_revenue)],
    ["Total orders",data.orders],["Pending orders",data.pending],["Completed orders",data.completed],["Customers",data.customers],["Active services",data.active],
    ["Available products",data.available],["Pending payments",data.pending_payments],["Open support tickets",data.tickets]
  ];
  return <><div className="stats">{stats.map(([label,value])=><article className="panel stat" key={label}><span className="muted">{label}</span><strong>{value}</strong></article>)}</div>
    <section className="panel stack"><h3>Revenue over the last seven days</h3><div className="bar-list">{chart.map(row=><div className="bar-row" key={row.day}><span>{row.day}</span><progress aria-label={row.day} max={peak} value={row.revenue}/><strong>{money(row.revenue)}</strong></div>)}</div></section>
    <section className="panel stack"><h3>Recent activity</h3>{recent?.length?recent.map(entry=><p className="muted" key={entry.id}>{entry.action} · {entry.entity} · {formatDate(entry.created_at)}</p>):<p>No recent activity.</p>}</section>
  </>;
}
export async function Orders({client,search,status}:{client:DB;search:string;status?:string}){
  let query=client.from("orders").select("*,payments(*),profiles(name),order_items(title)").order("created_at",{ascending:false});
  if (status && statuses.includes(status)) query=query.eq("status",status);
  if (/^[A-Za-z0-9-]+$/.test(search)) query=query.ilike("order_number","%"+search+"%");
  const {data,error}=await query.limit(100);
  if (error) return <QueryError/>;
  return <><form className="form-grid" action="/admin"><input type="hidden" name="tab" value="orders"/><label>Order number<input name="q" defaultValue={search}/></label><label>Status<select name="status" defaultValue={status || ""}><option value="">All orders</option>{statuses.map(value=><option key={value} value={value}>{statusName(value)}</option>)}</select></label><button className="button subtle">Filter orders</button></form>
    <Link href={"/admin/orders.csv?q="+encodeURIComponent(search)+"&status="+encodeURIComponent(status || "")} className="button subtle">Export orders CSV</Link>
    {!data.length && <p className="notice">No orders found.</p>}
    {data.map(order=>{
      const payment=Array.isArray(order.payments)?order.payments[0]:order.payments;
      return <details className="panel" key={order.id}><summary>{order.order_number} · {statusName(order.status)} · {money(order.total)}</summary>
        <div className="stack detail-panel"><p>{(order.profiles as unknown as {name:string} | null)?.name || "Customer"} · {formatDate(order.created_at)}</p><p>{(order.order_items as {title:string}[]).map(item=>item.title).join(", ")}</p>
        <p className="muted">{payment?.utr?"Submitted UTR "+payment.utr:"No UTR submitted"}{payment?.provider_payment_id?" · "+payment.provider_payment_id:""}</p>
        <div className="actions"><Link className="button subtle" href={"/orders/"+order.id}>Order details</Link><Link className="button subtle" href={"/admin?tab=support&order="+order.id}>Order support tickets</Link></div>
        {payment?.status==="verified" && ["payment_confirmed","processing","delivered"].includes(order.status) && <form action={adminAction}><Hidden action="fulfill" id={order.id}/><button className="button subtle">Retry automatic delivery and email</button></form>}
        <details><summary>Contact customer</summary><form className="form detail-panel" action={adminAction}><Hidden action="contact" id={order.id}/><label>Subject<input name="subject" required maxLength={150}/></label><label>Message<textarea name="body" required maxLength={5000}/></label><button className="button subtle">Send support message</button></form></details>
        {!!transitions[order.status]?.length && <form className="form" action={adminAction}><Hidden action="order" id={order.id}/>
          <label>Change status<select name="status">{transitions[order.status].map(value=><option key={value} value={value}>{statusName(value)}</option>)}</select></label>
          <label>Verified merchant payment or refund reference<input name="reference"/></label><label>Approved delivery instructions<textarea name="instructions" maxLength={4000}/></label><button className="button primary">Update order</button></form>}
        </div></details>;
    })}</>;
}
async function LauncherAccessSettings({client,customer}:{client:DB;customer:string}) {
  const [license,restriction]=await Promise.all([
    client.from("launcher_licenses").select("kind,expires_at,revoked_at").eq("customer_id",customer).maybeSingle(),
    client.from("launcher_restrictions").select("kind,ends_at").eq("customer_id",customer).maybeSingle(),
  ]);
  if (license.error || restriction.error) return <QueryError/>;
  const description=license.data
    ? license.data.revoked_at?"Revoked":license.data.expires_at?formatDate(license.data.expires_at):"Permanent"
    : "No license";
  return <section className="panel stack">
    <h3>Launcher access</h3>
    <p>{description}{restriction.data && ` · ${statusName(restriction.data.kind)}${restriction.data.ends_at ? " until "+formatDate(restriction.data.ends_at) : ""}`}</p>
    <form className="form" action={adminAction}>
      <Hidden action="launcherAccess" id={customer}/>
      <label>Action<select name="change">
        <option value="grant">Grant or replace license</option><option value="revoke">Revoke license</option>
        <option value="suspended">Suspend launcher access</option><option value="banned">Ban launcher access</option>
        <option value="restore">Clear launcher restriction</option>
      </select></label>
      <label>License duration<select name="duration">
        <option value="1d">1 day</option><option value="2d">2 days</option><option value="3d">3 days</option>
        <option value="5d">5 days</option><option value="10d">10 days</option><option value="1m">1 month</option>
        <option value="permanent">Permanent</option><option value="custom">Custom expiration</option>
      </select></label>
      <label>Custom expiration or restriction end <input name="until" placeholder="2026-12-31T18:00:00+05:30"/></label>
      <label>Message visible to the customer <textarea name="public_reason" maxLength={500}/></label>
      <button className="button subtle">Save launcher access</button>
    </form>
  </section>;
}

export async function Customers({client,search,selected,canManage}:{client:DB;search:string;selected?:string;canManage:boolean}){
  const [result,details]=await Promise.all([
    client.from("profiles").select("*").order("created_at",{ascending:false}).limit(250),
    selected && uuidPattern.test(selected)?client.from("orders").select("id,order_number,total,status").eq("customer_id",selected).order("created_at",{ascending:false}).limit(100):Promise.resolve({data:[],error:null})
  ]);
  if (result.error || details.error) return <QueryError/>;
  return <><form className="actions" action="/admin"><input type="hidden" name="tab" value="customers"/><input name="q" aria-label="Search customers" placeholder="Name or account ID" defaultValue={search}/><button className="button subtle">Search</button></form>
    <div className="data-scroll panel"><table><thead><tr><th>Customer</th><th>Role</th><th>Account status</th><th>Manage account</th></tr></thead><tbody>
      {result.data.filter(customer=>[customer.name,customer.id].some(value=>value.toLowerCase().includes(search.toLowerCase()))).map(customer=><tr key={customer.id}>
        <td><Link href={"/admin?tab=customers&id="+customer.id}>{customer.name || customer.id}</Link></td><td>{statusName(customer.role)}</td><td>{customer.suspended?"Suspended":"Active"}</td>
        <td>{canManage ? <form className="form" action={adminAction}><Hidden action="customer" id={customer.id}/><select aria-label="Role" name="role" defaultValue={customer.role}>{["customer","support","admin","super_admin"].map(role=><option key={role} value={role}>{statusName(role)}</option>)}</select><label><input type="checkbox" name="suspended" defaultChecked={customer.suspended}/> Suspended</label><button className="button subtle">Save role and access</button></form> : customer.role==="customer" ? <form action={adminAction}><Hidden action="suspend" id={customer.id}/>{!customer.suspended && <input type="hidden" name="suspended" value="on"/>}<button className="button subtle">{customer.suspended?"Restore access":"Suspend account"}</button></form> : <span className="muted">Staff account</span>}</td>
      </tr>)}
    </tbody></table></div>
    {selected && uuidPattern.test(selected) && <LauncherAccessSettings client={client} customer={selected}/>}
    {selected && <section className="panel stack"><h3>Customer order history</h3>{details.data.length?details.data.map(order=><Link href={"/orders/"+order.id} key={order.id}>{order.order_number} · {statusName(order.status)} · {money(order.total)}</Link>):<p>No orders.</p>}</section>}
  </>;
}
export async function Audit({client}:{client:DB}){
  const {data,error}=await client.from("audit_logs").select("*").order("created_at",{ascending:false}).limit(100);
  if (error) return <QueryError/>;
  return <div className="panel data-scroll"><table><thead><tr><th>Time</th><th>Actor</th><th>Change</th><th>Record</th></tr></thead><tbody>{data.map(log=><tr key={log.id}><td>{formatDate(log.created_at)}</td><td>{log.actor_id || "System"}</td><td>{log.action} {log.entity}</td><td>{log.entity_key}</td></tr>)}</tbody></table>{!data.length && <p>No changes recorded.</p>}</div>;
}
