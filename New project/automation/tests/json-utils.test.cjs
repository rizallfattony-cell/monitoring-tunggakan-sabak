const test = require("node:test");
const assert = require("node:assert/strict");
const { parseJson } = require("../json-utils.cjs");

test("membaca JSON UTF-8 biasa", () => {
  assert.deepEqual(parseJson('{"sendMode":"dry-run"}'), { sendMode: "dry-run" });
});

test("membaca JSON dengan BOM dari Windows PowerShell", () => {
  assert.deepEqual(parseJson('\uFEFF{"sendMode":"dry-run"}'), { sendMode: "dry-run" });
});
