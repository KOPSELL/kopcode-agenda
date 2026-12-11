begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('agenda-tutorials','agenda-tutorials',true,15728640,array['video/mp4'])
on conflict (id) do update
set public=true,file_size_limit=15728640,allowed_mime_types=array['video/mp4'];

-- O tutorial é público para reprodução, porém somente o superadmin pode publicar ou substituir o arquivo.
drop policy if exists "agenda_tutorials_public_read" on storage.objects;
create policy "agenda_tutorials_public_read" on storage.objects
for select to anon, authenticated using (bucket_id='agenda-tutorials');

drop policy if exists "agenda_tutorials_superadmin_insert" on storage.objects;
create policy "agenda_tutorials_superadmin_insert" on storage.objects
for insert to authenticated with check (
 bucket_id='agenda-tutorials'
 and name='iphone-notifications.mp4'
 and (select public.kopcode_admin_authorized())=true
);

drop policy if exists "agenda_tutorials_superadmin_update" on storage.objects;
create policy "agenda_tutorials_superadmin_update" on storage.objects
for update to authenticated
using (bucket_id='agenda-tutorials' and name='iphone-notifications.mp4' and (select public.kopcode_admin_authorized())=true)
with check (bucket_id='agenda-tutorials' and name='iphone-notifications.mp4' and (select public.kopcode_admin_authorized())=true);
commit;