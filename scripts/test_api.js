// const fetch = require('node-fetch'); // Native fetch in Node 18+
const { spawn } = require('child_process');
const http = require('http');
const net = require('net');
const path = require('path');
const fs = require('fs');

const AUTH_TOKEN = 'test-token';

let serverProcess;
let BASE_URL;
let testMemoryDir;
let fakeBridgeServer;
let fakeBridgeUrl;
let fakeBridgeToken;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = address && typeof address === 'object' ? address.port : null;
      server.close(() => resolve(port));
    });
  });
}

async function waitForReady(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch (_) {}
    await sleep(300);
  }
  throw new Error(`Server not ready after ${timeoutMs}ms`);
}

async function startServer() {
  const port = await getFreePort();
  BASE_URL = `http://127.0.0.1:${port}`;
  testMemoryDir = path.join(process.cwd(), '.tmp_test_memory_data');
  try {
    fs.rmSync(testMemoryDir, { recursive: true, force: true });
  } catch (_) {}

  console.log('Starting server for testing on', BASE_URL);
  serverProcess = spawn('node', ['src/index.js'], {
    env: {
      ...process.env,
      PORT: String(port),
      JARBAS_MEMORY_DIR: testMemoryDir,
      JARBAS_MEMORY_AUTH_TOKEN: AUTH_TOKEN,
    },
    stdio: 'inherit',
  });

  await waitForReady(`${BASE_URL}/`);
}

async function stopServer() {
  if (!serverProcess) return;
  console.log('Stopping server...');
  serverProcess.kill();
}

async function startFakeBridge() {
  fakeBridgeToken = 'bridge_token_test_1234567890';

  fakeBridgeServer = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const auth = String(req.headers.authorization || '');

    // Require auth to validate proxy behavior.
    if (auth !== `Bearer ${fakeBridgeToken}`) {
      res.statusCode = 401;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'unauthorized' }));
      return;
    }

    if (req.method === 'GET' && url.pathname === '/health') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, service: 'fake-bridge', status: 'running' }));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/run') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk.toString('utf8');
      });
      req.on('end', () => {
        let parsed = null;
        try {
          parsed = JSON.parse(body || '{}');
        } catch (_) {
          parsed = { raw: body };
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, echoed: parsed }));
      });
      return;
    }

    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: false, error: 'not_found' }));
  });

  await new Promise((resolve, reject) => {
    fakeBridgeServer.on('error', reject);
    fakeBridgeServer.listen(0, '127.0.0.1', () => {
      const address = fakeBridgeServer.address();
      const port = address && typeof address === 'object' ? address.port : null;
      fakeBridgeUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
}

async function stopFakeBridge() {
  if (!fakeBridgeServer) return;
  await new Promise((resolve) => fakeBridgeServer.close(resolve));
}

async function assertOkResponse(res) {
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.ok !== true) {
    throw new Error(
      `Expected ok=true, got status=${res.status} body=${JSON.stringify(data)}`,
    );
  }
  return data;
}

async function testApi() {
  try {
    await startServer();
    await startFakeBridge();

    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${AUTH_TOKEN}`,
    };

    // 0. Public health
    console.log('\n[0] Testing public health...');
    {
      const res = await fetch(`${BASE_URL}/`);
      const data = await res.json();
      if (!res.ok || !data || data.ok !== true) throw new Error('Public health failed');
    }

    // 1. Memory Save
    console.log('\n[1] Testing Memory Save...');
    const saveData = await assertOkResponse(
      await fetch(`${BASE_URL}/memory/save`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          key: 'test_key_1',
          type: 'note',
          title: 'Test Note',
          content: 'This is a test content',
          tags: ['test', 'api'],
        }),
      }),
    );

    const id = saveData.id;

    // 2. Memory Get
    console.log('\n[2] Testing Memory Get...');
    {
      const res = await fetch(`${BASE_URL}/memory/get`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ id }),
      });
      const data = await assertOkResponse(res);
      if (!data.record || data.record.title !== 'Test Note') {
        throw new Error('Get failed integrity check');
      }
    }

    // 3. Memory Search
    console.log('\n[3] Testing Memory Search...');
    {
      const res = await fetch(`${BASE_URL}/memory/search`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ query: 'test content' }),
      });
      const data = await assertOkResponse(res);
      if (!Array.isArray(data.results) || data.results.length === 0) {
        throw new Error('Search failed');
      }
    }

    // 4. Memory List Recent
    console.log('\n[4] Testing Memory List Recent...');
    {
      const res = await fetch(`${BASE_URL}/memory/list_recent`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ limit: 5 }),
      });
      const data = await assertOkResponse(res);
      if (!Array.isArray(data.results) || data.results.length === 0) {
        throw new Error('List failed');
      }
    }

    // 5. Bridge current (not set yet)
    console.log('\n[5] Testing Bridge Current (should 404)...');
    {
      const res = await fetch(`${BASE_URL}/bridge/current`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ include_token: false }),
      });
      if (res.status !== 404) throw new Error('Expected 404 when bridge not set');
    }

    // 6. Bridge sync + current
    console.log('\n[6] Testing Bridge Sync + Current...');
    const bridgeUrl = fakeBridgeUrl;
    const bridgeToken = fakeBridgeToken;

    await assertOkResponse(
      await fetch(`${BASE_URL}/bridge/sync`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          url: bridgeUrl,
          token: bridgeToken,
          health_url: `${BASE_URL}/`,
          source: 'test',
        }),
      }),
    );

    {
      const res = await fetch(`${BASE_URL}/bridge/current`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ include_token: false }),
      });
      const data = await assertOkResponse(res);
      if (!data.bridge || data.bridge.url !== bridgeUrl) throw new Error('Bridge url mismatch');
      if (data.bridge.token) throw new Error('Expected token omitted by default');
      if (!data.bridge.token_masked) throw new Error('Expected token_masked');
    }

    {
      const res = await fetch(`${BASE_URL}/bridge/current`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ include_token: true }),
      });
      const data = await assertOkResponse(res);
      if (!data.bridge || data.bridge.token !== bridgeToken) {
        throw new Error('Expected token when include_token=true');
      }
    }

    // 7. Bridge healthcheck
    console.log('\n[7] Testing Bridge Healthcheck...');
    {
      const res = await fetch(`${BASE_URL}/bridge/healthcheck`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ timeout_ms: 5000 }),
      });
      const data = await res.json();
      if (!res.ok || data.ok !== true || data.http_status !== 200) {
        throw new Error('Bridge healthcheck failed');
      }
    }

    // 7b. Bridge proxy
    console.log('\n[7b] Testing Bridge Proxy...');
    {
      const res = await fetch(`${BASE_URL}/bridge/proxy`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          method: 'GET',
          path: '/health',
          timeout_ms: 5000,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.ok !== true || data.service !== 'fake-bridge') {
        throw new Error('Bridge proxy GET /health failed');
      }
    }

    {
      const res = await fetch(`${BASE_URL}/bridge/proxy`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          path: '/run',
          payload: { tool: 'powershell', command: 'echo PROXY_OK' },
          timeout_ms: 5000,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.ok !== true || !data.echoed || data.echoed.command !== 'echo PROXY_OK') {
        throw new Error('Bridge proxy POST /run failed');
      }
    }

    // 8. Tasks save/list/update/get/summary
    console.log('\n[8] Testing Tasks...');
    const taskKey = 'task_test_1';
    const taskTitle = 'Implement worker flow';

    const createdTask = await assertOkResponse(
      await fetch(`${BASE_URL}/tasks/save`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          key: taskKey,
          title: taskTitle,
          status: 'queued',
          source: 'test',
          client: 'acme',
          priority: 'high',
          assignee: 'jarbas',
          note: 'Initial creation',
          tags: ['demo'],
        }),
      }),
    );

    const taskId = createdTask.id;

    {
      const res = await fetch(`${BASE_URL}/tasks/list`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ open_only: true, limit: 50 }),
      });
      const data = await assertOkResponse(res);
      if (!Array.isArray(data.tasks) || data.tasks.length === 0) {
        throw new Error('Expected at least 1 open task');
      }
    }

    await assertOkResponse(
      await fetch(`${BASE_URL}/tasks/update_status`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: taskId,
          status: 'done',
          updated_by: 'test-runner',
          note: 'Completed in tests',
        }),
      }),
    );

    {
      const res = await fetch(`${BASE_URL}/tasks/get`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ key: taskKey }),
      });
      const data = await assertOkResponse(res);
      if (!data.task || data.task.status !== 'done') throw new Error('Expected done status');
    }

    {
      const res = await fetch(`${BASE_URL}/tasks/summary`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ limit: 200 }),
      });
      const data = await assertOkResponse(res);
      if (!data.by_status || typeof data.by_status !== 'object') {
        throw new Error('Expected by_status');
      }
    }

    console.log('\nOK: ALL TESTS PASSED');
  } catch (err) {
    console.error('\nTEST FAILED:', err);
    process.exitCode = 1;
  } finally {
    await stopFakeBridge();
    await stopServer();
  }
}

testApi();
