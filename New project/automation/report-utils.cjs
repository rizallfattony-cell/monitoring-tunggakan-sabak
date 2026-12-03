const crypto = require("node:crypto");

function parseRupiahLine(report, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = String(report || "").match(new RegExp(`^${escaped}\\s*:\\s*Rp\\s*(-?[0-9.]+)`, "im"));
  if (!match) return NaN;
  const negative = match[1].startsWith("-");
  const digits = match[1].replace(/[^0-9]/g, "");
  if (!digits) return NaN;
  return Number(digits) * (negative ? -1 : 1);
}

function getDateKey(value = new Date(), timezone = "Asia/Jakarta") {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function hashReport(report) {
  return crypto.createHash("sha256").update(String(report || "").trim()).digest("hex");
}

function validateReport({ report, source, timezone = "Asia/Jakarta", now = new Date() }) {
  const errors = [];
  const text = String(report || "").trim();
  const saldoAwal = parseRupiahLine(text, "Saldo Awal");
  const target = parseRupiahLine(text, "Target Saldo Akhir");
  const saldoSaatIni = parseRupiahLine(text, "Saldo saat ini");

  if (!text.startsWith("*LAPORAN HARIAN ULP MUARA SABAK*")) errors.push("Format laporan harian tidak dikenali.");
  if (!Number.isFinite(saldoAwal) || saldoAwal <= 0) errors.push("Saldo Awal belum valid.");
  if (!Number.isFinite(target) || target <= 0) errors.push("Target Saldo Akhir belum valid.");
  if (!Number.isFinite(saldoSaatIni) || saldoSaatIni <= 0) errors.push("Saldo saat ini belum valid.");

  if (!source?.importedAt) {
    errors.push("Sumber Saldo Akhir EIS belum tercatat.");
  } else {
    const importedAt = new Date(source.importedAt);
    if (Number.isNaN(importedAt.getTime())) {
      errors.push("Waktu impor EIS tidak valid.");
    } else if (getDateKey(importedAt, timezone) !== getDateKey(now, timezone)) {
      errors.push("Data EIS bukan hasil impor hari ini.");
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    values: { saldoAwal, target, saldoSaatIni },
    dateKey: getDateKey(now, timezone),
    hash: hashReport(text),
  };
}

function hasSentForDate(ledger, dateKey) {
  return Array.isArray(ledger?.sent) && ledger.sent.some((entry) => entry.dateKey === dateKey && entry.status === "sent");
}

function shouldRolloverSaldo(source, now = new Date(), timezone = "Asia/Jakarta") {
  if (!source?.importedAt) return false;
  const importedAt = new Date(source.importedAt);
  if (Number.isNaN(importedAt.getTime())) return false;
  return getDateKey(importedAt, timezone) !== getDateKey(now, timezone);
}

module.exports = { getDateKey, hashReport, hasSentForDate, parseRupiahLine, shouldRolloverSaldo, validateReport };

