import test,{before,after} from "node:test";
import assert from "node:assert/strict";
import { readFile,readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
const db=new PGlite({extensions:{btree_gist,pgcrypto}});
const owner="00000000-0000-4000-8000-000000000001";
const customer="00000000-0000-4000-8000-000000000002";
const other="00000000-0000-4000-8000-000000000003";
const game="00000000-0000-4000-8000-000000000011";
const plan="00000000-0000-4000-8000-000000000012";
const cloud="00000000-0000-4000-8000-000000000013";
const slot="00000000-0000-4000-8000-000000000014";
const request="00000000-0000-4000-8000-000000000021";
const request2="00000000-0000-4000-8000-000000000022";
const shopping=JSON.stringify([{plan_id:plan,quantity:2}]);
let order;
const single=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0];
const actor=async(id,role="authenticated")=>{
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  await db.exec("set role "+role);
};
before(async()=>{
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage; create schema extensions;
    create table auth.users(id uuid primary key,banned_until timestamptz);
    create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users,not_after timestamptz);
    create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create publication supabase_realtime;
    grant usage on schema auth,public,extensions to anon,authenticated,service_role;
  `);
  await db.query("insert into auth.users(id) values ($1)",[other]);
  const migration=new URL("../supabase/migrations/",import.meta.url);
  for (const file of (await readdir(migration)).filter(name=>name.endsWith(".sql")).sort()) {
    try {await db.exec(await readFile(new URL(file,migration),"utf8"));}
    catch(error){throw new Error(file+" failed: "+error.message,{cause:error});}
  }
  await db.query("insert into auth.users(id) values ($1),($2)",[owner,customer]);
  assert.equal(await single("select role from profiles where id=$1",[other]),"customer");
  await db.query("update profiles set role='super_admin' where id=$1",[owner]);
  await db.exec("update payment_settings set enabled=true,manual_utr=true where id=1");
  await db.query("insert into products(id,slug,title,category,published,authorized,authorization_record,cloud) values($1,'db-test-game','Integration test game','pc-games',true,true,'database fixture',false),($2,'db-test-cloud','Integration test cloud','cloud-gaming',true,true,'database fixture',true)",[game,cloud]);
  await db.query("insert into product_plans(id,product_id,name,price,stock) values($1,$2,'Test plan',9900,2)",[plan,game]);
  await db.exec("insert into coupons(code,kind,amount,minimum,max_uses) values('LOCAL10','percent',10,10000,1)");
  await db.query("insert into booking_slots(id,product_id,host,start_at,end_at,price,enabled) values($1,$2,'seat-1',now()+interval '1 day',now()+interval '1 day 30 minutes',19900,true)",[slot,cloud]);
});
after(()=>db.close());

test("anonymous Data API grants expose the catalog without private records",async()=>{
  await actor("", "anon");
  assert.equal(await single("select count(*)::int from products where example"),7);
  assert.equal(await single("select count(*)::int from list_slots()"),1);
  await assert.rejects(db.query("select * from orders"),/permission denied/);
});

test("customer access rules, server quote, coupon, stock and idempotency",async()=>{
  await actor(customer);
  await assert.rejects(db.query("update profiles set role='admin' where id=$1",[customer]),/permission denied/);
  await assert.rejects(db.query("select admin_metrics()"),/Administrator access required/);
  const quote=await single("select quote_order($1,'LOCAL10')",[shopping]);
  assert.equal(quote.total,17820);
  assert.equal(quote.discount,1980);
  order=await single("select create_order($1,'LOCAL10',$2)",[shopping,request]);
  assert.equal(await single("select create_order($1,'LOCAL10',$2)",[shopping,request]),order);
  await assert.rejects(db.query("select create_order($1,null,$2)",[shopping,request2]),/unavailable/);
  await actor(other);
  assert.equal(await single("select count(*)::int from orders where id=$1",[order]),0);
  await assert.rejects(db.query("select update_order($1,'cancelled')",[order]),/cannot update/);
});

test("transaction reference requires verified payment and webhook replay is idempotent",async()=>{
  await actor(customer);
  await single("select claim_payment($1,'test')",[order]);
  await db.exec("reset role");
  await db.query("update payments set qr_id='qr_fixture' where order_id=$1",[order]);
  await actor(customer);
  await single("select payment_form($1,'000008876543')",[order]);
  assert.equal(await single("select status from orders where id=$1",[order]),"payment_verification");
  await assert.rejects(db.query("select confirm_payment($1,'qr_fixture','pay_fixture',17820,'INR','test')",[order]),/permission denied/);
  await actor(owner);
  await assert.rejects(db.query("select update_order($1,'payment_confirmed',null,'pay_fixture')",[order]),/Merchant verification is required/);
  await actor("", "service_role");
  await assert.rejects(db.query("select confirm_payment($1,'qr_fixture','pay_fixture',1,'INR','test')",[order]),/amount or order mismatch/);
  await single("select confirm_payment($1,'qr_fixture','pay_fixture',17820,'INR','test')",[order]);
  await single("select confirm_payment($1,'qr_fixture','pay_fixture',17820,'INR','test')",[order]);
  await actor(customer);
  assert.equal(await single("select count(*)::int from order_events where order_id=$1 and status='payment_confirmed'",[order]),1);
});
test("automatic access is reserved once and delivered only after verified payment",async()=>{
  const accessGame="00000000-0000-4000-8000-000000000041";
  const accessPlan="00000000-0000-4000-8000-000000000042";
  const requestKey="00000000-0000-4000-8000-000000000043";
  await db.exec("reset role");
  await db.query("insert into products(id,slug,title,category,published,authorized,authorization_record,auto_delivery) values($1,'access-test','Access test','pc-games',true,true,'provider fixture',true)",[accessGame]);
  await db.query("insert into product_plans(id,product_id,name,price,stock) values($1,$2,'Single use',5000,2)",[accessPlan,accessGame]);
  await db.query("insert into product_access_inventory(product_id,ciphertext) values($1,'encrypted-test')",[accessGame]);
  await actor(customer);
  await assert.rejects(db.query("select * from product_access_inventory"),/permission denied/);
  const orderId=await single("select create_order($1,null,$2)",[JSON.stringify([{plan_id:accessPlan,quantity:1}]),requestKey]);
  await actor("","service_role");
  assert.equal(await single("select count(*)::int from product_access_inventory where reserved_order_item in (select id from order_items where order_id=$1)",[orderId]),1);
  await actor(customer);
  await assert.rejects(db.query("select fulfill_paid_order($1)",[orderId]),/permission denied/);
  await assert.rejects(db.query("select create_order($1,null,gen_random_uuid())",[JSON.stringify([{plan_id:accessPlan,quantity:1}])]),/inventory unavailable/);
  await single("select claim_payment($1,'test')",[orderId]);
  await db.exec("reset role");
  await db.query("update payments set qr_id='qr_access_fixture' where order_id=$1",[orderId]);
  await actor("","service_role");
  await single("select confirm_payment($1,'qr_access_fixture','pay_access_fixture',5000,'INR','test')",[orderId]);
  await single("select fulfill_paid_order($1)",[orderId]);
  await single("select fulfill_paid_order($1)",[orderId]);
  assert.equal(await single("select status from orders where id=$1",[orderId]),"delivered");
  assert.equal(await single("select count(*)::int from product_access_inventory where assigned_order_item in (select id from order_items where order_id=$1)",[orderId]),1);
});
test("host calendar rejects overlapping slots and duplicate reservations",async()=>{
  await actor(owner);
  await assert.rejects(db.query("insert into booking_slots(product_id,host,start_at,end_at,price,enabled) select $1,host,start_at,end_at,price,true from booking_slots where id=$2",[cloud,slot]),/exclusion constraint/);
  await single("select edit_cloud_slot($1,$2,'seat-1',now()+interval '1 day',now()+interval '1 day 30 minutes',19900,true)",[slot,cloud]);
  await actor(customer);
  const bookingOrder=await single("select reserve_slot($1,$2)",[slot,request2]);
  assert.ok(bookingOrder);
  await actor(owner);
  await assert.rejects(db.query("select edit_cloud_slot($1,$2,'seat-1',now()+interval '1 day',now()+interval '1 day 30 minutes',19900,true)",[slot,cloud]),/booked slot/);
  await actor(other);
  assert.equal(await single("select count(*)::int from list_slots()",[]),0);
  await assert.rejects(db.query("select reserve_slot($1,$2)",[slot,request]),/already reserved/);
  await actor(customer);
  await single("select update_order($1,'cancelled')",[bookingOrder]);
  assert.equal(await single("select count(*)::int from list_slots()",[]),1);
});
test("tickets isolate customer records and allow authorized staff access",async()=>{
  await actor(customer);
  const ticket=await single("select new_ticket('Order help','Order',$1,'Please check delivery')",[order]);
  await actor(other);
  assert.equal(await single("select count(*)::int from support_messages where ticket_id=$1",[ticket]),0);
  await actor(owner);
  await single("select manage_ticket($1,'pending','high')",[ticket]);
  assert.equal(await single("select status from support_tickets where id=$1",[ticket]),"pending");
  const outbound=await single("select contact_order_customer($1,'Order update','We received your message')",[order]);
  const metrics=await single("select admin_metrics()");
  assert.equal(metrics.total_revenue,22820);
  assert.equal(metrics.chart.length,7);
  await actor(customer);
  assert.equal(await single("select count(*)::int from support_messages where ticket_id=$1",[outbound]),1);
});

test("profile fields are owner-only and administrators can suspend customers",async()=>{
  await actor(customer);
  await db.query("update profiles set username='customer_name' where id=$1",[customer]);
  await assert.rejects(db.query("update profiles set avatar_path='another-account/picture.webp' where id=$1",[customer]),/check constraint/);
  await actor(other);
  assert.equal(await single("select count(*)::int from profiles where username='customer_name'"),0);
  await assert.rejects(db.query("select set_customer_suspension($1,true)",[customer]),/Administrator access required/);
  await db.exec("reset role");
  await db.query("update profiles set role='admin' where id=$1",[other]);
  await actor(other);
  await single("select set_customer_suspension($1,true)",[customer]);
  await assert.rejects(db.query("select set_customer_suspension($1,true)",[owner]),/Only customer accounts/);
  await actor(customer);
  assert.equal(await single("select can_shop()"),false);
  await actor(other);
  await single("select set_customer_suspension($1,false)",[customer]);
  await actor(customer);
  assert.equal(await single("select can_shop()"),true);
});

test("launcher access is tied to the verified session, service time, and admin-granted license",async()=>{
  await db.exec("reset role");
  const session="00000000-0000-4000-8000-000000000099";
  await db.query("insert into auth.sessions(id,user_id) values ($1,$2)",[session,customer]);
  await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({session_id:session})]);
  const status=()=>single("select launcher_access()");
  const manage=(acting,action,kind=null,until=null,reason=null)=>db.query("select manage_launcher_access($1,$2,$3,$4,$5,$6)",[acting,customer,action,kind,until,reason]);
  const adminChange=async(...args)=>{
    await actor("", "service_role");
    return manage(owner,...args);
  };

  await actor("", "anon");
  await assert.rejects(status(),/permission denied/);
  await actor(customer);
  assert.equal((await status()).code,"no_active_license");
  await assert.rejects(manage(owner,"grant","permanent"),/permission denied/);
  await actor("", "service_role");
  await assert.rejects(manage(customer,"grant","permanent"),/Administrator access required/);
  await actor(other);
  assert.equal((await status()).code,"session_revoked");
  await actor(owner);
  for (const kind of ["1d","2d","3d","5d","10d","1m","permanent","custom"]) {
    await adminChange("grant",kind,kind==="custom"?new Date(Date.now()+3600000).toISOString():null);
    await actor(customer);
    const decision=await status();
    assert.equal(decision.allowed,true);
    assert.equal(decision.license.type,kind);
    assert.equal(decision.license.expiresAt===null,kind==="permanent");
    await actor(owner);
  }
  await adminChange("suspended",null,null,"Temporary customer-facing reason");
  await actor(customer);
  const suspended=await status();
  assert.equal(suspended.code,"suspended");
  assert.equal(suspended.reason,"Temporary customer-facing reason");
  await actor(owner);
  await adminChange("banned",null,null,"Customer-facing ban reason");
  await actor(customer);
  assert.equal((await status()).code,"banned");
  await actor(owner);
  await adminChange("restore");
  await adminChange("revoke",null,null,"Customer-facing revocation reason");
  await actor(customer);
  assert.equal((await status()).reason,"Customer-facing revocation reason");
  await actor(owner);
  await adminChange("grant","1d");
  await db.exec("reset role");
  await db.query("update launcher_licenses set activated_at=now()-interval '2 days',expires_at=now()-interval '1 day' where customer_id=$1",[customer]);
  await actor(customer);
  assert.equal((await status()).code,"license_expired");
  await db.exec("reset role");
  await db.exec("update website_settings set maintenance=true where id=1");
  await actor(customer);
  assert.equal((await status()).code,"maintenance");
  await db.exec("reset role");
  await db.exec("update website_settings set maintenance=false where id=1");
  await db.query("delete from auth.sessions where id=$1",[session]);
  await actor(customer);
  assert.equal((await status()).code,"session_revoked");
});
