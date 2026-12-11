-- Upgrade an installed Nightmare Services database. Run once. CLI migration push is an alternative.
begin;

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
