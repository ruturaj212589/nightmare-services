-- Private, single-use delivery inventory. Only the server service role can read it.
alter table public.products add column if not exists auto_delivery boolean not null default false;

create table if not exists public.product_access_inventory (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  ciphertext text not null,
  reserved_order_item uuid references public.order_items(id) on delete set null,
  assigned_order_item uuid references public.order_items(id) on delete set null,
  assigned_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists access_inventory_available on public.product_access_inventory(product_id,created_at) where reserved_order_item is null and assigned_order_item is null and assigned_at is null;
create index if not exists access_inventory_reserved on public.product_access_inventory(reserved_order_item) where reserved_order_item is not null;
create index if not exists access_inventory_assigned on public.product_access_inventory(assigned_order_item) where assigned_order_item is not null;
alter table public.product_access_inventory enable row level security;
revoke all on public.product_access_inventory from anon, authenticated;
grant select,insert,update,delete on public.product_access_inventory to service_role;
grant select on public.orders,public.order_items,public.products to service_role;

create or replace function public.reserve_product_access() returns trigger language plpgsql security definer set search_path=public as $$
declare unit_no int; access_id uuid;
begin
  if not exists(select 1 from products where id=new.product_id and auto_delivery) then return new; end if;
  for unit_no in 1..new.quantity loop
    select id into access_id from product_access_inventory
      where product_id=new.product_id and reserved_order_item is null and assigned_order_item is null and assigned_at is null
      order by created_at,id limit 1 for update skip locked;
    if access_id is null then raise exception 'Access inventory unavailable for product %',new.product_id; end if;
    update product_access_inventory set reserved_order_item=new.id where id=access_id;
  end loop;
  return new;
end;
$$;
create trigger reserve_product_access_after_insert after insert on public.order_items for each row execute function public.reserve_product_access();

create or replace function public.release_product_access() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status in ('cancelled','refunded','expired') and old.status is distinct from new.status then
    update product_access_inventory set reserved_order_item=null where reserved_order_item in (select id from order_items where order_id=new.id) and assigned_order_item is null;
  end if;
  return new;
end;
$$;
create trigger release_product_access_after_order after update of status on public.orders for each row execute function public.release_product_access();

create or replace function public.fulfill_paid_order(order_key uuid)
returns void language plpgsql security definer set search_path=public as $$
declare item record; unit_no int; access_id uuid; needs_delivery boolean:=false; all_automatic boolean:=true;
begin
  perform 1 from orders where id=order_key and status in ('payment_confirmed','processing','delivered') for update;
  if not found or not exists(select 1 from payments where order_id=order_key and status='verified' and provider_payment_id is not null) then
    raise exception 'A verified merchant payment is required';
  end if;
  for item in select i.id,i.product_id,i.quantity,p.auto_delivery from order_items i join products p on p.id=i.product_id where i.order_id=order_key order by i.id loop
    if not item.auto_delivery then all_automatic:=false; continue; end if;
    needs_delivery:=true;
    for unit_no in 1..item.quantity loop
      if (select count(*) from product_access_inventory where assigned_order_item=item.id) >= unit_no then continue; end if;
      select id into access_id from product_access_inventory where reserved_order_item=item.id and assigned_order_item is null order by created_at,id limit 1 for update;
      if access_id is null then raise exception 'Delivery inventory exhausted for product %',item.product_id; end if;
      update product_access_inventory set assigned_order_item=item.id,assigned_at=now() where id=access_id;
    end loop;
  end loop;
  if needs_delivery and all_automatic then
    update orders set status='delivered' where id=order_key and status='payment_confirmed';
  elsif needs_delivery then
    update orders set status='processing' where id=order_key and status='payment_confirmed';
  end if;
end;
$$;
revoke all on function public.fulfill_paid_order(uuid) from public,anon,authenticated;
grant execute on function public.fulfill_paid_order(uuid) to service_role;
