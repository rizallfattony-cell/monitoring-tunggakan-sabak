const fs = require("node:fs");

function parseJson(text) {
  return JSON.parse(String(text || "").replace(/^\uFEFF/, ""));
}

function readJsonFile(file, fallback) {
  try {
    return parseJson(fs.readFileSync(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT" && arguments.length > 1) return fallback;
    throw error;
  }
}

module.exports = { parseJson, readJsonFile };

