const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const { chromium } = require("playwright-core");
const { readJsonFile } = require("./json-utils.cjs");

const root = __dirname;
const config = readJsonFile(path.join(root, "config.json"));
const profileDir = path.join(root, ".profile");

async function openSetupPage(context, url, label) {
  const page = await context.newPage();
  const timeout = Number(config.navigationTimeoutMs || 60000);
  page.setDefaultNavigationTimeout(timeout);
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout });
  } catch (error) {
    console.warn(`${label} belum selesai dimuat, tetapi tab tetap dibuka untuk login manual.`);
  }
  return page;
}

(async () => {
  const context = await chromium.launchPersistentContext(profileDir, {
    executablePath: config.chromePath,
    headless: false,
    viewport: null,
    args: ["--start-maximized"],
  });
  await openSetupPage(context, config.monalisaUrl, "MONALISA");
  await openSetupPage(context, config.eisUrl || "http://10.72.35.11/eis/default.aspx", "EIS");
  await openSetupPage(context, "https://web.whatsapp.com/", "WhatsApp");
  console.log("\nLogin ke MONALISA dan WhatsApp Web pada jendela Chrome khusus ini.");
  console.log("EIS akan login otomatis memakai kredensial lokal terenkripsi saat agent berjalan.");
  console.log("Setelah MONALISA dan WhatsApp siap, kembali ke terminal lalu tekan ENTER.\n");
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  await new Promise((resolve) => prompt.question("Tekan ENTER untuk menyimpan sesi dan menutup Chrome...", resolve));
  prompt.close();
  await context.close();
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

