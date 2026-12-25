-- The main policy columns store the latest policy. Keep the preceding term
-- separately until the renewal takes effect, including any gap between terms.
alter table company_vehicles
  add column previous_policy jsonb,
  add column previous_end date,
  add column plate_history text[] not null default '{}',
  add column edit_version integer not null default 1;

create function fleet_plate_key(value text) returns text
language sql immutable strict parallel safe as $$
  select upper(regexp_replace(normalize(value,NFKC), '[[:space:]​‌‍⁠﻿]', '', 'g'))
$$;

-- A legacy originalPlate may contain several consecutive registration numbers.
create function fleet_plate_aliases(value text) returns text[]
language sql immutable parallel safe as $$
  select array(select fleet_plate_key(value) union select m[1]
    from regexp_matches(fleet_plate_key(value),'([一-鿿][A-Z][A-Z0-9]{5,6})','g') m)
$$;

update company_vehicles v set plate_history=array(
  select distinct fleet_plate_key(p) from (
    select unnest(fleet_plate_aliases(v.insurance_details->>'originalPlate')) as p
    union all select vehicle_snapshot->>'plate' from vehicle_trip_requests where vehicle_id=v.id
  ) sources where coalesce(p,'')<>'' and fleet_plate_key(p)<>fleet_plate_key(v.plate)
);

create function remember_fleet_plate() returns trigger language plpgsql as $$
begin
  if tg_op='UPDATE' then
    new.edit_version:=old.edit_version+1;
    if new.plate<>old.plate then
      new.plate_history:=array_append(old.plate_history,fleet_plate_key(old.plate));
    end if;
  end if;
  new.plate_history:=array(select distinct key from unnest(new.plate_history ||
    fleet_plate_aliases(new.insurance_details->>'originalPlate') ||
    fleet_plate_aliases(new.previous_policy#>>'{insuranceDetails,originalPlate}')) as key
    where key<>'' and key<>fleet_plate_key(new.plate));
  return new;
end $$;
create trigger remember_fleet_plate before insert or update on company_vehicles
  for each row execute function remember_fleet_plate();
create index fleet_current_plate on company_vehicles(fleet_plate_key(plate));
create index fleet_plate_history on company_vehicles using gin(plate_history);
create index fleet_previous_policy_due on company_vehicles(previous_end) where active and previous_end is not null;
