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
