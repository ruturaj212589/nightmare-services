-- First-time setup in Supabase SQL Editor. CLI migrations are an alternative.
begin;

-- 202612110001_schema.sql
create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;
set search_path = public, extensions;

create table roles (slug text primary key);
insert into roles values ('customer'),('support'),('admin'),('super_admin');

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default '' check (length(name) <= 100),
  role text not null default 'customer' references roles,
  suspended boolean not null default false,
  created_at timestamptz not null default now()
);
create function public.register_profile() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into profiles(id) values(new.id); return new; end;
$$;
create trigger register_profile after insert on auth.users for each row execute function public.register_profile();

create function public.can_shop() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from profiles where id=auth.uid() and not suspended)
$$;
create function public.is_staff() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from profiles where id=auth.uid() and not suspended and role in ('support','admin','super_admin'))
$$;
create function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from profiles where id=auth.uid() and not suspended and role in ('admin','super_admin'))
$$;
create function public.is_super_admin() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from profiles where id=auth.uid() and not suspended and role='super_admin')
$$;

create table categories (slug text primary key, name text not null, position int not null);
insert into categories values ('pc-games','PC Games',0),('cloud-gaming','Cloud Gaming',1),('software','Software',2),('digital-subscriptions','Digital Subscriptions',3),('gift-cards','Gift Cards',4),('special-offers','Special Offers',5);

create table products (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check(length(title) between 1 and 160),
  category text not null references categories,
  platform text not null default '',
  description text not null default '',
  requirements text not null default '',
  delivery text not null default '',
  terms text not null default '',
  example boolean not null default false,
  authorized boolean not null default false,
  authorization_record text not null default '',
  published boolean not null default false,
  featured boolean not null default false,
  cloud boolean not null default false,
  badge text not null default '' check(badge in ('','Trending','Special','New')),
  popularity int not null default 0 check(popularity >= 0),
  position int not null default 0,
  steam_app_id int check(steam_app_id > 0),
  created_at timestamptz not null default now(),
  check(not authorized or (not example and length(trim(authorization_record)) > 0))
);
create index products_shop_idx on products (published,featured desc,position);
create index products_category_idx on products (category);
create table product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products on delete cascade,
  kind text not null check(kind in ('cover','banner','gallery')),
  url text not null,
  alt text not null,
  source_url text not null,
  permission text not null check(length(trim(permission)) > 0),
  approved boolean not null default false,
  position int not null default 0
);
create unique index product_single_art on product_images(product_id,kind) where kind <> 'gallery';
create index product_image_listing on product_images(product_id,position);
create table product_plans (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products on delete cascade,
  name text not null,
  price integer not null check(price between 100 and 100000000),
  list_price integer check(list_price >= price),
  duration_minutes int check(duration_minutes > 0),
  stock int not null default 0 check(stock >= 0),
  enabled boolean not null default true
);
create index plans_product on product_plans(product_id);
create view inventory with (security_invoker=true) as select id as plan_id,product_id,stock from product_plans;

create table coupons (
  code text primary key check(code ~ '^[A-Z0-9_-]{1,32}$'),
  kind text not null check(kind in ('fixed','percent')),
  amount integer not null check(amount > 0),
  minimum integer not null default 0 check(minimum >= 0),
  max_uses integer check(max_uses > 0),
  expires_at timestamptz,
  product_id uuid references products on delete cascade,
  category text references categories,
  enabled boolean not null default true,
  check(kind <> 'percent' or amount <= 100)
);
create table carts (id uuid primary key references profiles on delete cascade, updated_at timestamptz not null default now());
create table cart_items (cart_id uuid references carts on delete cascade, plan_id uuid references product_plans on delete cascade, quantity int not null check(quantity between 1 and 20), primary key(cart_id,plan_id));

create type order_status as enum ('pending_payment','payment_verification','payment_confirmed','processing','delivered','active','expired','cancelled','refunded');
create table orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('NM-' || upper(encode(extensions.gen_random_bytes(8),'hex'))),
  customer_id uuid not null references profiles,
  request_id uuid not null,
  status order_status not null default 'pending_payment',
  subtotal integer not null check(subtotal > 0),
  discount integer not null default 0 check(discount >= 0),
  total integer not null check(total > 0 and total = subtotal - discount),
  coupon text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '30 minutes',
  unique(customer_id,request_id)
);
create index orders_customers on orders (customer_id,created_at desc);
create index orders_status on orders(status,expires_at);
create table order_items (
  id uuid primary key default gen_random_uuid(),order_id uuid not null references orders on delete cascade,
  product_id uuid references products on delete set null,plan_id uuid references product_plans on delete set null,
  title text not null,plan text not null,price int not null check(price > 0),quantity int not null check(quantity > 0),
  duration_minutes int
);
create index order_items_order on order_items(order_id);
create table order_events (
  id bigint generated always as identity primary key,order_id uuid not null references orders on delete cascade,
  status order_status not null, note text not null default '', created_at timestamptz not null default now()
);
create index events_order on order_events(order_id,created_at);
create table payments (
  order_id uuid primary key references orders on delete cascade,
  provider text not null default 'razorpay',
  qr_id text unique, qr_url text, provider_payment_id text unique, utr text unique,
  refund_reference text unique, mode text not null default 'test' check (mode in ('test','live')),
  status text not null default 'created' check(status in ('created','submitted','verified','rejected','refunded')),
  created_at timestamptz not null default now()
);
create table service_deliveries (
  order_id uuid primary key references orders on delete cascade,
  instructions text not null, starts_at timestamptz not null default now(), expires_at timestamptz
);
create table coupon_redemptions (order_id uuid primary key references orders on delete cascade, coupon_code text not null references coupons on delete cascade, created_at timestamptz not null default now());
create index redemptions_coupon_idx on coupon_redemptions(coupon_code);

create table booking_slots (
  id uuid primary key default gen_random_uuid(),product_id uuid not null references products on delete cascade,
  host text not null, start_at timestamptz not null,end_at timestamptz not null,price int not null check(price >= 100),
  enabled boolean not null default false,check(end_at > start_at),
  exclude using gist (host with =, tstzrange(start_at,end_at,'[)') with &&)
);
create index booking_slots_start on booking_slots(product_id,start_at);
create table bookings (
  id uuid primary key default gen_random_uuid(),slot_id uuid not null references booking_slots,
  order_id uuid not null unique references orders on delete cascade,
  customer_id uuid not null references profiles,cancelled_at timestamptz,created_at timestamptz not null default now()
);
create unique index bookings_available on bookings(slot_id) where cancelled_at is null;

create table support_tickets (
  id uuid primary key default gen_random_uuid(),customer_id uuid not null default auth.uid() references profiles,
  order_id uuid references orders,subject text not null check(length(subject) between 1 and 150),
  category text not null check(category in ('Order','Payment','Technical','General')),
  priority text not null default 'normal' check(priority in ('normal','high','urgent')),
  status text not null default 'open' check(status in ('open','pending','resolved')),
  created_at timestamptz not null default now()
);
create index tickets_customer on support_tickets(customer_id,created_at desc);
create table support_messages (
  id uuid primary key default gen_random_uuid(),ticket_id uuid not null references support_tickets on delete cascade,
  author_id uuid not null default auth.uid() references profiles,
  body text not null check(length(body) between 1 and 5000),created_at timestamptz not null default now()
);
create index messages_ticket on support_messages(ticket_id,created_at);
create table ticket_reads (ticket_id uuid references support_tickets on delete cascade, reader_id uuid default auth.uid() references profiles on delete cascade, read_at timestamptz not null default now(),primary key(ticket_id,reader_id));
create table notifications (id uuid primary key default gen_random_uuid(), customer_id uuid not null references profiles on delete cascade, message text not null,read_at timestamptz,created_at timestamptz not null default now());
create index notifications_owner on notifications(customer_id,created_at desc);
create table reviews(
  id uuid primary key default gen_random_uuid(), product_id uuid not null references products on delete cascade,
  customer_id uuid not null default auth.uid() references profiles, rating int not null check(rating between 1 and 5),
  body text not null check(length(body) between 1 and 2000),published boolean not null default false,
  created_at timestamptz not null default now(),unique(product_id,customer_id)
);
create table wishlists (customer_id uuid default auth.uid() references profiles on delete cascade,product_id uuid references products on delete cascade,created_at timestamptz not null default now(),primary key(customer_id,product_id));
create table banners (id uuid primary key default gen_random_uuid(),title text not null,body text not null default '',product_id uuid references products on delete set null,href text not null default '/products',position int not null default 0,published boolean not null default false);
create table website_settings (id int primary key check(id=1),data jsonb not null default '{}',maintenance boolean not null default false);
insert into website_settings(id) values(1);
create table payment_settings (id int primary key check(id=1), enabled boolean not null default false,manual_utr boolean not null default false);
insert into payment_settings(id) values(1);
create table audit_logs (id bigint generated always as identity primary key,actor_id uuid,entity text not null,action text not null,entity_key text not null,created_at timestamptz not null default now());

create function order_event() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op = 'INSERT' or old.status is distinct from new.status then
    insert into order_events(order_id,status) values(new.id,new.status);
    if tg_op = 'UPDATE' then
      insert into notifications(customer_id,message) values(new.customer_id,new.order_number || ' · ' || replace(new.status::text,'_',' '));
    end if;
  end if;
  return new;
end;
$$;
create trigger orders_events after insert or update on orders for each row execute function order_event();

create function audit_entity() returns trigger language plpgsql security definer set search_path=public as $$
declare entry jsonb;
begin
  if tg_op='DELETE' then entry:=to_jsonb(old); else entry:=to_jsonb(new); end if;
  insert into audit_logs(actor_id,entity,action,entity_key)
    values(auth.uid(),tg_table_name,tg_op,coalesce(entry->>'id',entry->>'code',entry->>'order_id',''));
  return null;
end;
$$;

do $$
declare rel text;
begin
  foreach rel in array array['roles','profiles','categories','products','product_images','product_plans','coupons','carts','cart_items','orders','order_items','order_events','payments','service_deliveries','coupon_redemptions','booking_slots','bookings','support_tickets','support_messages','ticket_reads','notifications','reviews','wishlists','banners','website_settings','payment_settings','audit_logs'] loop
    execute format('alter table public.%I enable row level security',rel);
  end loop;
  foreach rel in array array['products','product_images','product_plans','coupons','orders','payments','service_deliveries','booking_slots','bookings','support_tickets','banners','website_settings','payment_settings','reviews'] loop
    execute format('create trigger audit_changes after insert or update or delete on public.%I for each row execute function audit_entity()',rel);
  end loop;
end;
$$;

create policy profiles_read on profiles for select to authenticated using(id=auth.uid() or is_admin());
create policy profiles_update on profiles for update to authenticated using(id=auth.uid() and can_shop()) with check(id=auth.uid() and can_shop());
revoke update on profiles from anon,authenticated;
grant update(name) on profiles to authenticated;
create policy roles_read on roles for select to authenticated using(true);
create policy categories_read on categories for select using(true);
create policy products_read on products for select using(published or is_admin());
create policy products_manage on products for all to authenticated using(is_admin()) with check(is_admin());
create policy images_read on product_images for select using((approved and exists(select 1 from products p where p.id=product_id and p.published)) or is_admin());
create policy images_manage on product_images for all to authenticated using(is_admin()) with check(is_admin());
create policy plans_read on product_plans for select using((enabled and exists(select 1 from products p where p.id=product_id and p.published and p.authorized)) or is_admin());
create policy plans_manage on product_plans for all to authenticated using(is_admin()) with check(is_admin());
create policy coupons_manage on coupons for all to authenticated using(is_admin()) with check(is_admin());
create policy cart_owner on carts for all to authenticated using(id=auth.uid() and can_shop()) with check(id=auth.uid() and can_shop());
create policy cart_item_owner on cart_items for all to authenticated using(cart_id=auth.uid() and can_shop()) with check(cart_id=auth.uid() and can_shop());
create policy orders_read on orders for select to authenticated using((customer_id=auth.uid() and can_shop()) or is_admin());
create policy items_read on order_items for select to authenticated using(exists(select 1 from orders o where o.id=order_id));
create policy events_read on order_events for select to authenticated using(exists(select 1 from orders o where o.id=order_id));
create policy payments_read on payments for select to authenticated using(exists(select 1 from orders o where o.id=order_id));
create policy deliveries_read on service_deliveries for select to authenticated using(exists(select 1 from orders o where o.id=order_id and (is_admin() or o.status in ('active','delivered'))));
create policy slots_read on booking_slots for select using((enabled and exists(select 1 from products p where p.id=product_id and p.published and p.authorized and p.cloud)) or is_admin());
create policy slots_manage on booking_slots for all to authenticated using(is_admin()) with check(is_admin());
create policy bookings_read on bookings for select to authenticated using((customer_id=auth.uid() and can_shop()) or is_admin());
create policy tickets_read on support_tickets for select to authenticated using((customer_id=auth.uid() and can_shop()) or is_staff());
create policy messages_read on support_messages for select to authenticated using(exists(select 1 from support_tickets t where t.id=ticket_id));
create policy messages_create on support_messages for insert to authenticated with check(author_id=auth.uid() and exists(select 1 from support_tickets t where t.id=ticket_id and status<>'resolved'));
create policy reads_owner on ticket_reads for all to authenticated using(reader_id=auth.uid() and can_shop()) with check(reader_id=auth.uid() and exists(select 1 from support_tickets t where t.id=ticket_id));
create policy notifications_read on notifications for select to authenticated using(customer_id=auth.uid() and can_shop());
create policy notifications_update on notifications for update to authenticated using(customer_id=auth.uid() and can_shop()) with check(customer_id=auth.uid() and can_shop());
revoke update on notifications from anon,authenticated;
grant update(read_at) on notifications to authenticated;
create policy reviews_read on reviews for select using((published and exists(select 1 from products p where p.id=product_id and p.published)) or is_admin() or (customer_id=auth.uid() and can_shop()));
create policy wishlist_owner on wishlists for all to authenticated using(customer_id=auth.uid() and can_shop()) with check(customer_id=auth.uid() and can_shop() and exists(select 1 from products p where p.id=product_id and p.published));
create policy banners_read on banners for select using(published or is_admin());
create policy banners_manage on banners for all to authenticated using(is_admin()) with check(is_admin());
create policy settings_read on website_settings for select using(true);
create policy settings_manage on website_settings for update to authenticated using(is_admin()) with check(is_admin());
create policy payment_settings_read on payment_settings for select to authenticated using(is_admin());
create policy payment_settings_manage on payment_settings for update to authenticated using(is_super_admin()) with check(is_super_admin());
create policy audit_read on audit_logs for select to authenticated using(is_admin());

revoke all on function register_profile(), order_event(), audit_entity() from public,anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('catalog','catalog',true,8388608,array['image/webp']) on conflict(id) do nothing;
alter publication supabase_realtime add table support_messages, notifications;

-- 202612110002_operations.sql
create function quote_order(lines jsonb, promo text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare item record; coupon_row coupons%rowtype; subtotal bigint:=0; eligible bigint:=0; rebate int:=0; resolved jsonb:='[]'; expected int;
begin
  if not can_shop() then raise exception 'Sign in to check out'; end if;
  if jsonb_typeof(lines) is distinct from 'array' then raise exception 'Invalid shopping bag'; end if;
  expected:=jsonb_array_length(lines);
  if expected<1 or expected>30 then raise exception 'Add between 1 and 30 plans'; end if;
  if (select count(distinct l.plan_id) from jsonb_to_recordset(lines) l(plan_id uuid,quantity int))<>expected then raise exception 'Invalid or duplicate plans'; end if;
  if (select maintenance from website_settings where id=1) then raise exception 'Checkout is paused for maintenance'; end if;
  if nullif(trim(promo),'') is not null then
    select * into coupon_row from coupons where code=upper(trim(promo)) and enabled and (expires_at is null or expires_at>now()) for update;
    if not found then raise exception 'Coupon unavailable'; end if;
    if coupon_row.max_uses is not null and (select count(*) from coupon_redemptions r join orders o on o.id=r.order_id where r.coupon_code=coupon_row.code and o.status not in ('cancelled','refunded'))>=coupon_row.max_uses then raise exception 'Coupon unavailable'; end if;
  end if;
  for item in
    select l.quantity, p.id as product_id,p.title,p.category,p.slug,a.id,a.name,a.price,a.stock,a.duration_minutes
    from jsonb_to_recordset(lines) l(plan_id uuid,quantity int)
    join product_plans a on a.id=l.plan_id and a.enabled
    join products p on p.id=a.product_id and p.published and p.authorized and not p.example and not p.cloud
    order by a.id for update of a
  loop
    if item.quantity is null or item.quantity<1 or item.quantity>20 or item.stock<item.quantity then raise exception 'A selected quantity is unavailable'; end if;
    subtotal:=subtotal+item.price::bigint*item.quantity;
    if (coupon_row.product_id is null or coupon_row.product_id=item.product_id) and (coupon_row.category is null or coupon_row.category=item.category) then
      eligible:=eligible+item.price::bigint*item.quantity;
    end if;
    resolved:=resolved || jsonb_build_array(jsonb_build_object('plan_id',item.id,'product_id',item.product_id,'title',item.title,'plan',item.name,'price',item.price,'quantity',item.quantity,'duration_minutes',item.duration_minutes,'slug',item.slug));
  end loop;
  if jsonb_array_length(resolved)<>expected or subtotal>100000000 then raise exception 'One or more selected plans are unavailable'; end if;
  if coupon_row.code is not null then
    if eligible=0 or subtotal<coupon_row.minimum then raise exception 'This bag does not qualify for the coupon'; end if;
    rebate:=least(subtotal-100,eligible,case when coupon_row.kind='fixed' then coupon_row.amount else floor(eligible*coupon_row.amount/100.0) end);
  end if;
  return jsonb_build_object('subtotal',subtotal,'discount',rebate,'total',subtotal-rebate,'coupon',coupon_row.code,'lines',resolved);
end;
$$;

create function create_order(lines jsonb,promo text,request_key uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare order_id_value uuid; quote jsonb;
begin
  if not can_shop() then raise exception 'Sign in to check out'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  select id into order_id_value from orders where customer_id=auth.uid() and request_id=request_key;
  if found then return order_id_value; end if;
  if not (select enabled from payment_settings where id=1) then raise exception 'Payments are unavailable'; end if;
  quote:=quote_order(lines,promo);
  insert into orders(customer_id,request_id,subtotal,discount,total,coupon)
  values(auth.uid(),request_key,(quote->>'subtotal')::int,(quote->>'discount')::int,(quote->>'total')::int,quote->>'coupon') returning id into order_id_value;
  insert into order_items(order_id,product_id,plan_id,title,plan,price,quantity,duration_minutes)
  select order_id_value,x.product_id,x.plan_id,x.title,x.plan,x.price,x.quantity,x.duration_minutes
    from jsonb_to_recordset(quote->'lines') x(product_id uuid,plan_id uuid,title text,plan text,price int,quantity int,duration_minutes int);
  update product_plans p set stock=p.stock-i.quantity from order_items i where i.order_id=order_id_value and i.plan_id=p.id;
  if quote->>'coupon' is not null then insert into coupon_redemptions values(order_id_value,quote->>'coupon',now()); end if;
  return order_id_value;
end;
$$;

create function list_slots(game text default null)
returns table(id uuid,slug text,title text,starts_at timestamptz,ends_at timestamptz,price int)
language sql stable security definer set search_path=public as $$
  select s.id,p.slug,p.title,s.start_at,s.end_at,s.price
  from booking_slots s join products p on p.id=s.product_id
  where s.enabled and p.published and p.authorized and p.cloud and not p.example
    and s.start_at>now()+interval '5 minutes'
    and s.start_at<now()+interval '31 days'
    and (game is null or p.slug=game)
    and not exists (select 1 from bookings b join orders o on o.id=b.order_id
      where b.slot_id=s.id and b.cancelled_at is null and (o.status not in ('pending_payment','cancelled') or o.expires_at>now()-interval '5 minutes'))
  order by s.start_at limit 250
$$;

create function release_order(order_key uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  update bookings set cancelled_at=now() where order_id=order_key and cancelled_at is null;
  update product_plans p set stock=p.stock+i.quantity from order_items i where i.order_id=order_key and i.plan_id=p.id;
end;
$$;

create function expire_orders() returns integer language plpgsql security definer set search_path=public as $$
declare entry record; affected int:=0;
begin
  for entry in select id from orders where status='pending_payment' and expires_at<now()-interval '5 minutes' order by id limit 100 for update skip locked loop
    update orders set status='cancelled' where id=entry.id;
    perform release_order(entry.id);
    affected:=affected+1;
  end loop;
  update orders o set status='expired' from service_deliveries d where o.id=d.order_id and o.status='active' and d.expires_at<=now();
  return affected;
end;
$$;

create function reserve_slot(slot_key uuid,request_key uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare slot booking_slots%rowtype; product products%rowtype; order_key uuid; old_order orders%rowtype;
begin
  if not can_shop() then raise exception 'Sign in to book'; end if;
  if (select maintenance from website_settings where id=1) or not (select enabled from payment_settings where id=1) then raise exception 'Bookings are paused'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  select id into order_key from orders where customer_id=auth.uid() and request_id=request_key;
  if found then return order_key; end if;
  select * into slot from booking_slots where id=slot_key and enabled and start_at>now()+interval '5 minutes' for update;
  if not found then raise exception 'Slot unavailable'; end if;
  select * into product from products where id=slot.product_id and published and authorized and cloud and not example;
  if not found then raise exception 'Slot unavailable'; end if;
  select o.* into old_order from bookings b join orders o on o.id=b.order_id where b.slot_id=slot_key and b.cancelled_at is null for update of o;
  if found then
    if old_order.status='pending_payment' and old_order.expires_at<now()-interval '5 minutes' then
      update orders set status='cancelled' where id=old_order.id;
      perform release_order(old_order.id);
    else raise exception 'Slot already reserved'; end if;
  end if;
  insert into orders(customer_id,request_id,subtotal,total,expires_at) values(auth.uid(),request_key,slot.price,slot.price,least(slot.start_at-interval '2 minutes',now()+interval '30 minutes')) returning id into order_key;
  insert into bookings(slot_id,order_id,customer_id) values(slot_key,order_key,auth.uid());
  insert into order_items(order_id,product_id,title,plan,price,quantity,duration_minutes)
  values(order_key,product.id,product.title,'Cloud gaming session',slot.price,1,extract(epoch from slot.end_at-slot.start_at)::int/60);
  return order_key;
end;
$$;

alter table payments add column claim_until timestamptz;
create function claim_payment(order_key uuid,payment_mode text) returns jsonb language plpgsql security definer set search_path=public as $$
declare ord orders%rowtype; pay payments%rowtype;
begin
  if not can_shop() or not (select enabled from payment_settings where id=1) then raise exception 'Payments are unavailable'; end if;
  select * into ord from orders where id=order_key and customer_id=auth.uid() for update;
  if not found or ord.status<>'pending_payment' or ord.expires_at<now()+interval '2 minutes' then raise exception 'This order cannot accept a payment'; end if;
  select * into pay from payments where order_id=ord.id for update;
  if pay.qr_id is not null then return jsonb_build_object('qr_url',pay.qr_url); end if;
  if pay.claim_until>now() then raise exception 'Payment QR is being prepared. Try again shortly.'; end if;
  insert into payments(order_id,mode,claim_until) values(ord.id,payment_mode,now()+interval '60 seconds')
    on conflict on constraint payments_pkey do update set claim_until=excluded.claim_until,mode=excluded.mode;
  return jsonb_build_object('amount',ord.total,'expires_at',ord.expires_at,'order_number',ord.order_number);
end;
$$;

create function confirm_payment(order_key uuid,qr text,transaction_id text,paise int,currency text,payment_mode text)
returns void language plpgsql security definer set search_path=public as $$
declare ord orders%rowtype; pay payments%rowtype;
begin
  select * into ord from orders where id=order_key for update;
  if not found or ord.total<>paise or currency<>'INR' then raise exception 'Payment amount or order mismatch'; end if;
  select * into pay from payments where order_id=ord.id for update;
  if not found or pay.mode<>payment_mode or qr is distinct from pay.qr_id or qr is null then raise exception 'Payment QR mismatch'; end if;
  if pay.provider_payment_id=transaction_id and pay.status in ('verified','refunded') then return; end if;
  if ord.status not in ('pending_payment','payment_verification') then raise exception 'Payment requires reconciliation'; end if;
  update payments set provider_payment_id=transaction_id,status='verified' where order_id=ord.id;
  update orders set status='payment_confirmed',paid_at=now() where id=ord.id;
end;
$$;

create function payment_form(order_key uuid,reference text) returns void language plpgsql security definer set search_path=public as $$
declare ord orders%rowtype; normalized text:=upper(trim(reference));
begin
  if not can_shop() or not (select manual_utr from payment_settings where id=1) then raise exception 'Manual verification is unavailable'; end if;
  if normalized !~ '^[A-Z0-9]{8,32}$' then raise exception 'Enter a valid transaction reference'; end if;
  select * into ord from orders where id=order_key and customer_id=auth.uid() and status='pending_payment' and expires_at>now() for update;
  if not found or not exists(select 1 from payments where order_id=order_key and qr_id is not null) then raise exception 'This order cannot accept a transaction reference'; end if;
  update payments set utr=normalized,status='submitted' where order_id=order_key;
  update orders set status='payment_verification' where id=order_key;
end;
$$;

create function update_order(order_key uuid,next_status order_status,instructions text default null,reference text default null)
returns void language plpgsql security definer set search_path=public as $$
declare ord orders%rowtype; duration int; session_start timestamptz; session_end timestamptz;
begin
  select * into ord from orders where id=order_key for update;
  if not found then raise exception 'Order unavailable'; end if;
  if not is_admin() then
    if not (can_shop() and ord.customer_id=auth.uid() and next_status='cancelled' and ord.status='pending_payment' and not exists(select 1 from payments where order_id=ord.id)) then raise exception 'You cannot update this order'; end if;
  end if;
  if ord.status=next_status then return; end if;
  if next_status='payment_confirmed' and ord.status='payment_verification' then
    if reference is null or reference !~ '^pay_[A-Za-z0-9]+$' then raise exception 'Enter the verified merchant payment ID'; end if;
    update payments set provider_payment_id=reference,status='verified' where order_id=ord.id and status='submitted';
    if not found then raise exception 'Payment submission unavailable'; end if;
    update orders set paid_at=now() where id=ord.id;
  elsif next_status='pending_payment' and ord.status='payment_verification' then
    update payments set status='rejected' where order_id=ord.id;
  elsif next_status='processing' and ord.status='payment_confirmed' then
    null;
  elsif next_status in ('delivered','active') and ord.status in ('payment_confirmed','processing') then
    if nullif(trim(instructions),'') is null or length(instructions)>4000 then raise exception 'Enter approved delivery instructions'; end if;
    select max(duration_minutes) into duration from order_items where order_id=ord.id;
    select s.start_at,s.end_at into session_start,session_end from bookings b join booking_slots s on s.id=b.slot_id where b.order_id=ord.id;
    insert into service_deliveries(order_id,instructions,starts_at,expires_at) values(ord.id,instructions,coalesce(session_start,now()),coalesce(session_end,now()+make_interval(mins=>duration)));
  elsif next_status='expired' and ord.status='active' then
    null;
  elsif next_status='cancelled' and ord.status in ('pending_payment','payment_verification') then
    perform release_order(ord.id);
  elsif next_status='refunded' and ord.paid_at is not null and ord.status not in ('cancelled','refunded') then
    if reference is null or reference !~ '^rfnd_[A-Za-z0-9]+$' then raise exception 'Enter the merchant refund reference'; end if;
    update payments set refund_reference=reference,status='refunded' where order_id=ord.id;
    update bookings set cancelled_at=now() where order_id=ord.id and cancelled_at is null;
  else raise exception 'Invalid order status transition';
  end if;
  update orders set status=next_status where id=ord.id;
end;
$$;

create function new_ticket(ticket_subject text,ticket_category text,order_key uuid,first_message text)
returns uuid language plpgsql security definer set search_path=public as $$
declare ticket_key uuid;
begin
  if not can_shop() then raise exception 'Sign in to create tickets'; end if;
  if order_key is not null and not exists(select 1 from orders where id=order_key and customer_id=auth.uid()) then raise exception 'Select one of your orders'; end if;
  if (select count(*) from support_tickets where customer_id=auth.uid() and created_at>now()-interval '10 minutes')>=5 then raise exception 'Please wait before opening another ticket'; end if;
  insert into support_tickets(customer_id,subject,category,order_id) values(auth.uid(),trim(ticket_subject),ticket_category,order_key) returning id into ticket_key;
  insert into support_messages(ticket_id,author_id,body) values(ticket_key,auth.uid(),trim(first_message));
  return ticket_key;
end;
$$;

create function manage_ticket(ticket_key uuid,next_status text,next_priority text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_staff() then raise exception 'Staff access required'; end if;
  update support_tickets set status=next_status,priority=next_priority where id=ticket_key;
end;
$$;

create function review_product(product_key uuid,stars int,comment text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not can_shop() or not exists(select 1 from order_items i join orders o on o.id=i.order_id where i.product_id=product_key and o.customer_id=auth.uid() and o.status in ('active','delivered','expired')) then raise exception 'A delivered purchase is required'; end if;
  insert into reviews(product_id,customer_id,rating,body) values(product_key,auth.uid(),stars,trim(comment))
    on conflict(product_id,customer_id) do update set rating=excluded.rating,body=excluded.body,published=false;
end;
$$;
create policy review_manage on reviews for update to authenticated using(is_admin()) with check(is_admin());
revoke update on reviews from anon,authenticated;
grant update(published) on reviews to authenticated;

create function manage_customer(customer uuid,new_role text,suspend boolean)
returns void language plpgsql security definer set search_path=public as $$
declare target profiles%rowtype;
begin
  if not is_super_admin() or customer=auth.uid() then raise exception 'Super administrator access required'; end if;
  perform pg_advisory_xact_lock(24);
  select * into target from profiles where id=customer for update;
  if not found then raise exception 'Customer unavailable'; end if;
  if target.role='super_admin' and (new_role<>'super_admin' or suspend) and (select count(*) from profiles where role='super_admin' and not suspended)<=1 then raise exception 'Keep at least one active super administrator'; end if;
  update profiles set role=new_role,suspended=suspend where id=customer;
  insert into audit_logs(actor_id,entity,action,entity_key) values(auth.uid(),'profiles','UPDATE',customer::text);
end;
$$;

create function toggle_wishlist(product_key uuid) returns boolean language plpgsql security invoker set search_path=public as $$
begin
  if not can_shop() then raise exception 'Sign in to save products'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || product_key::text,0));
  delete from wishlists where customer_id=auth.uid() and product_id=product_key;
  if found then return false; end if;
  insert into wishlists(customer_id,product_id) values(auth.uid(),product_key);
  return true;
end;
$$;

create table rate_limits (key text primary key, hits int not null, reset_at timestamptz not null);
alter table rate_limits enable row level security;
create function take_rate_limit(bucket text,max_hits int,within_seconds int)
returns boolean language plpgsql security definer set search_path=public as $$
declare count_now int;
begin
  insert into rate_limits(key,hits,reset_at) values(bucket,1,now()+make_interval(secs=>within_seconds))
    on conflict(key) do update set hits=case when rate_limits.reset_at<=now() then 1 else rate_limits.hits+1 end,
    reset_at=case when rate_limits.reset_at<=now() then now()+make_interval(secs=>within_seconds) else rate_limits.reset_at end
    returning hits into count_now;
  return count_now<=max_hits;
end;
$$;

revoke all on function release_order(uuid), expire_orders(), confirm_payment(uuid,text,text,int,text,text),take_rate_limit(text,int,int) from public,anon,authenticated;
grant execute on function expire_orders(),confirm_payment(uuid,text,text,int,text,text),take_rate_limit(text,int,int) to service_role;
revoke all on function quote_order(jsonb,text),create_order(jsonb,text,uuid),reserve_slot(uuid,uuid),claim_payment(uuid,text),payment_form(uuid,text),update_order(uuid,order_status,text,text),new_ticket(text,text,uuid,text),manage_ticket(uuid,text,text),review_product(uuid,int,text),manage_customer(uuid,text,boolean),toggle_wishlist(uuid) from public,anon;
grant execute on function quote_order(jsonb,text),create_order(jsonb,text,uuid),reserve_slot(uuid,uuid),claim_payment(uuid,text),payment_form(uuid,text),update_order(uuid,order_status,text,text),new_ticket(text,text,uuid,text),manage_ticket(uuid,text,text),review_product(uuid,int,text),manage_customer(uuid,text,boolean),toggle_wishlist(uuid) to authenticated;

-- 202612110003_artwork.sql
create function publish_artwork(entry jsonb) returns void language plpgsql security invoker set search_path=public as $$
declare product_key uuid:=(entry->>'product_id')::uuid; image_kind text:=entry->>'kind';
begin
  if not is_admin() then raise exception 'Administrator access required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(product_key::text || image_kind,0));
  if image_kind<>'gallery' then
    delete from product_images where product_id=product_key and kind=image_kind;
  end if;
  insert into product_images(product_id,kind,url,alt,source_url,permission,approved,position)
  values(product_key,image_kind,entry->>'url',entry->>'alt',entry->>'source_url',entry->>'permission',(entry->>'approved')::boolean,(entry->>'position')::int);
end;
$$;
revoke all on function publish_artwork(jsonb) from public,anon;
grant execute on function publish_artwork(jsonb) to authenticated;

-- 202612110004_metrics.sql
create function admin_metrics() returns jsonb
language plpgsql stable security invoker set search_path=public as $$
declare output jsonb; today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
  if not is_admin() then raise exception 'Administrator access required'; end if;
  select jsonb_build_object(
    'total_revenue',coalesce(sum(total) filter(where paid_at is not null and status<>'refunded'),0),
    'today_revenue',coalesce(sum(total) filter(where (paid_at at time zone 'Asia/Kolkata')::date=today and status<>'refunded'),0),
    'month_revenue',coalesce(sum(total) filter(where (paid_at at time zone 'Asia/Kolkata')::date>=date_trunc('month',today)::date and status<>'refunded'),0),
    'orders',count(*),
    'pending',count(*) filter(where status in ('pending_payment','payment_verification','processing')),
    'completed',count(*) filter(where status in ('delivered','active','expired')),
    'customers',(select count(*) from profiles where role='customer'),
    'active',count(*) filter(where status='active'),
    'available',(select count(*) from products p where p.published and p.authorized and not p.example and (exists(select 1 from product_plans x where x.product_id=p.id and x.stock>0 and x.enabled) or exists(select 1 from list_slots(p.slug)))),
    'pending_payments',count(*) filter(where status in ('pending_payment','payment_verification')),
    'tickets',(select count(*) from support_tickets where status='open'),
    'chart',(select jsonb_agg(jsonb_build_object('day',days.chart_date::date,'revenue',coalesce(chart.revenue,0)) order by days.chart_date)
     from generate_series(today-6,today,'1 day') days(chart_date)
     left join (select (paid_at at time zone 'Asia/Kolkata')::date as chart_date,sum(total) revenue from orders where paid_at is not null and status<>'refunded' group by 1) chart on chart.chart_date=days.chart_date::date)
  ) into output from orders;
  return output;
end;
$$;
revoke all on function admin_metrics() from public,anon;
grant execute on function admin_metrics() to authenticated;

-- 202612110005_merchant_workflow.sql
-- Administrative order updates cannot bypass provider verification.
alter function update_order(uuid,order_status,text,text) rename to update_order_internal;
revoke all on function update_order_internal(uuid,order_status,text,text) from public,anon,authenticated;

create function update_order(order_key uuid,next_status order_status,instructions text default null,reference text default null)
returns void language plpgsql security definer set search_path=public as $$
begin
  if next_status in ('payment_confirmed','refunded') then raise exception 'Merchant verification is required'; end if;
  perform update_order_internal(order_key,next_status,instructions,reference);
end;
$$;
revoke all on function update_order(uuid,order_status,text,text) from public,anon;
grant execute on function update_order(uuid,order_status,text,text) to authenticated;

create function record_merchant_update(actor uuid,order_key uuid,next_status order_status,merchant_reference text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if next_status not in ('payment_confirmed','refunded') or not exists(select 1 from profiles where id=actor and not suspended and role in ('admin','super_admin')) then
    raise exception 'Administrator verification required';
  end if;
  -- Preserve the verified administrator identity in the normal order audit trigger.
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor)::text,true);
  perform update_order_internal(order_key,next_status,null,merchant_reference);
end;
$$;
revoke all on function record_merchant_update(uuid,uuid,order_status,text) from public,anon,authenticated;
grant execute on function record_merchant_update(uuid,uuid,order_status,text) to service_role;

-- 202612110006_support_and_drafts.sql
create function contact_order_customer(order_key uuid,ticket_subject text,first_message text)
returns uuid language plpgsql security definer set search_path=public as $$
declare owner_id uuid; ticket_key uuid;
begin
  if not is_admin() then raise exception 'Administrator access required'; end if;
  select customer_id into owner_id from orders where id=order_key;
  if not found then raise exception 'Order unavailable'; end if;
  insert into support_tickets(customer_id,subject,category,order_id)
    values(owner_id,trim(ticket_subject),'Order',order_key) returning id into ticket_key;
  insert into support_messages(ticket_id,author_id,body) values(ticket_key,auth.uid(),trim(first_message));
  insert into notifications(customer_id,message) values(owner_id,'New support message about your order');
  return ticket_key;
end;
$$;
revoke all on function contact_order_customer(uuid,text,text) from public,anon;
grant execute on function contact_order_customer(uuid,text,text) to authenticated;

create function delete_unused_draft(product_key uuid) returns text[]
language plpgsql security invoker set search_path=public as $$
declare item products%rowtype; urls text[];
begin
  if not is_admin() then raise exception 'Administrator access required'; end if;
  select * into item from products where id=product_key for update;
  if not found or item.published or item.authorized or exists(select 1 from order_items where product_id=product_key)
       or exists(select 1 from booking_slots where product_id=product_key) then
    raise exception 'Only unused drafts can be deleted. Archive other listings.';
  end if;
  select coalesce(array_agg(url),'{}') into urls from product_images where product_id=product_key;
  delete from products where id=product_key;
  return urls;
end;
$$;
revoke all on function delete_unused_draft(uuid) from public,anon;
grant execute on function delete_unused_draft(uuid) to authenticated;

-- 202612110007_data_api_grants.sql
-- Current projects may have automatic Data API grants disabled.
grant usage on schema public to anon, authenticated, service_role;

grant select on categories,products,product_images,product_plans,reviews,banners,website_settings
  to anon,authenticated;
grant select on roles,profiles,inventory,carts,cart_items,orders,order_items,order_events,payments,
  service_deliveries,booking_slots,bookings,support_tickets,support_messages,ticket_reads,
  notifications,wishlists,coupons,payment_settings,audit_logs to authenticated;
grant select on booking_slots to anon;

grant insert,update,delete on products,product_images,product_plans,carts,cart_items,
  booking_slots,wishlists,coupons,banners,ticket_reads to authenticated;
grant insert on support_messages to authenticated;
grant update on website_settings,payment_settings to authenticated;
grant update(name) on profiles to authenticated;
grant update(read_at) on notifications to authenticated;
grant update(published) on reviews to authenticated;
grant select on payment_settings,payments to service_role;
grant update(qr_id,qr_url,claim_until) on payments to service_role;

grant execute on function is_admin(), list_slots(text) to anon,authenticated;
grant execute on function can_shop(),is_staff(),is_super_admin() to authenticated;

-- 202612110008_backfill_profiles.sql
-- Preserve access for existing Supabase Auth users on first installation.
insert into public.profiles(id)
select id from auth.users
on conflict (id) do nothing;

-- 202612110009_profiles_and_storefront.sql
alter table public.profiles
  add column username text unique check (username is null or username ~ '^[a-z0-9][a-z0-9_]{2,23}$'),
  add column avatar_path text check (
    avatar_path is null or avatar_path ~ ('^' || id::text || '/[a-f0-9-]{36}\.webp$')
  );
grant update(username,avatar_path) on public.profiles to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('avatars','avatars',false,4194304,array['image/webp'])
on conflict(id) do nothing;

create function public.set_customer_suspension(customer uuid,suspend boolean)
returns void language plpgsql security definer set search_path=public as $$
declare staff_target public.profiles%rowtype;
begin
  if not is_admin() or customer=auth.uid() then raise exception 'Administrator access required'; end if;
  select * into staff_target from profiles where id=customer for update;
  if not found then raise exception 'Customer unavailable'; end if;
  if staff_target.role <> 'customer' then raise exception 'Only customer accounts can be changed here'; end if;
  if staff_target.suspended is distinct from suspend then
    update profiles set suspended=suspend where id=customer;
    insert into audit_logs(actor_id,entity,action,entity_key)
      values(auth.uid(),'profiles',case when suspend then 'SUSPEND' else 'RESTORE' end,customer::text);
  end if;
end;
$$;
revoke all on function public.set_customer_suspension(uuid,boolean) from public,anon;
grant execute on function public.set_customer_suspension(uuid,boolean) to authenticated;

update public.website_settings
set data=jsonb_set(data,'{discord_url}',to_jsonb('https://discord.gg/Ax6YKSK6XH'::text))
where id=1;

update public.products
set published=false, featured=false
where example and slug in (
  'grand-theft-auto-v','red-dead-redemption-2','cyberpunk-2077','ghost-of-tsushima',
  'forza-horizon-5','hogwarts-legacy','minecraft','god-of-war-ragnarok','the-last-of-us-part-i',
  'marvels-spider-man-2','ea-sports-fc-26','assassins-creed-shadows','black-myth-wukong','elden-ring',
  '0-ad','supertuxkart','battle-for-wesnoth'
);
update public.banners
set published=false
where product_id in (
  select id from public.products where example and slug in ('0-ad','supertuxkart','battle-for-wesnoth')
);

insert into public.products(slug,title,category,platform,description,example,published,featured,position,steam_app_id)
values
  ('grand-theft-auto-vi','Grand Theft Auto VI','pc-games','PlayStation 5 / Xbox Series X|S','This title is included as a catalog example.',true,true,true,0,null),
  ('forza-horizon-6','Forza Horizon 6','pc-games','PC','This title is included as a catalog example.',true,true,true,1,2483190),
  ('resident-evil-requiem','Resident Evil Requiem','pc-games','PC','This title is included as a catalog example.',true,true,true,2,3764200),
  ('ea-sports-fc-27','EA SPORTS FC 27','pc-games','PC','This title is included as a catalog example.',true,true,true,3,4080220),
  ('007-first-light','007 First Light','pc-games','PC','This title is included as a catalog example.',true,true,false,4,3768760),
  ('pragmata','PRAGMATA','pc-games','PC','This title is included as a catalog example.',true,true,false,5,3357650),
  ('nioh-3','Nioh 3','pc-games','PC','This title is included as a catalog example.',true,true,false,6,3681010)
on conflict(slug) do nothing;

-- 202612110010_cloud_slot_editing.sql
revoke update on public.booking_slots from authenticated;
grant update(enabled) on public.booking_slots to authenticated;

create function public.edit_cloud_slot(slot_key uuid, game uuid, host_seat text, starts_at timestamptz, ends_at timestamptz, amount int, published boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'Administrator access required'; end if;
  perform 1 from booking_slots where id=slot_key for update;
  if not found then raise exception 'Cloud slot unavailable'; end if;
  if exists(select 1 from bookings where slot_id=slot_key and cancelled_at is null) then
    raise exception 'A booked slot cannot be edited';
  end if;
  if starts_at<=now() or ends_at<=starts_at then raise exception 'Set future availability with an end after the start'; end if;
  if not exists(select 1 from products where id=game and cloud and authorized and not example) then
    raise exception 'Choose an authorized cloud gaming listing';
  end if;
  update booking_slots set product_id=game,host=host_seat,start_at=starts_at,end_at=ends_at,price=amount,enabled=published where id=slot_key;
end;
$$;
revoke all on function public.edit_cloud_slot(uuid,uuid,text,timestamptz,timestamptz,int,boolean) from public,anon;
grant execute on function public.edit_cloud_slot(uuid,uuid,text,timestamptz,timestamptz,int,boolean) to authenticated;

commit;
