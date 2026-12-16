"use strict";
importScripts("./gpx-core.js", "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js");

const core = self.MonalisaGpx;
const header = value => core.clean(value).toUpperCase().replace(/[\s_]+/g, "");
const aliases = {
  idpel: ["IDPEL", "IDPELANGGAN"],
  nama: ["NAMA", "NAMAPELANGGAN"],
  latitude: ["LATITUDE", "LAT"],
  longitude: ["LONGITUDE", "LON", "LONG", "LNG"]
};

function* readRows(sheet, master) {
  if (!sheet?.["!ref"]) throw Error("Lembar pertama kosong.");
  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const fields = master ? Object.keys(aliases) : ["idpel"];
  let start = range.s.r;
  const columns = {};
  for (; start <= Math.min(range.e.r, range.s.r + 50); start++) {
    const names = (sheet[start] || []).map(cell => header(cell?.v));
    const idColumn = names.findIndex(name => aliases.idpel.includes(name));
    if (idColumn < 0) continue;
    for (const field of fields) {
      columns[field] = names.findIndex(name => aliases[field].includes(name));
      if (columns[field] < 0) throw Error("Kolom " + field.toUpperCase() + " tidak ditemukan.");
    }
    break;
  }
  if (columns.idpel == null) {
    if (master || range.s.c !== range.e.c) throw Error("Header IDPEL tidak ditemukan di lembar pertama.");
    columns.idpel = range.s.c;
    start = range.s.r - 1;
  }
  for (let r = start + 1; r <= range.e.r; r++) {
    if ((r - start) % 5000 === 0) self.postMessage({ progress: Math.round(100 * (r - start) / (range.e.r - start)) });
    const cells = sheet[r];
    if (!cells) continue;
    const row = { line: r + 1 };
    for (const field of fields) {
      const cell = cells[columns[field]];
      const value = cell?.v ?? "";
      if (cell?.t === "e" || cell?.t === "b" || (cell?.t === "n" && cell.z && XLSX.SSF.is_date(cell.z))) {
        row[field] = "#ERROR";
      } else if (field === "idpel" && typeof value === "number") {
        // Preserve masks such as 000000000000; do not trust rounded scientific display text.
        row.idpel = Number.isSafeInteger(value) && value >= 0 && value < 1e15
          ? (/^0+$/.test(cell.z) ? String(value).padStart(cell.z.length, "0") : String(value))
          : "Angka Excel tidak presisi (baris " + (r + 1) + ")";
      } else {
        row[field] = value;
      }
    }
    if (fields.some(key => core.clean(row[key]))) yield row;
  }
}

self.onmessage = async ({ data: { file, master } }) => {
  try {
    const buffer = await file.arrayBuffer();
    const csv = /\.csv$/i.test(file.name);
    const book = XLSX.read(csv ? new TextDecoder().decode(buffer) : buffer, {
      type: csv ? "string" : "array", dense: true, raw: true, sheets: 0,
      cellText: false, cellNF: true, cellFormula: false, cellHTML: false
    });
    const rows = readRows(book.Sheets[book.SheetNames[0]], master);
    if (master) {
      const result = core.prepareMaster(rows);
      let hash = "";
      if (crypto.subtle) {
        const digest = await crypto.subtle.digest("SHA-256", buffer);
        hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      }
      self.postMessage({ result, hash });
    } else {
      const ids = [];
      for (const row of rows) {
        if (ids.length >= core.MAX_ROWS) throw Error("Batas 200.000 IDPEL terlampaui.");
        // A malformed cell must not split into multiple customers when pasted into the textarea.
        const idpel = core.id(row.idpel);
        ids.push(/[\s,;]/.test(idpel) ? "#IDPEL-BARIS-" + row.line : idpel);
      }
      if (!ids.length) throw Error("Tidak ada IDPEL di file.");
      self.postMessage({ ids });
    }
  } catch (error) {
    self.postMessage({ error: error.message || "File tidak dapat dibaca." });
  }
};
