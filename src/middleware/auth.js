const { AUTH_TOKEN } = require('../config');

module.exports = (req, res, next) => {
    if (!AUTH_TOKEN) {
        return next(); // If no token configured, allow access (warned in config.js)
    }

    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ ok: false, error: 'Unauthorized: Missing or invalid token' });
    }

    const token = authHeader.split(' ')[1];

    if (token !== AUTH_TOKEN) {
        return res.status(403).json({ ok: false, error: 'Forbidden: Invalid token' });
    }

    next();
};
