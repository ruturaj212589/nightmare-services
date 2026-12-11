-- Current projects may have automatic Data API grants disabled.
grant usage on schema public to anon, authenticated, service_role;

grant select on categories,products,product_images,product_plans,reviews,banners,website_settings
  to anon,authenticated;
grant select on roles,profiles,inventory,carts,cart_items,orders,order_items,order_events,payments,
  service_deliveries,booking_slots,bookings,support_tickets,support_messages,ticket_reads,
  notifications,wishlists,coupons,payment_settings,audit_logs to authenticated;
grant select on booking_slots to anon;

grant insert,update,delete on products,product_images,product_plans,carts,cart_items,
  booking_slots,wishlists,coupons,banners,ticket_reads to authenticated;
grant insert on support_messages to authenticated;
grant update on website_settings,payment_settings to authenticated;
grant update(name) on profiles to authenticated;
grant update(read_at) on notifications to authenticated;
grant update(published) on reviews to authenticated;
grant select on payment_settings,payments to service_role;
grant update(qr_id,qr_url,claim_until) on payments to service_role;

grant execute on function is_admin(), list_slots(text) to anon,authenticated;
grant execute on function can_shop(),is_staff(),is_super_admin() to authenticated;
