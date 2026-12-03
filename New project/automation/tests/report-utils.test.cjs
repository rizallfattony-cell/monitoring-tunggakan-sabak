const test = require("node:test");
const assert = require("node:assert/strict");
const { getDateKey, hasSentForDate, parseRupiahLine, shouldRolloverSaldo, validateReport } = require("../report-utils.cjs");

const REPORT = `*LAPORAN HARIAN ULP MUARA SABAK*
*Kamis, 03 Desember 2026*

Saldo Awal : Rp 6.377.895.824
Target Saldo Akhir : Rp 10.911.109

Total Realisasi Lunas Harian : Rp 519.625.554

Saldo saat ini : Rp 5.858.270.270

GAP Terhadap Target : Rp 5.847.359.161`;

test("membaca nominal rupiah dari laporan", () => {
  assert.equal(parseRupiahLine(REPORT, "Saldo Awal"), 6377895824);
  assert.equal(parseRupiahLine(REPORT, "Saldo saat ini"), 5858270270);
});

test("menerima laporan lengkap dengan impor EIS hari yang sama", () => {
  const now = new Date("2026-12-03T09:15:00.000Z");
  const result = validateReport({
    report: REPORT,
    source: { importedAt: "2026-12-03T09:10:00.000Z" },
    timezone: "Asia/Jakarta",
    now,
  });
  assert.equal(result.ok, true);
  assert.equal(result.dateKey, "2026-12-03");
});

test("menolak impor EIS dari hari sebelumnya", () => {
  const result = validateReport({
    report: REPORT,
    source: { importedAt: "2026-12-02T08:00:00.000Z" },
    timezone: "Asia/Jakarta",
    now: new Date("2026-12-03T09:15:00.000Z"),
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(" "), /bukan hasil impor hari ini/);
});

test("mencegah pengiriman kedua pada tanggal yang sama", () => {
  const ledger = { sent: [{ dateKey: "2026-12-03", status: "sent" }] };
  assert.equal(hasSentForDate(ledger, getDateKey(new Date("2026-12-03T09:15:00.000Z"), "Asia/Jakarta")), true);
});

test("memindahkan Saldo Akhir menjadi Saldo Awal hanya pada hari baru", () => {
  const now = new Date("2026-12-03T09:15:00.000Z");
  assert.equal(shouldRolloverSaldo({ importedAt: "2026-12-02T08:00:00.000Z" }, now), true);
  assert.equal(shouldRolloverSaldo({ importedAt: "2026-12-03T01:00:00.000Z" }, now), false);
  assert.equal(shouldRolloverSaldo(null, now), false);
});
