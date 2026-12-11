begin;
-- Support tools: authenticated superadmin only, scoped to one establishment.
create or replace function public.kopcode_admin_support_read(p_shop uuid)
returns jsonb language plpgsql security definer set search_path='' as $body$
declare v_shop jsonb;
begin
 if not kopcode_admin_private.authorized() then raise exception 'Acesso restrito' using errcode='42501'; end if;
 select jsonb_build_object('id',s.id,'name',s.name,'slug',s.slug,'phone',s.phone,'description',s.description,
 'address',s.address,'active',s.active,'opening_hours',s.opening_hours,'theme_color',s.theme_color)
 into v_shop from public.barbershops s where s.id=p_shop;
 if v_shop is null then raise exception 'Barbearia não encontrada'; end if;
 return jsonb_build_object('shop',v_shop,
 'barbers',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'active',b.active,'commission_percent',b.commission_percent) order by b.name),'[]'::jsonb) from public.barbers b where b.barbershop_id=p_shop),
 'services',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'active',s.active,'price',s.price,'duration_minutes',s.duration_minutes) order by s.name),'[]'::jsonb) from public.services s where s.barbershop_id=p_shop));
end;
$body$;

create or replace function public.kopcode_admin_support_save_shop(p_shop uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $body$
declare v_before jsonb;v_after jsonb;v_hours jsonb;v_day jsonb;v_idx integer;v_key text;v_name text;v_slug text;
begin
 if not kopcode_admin_private.authorized() then raise exception 'Acesso restrito' using errcode='42501'; end if;
 if p_shop is null or p_data is null or jsonb_typeof(p_data)<>'object' or
    (select count(*) from jsonb_object_keys(p_data) as k where k not in ('name','slug','phone','address','description','active','opening_hours'))>0
 then raise exception 'Campos não permitidos'; end if;
 select to_jsonb(s) into v_before from public.barbershops s where s.id=p_shop for update;
 if v_before is null then raise exception 'Barbearia não encontrada'; end if;
 v_name:=btrim(coalesce(p_data->>'name',v_before->>'name'));
 v_slug:=btrim(coalesce(p_data->>'slug',v_before->>'slug'));
 if length(v_name) not between 2 and 120 or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(v_slug)>100 then
  raise exception 'Nome ou link inválido'; end if;
 if length(coalesce(p_data->>'phone',''))>30 or length(coalesce(p_data->>'address',''))>400
  or length(coalesce(p_data->>'description',''))>1500 then raise exception 'Texto muito longo'; end if;
 v_hours:=coalesce(p_data->'opening_hours',v_before->'opening_hours');
 if jsonb_typeof(v_hours)<>'object' then raise exception 'Horários inválidos'; end if;
 for v_idx in 0..6 loop
   v_key:=v_idx::text;v_day:=v_hours->v_key;
   if v_day is null or jsonb_typeof(v_day)<>'object' or
       jsonb_typeof(v_day->'enabled') is distinct from 'boolean' or
       coalesce(v_day->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or
       coalesce(v_day->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or
       (v_day->>'enabled')='true' and (v_day->>'start') >= (v_day->>'end')
    then raise exception 'Horários inválidos para o dia %',v_idx; end if;
 end loop;
 update public.barbershops set name=v_name,slug=v_slug,
  phone=case when p_data?'phone' then nullif(btrim(p_data->>'phone'),'') else phone end,
  address=case when p_data?'address' then nullif(btrim(p_data->>'address'),'') else address end,
  description=case when p_data?'description' then nullif(btrim(p_data->>'description'),'') else description end,
  active=case when p_data?'active' then (p_data->>'active')::boolean else active end,
  opening_hours=v_hours where id=p_shop;
 select to_jsonb(s) into v_after from public.barbershops s where s.id=p_shop;
 insert into kopcode_admin_private.audit(actor,shop_id,action,before_data,after_data)
 values(auth.uid(),p_shop,'suporte_configuracao_barbearia',v_before,v_after);
 return jsonb_build_object('ok',true);
end;
$body$;

create or replace function public.kopcode_admin_support_save_item(p_shop uuid,p_kind text,p_item uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $body$
declare v_before jsonb;v_after jsonb;
begin
 if not kopcode_admin_private.authorized() then raise exception 'Acesso restrito' using errcode='42501'; end if;
 if not exists(select 1 from public.barbershops where id=p_shop) then raise exception 'Barbearia não encontrada'; end if;
 if p_kind='barber' then
  if (select count(*) from jsonb_object_keys(p_data) k where k not in ('name','active','commission_percent'))>0 then raise exception 'Campos não permitidos'; end if;
  select to_jsonb(b) into v_before from public.barbers b where b.id=p_item and b.barbershop_id=p_shop for update;
  if v_before is null then raise exception 'Profissional não encontrado'; end if;
  if length(btrim(coalesce(p_data->>'name',v_before->>'name'))) not between 2 and 120 then raise exception 'Nome inválido'; end if;
  if p_data?'commission_percent' and (p_data->>'commission_percent')::numeric not between 0 and 100 then raise exception 'Comissão inválida'; end if;
  update public.barbers set name=coalesce(p_data->>'name',name),active=coalesce((p_data->>'active')::boolean,active),
   commission_percent=coalesce((p_data->>'commission_percent')::numeric,commission_percent)
   where id=p_item and barbershop_id=p_shop;
  select to_jsonb(b) into v_after from public.barbers b where b.id=p_item;
 elsif p_kind='service' then
  if (select count(*) from jsonb_object_keys(p_data) k where k not in ('name','active','price','duration_minutes'))>0 then raise exception 'Campos não permitidos'; end if;
  select to_jsonb(s) into v_before from public.services s where s.id=p_item and s.barbershop_id=p_shop for update;
  if v_before is null then raise exception 'Serviço não encontrado'; end if;
  if length(btrim(coalesce(p_data->>'name',v_before->>'name'))) not between 2 and 120 then raise exception 'Nome inválido'; end if;
  if p_data?'price' and (p_data->>'price')::numeric not between 0 and 100000 then raise exception 'Preço inválido'; end if;
  if p_data?'duration_minutes' and (p_data->>'duration_minutes')::integer not between 5 and 480 then raise exception 'Duração inválida'; end if;
  update public.services set name=coalesce(p_data->>'name',name),active=coalesce((p_data->>'active')::boolean,active),
   price=coalesce((p_data->>'price')::numeric,price), duration_minutes=coalesce((p_data->>'duration_minutes')::integer,duration_minutes)
   where id=p_item and barbershop_id=p_shop;
  select to_jsonb(s) into v_after from public.services s where s.id=p_item;
 else
  raise exception 'Tipo inválido';
 end if;
 insert into kopcode_admin_private.audit(actor,shop_id,action,before_data,after_data)
 values(auth.uid(),p_shop,'suporte_'||p_kind,v_before,v_after);
 return jsonb_build_object('ok',true);
end;
$body$;

revoke all on function public.kopcode_admin_support_read(uuid) from public,anon,authenticated;
revoke all on function public.kopcode_admin_support_save_shop(uuid,jsonb) from public,anon,authenticated;
revoke all on function public.kopcode_admin_support_save_item(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.kopcode_admin_support_read(uuid) to authenticated;
grant execute on function public.kopcode_admin_support_save_shop(uuid,jsonb) to authenticated;
grant execute on function public.kopcode_admin_support_save_item(uuid,text,uuid,jsonb) to authenticated;
commit;