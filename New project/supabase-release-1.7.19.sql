-- Apply only after verifying the public APK. Do not downgrade a newer release.
insert into public.monitoring_app_releases as r (
  id, latest_version, minimum_version, download_url, message, force_update
)
values (
  'android',
  '1.7.19',
  '1.7.19',
  'https://monalisa-superweb.vercel.app/SIMONTOK-v1.7.19.apk',
  'Pembaruan wajib: IDPEL kini tampil di daftar WO Titik Meter agar pelanggan dengan nama sama mudah dibedakan.',
  true
)
on conflict (id) do update set
  latest_version = excluded.latest_version,
  minimum_version = excluded.minimum_version,
  download_url = excluded.download_url,
  message = excluded.message,
  force_update = excluded.force_update,
  updated_at = now()
where string_to_array(regexp_replace(r.latest_version, '[^0-9.]', '', 'g'), '.')::int[] <= array[1,7,19]
  and string_to_array(regexp_replace(r.minimum_version, '[^0-9.]', '', 'g'), '.')::int[] <= array[1,7,19]
returning id, latest_version, minimum_version, download_url, force_update;
