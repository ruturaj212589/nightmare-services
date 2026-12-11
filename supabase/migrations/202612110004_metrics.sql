create function admin_metrics() returns jsonb
language plpgsql stable security invoker set search_path=public as $$
declare output jsonb; today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
  if not is_admin() then raise exception 'Administrator access required'; end if;
  select jsonb_build_object(
    'total_revenue',coalesce(sum(total) filter(where paid_at is not null and status<>'refunded'),0),
    'today_revenue',coalesce(sum(total) filter(where (paid_at at time zone 'Asia/Kolkata')::date=today and status<>'refunded'),0),
    'month_revenue',coalesce(sum(total) filter(where (paid_at at time zone 'Asia/Kolkata')::date>=date_trunc('month',today)::date and status<>'refunded'),0),
    'orders',count(*),
    'pending',count(*) filter(where status in ('pending_payment','payment_verification','processing')),
    'completed',count(*) filter(where status in ('delivered','active','expired')),
    'customers',(select count(*) from profiles where role='customer'),
    'active',count(*) filter(where status='active'),
    'available',(select count(*) from products p where p.published and p.authorized and not p.example and (exists(select 1 from product_plans x where x.product_id=p.id and x.stock>0 and x.enabled) or exists(select 1 from list_slots(p.slug)))),
    'pending_payments',count(*) filter(where status in ('pending_payment','payment_verification')),
    'tickets',(select count(*) from support_tickets where status='open'),
    'chart',(select jsonb_agg(jsonb_build_object('day',days.chart_date::date,'revenue',coalesce(chart.revenue,0)) order by days.chart_date)
     from generate_series(today-6,today,'1 day') days(chart_date)
     left join (select (paid_at at time zone 'Asia/Kolkata')::date as chart_date,sum(total) revenue from orders where paid_at is not null and status<>'refunded' group by 1) chart on chart.chart_date=days.chart_date::date)
  ) into output from orders;
  return output;
end;
$$;
revoke all on function admin_metrics() from public,anon;
grant execute on function admin_metrics() to authenticated;

