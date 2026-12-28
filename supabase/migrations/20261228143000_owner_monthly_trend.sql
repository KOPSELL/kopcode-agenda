-- Use the same shop-local dates and owner authorization as the monthly ledger.
create or replace function public.ak_monthly_trend(p_shop uuid,p_end date,p_barber uuid default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 m date; report jsonb; result jsonb:='[]'::jsonb;
 work numeric; commission numeric; sales numeric; cost numeric; expenses numeric; plans numeric; visits integer; units integer;
begin
 for i in reverse 11..0 loop
  m:=(date_trunc('month',p_end::timestamp)-make_interval(months=>i))::date;
  report:=public.ak_financial_month(p_shop,m);
  select coalesce(sum(v),0),coalesce(sum(round(v*rate/100,2)),0),coalesce(sum(n),0)
  into work,commission,visits from (
   select barber,rate,sum(revenue) v,sum(qty) n
   from jsonb_to_recordset(report->'services') as s(barber uuid,revenue numeric,rate numeric,qty integer)
   where p_barber is null or barber=p_barber group by barber,rate
  ) grouped;
  select coalesce(sum(s.revenue),0),coalesce(sum(s.cost),0),coalesce(sum(qty),0)
  into sales,cost,units from jsonb_to_recordset(report->'sales') as s(barber uuid,revenue numeric,cost numeric,qty integer)
  where p_barber is null or barber=p_barber;
  select coalesce(sum(amount),0) into expenses from jsonb_to_recordset(report->'expenses') as e(barber_id uuid,amount numeric)
  where p_barber is null or barber_id=p_barber;
  plans:=case when p_barber is null then (report#>>'{plans,revenue}')::numeric else 0 end;
  result:=result||jsonb_build_array(jsonb_build_object('month',to_char(m,'YYYY-MM'),'revenue',work+sales+plans,'out',cost+commission+expenses,'visits',visits,'work',work,'sales',sales,'plans',plans,'units',units));
 end loop;
 return result;
end $$;
revoke all on function public.ak_monthly_trend(uuid,date,uuid) from public,anon;
grant execute on function public.ak_monthly_trend(uuid,date,uuid) to authenticated;