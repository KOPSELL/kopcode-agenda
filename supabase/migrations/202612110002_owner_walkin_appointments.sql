-- Agendamento presencial pelo dono, com isolamento e verificações no servidor.
create or replace function public.owner_create_appointment(
  p_barber_id uuid,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_client_name text,
  p_client_phone text,
  p_notes text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_shop public.barbershops%rowtype;
  v_service public.services%rowtype;
  v_booking public.appointments%rowtype;
  v_phone text;
  v_name text := btrim(coalesce(p_client_name,''));
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta para cadastrar o atendimento.' using errcode='42501';
  end if;
  select * into v_shop from public.barbershops
  where owner_id=(select auth.uid()) and active=true
    and id=(select barbershop_id from public.barbers where id=p_barber_id);
  if not found then
    raise exception 'Profissional não pertence à sua barbearia.' using errcode='42501';
  end if;
  if not exists (select 1 from public.barbers
    where id=p_barber_id and barbershop_id=v_shop.id and active=true) then
    raise exception 'Profissional não está ativo.';
  end if;
  select * into v_service from public.services
    where id=p_service_id and barbershop_id=v_shop.id and active=true;
  if not found then raise exception 'Serviço indisponível nesta barbearia.'; end if;
  if v_service.duration_minutes is null or v_service.duration_minutes<1 or v_service.duration_minutes>480 then
    raise exception 'Duração do serviço inválida.';
  end if;
  if p_starts_at is null or p_starts_at<=now() then raise exception 'Escolha uma data e horário futuros.'; end if;
  if length(v_name)<2 or length(v_name)>100 then raise exception 'Informe o nome do cliente (2 a 100 caracteres).'; end if;
  v_phone := regexp_replace(coalesce(p_client_phone,''),'[^0-9]','','g');
  if v_phone !~ '^[1-9][0-9]{9,10}$' then raise exception 'Informe um WhatsApp com DDD válido.'; end if;
  if length(coalesce(p_notes,''))>500 then raise exception 'Observações muito longas.'; end if;

  -- Trigger do expediente e exclusão de sobreposição são executados no INSERT.
  insert into public.appointments
    (barbershop_id,barber_id,service_id,client_name,client_phone,starts_at,ends_at,status,notes)
  values
    (v_shop.id,p_barber_id,p_service_id,v_name,v_phone,p_starts_at,
     p_starts_at+make_interval(mins=>v_service.duration_minutes),'confirmed',nullif(btrim(coalesce(p_notes,'')),''))
  returning * into v_booking;
  return jsonb_build_object('id',v_booking.id,'status',v_booking.status,'starts_at',v_booking.starts_at,'ends_at',v_booking.ends_at);
exception when exclusion_violation then
  raise exception 'Esse barbeiro já tem um atendimento nesse horário. Escolha outro.';
end;
$fn$;
revoke all on function public.owner_create_appointment(uuid,uuid,timestamptz,text,text,text) from public,anon,authenticated;
grant execute on function public.owner_create_appointment(uuid,uuid,timestamptz,text,text,text) to authenticated;
