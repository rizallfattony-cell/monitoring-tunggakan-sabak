(function (root) {
  "use strict";

  const MAX_ROWS = 200000;
  const BATCH = 1000;
  const clean = value => String(value ?? "").trim().replace(/\s+/g, " ");
  const id = value => String(value ?? "").trim();
  const validId = value => /^\d{1,32}$/.test(value);
  const coordKey = p => p.latitude + "," + p.longitude;
  const validPoint = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon)
    && Math.abs(lat) <= 90 && lon >= -180 && lon < 180 && (lat !== 0 || lon !== 0);

  function number(value) {
    if (typeof value === "number") return value;
    const s = clean(value);
    return /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(s) ? Number(s.replace(",", ".")) : NaN;
  }

  function prepareMaster(rows) {
    const issues = [];
    const unique = new Map();
    const conflicts = new Set();
    let total = 0, duplicates = 0, invalid = 0;
    for (const row of rows) {
      if (++total > MAX_ROWS) throw Error("Batas per file 200.000 baris. Bagi file menjadi beberapa bagian.");
      const idpel = id(row.idpel);
      const nama = clean(row.nama);
      const latitude = number(row.latitude);
      const longitude = number(row.longitude);
      let reason = "";
      if (!validId(idpel)) reason = "IDPEL tidak valid";
      else if (!nama || nama.length > 255 || /[\u0000-\u001f\u007f]/.test(nama)) reason = "Nama tidak valid";
      else if (!validPoint(latitude, longitude)) reason = "Koordinat tidak valid";
      if (reason) {
        invalid++;
        issues.push({ ...row, reason });
        continue;
      }
      const point = { idpel, nama, latitude, longitude, line: row.line };
      const first = unique.get(idpel);
      if (!first) {
        unique.set(idpel, point);
      } else if (conflicts.has(idpel) || coordKey(first) !== coordKey(point) || first.nama !== nama) {
        if (!conflicts.has(idpel)) issues.push({ ...first, reason: "Konflik IDPEL" });
        conflicts.add(idpel);
        issues.push({ ...point, reason: "Konflik IDPEL" });
      } else {
        duplicates++;
        issues.push({ ...point, reason: "IDPEL berulang" });
      }
    }
    for (const key of conflicts) unique.delete(key);
    const points = Array.from(unique.values());
    return { total, points, issues, invalid, duplicates, conflicts: conflicts.size };
  }

  function parseIds(text) {
    const ids = String(text).trim().split(/[\s,;]+/).filter(Boolean);
    if (/^(idpel|id_pelanggan)$/i.test(ids[0])) ids.shift();
    if (ids.length > MAX_ROWS) throw Error("Maksimal 200.000 IDPEL per konversi.");
    return ids;
  }

  function match(inputs, points) {
    const seen = new Set();
    const counts = new Map();
    const stats = { total: inputs.length, found: 0, missing: 0, duplicate: 0, shared: 0 };
    const rows = inputs.map(input => {
      const idpel = id(input.idpel);
      const p = points.get(idpel);
      const row = { idpel, nama: input.nama || "", kolok: input.kolok || "" };
      if (seen.has(idpel)) {
        stats.duplicate++;
        return { ...row, ...p, status: "duplicate", reason: "IDPEL berulang" };
      }
      seen.add(idpel);
      if (!validId(idpel) || !p || !validPoint(p.latitude, p.longitude)) {
        stats.missing++;
        const reason = !validId(idpel) ? "IDPEL tidak valid" : p ? "Koordinat tidak valid" : "Tidak ditemukan";
        return { ...row, status: "missing", reason };
      }
      stats.found++;
      const key = coordKey(p);
      counts.set(key, (counts.get(key) || 0) + 1);
      return { ...row, ...p, status: "found", reason: "" };
    });
    for (const row of rows) {
      if (row.status === "found" && counts.get(coordKey(row)) > 1) {
        row.shared = true;
        row.reason = "Koordinat identik";
        stats.shared++;
      }
    }
    return { rows, stats };
  }

  function selectDebts(rows, selected) {
    return rows.filter(row => selected.has(row.kolok));
  }

  // A batch is committed before advancing the checkpoint. Replaying a lost response is harmless.
  async function saveBatches(points, offset, save, onCommit) {
    for (let i = offset; i < points.length; i += BATCH) {
      const batch = points.slice(i, i + BATCH).map(({ idpel, nama, latitude, longitude }) =>
        ({ idpel, nama, latitude, longitude }));
      const count = await save(batch);
      if (count !== batch.length) throw Error("Jumlah data tersimpan belum dikonfirmasi.");
      onCommit(i + count);
    }
  }

  function xmlText(value) {
    return String(value).replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  // GPX uses xsd:decimal, which doesn't allow an exponent near the equator.
  function decimal(value) {
    const [mantissa, shift] = String(Math.abs(value)).split("e-");
    return shift ? (value < 0 ? "-" : "") + "0." + "0".repeat(Number(shift) - 1) + mantissa.replace(".", "") : String(value);
  }

  function gpx(rows) {
    const parts = ['<?xml version="1.0" encoding="UTF-8"?>\n',
      '<gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="MONALISA">\n'];
    for (const row of rows) {
      if (row.status !== "found" || !validPoint(row.latitude, row.longitude)) continue;
      parts.push('  <wpt lat="' + decimal(row.latitude) + '" lon="' + decimal(row.longitude)
        + '"><name>' + xmlText(row.idpel + " - " + row.nama) + "</name></wpt>\n");
    }
    if (parts.length === 2) throw Error("Belum ada koordinat untuk diunduh.");
    parts.push("</gpx>\n");
    return parts.join("");
  }

  function fileName(officer, koloks, all, now = new Date()) {
    const slug = value => clean(value).toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");
    const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(now).replace(/-/g, "");
    const group = all && koloks.length > 1 ? "SEMUA" : koloks.map(k => slug(k) || "TANPA").join("-");
    const prefix = officer ? "DAFTUNG-" + slug(officer) + "-KOLOK-" + (group.length > 80 ? koloks.length + "-PILIHAN" : group) : "IDPEL";
    return prefix + "-" + date + ".gpx";
  }

  const api = { MAX_ROWS, BATCH, clean, id, validId, coordKey, prepareMaster, parseIds, match, selectDebts, saveBatches, gpx, fileName };
  if (typeof module !== "undefined") module.exports = api;
  else root.MonalisaGpx = api;
})(globalThis);
