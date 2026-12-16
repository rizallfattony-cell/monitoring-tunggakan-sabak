const { test } = require("node:test");
const assert = require("node:assert/strict");
const g = require("../gpx-core.js");

const sample = { idpel: "00123", nama: "A&B <UTARA>", latitude: -1.221639, longitude: 103.803897 };

test("validates bounds, preserves text IDs and quarantines all conflicting versions", () => {
  const result = g.prepareMaster([
    sample, { ...sample, latitude: "-1,221639" },
    { ...sample, idpel: "123" }, { ...sample, idpel: "123", longitude: 105 },
    { ...sample, idpel: "123", longitude: 106 },
    { ...sample, idpel: "124", longitude: -180, latitude: -90 },
    { ...sample, idpel: "125", longitude: 180 },
    { ...sample, idpel: "126", latitude: 90.1 },
    { ...sample, idpel: "127", latitude: 0, longitude: 0 },
    { ...sample, idpel: "128", latitude: "" },
    { ...sample, idpel: "129", longitude: "NaN" },
    { ...sample, idpel: "130", nama: "" }
  ]);
  assert.deepEqual(result.points.map(p => p.idpel), ["00123", "124"]);
  assert.equal(result.duplicates, 1);
  assert.equal(result.conflicts, 1);
  assert.equal(result.invalid, 6);
  assert.equal(result.issues.length + result.points.length, result.total);
});

test("paste, duplicate IDs, identical coordinates, invalid master and decimal waypoint format", () => {
  const ids = g.parseIds("IDPEL\r\n00123\t123;00123,111\n222 333");
  const points = new Map([["00123", sample], ["123", { ...sample, idpel: "123" }],
    ["111", { ...sample, idpel: "111", longitude: -1e-7 }],
    ["222", { ...sample, idpel: "222", latitude: 0, longitude: 0 }]]);
  const result = g.match(ids.map(idpel => ({ idpel })), points);
  assert.deepEqual(result.stats, { total: 6, found: 3, duplicate: 1, missing: 2, shared: 2 });
  const xml = g.gpx(result.rows);
  assert.equal(xml.match(/<wpt /g).length, 3);
  assert.match(xml, /00123 - A&amp;B &lt;UTARA&gt;/);
  assert.match(xml, /lon="-0.0000001"/);
  assert.doesNotMatch(xml, /<trk|<rte|222 - /);
  assert.throws(() => g.gpx([]));
  assert.equal(g.fileName("Adri", ["A"], false, new Date("2026-12-15T17:01Z")), "DAFTUNG-ADRI-KOLOK-A-20261216.gpx");
});

test("resumes only from confirmed batches after a dropped response", async () => {
  const rows = Array.from({ length: 2001 }, (_, i) => ({ ...sample, idpel: String(i) }));
  let confirmed = 0;
  const database = new Map();
  const save = async points => {
    for (const p of points) database.set(p.idpel, p);
    if (database.size === 2000 && !retry) throw Error("disconnected");
    return points.length;
  };
  const commit = offset => { confirmed = offset; };
  let retry = false;
  await assert.rejects(g.saveBatches(rows, 0, save, commit), /disconnected/);
  assert.equal(confirmed, 1000);
  await assert.rejects(g.saveBatches(rows, confirmed, async () => 0, commit), /dikonfirmasi/);
  assert.equal(confirmed, 1000);
  retry = true;
  await g.saveBatches(rows, confirmed, save, commit);
  assert.equal(confirmed, rows.length);
  assert.equal(database.size, rows.length);
});
