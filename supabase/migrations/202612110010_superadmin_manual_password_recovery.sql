begin;
-- Manual reset link generation is limited to verified, active superadmin sessions.
-- No reset tokens or plaintext credentials are written to the audit table.
create or replace function public.kopcode_admin_prepare_recovery(p_user uuid, p_expected_email text)
returns text language plpgsql security definer set search_path = ''
as $fn$
declare v_email text;
begin
  if not kopcode_admin_private.authorized() then
    raise exception 'Acesso restrito' using errcode='42501';
  end if;
  if p_user is null or p_user = auth.uid() then
    raise exception 'Conta inválida para recuperação manual';
  end if;
  if exists (select 1 from kopcode_admin_private.admins a where a.user_id=p_user) then
    raise exception 'Não é permitido gerar links de superadministradores';
  end if;
  if not (exists (select 1 from public.barbershops b where b.owner_id=p_user)
      or exists (select 1 from public.barbers b where b.user_id=p_user)) then
    raise exception 'A conta não pertence a um proprietário ou barbeiro';
  end if;
  select lower(email) into v_email from auth.users where id=p_user;
  if v_email is null or v_email <> lower(btrim(coalesce(p_expected_email,''))) then
    raise exception 'Conta ou e-mail não encontrado';
  end if;
  if (select count(*) from kopcode_admin_private.audit
      where actor=auth.uid() and action='gerar_link_recuperacao_senha'
      and created_at>now()-interval '1 hour')>=10 then
    raise exception 'Limite de links por hora atingido';
  end if;
  if exists (select 1 from kopcode_admin_private.audit
      where action='gerar_link_recuperacao_senha'
      and after_data->>'target_user'=p_user::text
      and created_at>now()-interval '10 minutes') then
    raise exception 'Aguarde 10 minutos para gerar outro link para essa conta';
  end if;
  insert into kopcode_admin_private.audit(actor,shop_id,action,before_data,after_data)
  values(auth.uid(),null,'gerar_link_recuperacao_senha',null,
    jsonb_build_object('target_user',p_user::text,'email',v_email,'delivery','manual_whatsapp'));
  return v_email;
end;
$fn$;
revoke all on function public.kopcode_admin_prepare_recovery(uuid,text) from public,anon,authenticated;
grant execute on function public.kopcode_admin_prepare_recovery(uuid,text) to authenticated;
commit;