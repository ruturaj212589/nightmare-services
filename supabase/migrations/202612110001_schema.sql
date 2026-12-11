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
