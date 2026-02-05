const fs = require('fs-extra');
const path = require('path');
const { ulid } = require('ulid');
const lockfile = require('proper-lockfile');
const { MEMORY_DIR, INDEX_PATH, MAX_CONTENT_CHARS, SEARCH_TEXT_CHARS } = require('./config');

// Helper to get year/month for file structure
const getDatePath = (dateStr) => {
    const date = new Date(dateStr);
    const year = date.getFullYear().toString();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    return { year, month };
};

// Ensure Index Exists
const ensureIndex = async () => {
    if (!await fs.pathExists(INDEX_PATH)) {
        await fs.writeJson(INDEX_PATH, {
            schema_version: 1,
            updated_at: new Date().toISOString(),
            key_to_id: {},
            records: {}
        }, { spaces: 2 });
    }
};

const normalizeText = (text) => {
    if (!text) return '';
    return text.toString().toLowerCase().replace(/\s+/g, ' ').trim();
};

const save = async (data) => {
    await ensureIndex();

    // Lock the index file before any operation
    const release = await lockfile.lock(INDEX_PATH, { retries: 5 });

    try {
        const index = await fs.readJson(INDEX_PATH);
        const now = new Date().toISOString();

        let id = data.id;
        let isUpdate = false;
        let existingRecord = null;

        // Determine ID strategy (New vs Update vs Key Collision)
        if (data.key && index.key_to_id[data.key]) {
            // Update by Key
            id = index.key_to_id[data.key];
            isUpdate = true;
        } else if (id && index.records[id]) {
            // Update by ID
            isUpdate = true;
        } else {
            // Create New
            id = ulid();
        }

        // If key duplication check fails (key used by another ID)
        if (data.key && index.key_to_id[data.key] && index.key_to_id[data.key] !== id) {
            throw new Error(`Key '${data.key}' is already in use by another record.`);
        }

        // Prepare new record data
        const oldRecord = isUpdate ? await get(id) : {};
        const timestamp = isUpdate ? oldRecord.created_at || now : now; // Preserve created_at

        const record = {
            schema_version: 1,
            id: id,
            key: data.key || oldRecord.key || null,
            type: data.type,
            title: data.title,
            content: (data.content || '').substring(0, MAX_CONTENT_CHARS),
            tags: data.tags || [],
            source: data.source || null,
            metadata: data.metadata || {},
            created_at: timestamp,
            updated_at: now
        };

        // File Path: records/YYYY/MM/<id>.json
        const { year, month } = getDatePath(record.created_at);
        const recordDir = path.join(MEMORY_DIR, 'records', year, month);
        await fs.ensureDir(recordDir);
        const recordPath = path.join(recordDir, `${id}.json`);
        const relativePath = path.relative(MEMORY_DIR, recordPath).replace(/\\/g, '/');

        // Atomic write for record file
        const tmpPath = `${recordPath}.tmp`;
        await fs.writeJson(tmpPath, record, { spaces: 2 });
        await fs.rename(tmpPath, recordPath);

        // Update Index
        if (record.key) {
            index.key_to_id[record.key] = id;
        }

        // Prepare simplified record for index (search optimization)
        const searchText = normalizeText(`${record.title} ${record.content} ${record.tags.join(' ')} ${record.source}`);
        
        index.records[id] = {
            key: record.key,
            type: record.type,
            title: record.title,
            tags: record.tags,
            source: record.source,
            created_at: record.created_at,
            updated_at: record.updated_at,
            file: relativePath,
            search_text: searchText.substring(0, SEARCH_TEXT_CHARS)
        };
        index.updated_at = now;

        // Atomic write for index file
        const indexTmpPath = `${INDEX_PATH}.tmp`;
        await fs.writeJson(indexTmpPath, index, { spaces: 2 });
        await fs.rename(indexTmpPath, INDEX_PATH);

        return { ok: true, status: isUpdate ? 'updated' : 'created', id, key: record.key, created_at: record.created_at, updated_at: now };

    } finally {
        await release();
    }
};

const get = async (idOrKey) => {
    await ensureIndex();
    // No lock needed for simple read, generally
    // But to be consistent with index state, we read index first
    const index = await fs.readJson(INDEX_PATH);
    
    let id = idOrKey;
    if (index.key_to_id[idOrKey]) {
        id = index.key_to_id[idOrKey];
    }

    if (!index.records[id]) {
        return null;
    }

    const indexEntry = index.records[id];
    const recordPath = path.join(MEMORY_DIR, indexEntry.file);
    
    if (!await fs.pathExists(recordPath)) {
        // Index corruption or file missing
        console.error(`Record file missing for ID ${id}: ${recordPath}`);
        return null; 
    }

    return await fs.readJson(recordPath);
};

const search = async (query, type, tags, limit = 10) => {
    await ensureIndex();
    const index = await fs.readJson(INDEX_PATH);
    const results = [];
    const normalizedQuery = normalizeText(query);
    const queryParts = normalizedQuery.split(' ').filter(p => p.length > 0);

    const entries = Object.entries(index.records);

    for (const [id, entry] of entries) {
        // Filters
        if (type && entry.type !== type) continue;
        if (tags && tags.length > 0) {
           const hasTags = tags.every(t => entry.tags.includes(t));
           if (!hasTags) continue;
        }

        // Full-text scoring
        let score = 0;
        
        if (normalizedQuery) {
            // Title match
            if (normalizeText(entry.title).includes(normalizedQuery)) score += 3;
            
            // Exact tag match logic handled above, but score boost for query in tags
            // Simplified: Searching tags string representation in search_text
            
            // General content match
            if (entry.search_text.includes(normalizedQuery)) score += 1;
            
            // Parts match (naive)
            for (const part of queryParts) {
                if (entry.search_text.includes(part)) score += 0.5;
            }

            if (score === 0) continue; // No match
        } else {
            // If no query, but passed filters, score based on recency to sort
            score = 1; 
        }

        results.push({ ...entry, id, score });
    }

    // Sort: Score DESC, then Date DESC
    results.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return new Date(b.updated_at) - new Date(a.updated_at);
    });

    return results.slice(0, limit).map(r => {
        // Remove internal fields
        const { search_text, score, file, ...publicData } = r;
        return publicData;
    });
};

const listRecent = async (limit = 20, type = null) => {
    await ensureIndex();
    const index = await fs.readJson(INDEX_PATH);
    
    let entries = Object.values(index.records).map(r => {
        // We need to attach ID since records object is keyed by ID
        // Wait, Object.values loses keys. Let's use entries.
        return null;
    });

    // Re-do correctly
    let results = Object.entries(index.records).map(([id, data]) => ({ id, ...data }));

    if (type) {
        results = results.filter(r => r.type === type);
    }

    results.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    return results.slice(0, limit).map(r => {
         const { search_text, file, ...publicData } = r;
         return publicData;
    });
};

module.exports = { save, get, search, listRecent };
