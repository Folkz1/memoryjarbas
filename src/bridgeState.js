const fs = require("fs-extra");
const path = require("path");
const { MEMORY_DIR } = require("./config");

const BRIDGE_STATE_PATH = path.join(MEMORY_DIR, "bridge_state.json");

async function ensureState() {
  if (await fs.pathExists(BRIDGE_STATE_PATH)) return;

  const initial = {
    schema_version: 1,
    updated_at: null,
    bridge: null,
  };

  await fs.writeJson(BRIDGE_STATE_PATH, initial, { spaces: 2 });
}

function normalizeUrl(url) {
  const value = String(url || "").trim();
  if (!value) return "";

  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString().replace(/\/+$/, "");
  } catch (_) {
    return "";
  }
}

async function getState() {
  await ensureState();
  return fs.readJson(BRIDGE_STATE_PATH);
}

async function updateState(payload = {}) {
  await ensureState();
  const current = await fs.readJson(BRIDGE_STATE_PATH);

  const normalizedUrl = normalizeUrl(payload.url);
  if (!normalizedUrl) {
    throw new Error("Invalid bridge url");
  }

  const token = String(payload.token || "").trim();
  if (!token) {
    throw new Error("Missing bridge token");
  }

  const healthUrl = normalizeUrl(payload.health_url || `${normalizedUrl}/health`) || `${normalizedUrl}/health`;
  const now = new Date().toISOString();

  const next = {
    schema_version: 1,
    updated_at: now,
    bridge: {
      url: normalizedUrl,
      token,
      health_url: healthUrl,
      source: String(payload.source || "unknown"),
      instance: String(payload.instance || ""),
      host: String(payload.host || ""),
      last_health_ok: payload.last_health_ok === true,
      last_health_status: payload.last_health_status || null,
      updated_at: now,
      metadata: payload.metadata && typeof payload.metadata === "object" ? payload.metadata : {},
    },
  };

  await fs.writeJson(BRIDGE_STATE_PATH, next, { spaces: 2 });
  return next;
}

module.exports = {
  getState,
  updateState,
};

