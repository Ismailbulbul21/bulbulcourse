-- ============================================================
-- Fasallo Toos ah: live group classes with free registration.
-- Additive only: nothing here touches courses, lessons, purchases
-- or payments. Visitors register without an account; the admin
-- contacts them on WhatsApp and collects payment outside the app.
-- ============================================================

-- ── Classes ────────────────────────────────────────────────────────
-- Published classes are public: the schedule is what makes people
-- register. Days use 0 = Sunday (Axad) … 6 = Saturday (Sabti); times
-- are Somalia time (EAT, UTC+3, no daylight saving).
create table public.live_classes (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'mobile' check (category in ('mobile', 'web')),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  start_date date,
  class_days smallint[] not null default '{}'
    check (class_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  start_time time,
  duration_minutes integer not null default 90 check (duration_minutes between 15 and 300),
  weeks integer check (weeks is null or weeks between 1 and 52),
  seats integer not null default 20 check (seats between 1 and 500),
  is_published boolean not null default false,
  registration_open boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.live_classes enable row level security;

create policy "live_classes_select_published_or_admin"
  on public.live_classes for select using (is_published or public.is_admin());
create policy "live_classes_admin_insert"
  on public.live_classes for insert with check (public.is_admin());
create policy "live_classes_admin_update"
  on public.live_classes for update
  using (public.is_admin()) with check (public.is_admin());
create policy "live_classes_admin_delete"
  on public.live_classes for delete using (public.is_admin());

create trigger trg_live_classes_updated_at
  before update on public.live_classes
  for each row execute function public.set_updated_at();

-- ── Registrations ──────────────────────────────────────────────────
-- Phone numbers are personal data: only the admin can read them.
-- There is no insert policy on purpose. Visitors register through
-- register_for_live_class(), which checks the class, seats and spam.
create table public.live_registrations (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.live_classes(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  phone text not null check (phone ~ '^\+?[0-9]{7,15}$'),
  city text not null default '' check (char_length(city) <= 80),
  level text not null check (level in ('beginner', 'some', 'experienced')),
  preferred_time text not null check (preferred_time in ('morning', 'afternoon', 'evening', 'any')),
  on_waitlist boolean not null default false,
  status text not null default 'new' check (status in ('new', 'contacted', 'paid', 'cancelled')),
  admin_note text not null default '' check (char_length(admin_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, phone)
);

create index idx_live_registrations_class on public.live_registrations (class_id, created_at);
create index idx_live_registrations_recent on public.live_registrations (created_at desc);

alter table public.live_registrations enable row level security;

create policy "live_registrations_admin_select"
  on public.live_registrations for select using (public.is_admin());
create policy "live_registrations_admin_update"
  on public.live_registrations for update
  using (public.is_admin()) with check (public.is_admin());
create policy "live_registrations_admin_delete"
  on public.live_registrations for delete using (public.is_admin());

create trigger trg_live_registrations_updated_at
  before update on public.live_registrations
  for each row execute function public.set_updated_at();

-- ── Seats taken (public) ───────────────────────────────────────────
-- A seat is taken by anyone not on the waiting list and not cancelled.
-- Returns counts only, never names or numbers.
create or replace function public.live_class_seats()
returns table (class_id uuid, taken integer)
language sql
stable
security definer
set search_path = public
as $$
  select c.id,
         count(r.id) filter (where not r.on_waitlist and r.status <> 'cancelled')::integer
  from public.live_classes c
  left join public.live_registrations r on r.class_id = c.id
  where c.is_published
  group by c.id;
$$;

revoke execute on function public.live_class_seats() from public;
grant execute on function public.live_class_seats() to anon, authenticated;

-- ── Register (public) ──────────────────────────────────────────────
-- Returns 'registered' or 'waitlist'. Errors are in Somali because the
-- page shows them to the visitor as they are.
create or replace function public.register_for_live_class(
  p_class_id uuid,
  p_name text,
  p_phone text,
  p_city text,
  p_level text,
  p_preferred_time text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  cls public.live_classes%rowtype;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
  v_name text := btrim(coalesce(p_name, ''));
  v_city text := btrim(coalesce(p_city, ''));
  taken integer;
  recent integer;
  waitlist boolean;
begin
  -- Lock the class row so two people can't take the last seat at once.
  select * into cls from public.live_classes
  where id = p_class_id and is_published
  for update;
  if not found then
    raise exception 'Fasalkan lama helin.';
  end if;
  if not cls.registration_open then
    raise exception 'Diiwaangelinta fasalkan waa xiran tahay.';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'Fadlan qor magacaaga.';
  end if;
  if v_phone !~ '^\+?[0-9]{7,15}$' then
    raise exception 'Fadlan si sax ah u qor lambarkaaga WhatsApp.';
  end if;
  if char_length(v_city) > 80 then
    raise exception 'Magaca magaalada waa dheer yahay.';
  end if;
  if p_level not in ('beginner', 'some', 'experienced') then
    raise exception 'Fadlan dooro heerkaaga.';
  end if;
  if p_preferred_time not in ('morning', 'afternoon', 'evening', 'any') then
    raise exception 'Fadlan dooro waqtiga kuu fiican.';
  end if;

  if exists (select 1 from public.live_registrations
             where class_id = p_class_id and phone = v_phone) then
    raise exception 'Lambarkan horay ayuu isugu diiwaangeliyay fasalkan.';
  end if;

  -- Spam protection: 3 per phone per hour, 60 site-wide per hour.
  select count(*) into recent from public.live_registrations
  where phone = v_phone and created_at > now() - interval '1 hour';
  if recent >= 3 then
    raise exception 'Isku day badan ayaa lambarkan ka yimid. Fadlan saacad kadib isku day.';
  end if;
  select count(*) into recent from public.live_registrations
  where created_at > now() - interval '1 hour';
  if recent >= 60 then
    raise exception 'Dad badan ayaa hadda is diiwaangelinaya. Fadlan wax yar kadib isku day.';
  end if;

  select count(*) into taken from public.live_registrations
  where class_id = p_class_id and not on_waitlist and status <> 'cancelled';
  waitlist := taken >= cls.seats;

  insert into public.live_registrations
    (class_id, name, phone, city, level, preferred_time, on_waitlist)
  values
    (p_class_id, v_name, v_phone, v_city, p_level, p_preferred_time, waitlist);

  return case when waitlist then 'waitlist' else 'registered' end;
end;
$$;

revoke execute on function public.register_for_live_class(uuid, text, text, text, text, text) from public;
grant execute on function public.register_for_live_class(uuid, text, text, text, text, text) to anon, authenticated;
