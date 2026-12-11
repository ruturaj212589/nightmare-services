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
