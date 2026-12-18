alter table public.owner_reports add column prompt_done boolean not null default false;
update public.owner_reports set prompt_done=true where phone is not null and pin is null;