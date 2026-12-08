\set ON_ERROR_STOP on

do $$
begin
  if exists (
    select 1
    from public.monitoring_app_releases
    where id = 'android'
      and string_to_array(regexp_replace(latest_version, '[^0-9.]', '', 'g'), '.')::int[] > array[1,7,14]
  ) then
    raise exception 'Versi produksi lebih baru; jangan menerapkan rilis lama.';
  end if;

end
$$;
