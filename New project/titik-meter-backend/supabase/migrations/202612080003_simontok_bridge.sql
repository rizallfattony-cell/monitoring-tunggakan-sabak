begin;

create or replace function public.tm_submit_bridge(
  officer_id uuid,
  wo_id uuid,
  submission uuid,
  expected_version integer,
  point jsonb
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o public.tm_orders;
  meter_file text;
  house_file text;
  latitude double precision;
  longitude double precision;
  accuracy_m double precision;
  captured_at timestamptz;
  locked_at timestamptz;
  age integer;
  is_precise boolean;
  is_mock boolean;
begin
  select * into strict o from public.tm_orders where id = wo_id for update;
  if o.officer <> officer_id then raise exception 'Akses ditolak'; end if;
  if exists(select 1 from public.tm_results where id = submission and wo = wo_id) then return; end if;
  if o.version <> expected_version or o.status not in ('assigned','revision') then
    raise exception 'WO sudah berubah. Muat ulang.';
  end if;

  latitude := (point->>'lat')::double precision;
  longitude := (point->>'lng')::double precision;
  accuracy_m := (point->>'accuracy')::double precision;
  captured_at := (point->>'captured')::timestamptz;
  locked_at := (point->>'locked')::timestamptz;
  age := (point->>'ageMs')::integer;
  is_precise := (point->>'precise')::boolean;
  is_mock := (point->>'mock')::boolean;
  if latitude not between -90 and 90
    or longitude not between -180 and 180
    or accuracy_m <= 0 or accuracy_m >= 10
    or age not between 0 and 30000
    or is_precise is distinct from true
    or is_mock is distinct from false
    or locked_at not between captured_at and captured_at + interval '30 seconds'
  then
    raise exception 'Titik GPS belum memenuhi syarat.';
  end if;

  select
    max(drive_id) filter(where kind = 'meter'),
    max(drive_id) filter(where kind = 'house')
  into meter_file,house_file
  from public.tm_uploads u
  where u.submission = tm_submit_bridge.submission
    and u.wo = wo_id
    and u.version = expected_version
    and u.ready;
  if meter_file is null or house_file is null then
    raise exception 'Kedua foto harus tersimpan di Google Drive';
  end if;

  insert into public.tm_results(
    id,wo,version,lat,lng,accuracy,captured,locked,age_ms,precise,mock,meter_file,house_file
  ) values (
    submission,wo_id,expected_version,latitude,longitude,accuracy_m,
    captured_at,locked_at,age,is_precise,is_mock,meter_file,house_file
  );
  update public.tm_orders set status = 'verified',version = version + 1,reason = '' where id = wo_id;
  insert into public.tm_events(wo,actor,action) values(wo_id,officer_id,'verified');
  delete from public.tm_issues where wo = wo_id;
end
$$;

revoke all on function public.tm_submit_bridge(uuid,uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.tm_submit_bridge(uuid,uuid,uuid,integer,jsonb) to service_role;

commit;
