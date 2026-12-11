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
