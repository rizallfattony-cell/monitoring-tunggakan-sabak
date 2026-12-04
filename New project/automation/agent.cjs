const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright-core");
const { readJsonFile } = require("./json-utils.cjs");
const { hasSentForDate, shouldRolloverSaldo, validateReport } = require("./report-utils.cjs");
const { parse: parseEisSaldo } = require("../eis-saldo-parser.js");

const root = __dirname;
const configPath = path.join(root, "config.json");
const eisCredentialPath = path.join(root, "eis-credential.xml");
const dataDir = path.join(root, ".data");
const profileDir = path.join(root, ".profile");
const logDir = path.join(root, "logs");
const ledgerPath = path.join(dataDir, "send-ledger.json");
const args = new Set(process.argv.slice(2));

function ensureDirectory(directory) {
  fs.mkdirSync(directory, { recursive: true });
}

function readJson(file, fallback) {
  return readJsonFile(file, fallback);
}

function writeJson(file, value) {
  ensureDirectory(path.dirname(file));
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function log(message, details) {
  const line = `[${new Date().toISOString()}] ${message}${details ? ` ${JSON.stringify(details)}` : ""}`;
  console.log(line);
  ensureDirectory(logDir);
  fs.appendFileSync(path.join(logDir, "agent.log"), `${line}\n`, "utf8");
}

function loadConfig() {
  if (!fs.existsSync(configPath)) {
    throw new Error("config.json belum ada. Jalankan setup-agent.ps1 terlebih dahulu.");
  }
  const config = readJson(configPath, {});
  if (!config.monalisaUrl) throw new Error("monalisaUrl belum diatur.");
  if (!config.whatsappGroupName || /GANTI DENGAN/i.test(config.whatsappGroupName)) {
    throw new Error("whatsappGroupName belum diatur di config.json.");
  }
  if (!fs.existsSync(config.chromePath)) throw new Error(`Chrome tidak ditemukan: ${config.chromePath}`);
  config.eisUrl = config.eisUrl || "http://10.72.35.11/eis/default.aspx";
  config.eisAutoImport = config.eisAutoImport !== false;
  return config;
}

async function waitForOperator(message) {
  if (!process.stdin.isTTY) return;
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  await new Promise((resolve) => prompt.question(message, resolve));
  prompt.close();
}

async function findVisibleText(page, text, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      const matches = frame.getByText(text, { exact: true });
      const count = Math.min(await matches.count().catch(() => 0), 20);
      for (let index = 0; index < count; index += 1) {
        const match = matches.nth(index);
        if (await match.isVisible().catch(() => false)) return match;
      }
    }
    await page.waitForTimeout(250);
  }
  throw new Error(`Kontrol EIS tidak ditemukan: ${text}`);
}

async function findEisLoadButton(page, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      const candidates = [
        frame.getByRole("button", { name: /load data/i }).first(),
        frame.locator('input[value*="Load Data" i]').first(),
        frame.getByText("Load Data", { exact: true }).first(),
      ];
      for (const candidate of candidates) {
        if (await candidate.isVisible().catch(() => false)) return candidate;
      }
    }
    await page.waitForTimeout(250);
  }
  return null;
}

async function hasVisibleEisLogin(page) {
  if (/login\.aspx/i.test(page.url())) return true;
  for (const frame of page.frames()) {
    if (await frame.locator('input[type="password"]').first().isVisible().catch(() => false)) return true;
  }
  return false;
}

function readEisCredential() {
  if (!fs.existsSync(eisCredentialPath)) {
    throw new Error("Kredensial EIS belum disiapkan. Jalankan .\\setup-eis-credential.ps1.");
  }
  const escapedPath = eisCredentialPath.replace(/'/g, "''");
  const script = [
    `$credential = Import-Clixml -LiteralPath '${escapedPath}'`,
    "$payload = [pscustomobject]@{ username = $credential.UserName; password = $credential.GetNetworkCredential().Password }",
    "$payload | ConvertTo-Json -Compress",
  ].join("; ");
  const output = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    encoding: "utf8",
    windowsHide: true,
  });
  return JSON.parse(output.replace(/^\uFEFF/, "").trim());
}

async function findEisLoginForm(page) {
  for (const frame of page.frames()) {
    const password = frame.locator('input[type="password"]').first();
    if (!await password.isVisible().catch(() => false)) continue;
    const usernameCandidates = [
      frame.locator('input[id*="user" i]').first(),
      frame.locator('input[name*="user" i]').first(),
      frame.locator('input[type="text"]').first(),
    ];
    const buttonCandidates = [
      frame.locator('input[value*="login" i]').first(),
      frame.getByRole("button", { name: /login|masuk/i }).first(),
      frame.locator('input[type="submit"], button[type="submit"]').first(),
    ];
    let visibleUsername = null;
    for (const candidate of usernameCandidates) {
      if (await candidate.isVisible().catch(() => false)) {
        visibleUsername = candidate;
        break;
      }
    }
    let visibleButton = null;
    for (const candidate of buttonCandidates) {
      if (await candidate.isVisible().catch(() => false)) {
        visibleButton = candidate;
        break;
      }
    }
    if (visibleUsername && visibleButton) return { username: visibleUsername, password, button: visibleButton };
  }
  return null;
}

async function loginEis(page, timeout) {
  const controls = await findEisLoginForm(page);
  if (!controls) throw new Error("Form login EIS tidak dapat dikenali.");
  const credential = readEisCredential();
  await controls.username.fill(credential.username);
  await controls.password.fill(credential.password);
  await controls.button.click();

  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (!await hasVisibleEisLogin(page)) {
      await page.waitForTimeout(1500);
      log("Login EIS otomatis berhasil.", { username: credential.username });
      return;
    }
    await page.waitForTimeout(500);
  }
  await page.screenshot({ path: path.join(logDir, "eis-login-failed.png"), fullPage: false }).catch(() => {});
  throw new Error("Login EIS otomatis gagal. Periksa User ID dan password melalui setup-eis-credential.ps1.");
}

async function collectEisText(page) {
  const texts = [];
  for (const frame of page.frames()) {
    const text = await frame.locator("body").innerText().catch(() => "");
    if (text) texts.push(text);
  }
  return texts.join("\n");
}

function normalizeEisText(source) {
  return String(source || "")
    .replace(/\[(?:collapse|expand)\]\s*(?=\d+\s+BERJALAN\b)/gi, "")
    .replace(/\b(?:collapse|expand)\s*[:\-]?\s*(?=\d+\s+BERJALAN\b)/gi, "");
}

function buildEisImportText(values) {
  return [
    `0 BERJALAN 0 ${values.kogol0Berjalan}`,
    `3 BERJALAN 0 ${values.kogol3Perkantoran}`,
    `4 BERJALAN 0 ${values.kogol4}`,
  ].join("\n");
}

function createEisReloginError() {
  const error = new Error("Sesi EIS meminta login ulang.");
  error.code = "EIS_RELOGIN_REQUIRED";
  return error;
}

async function recoverEisLogin(page, timeout) {
  log("Sesi EIS habis saat membuka menu. Reload dan login ulang.");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  if (await hasVisibleEisLogin(page)) await loginEis(page, timeout);
}

async function revealEisSubmenu(page, parentText, childText, timeout) {
  const parent = await findVisibleText(page, parentText, timeout);
  await parent.hover();
  await page.waitForTimeout(500);
  if (await hasVisibleEisLogin(page)) throw createEisReloginError();

  let child = await findVisibleText(page, childText, 3000).catch(() => null);
  if (child) return child;

  await parent.click({ force: true });
  await page.waitForTimeout(500);
  if (await hasVisibleEisLogin(page)) throw createEisReloginError();
  child = await findVisibleText(page, childText, timeout);
  return child;
}

async function readEisSaldo(context, config) {
  const timeout = Number(config.navigationTimeoutMs || 60000);
  const page = await context.newPage();
  page.setDefaultTimeout(timeout);
  await page.goto(config.eisUrl, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);

  if (await hasVisibleEisLogin(page)) await loginEis(page, timeout);

  let loadButton = await findEisLoadButton(page, 3000);
  for (let attempt = 1; !loadButton && attempt <= 3; attempt += 1) {
    try {
      if (await hasVisibleEisLogin(page)) await recoverEisLogin(page, timeout);
      await revealEisSubmenu(page, "PIUTANG", "SALDO", timeout);
      await revealEisSubmenu(page, "SALDO", "SALDO LANCAR", timeout);
      const currentBalance = await revealEisSubmenu(page, "SALDO LANCAR", "SALDO SAAT INI", timeout);
      await currentBalance.click({ force: true });
      await page.waitForTimeout(750);
      if (await hasVisibleEisLogin(page)) throw createEisReloginError();
      loadButton = await findEisLoadButton(page, timeout);
    } catch (error) {
      if (error.code === "EIS_RELOGIN_REQUIRED" && attempt < 3) {
        await recoverEisLogin(page, timeout);
        continue;
      }
      await page.screenshot({ path: path.join(logDir, "eis-navigation-failed.png"), fullPage: false }).catch(() => {});
      throw error;
    }
  }

  if (!loadButton) throw new Error("Tombol Load Data EIS tidak ditemukan.");
  await loadButton.click();
  log("Load Data EIS dijalankan.");

  const deadline = Date.now() + Math.max(timeout, 120000);
  let lastError = "Tabel saldo EIS belum terbaca.";
  while (Date.now() < deadline) {
    const source = await collectEisText(page);
    const result = parseEisSaldo(normalizeEisText(source));
    if (result.ok) {
      log("Saldo EIS berhasil dibaca.", result.values);
      return { page, source, values: result.values, importText: buildEisImportText(result.values) };
    }
    lastError = result.errors?.join(" ") || lastError;
    await page.waitForTimeout(1000);
  }

  await page.screenshot({ path: path.join(logDir, "eis-table-not-found.png"), fullPage: false }).catch(() => {});
  throw new Error(`Data EIS gagal dibaca: ${lastError}`);
}

async function openMonalisaReport(context, config, eisSaldo = null) {
  const page = await context.newPage();
  page.setDefaultTimeout(Number(config.navigationTimeoutMs || 60000));
  await page.goto(config.monalisaUrl, { waitUntil: "domcontentloaded" });
  await page.locator("#authSessionLoader").waitFor({ state: "hidden", timeout: Number(config.navigationTimeoutMs || 60000) }).catch(() => {});

  if (await page.locator("#authGate:not([hidden])").count()) {
    throw new Error("Sesi MONALISA belum login. Jalankan npm run setup-session.");
  }

  await page.locator("#appShell:not([hidden])").waitFor({ state: "visible" });
  await page.waitForFunction(() => typeof switchTab === "function");
  await page.evaluate(() => switchTab("saldo-rata"));
  await page.locator('[data-tab-panel="saldo-rata"]:not([hidden])').waitFor({ state: "visible" });
  await page.locator("#saldoAverageReportText").waitFor({ state: "visible" });

  if (eisSaldo) {
    const currentSaldo = await page.evaluate(() => ({
      source: typeof state !== "undefined" ? state.saldoAkhirRataRata?.source || null : null,
      akhir: typeof state !== "undefined" ? { ...state.saldoAkhirRataRata?.akhir } : null,
    }));
    if (shouldRolloverSaldo(currentSaldo.source, new Date(), config.timezone || "Asia/Jakarta")) {
      await page.locator("#useEndingAsBeginningButton").click();
      await page.waitForFunction((expected) => {
        const awal = typeof state !== "undefined" ? state.saldoAkhirRataRata?.awal : null;
        return awal && Object.entries(expected).every(([key, value]) => Number(awal[key]) === Number(value));
      }, currentSaldo.akhir);
      log("Saldo Akhir hari sebelumnya dijadikan Saldo Awal hari ini.");
    }

    await page.locator("#saldoEisPasteInput").fill(eisSaldo.importText);
    await page.locator("#parseSaldoEisButton").click();
    await page.waitForFunction((expected) => {
      const values = typeof state !== "undefined" ? state.eisSaldoPreview?.values : null;
      return values
        && Number(values.kogol0Berjalan) === Number(expected.kogol0Berjalan)
        && Number(values.kogol3Perkantoran) === Number(expected.kogol3Perkantoran)
        && Number(values.kogol4) === Number(expected.kogol4);
    }, eisSaldo.values);
    await page.locator("#applySaldoEisButton:enabled").click();
    await page.waitForFunction((expected) => {
      const saldo = typeof state !== "undefined" ? state.saldoAkhirRataRata : null;
      return saldo?.source?.importedAt
        && Number(saldo.akhir?.kogol0Berjalan) === Number(expected.kogol0Berjalan)
        && Number(saldo.akhir?.kogol3Perkantoran) === Number(expected.kogol3Perkantoran)
        && Number(saldo.akhir?.kogol4) === Number(expected.kogol4);
    }, eisSaldo.values);
    await page.waitForTimeout(3000);
    log("Saldo EIS diterapkan otomatis ke MONALISA.", eisSaldo.values);
  }

  const payload = await page.evaluate(() => ({
    report: document.querySelector("#saldoAverageReportText")?.value || "",
    source: typeof state !== "undefined" ? state.saldoAkhirRataRata?.source || null : null,
  }));
  return { page, ...payload };
}

async function findWhatsappSearch(page, timeout) {
  const candidates = [
    { name: "side-role", locator: page.locator('#side [contenteditable="true"][role="textbox"]').first() },
    { name: "side-tab", locator: page.locator('#side [contenteditable="true"][data-tab="3"]').first() },
    { name: "accessible-search", locator: page.getByRole("textbox", { name: /search|cari/i }).first() },
    { name: "search-input", locator: page.locator('input[placeholder*="search" i], input[placeholder*="cari" i], input[aria-label*="search" i], input[aria-label*="cari" i], input[type="search"]').first() },
  ];

  try {
    const match = await Promise.any(candidates.map(async (candidate) => {
      await candidate.locator.waitFor({ state: "visible", timeout });
      return candidate;
    }));
    log("Kolom pencarian WhatsApp ditemukan.", { selector: match.name });
    return match.locator;
  } catch (error) {
    throw new Error("Kolom pencarian WhatsApp tidak ditemukan. Periksa sesi WhatsApp Web.");
  }
}

function getWhatsappComposer(page) {
  return page.locator('#main footer [contenteditable="true"][role="textbox"], #main footer [contenteditable="true"], footer [contenteditable="true"][role="textbox"], footer [contenteditable="true"]').last();
}

function getExactWhatsappGroup(scope, groupName) {
  const byTitle = scope.locator(`span[title=${JSON.stringify(groupName)}]`);
  const byExactText = scope.getByText(groupName, { exact: true });
  return byTitle.or(byExactText).first();
}

async function useOpenWhatsappGroup(page, groupName) {
  const header = page.locator("#main header");
  const exactGroup = getExactWhatsappGroup(header, groupName);
  const composer = getWhatsappComposer(page);
  try {
    await Promise.all([
      exactGroup.waitFor({ state: "visible", timeout: 10000 }),
      composer.waitFor({ state: "visible", timeout: 10000 }),
    ]);
    log("Grup WhatsApp tujuan sudah terbuka.", { group: groupName });
    return composer;
  } catch (error) {
    return null;
  }
}

async function selectVisibleWhatsappGroup(page, groupName) {
  const chatList = page.locator("#pane-side");
  const exactGroup = getExactWhatsappGroup(chatList, groupName);
  try {
    await exactGroup.waitFor({ state: "visible", timeout: 10000 });
    await exactGroup.click();
    const composer = getWhatsappComposer(page);
    await composer.waitFor({ state: "visible", timeout: 10000 });
    log("Grup WhatsApp dipilih dari daftar chat.", { group: groupName });
    return composer;
  } catch (error) {
    return null;
  }
}

async function openWhatsappSearch(page) {
  const candidates = [
    page.locator('#side [data-icon="search"]').first(),
    page.locator('#side').getByRole("button", { name: /search|cari/i }).first(),
    page.locator('button[aria-label*="search" i], button[aria-label*="cari" i], button[title*="search" i], button[title*="cari" i]').first(),
    page.locator('[data-icon="search"]').first(),
  ];
  try {
    const button = await Promise.any(candidates.map(async (candidate) => {
      await candidate.waitFor({ state: "visible", timeout: 10000 });
      return candidate;
    }));
    await button.click();
    log("Tombol pencarian WhatsApp dibuka.");
  } catch (error) {
    // Some WhatsApp layouts expose the search field without a separate button.
  }
}

async function selectWhatsappGroup(page, search, groupName, timeout) {
  await search.click();
  await search.press("Control+A").catch(() => {});
  await search.fill("");
  await search.pressSequentially(groupName, { delay: 35 });
  log("Nama grup diketik di pencarian WhatsApp.", { group: groupName });

  const chatList = page.locator("#pane-side");
  await chatList.waitFor({ state: "visible", timeout });

  const exactGroup = getExactWhatsappGroup(chatList, groupName);

  try {
    await exactGroup.waitFor({ state: "visible", timeout });
  } catch (error) {
    await page.screenshot({ path: path.join(logDir, "whatsapp-group-not-found.png"), fullPage: false }).catch(() => {});
    throw new Error(`Grup WhatsApp tidak ditemukan di hasil pencarian: ${groupName}`);
  }

  await exactGroup.click();
  log("Grup WhatsApp berhasil dipilih.", { group: groupName });
}

async function prepareWhatsappMessage(context, config, report) {
  const timeout = Number(config.navigationTimeoutMs || 60000);
  const page = await context.newPage();
  page.setDefaultTimeout(timeout);
  await page.goto("https://web.whatsapp.com/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3000);

  let composer = await useOpenWhatsappGroup(page, config.whatsappGroupName);
  if (!composer) composer = await selectVisibleWhatsappGroup(page, config.whatsappGroupName);
  if (!composer) {
    await openWhatsappSearch(page);
    const search = await findWhatsappSearch(page, timeout).catch(async (error) => {
      await page.screenshot({ path: path.join(logDir, "whatsapp-search-not-found.png"), fullPage: false }).catch(() => {});
      throw error;
    });
    await selectWhatsappGroup(page, search, config.whatsappGroupName, timeout);
    composer = getWhatsappComposer(page);
    await composer.waitFor({ state: "visible", timeout });
  }
  await composer.click();
  await composer.fill(report);
  return { page, composer };
}

async function clickSend(page, composer) {
  const candidates = [
    page.getByRole("button", { name: /send|kirim/i }).last(),
    page.locator('button:has([data-icon="send"])').last(),
    page.locator('button[aria-label*="send" i], button[aria-label*="kirim" i], button[title*="send" i], button[title*="kirim" i]').last(),
    page.locator('[data-icon="send"]').last(),
  ];

  try {
    const button = await Promise.any(candidates.map(async (candidate) => {
      await candidate.waitFor({ state: "visible", timeout: 10000 });
      return candidate;
    }));
    await button.click({ timeout: 10000 });
    log("Tombol kirim WhatsApp berhasil diklik.");
    return;
  } catch (error) {
    await composer.click();
    await composer.press("Enter");
    log("Pesan WhatsApp dikirim dengan tombol Enter.");
  }
}

function getWhatsappReportMarker(report) {
  const line = String(report || "").split(/\r?\n/).find((value) => /LAPORAN HARIAN ULP MUARA SABAK/i.test(value));
  return String(line || "LAPORAN HARIAN ULP MUARA SABAK").replace(/\*/g, "").trim();
}

async function countWhatsappReportMessages(page, marker) {
  return page.evaluate((text) => {
    const countMatching = (selector) => Array.from(document.querySelectorAll(selector))
      .filter((element) => String(element.innerText || element.textContent || "").includes(text)).length;
    return {
      outgoing: countMatching("#main .message-out"),
      stamped: countMatching("#main [data-pre-plain-text]"),
    };
  }, marker);
}

async function confirmWhatsappSend(page, report, beforeCounts, dateKey) {
  const marker = getWhatsappReportMarker(report);
  try {
    await page.waitForFunction(({ text, before }) => {
      const countMatching = (selector) => Array.from(document.querySelectorAll(selector))
        .filter((element) => String(element.innerText || element.textContent || "").includes(text)).length;
      return countMatching("#main .message-out") > before.outgoing
        || countMatching("#main [data-pre-plain-text]") > before.stamped;
    }, { text: marker, before: beforeCounts }, { timeout: 45000 });

    await page.waitForFunction((text) => {
      const messages = Array.from(document.querySelectorAll("#main .message-out"))
        .filter((element) => String(element.innerText || element.textContent || "").includes(text));
      const latest = messages[messages.length - 1];
      if (!latest) return true;
      const acknowledged = latest.querySelector('[data-icon="msg-check"], [data-icon="msg-dblcheck"]');
      const pending = latest.querySelector('[data-icon="msg-time"]');
      return Boolean(acknowledged) || !pending;
    }, marker, { timeout: 30000 }).catch(() => {});

    await page.waitForTimeout(10000);
    await page.screenshot({ path: path.join(logDir, `sent-confirmed-${dateKey}.png`), fullPage: false }).catch(() => {});
    log("Pesan WhatsApp terlihat di percakapan dan waktu sinkronisasi selesai.");
  } catch (error) {
    await page.screenshot({ path: path.join(logDir, "whatsapp-send-unconfirmed.png"), fullPage: false }).catch(() => {});
    throw new Error("Tombol kirim sudah ditekan, tetapi pesan baru tidak terkonfirmasi di percakapan WhatsApp.");
  }
}

async function run() {
  const config = loadConfig();
  const sendRequested = args.has("--send") || (!args.has("--dry-run") && config.sendMode === "send");
  const force = args.has("--force");
  const eisOnly = args.has("--eis-only");
  const ledger = readJson(ledgerPath, { sent: [], attempts: [] });
  let context;

  try {
    context = await chromium.launchPersistentContext(profileDir, {
      executablePath: config.chromePath,
      headless: false,
      viewport: null,
      args: ["--start-maximized"],
    });

    let eisSaldo = null;
    if (config.eisAutoImport) {
      log("Mengambil Saldo Saat Ini dari EIS.", { url: config.eisUrl });
      eisSaldo = await readEisSaldo(context, config);
    }

    log("Membaca laporan MONALISA.");
    const monalisa = await openMonalisaReport(context, config, eisSaldo);
    const validation = validateReport({
      report: monalisa.report,
      source: monalisa.source,
      timezone: config.timezone || "Asia/Jakarta",
    });
    if (!validation.ok) throw new Error(`Laporan ditolak: ${validation.errors.join(" ")}`);
    if (eisOnly) {
      log("Uji otomatisasi EIS selesai. Saldo Akhir MONALISA sudah diperbarui tanpa mengirim WhatsApp.", validation.values);
      await waitForOperator("Periksa nilai Saldo Akhir di MONALISA. Tekan ENTER untuk menutup Chrome...");
      return;
    }
    if (!force && hasSentForDate(ledger, validation.dateKey)) {
      throw new Error(`Laporan ${validation.dateKey} sudah pernah terkirim. Gunakan --force hanya setelah pemeriksaan manual.`);
    }

    log("Menyiapkan grup WhatsApp.", { group: config.whatsappGroupName, mode: sendRequested ? "send" : "dry-run" });
    const whatsapp = await prepareWhatsappMessage(context, config, monalisa.report);
    const attempt = {
      dateKey: validation.dateKey,
      reportHash: validation.hash,
      group: config.whatsappGroupName,
      attemptedAt: new Date().toISOString(),
      status: sendRequested ? "pending" : "dry-run",
    };
    ledger.attempts.push(attempt);
    writeJson(ledgerPath, ledger);

    if (!sendRequested) {
      await whatsapp.page.screenshot({ path: path.join(logDir, `dry-run-${validation.dateKey}.png`), fullPage: false });
      log("Simulasi selesai. Pesan sudah berada di kolom chat dan belum dikirim.");
      await waitForOperator("Periksa grup dan isi laporan. Tekan ENTER untuk menutup Chrome tanpa mengirim...");
      return;
    }

    const reportMarker = getWhatsappReportMarker(monalisa.report);
    const messagesBeforeSend = await countWhatsappReportMessages(whatsapp.page, reportMarker);
    await clickSend(whatsapp.page, whatsapp.composer);
    await whatsapp.page.waitForFunction(() => {
      const composer = document.querySelector('footer [contenteditable="true"][role="textbox"], footer [contenteditable="true"]');
      return !composer || !composer.textContent.trim();
    }, null, { timeout: 15000 });
    await confirmWhatsappSend(whatsapp.page, monalisa.report, messagesBeforeSend, validation.dateKey);
    attempt.status = "sent";
    attempt.sentAt = new Date().toISOString();
    ledger.sent.push({ ...attempt });
    writeJson(ledgerPath, ledger);
    log("Laporan berhasil dikirim.", { dateKey: validation.dateKey, group: config.whatsappGroupName });
  } catch (error) {
    log("Agent gagal.", { error: error.message });
    process.exitCode = 1;
  } finally {
    await context?.close();
  }
}

run();

