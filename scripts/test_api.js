// const fetch = require('node-fetch'); // Native fetch in Node 18+
const { spawn } = require('child_process');

const PORT = 8788; // Use different port for testing
const BASE_URL = `http://localhost:${PORT}`;

// Mock Server Process
let serverProcess;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function startServer() {
    console.log('Starting server for testing...');
    serverProcess = spawn('node', ['src/index.js'], {
        env: { ...process.env, PORT, JARBAS_MEMORY_DIR: './test_memory_data', JARBAS_MEMORY_AUTH_TOKEN: 'test-token' },
        stdio: 'inherit'
    });
    // Wait for server to boot
    await sleep(2000);
}

async function stopServer() {
    if (serverProcess) {
        console.log('Stopping server...');
        serverProcess.kill();
    }
}

async function testApi() {
    try {
        await startServer();

        const headers = {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer test-token'
        };

        // 1. Save Record
        console.log('\n[1] Testing Save...');
        const saveRes = await fetch(`${BASE_URL}/memory/save`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                key: 'test_key_1',
                type: 'note',
                title: 'Test Note',
                content: 'This is a test content',
                tags: ['test', 'api']
            })
        });
        const saveData = await saveRes.json();
        console.log('Save Result:', saveRes.status, saveData);
        if (!saveData.ok) throw new Error('Save failed');

        const id = saveData.id;

        // 2. Get Record
        console.log('\n[2] Testing Get...');
        const getRes = await fetch(`${BASE_URL}/memory/get`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ id })
        });
        const getData = await getRes.json();
        console.log('Get Result:', getRes.status, getData.record.title);
        if (getData.record.title !== 'Test Note') throw new Error('Get failed integrity check');

        // 3. Search
        console.log('\n[3] Testing Search...');
        const searchRes = await fetch(`${BASE_URL}/memory/search`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ query: 'test content' })
        });
        const searchData = await searchRes.json();
        console.log('Search Result:', searchData.results.length, 'matches');
        if (searchData.results.length === 0) throw new Error('Search failed');

        // 4. List Recent
        console.log('\n[4] Testing List Recent...');
        const listRes = await fetch(`${BASE_URL}/memory/list_recent`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ limit: 5 })
        });
        const listData = await listRes.json();
        console.log('List Result:', listData.results.length, 'items');
        if (listData.results.length === 0) throw new Error('List failed');

        console.log('\n✅ ALL TESTS PASSED');

    } catch (err) {
        console.error('\n❌ TEST FAILED:', err);
    } finally {
        await stopServer();
    }
}

testApi();
