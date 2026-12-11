begin;
-- Agendamentos feitos com a assinatura também aparecem no histórico do aparelho do cliente.
create or replace function public.cut_subscription_book(p_slug text,p_subscription uuid,p_token text,p_barber uuid,p_service uuid,p_starts_at timestamptz)
returns uuid language plpgsql security definer set search_path='' as $fn$
declare v_s public.cut_subscriptions%rowtype;v_service public.services%rowtype;v_id uuid;v_used integer;
begin
 if p_token !~ '^[a-f0-9]{64}$' then raise exception 'Identificação inválida'; end if;
 select s.* into v_s from public.cut_subscriptions s join public.barbershops b on b.id=s.barbershop_id
 where s.id=p_subscription and b.slug=lower(trim(p_slug)) and b.active
 and s.token_hash=sha256(convert_to(p_token,'UTF8')) for update of s;
 if not found or v_s.status<>'active' or now()>=v_s.ends_at then raise exception 'Assinatura não está ativa'; end if;
 select count(*) into v_used from public.appointments a where a.cut_subscription_id=v_s.id and a.status not in ('cancelled','no_show');
 if v_used>=v_s.cuts_limit then raise exception 'Limite de cortes da assinatura atingido'; end if;
 select * into v_service from public.services where id=p_service and barbershop_id=v_s.barbershop_id and active;
 if not found then raise exception 'Serviço indisponível'; end if;
 if not exists(select 1 from public.barbers where id=p_barber and barbershop_id=v_s.barbershop_id and active) then raise exception 'Barbeiro indisponível'; end if;
 if p_starts_at<=now() or p_starts_at>=v_s.ends_at or p_starts_at+make_interval(mins=>v_service.duration_minutes)>v_s.ends_at then raise exception 'O agendamento deve ocorrer durante a validade da assinatura'; end if;
 insert into public.appointments(barbershop_id,barber_id,service_id,client_name,client_phone,starts_at,ends_at,status,price_at_booking,cut_subscription_id)
 values(v_s.barbershop_id,p_barber,v_service.id,v_s.client_name,v_s.client_phone,p_starts_at,p_starts_at+make_interval(mins=>v_service.duration_minutes),'confirmed',0,v_s.id) returning id into v_id;
 insert into kopcode_customer_private.booking_access(appointment_id,shop_id,token_hash)
 values(v_id,v_s.barbershop_id,sha256(convert_to(p_token,'UTF8')));
 return v_id;
exception when exclusion_violation then raise exception 'Esse horário já está ocupado';
end;
$fn$;
commit;