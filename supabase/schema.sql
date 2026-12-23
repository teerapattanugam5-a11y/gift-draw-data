create extension if not exists pgcrypto;
create table if not exists public.app_admins(user_id uuid primary key references auth.users(id) on delete cascade,created_at timestamptz not null default now());
create or replace function public.is_app_admin() returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.app_admins where user_id=(select auth.uid())); $$;
revoke all on function public.is_app_admin() from public; grant execute on function public.is_app_admin() to authenticated;

create table if not exists public.participants(
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 1 and 60),
 dept text not null default '—',class_room text not null default '—',
 participant_type text not null check(participant_type in('student','teacher')),
 code text not null unique,queue_no bigint not null unique,joined_at timestamptz not null default now(),prize text,drawn_at timestamptz);
create index if not exists participants_queue_idx on public.participants(queue_no);
create table if not exists public.prizes(id uuid primary key default gen_random_uuid(),name text not null unique,qty integer not null default 1 check(qty>=0),initial_qty integer not null default 1 check(initial_qty>=0),created_at timestamptz not null default now());
create table if not exists public.central_draws(id uuid primary key default gen_random_uuid(),participant_id uuid not null unique references public.participants(id) on delete cascade,name text not null,code text not null,participant_type text not null,dept text not null,class_room text not null,prize text not null,drawn_at timestamptz not null default now());
create table if not exists public.gift_exchange_state(id integer primary key default 1 check(id=1),active boolean not null default false,current_drawer_id uuid references public.participants(id) on delete set null,chain jsonb not null default '[]'::jsonb,completed boolean not null default false,updated_at timestamptz not null default now());
insert into public.gift_exchange_state(id) values(1) on conflict do nothing;
create table if not exists public.app_settings(id integer primary key default 1 check(id=1),animation_enabled boolean not null default true,updated_at timestamptz not null default now());
insert into public.app_settings(id) values(1) on conflict do nothing;

alter table public.app_admins enable row level security;
alter table public.participants enable row level security;
alter table public.prizes enable row level security;
alter table public.central_draws enable row level security;
alter table public.gift_exchange_state enable row level security;
alter table public.app_settings enable row level security;
create policy "Admins read admin list" on public.app_admins for select to authenticated using(public.is_app_admin());
create policy "Public read participants" on public.participants for select to anon,authenticated using(true);
create policy "Admins manage participants" on public.participants for all to authenticated using(public.is_app_admin()) with check(public.is_app_admin());
create policy "Public read prizes" on public.prizes for select to anon,authenticated using(true);
create policy "Admins manage prizes" on public.prizes for all to authenticated using(public.is_app_admin()) with check(public.is_app_admin());
create policy "Public read central draws" on public.central_draws for select to anon,authenticated using(true);
create policy "Admins manage central draws" on public.central_draws for all to authenticated using(public.is_app_admin()) with check(public.is_app_admin());
create policy "Public read exchange state" on public.gift_exchange_state for select to anon,authenticated using(true);
create policy "Admins manage exchange state" on public.gift_exchange_state for all to authenticated using(public.is_app_admin()) with check(public.is_app_admin());
create policy "Public read settings" on public.app_settings for select to anon,authenticated using(true);
create policy "Admins manage settings" on public.app_settings for all to authenticated using(public.is_app_admin()) with check(public.is_app_admin());

create or replace function public.register_participant(p_name text,p_type text,p_dept text default '',p_class_room text default '') returns public.participants
language plpgsql security definer set search_path='' as $$
declare v_row public.participants; v_queue bigint; v_count bigint; v_prefix text;
begin
 if length(trim(coalesce(p_name,''))) not between 1 and 60 then raise exception 'กรุณากรอกชื่อ 1–60 ตัวอักษร'; end if;
 if p_type not in('student','teacher') then raise exception 'ประเภทผู้เข้าร่วมไม่ถูกต้อง'; end if;
 perform pg_advisory_xact_lock(hashtext('gift_draw_registration'));
 select coalesce(max(queue_no),0)+1 into v_queue from public.participants;
 select count(*)+1 into v_count from public.participants where participant_type=p_type;
 v_prefix:=case when p_type='student' then 'S' else 'T' end;
 insert into public.participants(name,participant_type,dept,class_room,code,queue_no)
 values(trim(p_name),p_type,coalesce(nullif(trim(p_dept),''),'—'),coalesce(nullif(trim(p_class_room),''),'—'),v_prefix||lpad(v_count::text,3,'0'),v_queue) returning * into v_row;
 return v_row;
end; $$;
revoke all on function public.register_participant(text,text,text,text) from public;
grant execute on function public.register_participant(text,text,text,text) to anon,authenticated;

create or replace function public.draw_central_prize() returns public.central_draws
language plpgsql security definer set search_path='' as $$
declare v_person public.participants; v_prize public.prizes; v_result public.central_draws;
begin
 if not public.is_app_admin() then raise exception 'ไม่มีสิทธิ์ดำเนินการ'; end if;
 perform pg_advisory_xact_lock(hashtext('gift_draw_central'));
 select * into v_person from public.participants p where not exists(select 1 from public.central_draws d where d.participant_id=p.id) order by random() limit 1 for update;
 if not found then raise exception 'ไม่มีผู้เข้าร่วมที่ยังไม่ได้รับรางวัล'; end if;
 select * into v_prize from public.prizes where qty>0 order by random() limit 1 for update;
 if not found then raise exception 'ไม่มีรางวัลคงเหลือ'; end if;
 update public.prizes set qty=qty-1 where id=v_prize.id;
 insert into public.central_draws(participant_id,name,code,participant_type,dept,class_room,prize) values(v_person.id,v_person.name,v_person.code,v_person.participant_type,v_person.dept,v_person.class_room,v_prize.name) returning * into v_result;
 return v_result;
end; $$;
revoke all on function public.draw_central_prize() from public; grant execute on function public.draw_central_prize() to authenticated;
create or replace function public.reset_central_draws() returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_app_admin() then raise exception 'ไม่มีสิทธิ์ดำเนินการ'; end if;
 perform pg_advisory_xact_lock(hashtext('gift_draw_central'));
 update public.prizes set qty=initial_qty; delete from public.central_draws;
end; $$;
revoke all on function public.reset_central_draws() from public; grant execute on function public.reset_central_draws() to authenticated;

do $$ begin alter publication supabase_realtime add table public.participants; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.prizes; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.central_draws; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.gift_exchange_state; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.app_settings; exception when duplicate_object then null; end $$;
