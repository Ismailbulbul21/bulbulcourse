-- "Macallin Gaar ah": the student answers short questions (subject, experience,
-- computer, part of the day). The exact 4 days and hour are agreed on WhatsApp
-- and set by the admin when approving. Lessons are 1.5 hours; $40 a month.
-- The new columns are empty only on requests made before this change.
alter table public.solo_requests
  alter column class_days drop not null,
  alter column start_time drop not null,
  add column coded text check (coded in ('no', 'some', 'yes')),
  add column has_computer boolean,
  add column day_part text check (day_part in ('morning', 'afternoon', 'evening'));

drop function public.request_solo_class(text, smallint[], time, text, text);
drop function public.solo_busy();

-- 4 different days, starting on the hour or half hour, 8:00 to 20:30 (Somalia time).
create or replace function public.solo_schedule_ok(p_days smallint[], p_time time)
returns boolean language sql immutable set search_path to 'public' as $$
  select coalesce(
    cardinality(p_days) = 4
    and (select count(distinct d) = 4 and bool_and(d between 0 and 6) from unnest(p_days) d)
    and extract(minute from p_time) in (0, 30) and extract(second from p_time) = 0
    and p_time between '08:00' and '20:30', false);
$$;

create function public.request_solo_class(
  p_category text, p_coded text, p_has_computer boolean, p_day_part text, p_phone text)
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
  if p_coded is null or p_coded not in ('no', 'some', 'yes') or p_has_computer is null
     or p_day_part is null or p_day_part not in ('morning', 'afternoon', 'evening') then
    raise exception 'Fadlan ka jawaab su''aalaha oo dhan.';
  end if;
  if v_phone is null or v_phone !~ '^[0-9]{7,15}$' then
    raise exception 'Fadlan si sax ah u qor lambarkaaga WhatsApp.';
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

  select coalesce(nullif(btrim(full_name), ''), 'Arday') into v_name
  from public.profiles where id = v_user;
  insert into public.solo_requests
    (user_id, name, phone, category, coded, has_computer, day_part, price, currency)
  values
    (v_user, left(coalesce(v_name, 'Arday'), 80), v_phone, p_category, p_coded, p_has_computer,
     p_day_part, plan.price, plan.currency)
  returning id into v_id;
  return v_id;
end;
$$;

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
  -- Another student's month and lesson hours must not overlap this one's.
  if exists (
    select 1 from public.solo_requests o
    join public.live_classes c on c.id = o.class_id
    where o.status = 'approved' and c.class_days && p_days
      and abs(extract(epoch from (c.start_time - p_time))) < 90 * 60
      and c.start_date < p_start_date + 28 and p_start_date < c.start_date + 28) then
    raise exception 'You already teach another student at that hour on one of these days.';
  end if;

  insert into public.live_classes
    (category, title, start_date, class_days, start_time, duration_minutes, weeks, seats,
     price, currency, is_published, registration_open, for_user)
  values
    (r.category, case r.category when 'mobile' then 'Mobile App · 1-1' else 'Website · 1-1' end,
     p_start_date, p_days, p_time, 90, 4, 1, r.price, r.currency, true, true, r.user_id)
  returning id into v_class;
  insert into public.live_class_links (class_id, meet_link)
  values (v_class, btrim(coalesce(p_meet_link, '')));
  update public.solo_requests
  set status = 'approved', class_id = v_class, class_days = p_days, start_time = p_time, updated_at = now()
  where id = p_id;
  return v_class;
end;
$$;

revoke execute on function public.request_solo_class(text, text, boolean, text, text) from public, anon;
grant execute on function public.request_solo_class(text, text, boolean, text, text) to authenticated;

update public.solo_plans set price = 40, updated_at = now();
