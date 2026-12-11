create function publish_artwork(entry jsonb) returns void language plpgsql security invoker set search_path=public as $$
declare product_key uuid:=(entry->>'product_id')::uuid; image_kind text:=entry->>'kind';
begin
  if not is_admin() then raise exception 'Administrator access required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(product_key::text || image_kind,0));
  if image_kind<>'gallery' then
    delete from product_images where product_id=product_key and kind=image_kind;
  end if;
  insert into product_images(product_id,kind,url,alt,source_url,permission,approved,position)
  values(product_key,image_kind,entry->>'url',entry->>'alt',entry->>'source_url',entry->>'permission',(entry->>'approved')::boolean,(entry->>'position')::int);
end;
$$;
revoke all on function publish_artwork(jsonb) from public,anon;
grant execute on function publish_artwork(jsonb) to authenticated;
