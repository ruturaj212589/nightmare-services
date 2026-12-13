create table public.launcher_licenses (
  customer_id uuid primary key references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('1d','2d','3d','5d','10d','1m','permanent','custom')),
  activated_at timestamptz not null,
  expires_at timestamptz check (expires_at > activated_at),
  revoked_at timestamptz,
  public_reason text check (length(public_reason) between 1 and 500),
  check ((kind = 'permanent') = (expires_at is null))
);
alter table public.launcher_licenses enable row level security;
revoke all on public.launcher_licenses from public,anon,authenticated;
grant select on public.launcher_licenses to authenticated;
create policy launcher_admin_read on public.launcher_licenses for select to authenticated using (public.is_admin());

create table public.launcher_restrictions (
  customer_id uuid primary key references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('suspended','banned')),
  ends_at timestamptz,
  public_reason text not null check (length(public_reason) between 1 and 500)
);
alter table public.launcher_restrictions enable row level security;
revoke all on public.launcher_restrictions from public,anon,authenticated;
grant select on public.launcher_restrictions to authenticated;
create policy launcher_admin_read on public.launcher_restrictions for select to authenticated using (public.is_admin());

create function public.manage_launcher_access(
  actor uuid, customer uuid, action text, license_kind text, until_time timestamptz, reason text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  now_at timestamptz := statement_timestamp();
  end_at timestamptz;
begin
  if customer = actor or not exists(
    select 1 from public.profiles where id=actor and role in ('admin','super_admin') and not suspended
  ) then raise exception 'Administrator access required'; end if;
  perform 1 from public.profiles where id=customer for update;
  if not found then raise exception 'Account does not exist'; end if;
  if action = 'grant' then
    if license_kind is null or license_kind not in ('1d','2d','3d','5d','10d','1m','permanent','custom') then
      raise exception 'Choose a supported launcher license duration';
    end if;
    end_at := case license_kind
      when 'custom' then until_time when 'permanent' then null
      when '1m' then now_at + interval '1 month'
      else now_at + make_interval(secs => (rtrim(license_kind,'d')::int * 86400)::double precision)
    end;
    if license_kind <> 'permanent' and (end_at is null or end_at <= now_at) then
      raise exception 'Set an expiration in the future';
    end if;
    insert into public.launcher_licenses(customer_id,kind,activated_at,expires_at)
      values(customer,license_kind,now_at,end_at)
    on conflict(customer_id) do update set kind=excluded.kind,activated_at=excluded.activated_at,
        expires_at=excluded.expires_at,revoked_at=null,public_reason=null;
  elsif action = 'revoke' then
    update public.launcher_licenses set revoked_at=now_at,public_reason=coalesce(nullif(trim(reason),''),'Your launcher license has been revoked.') where customer_id=customer;
    if not found then raise exception 'There is no launcher license to revoke'; end if;
  elsif action in ('suspended','banned') then
    if until_time is not null and until_time<=now_at then raise exception 'Set a restriction end in the future'; end if;
    insert into public.launcher_restrictions(customer_id,kind,ends_at,public_reason)
      values(customer,action,until_time,coalesce(nullif(trim(reason),''),case action when 'banned' then 'Your launcher account is banned.' else 'Your launcher account is suspended.' end))
    on conflict(customer_id) do update set kind=excluded.kind,ends_at=excluded.ends_at,public_reason=excluded.public_reason;
  elsif action = 'restore' then
    delete from public.launcher_restrictions where customer_id=customer;
  else
    raise exception 'Invalid launcher access action';
  end if;
  insert into public.audit_logs(actor_id,entity,action,entity_key)
    values(actor,'launcher_access',action,customer::text);
end;
$$;
revoke all on function public.manage_launcher_access(uuid,uuid,text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.manage_launcher_access(uuid,uuid,text,text,timestamptz,text) to service_role;

create function public.launcher_access()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  session_claim text := auth.jwt()->>'session_id';
  now_at timestamptz := statement_timestamp();
  profile public.profiles%rowtype;
  license public.launcher_licenses%rowtype;
  restriction public.launcher_restrictions%rowtype;
  result jsonb;
  decision text;
  reason text;
begin
  result := jsonb_build_object('allowed',false,'serverTime',now_at);
  if caller is null or session_claim is null or session_claim !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return result || jsonb_build_object('code','session_revoked','reason','Sign in again to continue.');
  end if;
  if not exists(select 1 from auth.sessions s where s.id=session_claim::uuid and s.user_id=caller and (s.not_after is null or s.not_after > now_at)) then
    return result || jsonb_build_object('code','session_revoked','reason','Your session is no longer active. Sign in again.');
  end if;
  select * into profile from public.profiles where id=caller;
  select * into restriction from public.launcher_restrictions where customer_id=caller
    and (ends_at is null or ends_at > now_at);
  select * into license from public.launcher_licenses where customer_id=caller;
  if restriction.customer_id is not null then
    decision := restriction.kind; reason := restriction.public_reason;
    result := result || jsonb_build_object('restrictionEndsAt',restriction.ends_at);
  elsif exists(select 1 from auth.users where id=caller and banned_until > now_at) then
    decision := 'banned'; reason := 'Your account is banned.';
  elsif profile.id is null or profile.suspended then
    decision := 'suspended'; reason := 'Your account is suspended.';
  elsif coalesce((select maintenance from public.website_settings where id=1),true) then
    decision := 'maintenance'; reason := 'Nightmare Services is temporarily unavailable for maintenance.';
  elsif license.customer_id is null then
    decision := 'no_active_license'; reason := 'No Active License. An active subscription is required to open Nightmare Launcher.';
  elsif license.revoked_at is not null then
    decision := 'license_revoked'; reason := coalesce(license.public_reason,'Your launcher license has been revoked.');
  elsif license.expires_at <= now_at then
    decision := 'license_expired'; reason := 'Your launcher license has expired.';
  else
    decision := 'active'; reason := 'Launcher access verified.';
  end if;
  return result || jsonb_build_object('allowed',decision='active','code',decision,'reason',reason,
    'accountName',profile.name,'license',case when license.customer_id is not null then
      jsonb_build_object('type',license.kind,'activatedAt',license.activated_at,'expiresAt',license.expires_at,
        'remainingSeconds',case when license.expires_at is not null then greatest(0,floor(extract(epoch from (license.expires_at-now_at)))) end)
    else null end);
end;
$$;
revoke all on function public.launcher_access() from public,anon,authenticated;
grant execute on function public.launcher_access() to authenticated;
