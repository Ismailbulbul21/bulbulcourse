-- 1-on-1 classes: one month, 4 days a week, 1 hour a day, one fixed price.
-- The student picks a subject, days and a time and sends a request; the admin
-- approves it; then the student pays. An approved request becomes a private
-- one-seat live class (live_classes.for_user), so payment, the Meet link and
-- the payment return page are the ones live classes already use.

create table public.solo_plans (
  category text primary key check (category in ('mobile', 'web')),
  price numeric check (price is null or price > 0),
  currency text not null default 'USD',
  is_open boolean not null default false,
  updated_at timestamptz not null default now(),
  check (not is_open or price is not null)
);
insert into public.solo_plans (category) values ('mobile'), ('web');
alter table public.solo_plans enable row level security;
create policy solo_plans_read on public.solo_plans for select using (true);
create policy solo_plans_admin_update on public.solo_plans for update
  using (public.is_admin()) with check (public.is_admin());

alter table public.live_classes
  add column for_user uuid references auth.users(id) on delete cascade;
drop policy live_classes_select_published_or_admin on public.live_classes;
create policy live_classes_select_published_or_admin on public.live_classes for select
  using ((is_published and (for_user is null or for_user = auth.uid())) or public.is_admin());

create table public.solo_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  phone text not null check (phone ~ '^[0-9]{7,15}$'),
  category text not null references public.solo_plans(category),
  class_days smallint[] not null,
  start_time time not null,
  goal text not null default '' check (char_length(goal) <= 500),
  -- What the student saw when asking; a later price change does not touch it.
  price numeric not null check (price > 0),
  currency text not null default 'USD',
  status text not null default 'new' check (status in ('new', 'approved', 'declined', 'cancelled')),
  class_id uuid references public.live_classes(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index solo_requests_one_new on public.solo_requests (user_id) where status = 'new';
create index solo_requests_user on public.solo_requests (user_id, created_at desc);
create index solo_requests_class on public.solo_requests (class_id);
alter table public.solo_requests enable row level security;
-- Reading only: every change goes through the functions below.
create policy solo_requests_read on public.solo_requests for select
  using (user_id = auth.uid() or public.is_admin());
revoke insert, update, delete on public.solo_requests from anon, authenticated;

-- A private class takes only its own student, whichever way the row is written.
create or replace function public.guard_private_class()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if exists (select 1 from public.live_classes c
             where c.id = new.class_id and c.for_user is not null
               and c.for_user is distinct from new.user_id) then
    raise exception 'Fasalkan lama helin.';
  end if;
  return new;
end;
$$;
create trigger guard_private_class before insert on public.live_registrations
  for each row execute function public.guard_private_class();
revoke execute on function public.guard_private_class() from public, anon, authenticated;

-- 4 different days, and a start time inside the teaching hours
-- (morning 8-12, afternoon 2-6, evening 7-10, Somalia time).
create or replace function public.solo_schedule_ok(p_days smallint[], p_time time)
returns boolean language sql immutable set search_path to 'public' as $$
  select coalesce(
    cardinality(p_days) = 4
    and (select count(distinct d) = 4 and bool_and(d between 0 and 6) from unnest(p_days) d)
    and extract(minute from p_time) = 0 and extract(second from p_time) = 0
    and extract(hour from p_time) in (8, 9, 10, 11, 14, 15, 16, 17, 19, 20, 21), false);
$$;

-- Hours already given to a student (approved and not finished). No names.
create or replace function public.solo_busy()
returns table(day smallint, start_time time)
language sql stable security definer set search_path to 'public' as $$
  select distinct d, c.start_time
  from public.solo_requests r
  join public.live_classes c on c.id = r.class_id
  cross join unnest(c.class_days) d
  where r.status = 'approved'
    and (c.start_date is null
         or c.start_date + 28 > (now() at time zone 'Africa/Mogadishu')::date);
$$;

create or replace function public.request_solo_class(
  p_category text, p_days smallint[], p_time time, p_goal text, p_phone text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_user uuid := auth.uid();
  v_phone text := public.normalize_live_phone(p_phone);
  plan public.solo_plans%rowtype;
  v_name text;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Fadlan gal akoonkaaga marka hore.';
  end if;
  select * into plan from public.solo_plans where category = p_category;
  if not found or not plan.is_open or plan.price is null then
    raise exception 'Fasalkan hadda ma furna.';
  end if;
  if not public.solo_schedule_ok(p_days, p_time) then
    raise exception 'Fadlan dooro 4 maalmood iyo hal saacad.';
  end if;
  if v_phone !~ '^[0-9]{7,15}$' then
    raise exception 'Fadlan si sax ah u qor lambarkaaga WhatsApp.';
  end if;
  if char_length(coalesce(p_goal, '')) > 500 then
    raise exception 'Qoraalku waa dheer yahay.';
  end if;

  perform pg_advisory_xact_lock(hashtext('solo-' || v_user::text));
  if exists (select 1 from public.solo_requests r
             where r.user_id = v_user
               and (r.status = 'new'
                    or (r.status = 'approved' and not exists (
                          select 1 from public.live_registrations g
                          where g.class_id = r.class_id and g.status = 'paid')))) then
    raise exception 'Horay ayaad codsi u dirtay.';
  end if;
  if (select count(*) from public.solo_requests
      where user_id = v_user and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Codsiyo badan ayaad maanta dirtay. Fadlan berri isku day.';
  end if;
  if exists (select 1 from public.solo_busy() b
             where b.start_time = p_time and b.day = any(p_days)) then
    raise exception 'Saacaddan waa la qabsaday. Fadlan dooro saacad kale.';
  end if;

  select coalesce(nullif(btrim(full_name), ''), 'Arday') into v_name
  from public.profiles where id = v_user;
  insert into public.solo_requests
    (user_id, name, phone, category, class_days, start_time, goal, price, currency)
  values
    (v_user, left(coalesce(v_name, 'Arday'), 80), v_phone, p_category, p_days, p_time,
     btrim(coalesce(p_goal, '')), plan.price, plan.currency)
  returning id into v_id;
  return v_id;
end;
$$;

-- Admin: say yes (days and time may differ from the request, as agreed on
-- WhatsApp). Creates the private class the student then pays for.
create or replace function public.approve_solo_request(
  p_id uuid, p_days smallint[], p_time time, p_start_date date, p_meet_link text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  r public.solo_requests%rowtype;
  v_class uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin only.';
  end if;
  perform pg_advisory_xact_lock(hashtext('solo-approve'));
  select * into r from public.solo_requests where id = p_id for update;
  if not found or r.status <> 'new' then
    raise exception 'This request is no longer waiting. Refresh the page.';
  end if;
  if not public.solo_schedule_ok(p_days, p_time) then
    raise exception 'Pick exactly 4 days and a time.';
  end if;
  if p_start_date is null then
    raise exception 'Pick a start date.';
  end if;
  if exists (select 1 from public.solo_busy() b
             where b.start_time = p_time and b.day = any(p_days)) then
    raise exception 'You already teach another student at that hour on one of these days.';
  end if;

  insert into public.live_classes
    (category, title, start_date, class_days, start_time, duration_minutes, weeks, seats,
     price, currency, is_published, registration_open, for_user)
  values
    (r.category, case r.category when 'mobile' then 'Mobile App · 1-1' else 'Website · 1-1' end,
     p_start_date, p_days, p_time, 60, 4, 1, r.price, r.currency, true, true, r.user_id)
  returning id into v_class;
  insert into public.live_class_links (class_id, meet_link)
  values (v_class, btrim(coalesce(p_meet_link, '')));
  update public.solo_requests
  set status = 'approved', class_id = v_class, class_days = p_days, start_time = p_time, updated_at = now()
  where id = p_id;
  return v_class;
end;
$$;

-- The admin declines, or the student cancels, a request that is not paid yet.
-- The class row stays (closed), so a card payment already on its way still lands.
create or replace function public.close_solo_request(p_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  r public.solo_requests%rowtype;
begin
  select * into r from public.solo_requests where id = p_id for update;
  if not found or not (r.user_id = auth.uid() or public.is_admin()) then
    raise exception 'Codsigan lama helin.';
  end if;
  if r.status not in ('new', 'approved') then
    return;
  end if;
  if exists (select 1 from public.live_registrations g
             where g.class_id = r.class_id
               and (g.status = 'paid'
                    or (g.status = 'pending' and g.created_at > now() - interval '10 minutes'))) then
    raise exception 'Lacag bixin ayaa socota ama waa la bixiyay, lama joojin karo.';
  end if;
  update public.live_classes set registration_open = false where id = r.class_id;
  update public.solo_requests
  set status = case when r.user_id = auth.uid() then 'cancelled' else 'declined' end, updated_at = now()
  where id = p_id;
end;
$$;

revoke execute on function public.solo_schedule_ok(smallint[], time) from public, anon, authenticated;
revoke execute on function public.solo_busy() from public;
grant execute on function public.solo_busy() to anon, authenticated;
revoke execute on function public.request_solo_class(text, smallint[], time, text, text) from public, anon;
grant execute on function public.request_solo_class(text, smallint[], time, text, text) to authenticated;
revoke execute on function public.approve_solo_request(uuid, smallint[], time, date, text) from public, anon;
grant execute on function public.approve_solo_request(uuid, smallint[], time, date, text) to authenticated;
revoke execute on function public.close_solo_request(uuid) from public, anon;
grant execute on function public.close_solo_request(uuid) to authenticated;
