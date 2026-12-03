const test = require("node:test");
const assert = require("node:assert/strict");
const { parse } = require("../eis-saldo-parser.js");

const EIS_TSV = `UNITUP\tKOGOL\tREK\tLEMBAR\tRPPTL\tRPBPJU\tRPPPN\tRPMAT\tRPLAIN2\tRPTAG\tRPBK
14390\t0\tBERJALAN\t19,106\t5,189,862,052\t473,904,744\t4,225,962\t0\t3,275,335\t5,671,268,093\t0
\t1\tBERJALAN\t34\t57,395,443\t0\t0\t0\t0\t57,395,443\t0
\t1\tTUNGGAKAN\t255\t451,211,574\t0\t0\t0\t0\t451,211,574\t0
\t2\tBERJALAN\t41\t106,930,328\t0\t464,753\t0\t57,650\t107,452,731\t0
\t3\tBERJALAN\t525\t610,912,292\t0\t3,497,052\t0\t28,895,922\t643,305,266\t0
\t4\tBERJALAN\t14\t16,528,823\t1,652,883\t0\t0\t0\t18,181,706\t0`;

test("membaca RPPTL Kogol 0, 3, dan 4 dari tabel EIS", () => {
  const result = parse(EIS_TSV);
  assert.equal(result.ok, true);
  assert.deepEqual(result.values, {
    kogol0Berjalan: 5189862052,
    kogol0Tunggakan: 0,
    kogol3Perkantoran: 610912292,
    kogol3Pju: 0,
    kogol4: 16528823,
  });
});

test("menolak data yang belum memuat semua Kogol wajib", () => {
  const result = parse("0  BERJALAN  19,106  5,189,862,052");
  assert.equal(result.ok, false);
  assert.match(result.errors[0], /Kogol 3, 4/);
});

test("mendukung hasil salin yang hanya dipisahkan spasi", () => {
  const result = parse(`0 BERJALAN 19,106 5,189,862,052\n3 BERJALAN 525 610,912,292\n4 BERJALAN 14 16,528,823`);
  assert.equal(result.ok, true);
  assert.equal(result.values.kogol3Perkantoran, 610912292);
});

test("mendukung penanda Collapse pada hasil salin pivot EIS", () => {
  const result = parse(`[Collapse]0 BERJALAN 19,383 5,797,412,327 474,749,350 4,690,000 0 3,320,000
[Collapse]3 BERJALAN 522 610,748,648 0 3,497,052 0 28,895,922
643,141,622 0
[Collapse]4 BERJALAN 11 16,355,003 1,635,501 0 0 0
17,990,504 0
14390 Total 19,916 6,424,535,978 474,749,350 8,187,767 0 32,217,465`);

  assert.equal(result.ok, true);
  assert.deepEqual(result.values, {
    kogol0Berjalan: 5797412327,
    kogol0Tunggakan: 0,
    kogol3Perkantoran: 610748648,
    kogol3Pju: 0,
    kogol4: 16355003,
  });
});
