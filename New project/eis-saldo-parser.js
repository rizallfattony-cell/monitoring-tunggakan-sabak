(function initEisSaldoParser(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.MonalisaEisSaldo = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createEisSaldoParser() {
  const GROUPS = ["0", "3", "4"];

  function parseAmount(value) {
    const digits = String(value ?? "").replace(/[^0-9]/g, "");
    return digits ? Number(digits) : NaN;
  }

  function normalizePivotMarkers(value) {
    return String(value ?? "")
      .replace(/\[(?:collapse|expand)\]\s*(?=\d+\s+BERJALAN\b)/gi, "")
      .replace(/\b(?:collapse|expand)\s*[:\-]?\s*(?=\d+\s+BERJALAN\b)/gi, "");
  }

  function splitCells(line) {
    const trimmed = String(line || "").trim();
    if (!trimmed) return [];
    if (trimmed.includes("\t")) return trimmed.split("\t").map((cell) => cell.trim()).filter(Boolean);
    return trimmed.split(/\s{2,}/).map((cell) => cell.trim()).filter(Boolean);
  }

  function findRowFromCells(lines, group) {
    for (const line of lines) {
      const cells = splitCells(line);
      const groupIndex = cells.findIndex((cell) => cell === group);
      if (groupIndex < 0) continue;

      const tail = cells.slice(groupIndex + 1);
      const runningIndex = tail.findIndex((cell) => /^BERJALAN$/i.test(cell));
      if (runningIndex < 0) continue;

      const numericCells = tail.slice(runningIndex + 1)
        .map((cell) => ({ raw: cell, value: parseAmount(cell) }))
        .filter((cell) => Number.isFinite(cell.value));
      if (numericCells.length < 2) continue;

      return {
        group,
        account: "BERJALAN",
        sheets: numericCells[0].value,
        rpptl: numericCells[1].value,
        raw: line.trim(),
      };
    }
    return null;
  }

  function findRowFromText(text, group) {
    const pattern = new RegExp(`(?:^|\\s)${group}\\s+BERJALAN\\s+([0-9.,]+)\\s+([0-9.,]+)`, "im");
    const match = String(text || "").match(pattern);
    if (!match) return null;
    return {
      group,
      account: "BERJALAN",
      sheets: parseAmount(match[1]),
      rpptl: parseAmount(match[2]),
      raw: match[0].trim(),
    };
  }

  function parse(text) {
    const source = normalizePivotMarkers(text).trim();
    if (!source) {
      return { ok: false, rows: {}, values: null, errors: ["Data EIS belum ditempel."] };
    }

    const lines = source.split(/\r?\n/).filter((line) => line.trim());
    const rows = {};
    for (const group of GROUPS) {
      rows[group] = findRowFromCells(lines, group) || findRowFromText(source, group);
    }

    const missing = GROUPS.filter((group) => !rows[group]);
    if (missing.length) {
      return {
        ok: false,
        rows,
        values: null,
        errors: [`Baris RPPTL Kogol ${missing.join(", ")} belum ditemukan.`],
      };
    }

    return {
      ok: true,
      rows,
      values: {
        kogol0Berjalan: rows["0"].rpptl,
        kogol0Tunggakan: 0,
        kogol3Perkantoran: rows["3"].rpptl,
        kogol3Pju: 0,
        kogol4: rows["4"].rpptl,
      },
      errors: [],
    };
  }

  return { parse, parseAmount };
});
