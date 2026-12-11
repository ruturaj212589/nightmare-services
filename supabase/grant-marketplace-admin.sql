-- Run as the Supabase project owner after confirming the requested account.
begin;
-- Replace the example email below with your verified Supabase account.
select set_config('nightmare.target_admin_email','verified-account@example.com',true);
do $$
declare account_id uuid;
begin
  select id into strict account_id from auth.users
    where lower(email)=current_setting('nightmare.target_admin_email') and email_confirmed_at is not null;
  if not exists(select 1 from public.profiles where id=account_id and not suspended) then
    raise exception 'The account needs an active marketplace profile.';
  end if;
  update public.profiles set role='admin' where id=account_id and role in ('customer','support');
  if found then
    insert into public.audit_logs(actor_id,entity,action,entity_key)
      values(auth.uid(),'profiles','GRANT_ADMIN',account_id::text);
  end if;
end;
$$;
select u.email,p.role,p.suspended
from auth.users u join public.profiles p on p.id=u.id
where lower(u.email)=current_setting('nightmare.target_admin_email');
commit;

