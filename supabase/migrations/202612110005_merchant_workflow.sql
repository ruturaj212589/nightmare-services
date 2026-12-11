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
