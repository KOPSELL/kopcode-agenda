begin;
create or replace function public.cut_subscription_staff_book(
 p_subscription uuid,p_barber uuid,p_starts_at timestamptz,p_notes text default null
) returns uuid language plpgsql security definer set search_path='' as $fn$
declare v_member public.cut_subscriptions%rowtype;v_service public.services%rowtype;v_allowed uuid;v_used integer;v_id uuid;
begin
 select * into v_member from public.cut_subscriptions where id=p_subscription for update;
 if not found or not public.cut_subscription_staff_shop(v_member.barbershop_id) then raise exception 'Assinatura indisponível ou acesso negado' using errcode='42501'; end if;
 if v_member.status<>'active' or now()>=v_member.ends_at then raise exception 'Assinatura vencida ou inativa'; end if;
 if not exists (select 1 from public.barbers b where b.id=p_barber and b.barbershop_id=v_member.barbershop_id and b.active
 and (exists(select 1 from public.barbershops sh where sh.id=b.barbershop_id and sh.owner_id=auth.uid()) or b.user_id=auth.uid())) then
 raise exception 'Sem permissão para agendar neste barbeiro'; end if;
 select eligible_service_id into v_allowed from public.cut_subscription_plans p where p.id=v_member.plan_id;
 select * into v_service from public.services where id=v_allowed and barbershop_id=v_member.barbershop_id and active;
 if not found then raise exception 'Serviço do plano indisponível'; end if;
 if p_starts_at is null or p_starts_at<=now() or p_starts_at+make_interval(mins=>v_service.duration_minutes)>v_member.ends_at then raise exception 'Escolha horário válido e dentro da assinatura'; end if;
 if length(coalesce(p_notes,''))>500 then raise exception 'Observação muito longa'; end if;
 select count(*) into v_used from public.appointments where cut_subscription_id=v_member.id and status not in ('cancelled','no_show');
 if v_used>=v_member.cuts_limit then raise exception 'Limite de cortes da assinatura atingido'; end if;
 insert into public.appointments(barbershop_id,barber_id,service_id,client_name,client_phone,starts_at,ends_at,status,notes,price_at_booking,cut_subscription_id)
 values(v_member.barbershop_id,p_barber,v_service.id,v_member.client_name,v_member.client_phone,p_starts_at,
 p_starts_at+make_interval(mins=>v_service.duration_minutes),'confirmed',nullif(btrim(coalesce(p_notes,'')),''),0,v_member.id)
 returning id into v_id;
 return v_id;
exception when exclusion_violation then raise exception 'Horário já ocupado';
end;
$fn$;
revoke all on function public.cut_subscription_staff_book(uuid,uuid,timestamptz,text) from public,anon;
grant execute on function public.cut_subscription_staff_book(uuid,uuid,timestamptz,text) to authenticated;
commit;