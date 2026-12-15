-- A student who opens Sifalo's card page and comes back without paying left a
-- 'pending' CARD seat, so /live showed "payment in progress" and hid the form.
-- An unfinished card checkout is not a place: hide it, so the form shows again
-- (reserve_live_seat already lets the same student start a new card attempt).
-- If the card payment does go through, the row turns 'paid' and shows normally.
create or replace function public.my_live_classes()
returns table(class_id uuid, on_waitlist boolean, status text, meet_link text)
language sql
stable security definer
set search_path to 'public'
as $function$
  select r.class_id, r.on_waitlist, r.status,
         case when not r.on_waitlist and r.status in ('new', 'contacted', 'paid')
              then nullif(l.meet_link, '') end
  from public.live_registrations r
  join public.live_classes c on c.id = r.class_id
  left join public.live_class_links l on l.class_id = r.class_id
  where r.user_id = auth.uid() and r.status <> 'cancelled'
    and not (r.status = 'pending' and coalesce(r.payment_channel, '') = 'CARD');
$function$;
