\set ON_ERROR_STOP on
begin;

do $$
begin
  if exists (
    select 1
    from public.monitoring_app_releases
    where id = 'android'
      and string_to_array(regexp_replace(latest_version, '[^0-9.]', '', 'g'), '.')::int[] > array[1,7,15]
  ) then
    raise exception 'Versi produksi lebih baru; jangan turunkan versi.';
  end if;
end
$$;

insert into public.monitoring_app_releases (
  id,latest_version,minimum_version,download_url,message,force_update
)
values (
  'android',
  '1.7.15',
  '1.7.15',
  'https://monalisa-superweb.vercel.app/SIMONTOK-v1.7.15.apk',
  'Pembaruan wajib: daftar WO Titik Meter diurutkan per KOLOK dan No Urut, halaman detail dipisahkan, serta proses GPS kini terlihat jelas.',
  true
)
on conflict (id) do update set
  latest_version = excluded.latest_version,
  minimum_version = excluded.minimum_version,
  download_url = excluded.download_url,
  message = excluded.message,
  force_update = excluded.force_update,
  updated_at = now();

select id,latest_version,minimum_version,download_url,force_update
from public.monitoring_app_releases
where id = 'android';

commit;
