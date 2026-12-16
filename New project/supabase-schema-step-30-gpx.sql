-- MONALISA only. Existing published Kogol 0 rows are read, never modified.
begin;

create table if not exists public.monitoring_gpx_points (
  idpel text primary key check (idpel ~ '^[0-9]{1,32}$'),
  nama text not null check (length(btrim(nama)) between 1 and 255 and nama !~ '[[:cntrl:]]'),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude >= -180 and longitude < 180),
  updated_at timestamptz not null default now(),
  updated_by uuid not null,
  check (latitude <> 0 or longitude <> 0)
);
alter table public.monitoring_gpx_points enable row level security;
revoke all on public.monitoring_gpx_points from public, anon, authenticated;
grant select on public.monitoring_gpx_points to authenticated;

create or replace function public.gpx_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.monitoring_profiles
    where user_id = auth.uid() and role = 'admin');
$$;

drop policy if exists gpx_admin_read on public.monitoring_gpx_points;
create policy gpx_admin_read on public.monitoring_gpx_points for select to authenticated
using ((select public.gpx_is_admin()));

create or replace function public.gpx_master_stats() returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not public.gpx_is_admin() then raise insufficient_privilege; end if;
  return (select jsonb_build_object('total', count(*), 'updated_at', max(updated_at))
    from public.monitoring_gpx_points);
end;
$$;

-- Only the checked RPC may write; repeat submissions of the same batch are safe.
create or replace function public.gpx_save_points(p_rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if not public.gpx_is_admin() then raise insufficient_privilege; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 1000 then
    raise exception 'Batch koordinat tidak valid.';
  end if;
  insert into public.monitoring_gpx_points as m (idpel, nama, latitude, longitude, updated_by)
  select idpel, btrim(nama), latitude, longitude, auth.uid()
  from jsonb_to_recordset(p_rows) as p(idpel text, nama text, latitude double precision, longitude double precision)
  on conflict (idpel) do update set
    nama = excluded.nama, latitude = excluded.latitude, longitude = excluded.longitude,
    updated_at = now(), updated_by = auth.uid()
  where (m.nama, m.latitude, m.longitude) is distinct from (excluded.nama, excluded.latitude, excluded.longitude);
  return jsonb_array_length(p_rows);
end;
$$;

create or replace function public.gpx_lookup(p_ids text[]) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not public.gpx_is_admin() then raise insufficient_privilege; end if;
  if p_ids is null or cardinality(p_ids) not between 1 and 1000 then
    raise exception 'Jumlah IDPEL tidak valid.';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'idpel', idpel, 'nama', nama, 'latitude', latitude, 'longitude', longitude)), '[]'::jsonb)
    from public.monitoring_gpx_points where idpel = any(p_ids));
end;
$$;

create or replace function public.gpx_daftung(p_petugas text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  published jsonb;
  first_stamp timestamptz;
  stamp timestamptz;
  total bigint;
  customers jsonb;
begin
  if not public.gpx_is_admin() then raise insufficient_privilege; end if;
  if p_petugas is null or cardinality(p_petugas) not between 1 and 6 then
    raise exception 'Pilih satu petugas.';
  end if;
  -- Publication replaces the report in batches. Do not export a partial report.
  select payload into published from public.monitoring_app_state where id = 'debt-update-signal';
  if published->>'uploadedAt' is null or published->>'count' is null then
    raise exception 'Belum ada publikasi Daftung yang dapat dikonfirmasi.';
  end if;
  select min(uploaded_at), max(uploaded_at), count(*) into first_stamp, stamp, total
    from public.monitoring_remaining_customers where report_id = 'main';
  if first_stamp is distinct from stamp
    or (total > 0 and stamp is distinct from (published->>'uploadedAt')::timestamptz)
    or total <> (published->>'count')::bigint then
    raise exception 'Publikasi Daftung belum lengkap. Periksa sinkronisasi lalu coba lagi.';
  end if;
  -- Same precedence as monitoring_sync_offline_page: resolve reassignment before filtering.
  with latest as (
    select distinct on (idpel) idpel, nama, kolok, koked, petugas
    from public.monitoring_remaining_customers
    where report_id = 'main' and rptag > 0
    order by idpel, uploaded_at desc, id desc
  )
  select coalesce(jsonb_agg(jsonb_build_object('idpel', idpel, 'nama', nama,
    'kolok', coalesce(kolok, ''), 'koked', coalesce(koked, ''))), '[]'::jsonb) into customers
  from latest where regexp_replace(upper(petugas), '[^A-Z0-9]', '', 'g') = any(p_petugas);
  return jsonb_build_object('uploaded_at', coalesce(stamp, (published->>'uploadedAt')::timestamptz),
    'rows', customers);
end;
$$;

revoke all on function public.gpx_is_admin(), public.gpx_master_stats(), public.gpx_save_points(jsonb),
  public.gpx_lookup(text[]), public.gpx_daftung(text[]) from public, anon;
grant execute on function public.gpx_is_admin(), public.gpx_master_stats(), public.gpx_save_points(jsonb),
  public.gpx_lookup(text[]), public.gpx_daftung(text[]) to authenticated;

commit;
