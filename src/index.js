const express = require("express");
const cors = require("cors");
const config = require("./config");
const authMiddleware = require("./middleware/auth");
const storage = require("./storage");
const bridgeState = require("./bridgeState");

const app = express();

const OPEN_TASK_STATUSES = new Set([
  "queued",
  "planning",
  "running",
  "blocked",
  "review",
]);

const CLOSED_TASK_STATUSES = new Set(["done", "cancelled", "canceled"]);

app.use(cors());
app.use(express.json());

// Public health check
app.get("/", (req, res) => {
  res.json({
    ok: true,
    service: "jarbas-memory-core",
    status: "running",
    version: "1.1.0",
  });
});

// Protected Routes
app.use("/memory", authMiddleware);
app.use("/bridge", authMiddleware);
app.use("/tasks", authMiddleware);

app.post("/memory/save", async (req, res) => {
  try {
    const { type, title, content } = req.body;

    if (!type || !title || !content) {
      return res
        .status(400)
        .json({ ok: false, error: "Missing required fields: type, title, content" });
    }

    const result = await storage.save(req.body);
    res.status(200).json(result);
  } catch (err) {
    console.error("Save Error:", err);
    const status = err.message.includes("already in use") ? 409 : 500;
    res.status(status).json({ ok: false, error: err.message });
  }
});

app.post("/memory/get", async (req, res) => {
  try {
    const { id, key } = req.body;
    if (!id && !key) {
      return res.status(400).json({ ok: false, error: "Must provide id or key" });
    }

    const record = await storage.get(id || key);
    if (!record) {
      return res.status(404).json({ ok: false, error: "Not found" });
    }

    res.json({ ok: true, record });
  } catch (err) {
    console.error("Get Error:", err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/memory/search", async (req, res) => {
  try {
    const { query, type, tags, limit } = req.body;
    const results = await storage.search(query, type, tags, limit);
    res.json({ ok: true, results });
  } catch (err) {
    console.error("Search Error:", err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/memory/list_recent", async (req, res) => {
  try {
    const { limit, type } = req.body;
    const results = await storage.listRecent(limit, type);
    res.json({ ok: true, results });
  } catch (err) {
    console.error("List Recent Error:", err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ==================== BRIDGE CONFIG ====================

function maskToken(token) {
  const value = String(token || "");
  if (!value) return "";
  if (value.length <= 8) return "********";
  return `${value.slice(0, 4)}...${value.slice(-4)}`;
}

app.post("/bridge/sync", async (req, res) => {
  try {
    const nextState = await bridgeState.updateState(req.body || {});
    res.json({
      ok: true,
      updated_at: nextState.updated_at,
      bridge: {
        ...nextState.bridge,
        token: undefined,
        token_masked: maskToken(nextState.bridge.token),
      },
    });
  } catch (err) {
    const status = /Missing bridge token|Invalid bridge url/.test(err.message) ? 400 : 500;
    res.status(status).json({ ok: false, error: err.message });
  }
});

app.post("/bridge/current", async (req, res) => {
  try {
    const includeToken = req.body && req.body.include_token === true;
    const state = await bridgeState.getState();

    if (!state.bridge) {
      return res.status(404).json({ ok: false, error: "Bridge config not set yet" });
    }

    const responseBridge = {
      ...state.bridge,
      token_masked: maskToken(state.bridge.token),
    };

    if (!includeToken) {
      delete responseBridge.token;
    }

    res.json({
      ok: true,
      updated_at: state.updated_at,
      bridge: responseBridge,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/bridge/healthcheck", async (req, res) => {
  try {
    const timeoutMs = Number(req.body && req.body.timeout_ms) > 0 ? Number(req.body.timeout_ms) : 15000;
    const state = await bridgeState.getState();

    if (!state.bridge || !state.bridge.health_url) {
      return res.status(404).json({ ok: false, error: "Bridge config not set yet" });
    }

    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);

    try {
      const response = await fetch(state.bridge.health_url, { signal: abort.signal });
      const body = await response.json().catch(() => null);
      res.json({
        ok: response.ok,
        http_status: response.status,
        health_url: state.bridge.health_url,
        response: body,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Proxy para o bridge remoto atual (URL/token vindo de /bridge/sync)
app.post("/bridge/proxy", async (req, res) => {
  try {
    const state = await bridgeState.getState();

    if (!state.bridge || !state.bridge.url || !state.bridge.token) {
      return res.status(404).json({ ok: false, error: "Bridge config not set yet" });
    }

    const method = String((req.body && req.body.method) || "POST").trim().toUpperCase();
    const forwardPath = String((req.body && req.body.path) || "").trim();
    const payload = req.body && Object.prototype.hasOwnProperty.call(req.body, "payload") ? req.body.payload : undefined;
    const timeoutMs = Number(req.body && req.body.timeout_ms) > 0 ? Number(req.body.timeout_ms) : 300000;

    if (!forwardPath || !forwardPath.startsWith("/") || forwardPath.startsWith("//")) {
      return res.status(400).json({ ok: false, error: "Invalid path (must start with '/')" });
    }

    if (method !== "GET" && method !== "POST") {
      return res.status(400).json({ ok: false, error: "Invalid method (allowed: GET, POST)" });
    }

    const targetUrl = new URL(forwardPath, state.bridge.url);

    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);

    try {
      const response = await fetch(targetUrl.toString(), {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${state.bridge.token}`,
        },
        body: method === "GET" ? undefined : JSON.stringify(payload === undefined ? {} : payload),
        signal: abort.signal,
      });

      const contentType = String(response.headers.get("content-type") || "");
      const text = await response.text();

      if (contentType.includes("application/json")) {
        let parsed = null;
        try {
          parsed = JSON.parse(text);
        } catch (_) {}

        if (parsed !== null) {
          return res.status(response.status).json(parsed);
        }
      }

      return res.status(response.status).json({
        ok: response.ok,
        raw: text,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const message = err && err.name === "AbortError" ? "Proxy timeout" : err.message;
    res.status(500).json({ ok: false, error: message });
  }
});

// ==================== TASKS ====================

function normalizeStatus(status) {
  const value = String(status || "").trim().toLowerCase();
  if (!value) return "queued";
  if (value === "todo") return "queued";
  if (value === "in_progress") return "running";
  if (value === "in-review") return "review";
  if (value === "completed") return "done";
  return value;
}

function normalizeTagValue(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9._-]/g, "");
}

function getTaskStatus(record) {
  const metadataStatus = record && record.metadata && record.metadata.task && record.metadata.task.status;
  if (metadataStatus) return normalizeStatus(metadataStatus);

  const tags = Array.isArray(record && record.tags) ? record.tags : [];
  const statusTag = tags.find((tag) => tag.startsWith("status:"));
  return normalizeStatus(statusTag ? statusTag.slice(7) : "queued");
}

function cleanTaskTags(tags) {
  const values = Array.isArray(tags) ? tags : [];
  const dynamicPrefixes = ["status:", "source:", "client:", "priority:", "assignee:"];
  return values.filter((tag) => !dynamicPrefixes.some((prefix) => tag.startsWith(prefix)));
}

function buildTaskRecord(input, existing) {
  const current = existing || {};
  const inputMetadata = input.metadata && typeof input.metadata === "object" ? input.metadata : {};
  const currentMetadata = current.metadata && typeof current.metadata === "object" ? current.metadata : {};
  const currentTaskMeta = currentMetadata.task && typeof currentMetadata.task === "object" ? currentMetadata.task : {};
  const previousStatus = getTaskStatus(current);
  const nextStatus = normalizeStatus(input.status || previousStatus || "queued");
  const now = new Date().toISOString();

  const title = String(input.title || current.title || "").trim();
  if (!title) {
    throw new Error("Missing required field: title");
  }

  const source = String(input.source || currentTaskMeta.source || current.source || "openclaw");
  const client = String(input.client || currentTaskMeta.client || "");
  const priority = String(input.priority || currentTaskMeta.priority || "normal");
  const assignee = String(input.assignee || currentTaskMeta.assignee || "jarbas");
  const projectPath = String(input.project_path || currentTaskMeta.project_path || "");
  const dueDate = String(input.due_date || currentTaskMeta.due_date || "");
  const note = String(input.note || "").trim();

  const taskHistory = Array.isArray(currentTaskMeta.history) ? [...currentTaskMeta.history] : [];
  if (!existing || previousStatus !== nextStatus || note) {
    taskHistory.push({
      at: now,
      from_status: existing ? previousStatus : null,
      to_status: nextStatus,
      note: note || null,
      by: String(input.updated_by || "jarbas"),
    });
  }

  const baseTags = cleanTaskTags([...(current.tags || []), ...(input.tags || [])]);
  const dynamicTags = [
    "task",
    `status:${nextStatus}`,
    source ? `source:${normalizeTagValue(source)}` : "",
    client ? `client:${normalizeTagValue(client)}` : "",
    priority ? `priority:${normalizeTagValue(priority)}` : "",
    assignee ? `assignee:${normalizeTagValue(assignee)}` : "",
  ].filter(Boolean);

  const tags = Array.from(new Set([...baseTags, ...dynamicTags]));

  const baseContent = String(input.content || current.content || "").trim();
  const content = note
    ? `${baseContent}\n\n[${now}] NOTE: ${note}`.trim()
    : baseContent || `Task ${title}`;

  return {
    id: input.id || current.id,
    key: input.key || current.key || null,
    type: "task",
    title,
    content,
    tags,
    source,
    metadata: {
      ...currentMetadata,
      ...inputMetadata,
      task: {
        ...currentTaskMeta,
        status: nextStatus,
        source,
        client,
        priority,
        assignee,
        project_path: projectPath,
        due_date: dueDate || null,
        updated_at: now,
        history: taskHistory,
      },
    },
  };
}

function matchTaskFilter(taskRecord, filter) {
  if (!taskRecord) return false;
  const status = getTaskStatus(taskRecord);
  const taskMeta = taskRecord.metadata && taskRecord.metadata.task ? taskRecord.metadata.task : {};

  if (filter.status && status !== normalizeStatus(filter.status)) return false;
  if (filter.open_only === true && !OPEN_TASK_STATUSES.has(status)) return false;
  if (filter.closed_only === true && !CLOSED_TASK_STATUSES.has(status)) return false;
  if (filter.source && normalizeTagValue(taskMeta.source || taskRecord.source) !== normalizeTagValue(filter.source)) return false;
  if (filter.client && normalizeTagValue(taskMeta.client) !== normalizeTagValue(filter.client)) return false;
  if (filter.assignee && normalizeTagValue(taskMeta.assignee) !== normalizeTagValue(filter.assignee)) return false;
  if (filter.priority && normalizeTagValue(taskMeta.priority) !== normalizeTagValue(filter.priority)) return false;
  if (filter.project_path && String(taskMeta.project_path || "").toLowerCase() !== String(filter.project_path).toLowerCase()) return false;

  return true;
}

function summarizeTask(record) {
  const taskMeta = record.metadata && record.metadata.task ? record.metadata.task : {};
  return {
    id: record.id,
    key: record.key || null,
    title: record.title,
    status: getTaskStatus(record),
    priority: taskMeta.priority || "normal",
    source: taskMeta.source || record.source || null,
    client: taskMeta.client || null,
    assignee: taskMeta.assignee || null,
    project_path: taskMeta.project_path || null,
    due_date: taskMeta.due_date || null,
    updated_at: record.updated_at,
    created_at: record.created_at,
    tags: record.tags || [],
  };
}

app.post("/tasks/save", async (req, res) => {
  try {
    const { id, key } = req.body || {};
    const existing = id || key ? await storage.get(id || key) : null;

    const taskRecord = buildTaskRecord(req.body || {}, existing);
    const saved = await storage.save(taskRecord);
    const updatedRecord = await storage.get(saved.id);

    res.json({
      ok: true,
      status: saved.status,
      id: saved.id,
      key: updatedRecord.key || null,
      task: summarizeTask(updatedRecord),
    });
  } catch (err) {
    const status = /Missing required field: title|already in use/.test(err.message) ? 400 : 500;
    res.status(status).json({ ok: false, error: err.message });
  }
});

app.post("/tasks/get", async (req, res) => {
  try {
    const { id, key } = req.body || {};
    if (!id && !key) {
      return res.status(400).json({ ok: false, error: "Must provide id or key" });
    }

    const record = await storage.get(id || key);
    if (!record || record.type !== "task") {
      return res.status(404).json({ ok: false, error: "Task not found" });
    }

    res.json({ ok: true, record, task: summarizeTask(record) });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/tasks/update_status", async (req, res) => {
  try {
    const { id, key, status } = req.body || {};
    if (!id && !key) {
      return res.status(400).json({ ok: false, error: "Must provide id or key" });
    }

    if (!status) {
      return res.status(400).json({ ok: false, error: "Missing required field: status" });
    }

    const current = await storage.get(id || key);
    if (!current || current.type !== "task") {
      return res.status(404).json({ ok: false, error: "Task not found" });
    }

    const mergedInput = {
      ...req.body,
      id: current.id,
      key: current.key,
      title: req.body.title || current.title,
      content: req.body.content || current.content,
    };

    const nextRecord = buildTaskRecord(mergedInput, current);
    const saved = await storage.save(nextRecord);
    const updatedRecord = await storage.get(saved.id);

    res.json({ ok: true, id: saved.id, task: summarizeTask(updatedRecord) });
  } catch (err) {
    const statusCode = /Missing required field/.test(err.message) ? 400 : 500;
    res.status(statusCode).json({ ok: false, error: err.message });
  }
});

app.post("/tasks/list", async (req, res) => {
  try {
    const {
      query,
      limit = 50,
      status,
      open_only = false,
      closed_only = false,
      source,
      client,
      assignee,
      priority,
      project_path,
    } = req.body || {};

    const normalizedLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const scanLimit = Math.min(normalizedLimit * 8, 1000);

    const rawList = query
      ? await storage.search(query, "task", null, scanLimit)
      : await storage.listRecent(scanLimit, "task");

    const results = [];
    for (const entry of rawList) {
      const record = await storage.get(entry.id);
      if (!record || record.type !== "task") continue;

      const matches = matchTaskFilter(record, {
        status,
        open_only,
        closed_only,
        source,
        client,
        assignee,
        priority,
        project_path,
      });

      if (!matches) continue;
      results.push(summarizeTask(record));
      if (results.length >= normalizedLimit) break;
    }

    res.json({ ok: true, count: results.length, tasks: results });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/tasks/summary", async (req, res) => {
  try {
    const { limit = 500 } = req.body || {};
    const scanLimit = Math.min(Math.max(Number(limit) || 500, 50), 5000);
    const rawList = await storage.listRecent(scanLimit, "task");

    const counts = {};
    let openCount = 0;
    let closedCount = 0;

    for (const entry of rawList) {
      const record = await storage.get(entry.id);
      if (!record || record.type !== "task") continue;

      const status = getTaskStatus(record);
      counts[status] = (counts[status] || 0) + 1;

      if (OPEN_TASK_STATUSES.has(status)) openCount += 1;
      if (CLOSED_TASK_STATUSES.has(status)) closedCount += 1;
    }

    res.json({
      ok: true,
      scanned: rawList.length,
      open: openCount,
      closed: closedCount,
      by_status: counts,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Start Server
app.listen(config.PORT, () => {
  console.log(`Jarbas Memory Core running on port ${config.PORT}`);
  console.log(`Storage Dir: ${config.MEMORY_DIR}`);
});
