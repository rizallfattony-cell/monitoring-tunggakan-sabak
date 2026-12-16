const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require("@electric-sql/pglite");
const core = require("../gpx-core.js");
const sql = file => readFileSync(path.resolve(__dirname, "..", file), "utf8");

async function run() {
  const db = new PGlite();
  const value = async (query, args) => Object.values((await db.query(query, args)).rows[0])[0];
  const save = batch => value("select gpx_save_points($1::jsonb)", [JSON.stringify(batch)]);
  const lookup = ids => value("select gpx_lookup($1::text[])", [ids]);
  const debts = () => value("select gpx_daftung(array['ADRI'])");
  const stats = () => value("select gpx_master_stats()");
  const admin = "11111111-1111-4111-8111-111111111111";
  const staff = "22222222-2222-4222-8222-222222222222";
  try {
    await db.exec("create role authenticated; create role anon; create schema auth;" +
      "create table auth.users(id uuid primary key);" +
      "create function auth.uid() returns uuid language sql stable as $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;");
    await db.exec(sql("New project/supabase-schema-step-1-tables.sql"));
    const migration = sql("supabase-schema-step-30-gpx.sql");
    await db.exec(migration);
    await db.exec(migration);
    await db.exec("insert into auth.users values ('" + admin + "'), ('" + staff + "');" +
      "insert into monitoring_profiles(user_id,email,role) values ('" + admin + "','a@test','admin'), ('" + staff + "','s@test','petugas');" +
      "insert into monitoring_remaining_customers(report_id,petugas,idpel,kolok,rptag,uploaded_at) values " +
      "('main','adri','0001','A',100,'2026-12-16T09:00Z')," +
      "('main','ADRI','0002','B',50,'2026-12-16T09:00Z')," +
      "('main','ADRI','0003','A',0,'2026-12-16T09:00Z')," +
      "('main','ADRI','0004','A',10,'2026-12-16T09:00Z')," +
      "('main','OTHER','0004','A',10,'2026-12-16T09:00Z')," +
      "('archive','ADRI','0005','A',5,'2026-12-16T09:00Z');" +
      "insert into monitoring_app_state(id,payload) values ('debt-update-signal','" +
      JSON.stringify({ count: 5, uploadedAt: "2026-12-16T09:00:00.000Z" }) + "');" +
      "set role authenticated; set request.jwt.claim.sub='" + admin + "'");
    const published = await debts();
    assert.deepEqual(published.rows.map(r => r.idpel).sort(), ["0001", "0002"]);
    assert.deepEqual(core.selectDebts(published.rows, new Set(["A"])).map(r => r.idpel), ["0001"]);
    const n = process.argv.includes("--large") ? 200000 : 2001;
    const points = Array.from({ length: n }, (_, i) => ({
      idpel: String(i + 1).padStart(4, "0"), nama: "Uji & " + i, latitude: -1.234567, longitude: 103.88
    }));
    await core.saveBatches(points, 0, save, () => {});
    assert.equal((await stats()).total, n);
    assert.equal((await lookup(points.slice(0, 1000).map(p => p.idpel))).length, 1000);
    const changed = { ...points[0], nama: "Updated", longitude: -74.012 };
    await save([changed]);
    await save([changed]);
    assert.equal((await stats()).total, n);
    assert.deepEqual(await lookup(["0001"]), [changed]);
    assert.deepEqual(await lookup(["0002"]), [points[1]]);
    await assert.rejects(save([{ ...changed, latitude: 0, longitude: 0 }]), { code: "23514" });
    await assert.rejects(save(points.slice(0, 1001)), /Batch/);
    await db.exec("reset role; delete from monitoring_remaining_customers where idpel = '0001'; set role authenticated");
    await assert.rejects(debts(), /belum lengkap/);
    await db.exec("reset role; delete from monitoring_app_state; set role authenticated");
    await assert.rejects(debts(), /Belum ada publikasi/);
    await db.exec("set request.jwt.claim.sub='" + staff + "'");
    assert.equal(await value("select count(*)::int from monitoring_gpx_points"), 0);
    for (const f of [stats, debts, () => lookup(["0001"]), () => save([changed]),
      () => db.exec("delete from monitoring_gpx_points")]) await assert.rejects(f(), { code: "42501" });
    await db.exec("reset role; set role anon");
    await assert.rejects(stats(), { code: "42501" });
    await assert.rejects(db.exec("select * from monitoring_gpx_points"), { code: "42501" });
    console.log("PostgreSQL: %d unique rows, upsert, publication, Daftung & access controls OK", n);
  } finally {
    await db.close();
  }
}

run().catch(e => { console.error(e.message, e.stack?.slice(0, 800)); process.exitCode = 1; });
