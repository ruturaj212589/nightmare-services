import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import { requireAccount, staff } from "@/lib/supabase";
import { formValue, limit, uuidPattern } from "@/lib/guard";
import { statusName } from "@/lib/types";
import { Live } from "@/components/live";

async function send(form:FormData){
  "use server";
  const id=formValue(form,"id");
  if (!uuidPattern.test(id)) notFound();
  const path="/support/"+id;
  const {client,user}=await requireAccount(path);
  if (!await limit("support-messages",user.id,30,300)) redirect(path+"?error=Try%20again%20shortly.");
  const mode=formValue(form,"mode");
  if (mode==="read") {
    await client.from("ticket_reads").upsert({ticket_id:id,reader_id:user.id,read_at:new Date().toISOString()});
  } else if (mode==="manage") {
    const {error}=await client.rpc("manage_ticket",{ticket_key:id,next_status:formValue(form,"status"),next_priority:formValue(form,"priority")});
    if (error) redirect(path+"?error=Could%20not%20update%20ticket.");
  } else {
    const body=formValue(form,"body");
    if (!body || body.length>5000) redirect(path+"?error=Enter%20a%20valid%20message.");
    const {error}=await client.from("support_messages").insert({ticket_id:id,author_id:user.id,body});
    if (error) redirect(path+"?error=Could%20not%20send%20message.");
  }
  redirect(path);
}
export default async function Ticket({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{error?:string}>}){
  const {id}=await params;
  if (!uuidPattern.test(id)) notFound();
  const {client,user,profile}=await requireAccount("/support/"+id);
  const {error}=await searchParams;
  const [ticket,messages,lastRead]=await Promise.all([
    client.from("support_tickets").select("*").eq("id",id).maybeSingle(),
    client.from("support_messages").select("*").eq("ticket_id",id).order("created_at"),
    client.from("ticket_reads").select("read_at").eq("ticket_id",id).eq("reader_id",user.id).maybeSingle()
  ]);
  if (!ticket.data) notFound();
  const entry=ticket.data;
  const managing=staff.includes(profile.role);
  const unread=(messages.data || []).filter(message=>message.author_id!==user.id && (!lastRead.data?.read_at || message.created_at>lastRead.data.read_at)).length;
  return <section className="wrap inner"><Live table="support_messages" column="ticket_id" id={id}/><Link href={managing?"/admin?tab=support":"/dashboard?tab=support"}>Back to tickets</Link>
    <h1>{entry.subject}</h1><p className="chip">{statusName(entry.status)} · {entry.category} · {statusName(entry.priority)}</p>
    {typeof error==="string" && <p className="notice error" role="alert">{error}</p>}
    <div className="stack">{(messages.data || []).map(message=><article className="panel" key={message.id}><strong>{message.author_id===user.id?"You":message.author_id===entry.customer_id?"Customer":"Support"}</strong><p className="preline">{message.body}</p><time className="muted" dateTime={message.created_at}>{new Date(message.created_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</time></article>)}</div>
    {unread>0 && <form className="detail-panel" action={send}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="read"/><button className="button subtle">Mark {unread} unread as read</button></form>}
    {entry.status!=="resolved" && <form className="panel form detail-panel" action={send}><input type="hidden" name="id" value={id}/><label>Reply<textarea name="body" required maxLength={5000}/></label><button className="button primary">Send reply</button></form>}
    {managing && <form className="panel form detail-panel" action={send}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="manage"/><label>Status<select name="status" defaultValue={entry.status}><option value="open">Open</option><option value="pending">Pending</option><option value="resolved">Resolved</option></select></label><label>Priority<select name="priority" defaultValue={entry.priority}><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label><button className="button subtle">Save ticket status</button></form>}
  </section>;
}
