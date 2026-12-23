-- "Macallin Gaar ah": the student can pay as soon as the request is sent, so the
-- private class is created with the request (no days yet) and approving fills in
-- the days, hour and start date. Rejecting keeps a reason for the student, and a
-- paid request that is rejected is marked as owing a refund (sent by hand).
alter table public.solo_requests
  add column decline_reason text not null default '' check (char_length(decline_reason) <= 300),
  add column refund text check (refund in ('due', 'done'));

create or replace function public.request_solo_class(
  p_category text, p_coded text, p_has_computer boolean, p_day_part text,
  p_months smallint, p_ready_to_pay boolean, p_phone text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_user uuid := auth.uid();
  v_phone text := public.normalize_live_phone(p_phone);
  plan public.solo_plans%rowtype;
  v_name text;
  v_class uuid;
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
     or p_day_part is null or p_day_part not in ('morning', 'afternoon', 'evening')
     or p_months is null or p_months not between 1 and 3 or p_ready_to_pay is null then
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
  insert into public.live_classes
    (category, title, duration_minutes, weeks, seats, price, currency, is_published, registration_open, for_user)
  values
    (p_category, case p_category when 'mobile' then 'Mobile App · 1-1' else 'Website · 1-1' end,
     90, 4 * p_months, 1, plan.price * p_months, plan.currency, true, true, v_user)
  returning id into v_class;
  insert into public.solo_requests
    (user_id, name, phone, category, coded, has_computer, day_part, months, ready_to_pay, price, currency, class_id)
  values
    (v_user, left(coalesce(v_name, 'Arday'), 80), v_phone, p_category, p_coded, p_has_computer,
     p_day_part, p_months, p_ready_to_pay, plan.price * p_months, plan.currency, v_class)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.approve_solo_request(
  p_id uuid, p_days smallint[], p_time time, p_start_date date, p_meet_link text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  r public.solo_requests%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Admin only.';
  end if;
  perform pg_advisory_xact_lock(hashtext('solo-approve'));
  select * into r from public.solo_requests where id = p_id for update;
  -- A closed request can still be approved when its payment arrived late.
  if not found or r.class_id is null
     or not (r.status = 'new' or (r.status in ('declined', 'cancelled') and exists (
               select 1 from public.live_registrations g
               where g.class_id = r.class_id and g.status = 'paid'))) then
    raise exception 'This request is no longer waiting. Refresh the page.';
  end if;
  if not public.solo_schedule_ok(p_days, p_time) then
    raise exception 'Pick exactly 4 days and a time.';
  end if;
  if p_start_date is null then
    raise exception 'Pick a start date.';
  end if;
  -- Another student's dates and lesson hours must not overlap this one's.
  if exists (
    select 1 from public.solo_requests o
    join public.live_classes c on c.id = o.class_id
    where o.status = 'approved' and c.class_days && p_days
      and abs(extract(epoch from (c.start_time - p_time))) < 90 * 60
      and c.start_date < p_start_date + 28 * r.months and p_start_date < c.start_date + 7 * c.weeks) then
    raise exception 'You already teach another student at that hour on one of these days.';
  end if;

  update public.live_classes
  set start_date = p_start_date, class_days = p_days, start_time = p_time, registration_open = true
  where id = r.class_id;
  insert into public.live_class_links (class_id, meet_link)
  values (r.class_id, btrim(coalesce(p_meet_link, '')))
  on conflict (class_id) do update set meet_link = excluded.meet_link, updated_at = now();
  update public.solo_requests
  set status = 'approved', class_days = p_days, start_time = p_time, decline_reason = '', refund = null, updated_at = now()
  where id = p_id;
  return r.class_id;
end;
$$;

-- Admin says no, before or after the student paid.
create function public.decline_solo_request(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  r public.solo_requests%rowtype;
  v_paid boolean;
begin
  if not public.is_admin() then
    raise exception 'Admin only.';
  end if;
  select * into r from public.solo_requests where id = p_id for update;
  if not found then
    raise exception 'Request not found. Refresh the page.';
  end if;
  -- Closing the class first locks it, so no new payment can start meanwhile.
  update public.live_classes set registration_open = false where id = r.class_id;
  if exists (select 1 from public.live_registrations g
             where g.class_id = r.class_id and g.status = 'pending'
               and g.created_at > now() - interval '10 minutes') then
    raise exception 'The student is paying right now. Try again in 10 minutes.';
  end if;
  update public.live_registrations set status = 'cancelled'
  where class_id = r.class_id and status = 'paid';
  v_paid := found;
  if not v_paid and r.status not in ('new', 'approved') then
    return;
  end if;
  update public.solo_requests
  set status = 'declined', decline_reason = left(btrim(coalesce(p_reason, '')), 300),
      refund = case when v_paid then 'due' end, updated_at = now()
  where id = p_id;
end;
$$;

-- Admin: "I sent the money back".
create function public.mark_solo_refunded(p_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then
    raise exception 'Admin only.';
  end if;
  update public.solo_requests set refund = 'done', updated_at = now() where id = p_id and refund = 'due';
end;
$$;

revoke execute on function public.decline_solo_request(uuid, text) from public, anon;
grant execute on function public.decline_solo_request(uuid, text) to authenticated;
revoke execute on function public.mark_solo_refunded(uuid) from public, anon;
grant execute on function public.mark_solo_refunded(uuid) to authenticated;
