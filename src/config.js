require("dotenv").config();
const path = require("path");
const fs = require("fs-extra");

const MEMORY_DIR =
  process.env.JARBAS_MEMORY_DIR || path.join(process.cwd(), "jarbas_memory");
const AUTH_TOKEN = process.env.JARBAS_MEMORY_AUTH_TOKEN;
const MAX_CONTENT_CHARS = parseInt(
  process.env.JARBAS_MEMORY_MAX_CONTENT_CHARS || "50000",
  10,
);
const SEARCH_TEXT_CHARS = parseInt(
  process.env.JARBAS_MEMORY_SEARCH_TEXT_CHARS || "10000",
  10,
);
const PORT = process.env.PORT || 8787;

// Ensure directories exist
fs.ensureDirSync(MEMORY_DIR);
fs.ensureDirSync(path.join(MEMORY_DIR, "records"));

if (!AUTH_TOKEN) {
  console.warn(
    "WARNING: JARBAS_MEMORY_AUTH_TOKEN is not set. API is unprotected!",
  );
}

module.exports = {
  MEMORY_DIR,
  AUTH_TOKEN,
  MAX_CONTENT_CHARS,
  SEARCH_TEXT_CHARS,
  PORT,
  INDEX_PATH: path.join(MEMORY_DIR, "MEMORY_INDEX.json"),
};
