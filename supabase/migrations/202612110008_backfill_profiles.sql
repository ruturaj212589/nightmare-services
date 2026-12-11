-- Preserve access for existing Supabase Auth users on first installation.
insert into public.profiles(id)
select id from auth.users
on conflict (id) do nothing;
