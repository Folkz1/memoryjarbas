const express = require('express');
const cors = require('cors');
const config = require('./config');
const authMiddleware = require('./middleware/auth');
const storage = require('./storage');

const app = express();

app.use(cors());
app.use(express.json());

// Public health check
app.get('/', (req, res) => {
    res.json({ 
        ok: true, 
        service: 'jarbas-memory-core', 
        status: 'running',
        version: '1.0.0'
    });
});

// Protected Routes
app.use('/memory', authMiddleware);

app.post('/memory/save', async (req, res) => {
    try {
        const { key, type, title, content } = req.body;
        
        // Basic Validation
        if (!type || !title || !content) {
            return res.status(400).json({ ok: false, error: 'Missing required fields: type, title, content' });
        }

        const result = await storage.save(req.body);
        res.status(200).json(result);
    } catch (err) {
        console.error('Save Error:', err);
        const status = err.message.includes('already in use') ? 409 : 500;
        res.status(status).json({ ok: false, error: err.message });
    }
});

app.post('/memory/get', async (req, res) => {
    try {
        const { id, key } = req.body;
        if (!id && !key) {
            return res.status(400).json({ ok: false, error: 'Must provide id or key' });
        }

        const record = await storage.get(id || key);
        if (!record) {
            return res.status(404).json({ ok: false, error: 'Not found' });
        }

        res.json({ ok: true, record });
    } catch (err) {
        console.error('Get Error:', err);
        res.status(500).json({ ok: false, error: err.message });
    }
});

app.post('/memory/search', async (req, res) => {
    try {
        const { query, type, tags, limit } = req.body;
        const results = await storage.search(query, type, tags, limit);
        res.json({ ok: true, results });
    } catch (err) {
        console.error('Search Error:', err);
        res.status(500).json({ ok: false, error: err.message });
    }
});

app.post('/memory/list_recent', async (req, res) => {
    try {
        const { limit, type } = req.body;
        const results = await storage.listRecent(limit, type);
        res.json({ ok: true, results });
    } catch (err) {
        console.error('List Recent Error:', err);
        res.status(500).json({ ok: false, error: err.message });
    }
});

// Start Server
app.listen(config.PORT, () => {
    console.log(`Jarbas Memory Core running on port ${config.PORT}`);
    console.log(`Storage Dir: ${config.MEMORY_DIR}`);
});
