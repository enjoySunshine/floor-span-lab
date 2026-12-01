#!/usr/bin/env node
/**
 * Tiny zero-dependency static file server for the visibility demo page.
 *
 * Usage:
 *   node serve.js            # serves /workspace on http://127.0.0.1:8000
 *   PORT=8080 node serve.js
 *
 * The page itself (index.html) also works by double-clicking it, because it
 * loads the local UMD bundle with a classic <script> tag (no fetch/modules).
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 8000);

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.cjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.map': 'application/json; charset=utf-8'
};

function sendFile(res, filePath, statusCode) {
    fs.readFile(filePath, (err, data) => {
        if (err) {
            res.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'});
            res.end('404 Not Found: ' + path.basename(filePath));
            return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(statusCode || 200, {
            'Content-Type': MIME[ext] || 'application/octet-stream',
            'Cache-Control': 'no-cache'
        });
        res.end(data);
    });
}

const server = http.createServer((req, res) => {
    try {
        const url = new URL(req.url, `http://${HOST}:${PORT}`);
        let pathname = decodeURIComponent(url.pathname);
        if (pathname === '/') {
            pathname = '/index.html';
        }
        // Resolve and keep every request inside the workspace root.
        const requested = path.normalize(path.join(ROOT, pathname));
        if (requested !== ROOT && !requested.startsWith(ROOT + path.sep)) {
            res.writeHead(403, {'Content-Type': 'text/plain; charset=utf-8'});
            res.end('403 Forbidden');
            return;
        }
        if (!fs.existsSync(requested) || fs.statSync(requested).isDirectory()) {
            const fallback = path.join(ROOT, 'index.html');
            if (pathname !== '/index.html' && fs.existsSync(fallback)) {
                sendFile(res, fallback, 200);
            } else {
                res.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'});
                res.end('404 Not Found: ' + pathname);
            }
            return;
        }
        sendFile(res, requested);
    } catch (err) {
        res.writeHead(500, {'Content-Type': 'text/plain; charset=utf-8'});
        res.end('500 Internal Server Error: ' + err.message);
    }
});

server.listen(PORT, HOST, () => {
    console.log('floor-span-lab visibility demo');
    console.log(`  static root : ${ROOT}`);
    console.log(`  open page   : http://${HOST}:${PORT}/index.html`);
    console.log('  (press Ctrl+C to stop)');
});

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.error(`Port ${PORT} is already in use. Try: PORT=8080 node serve.js`);
    } else {
        console.error(err);
    }
    process.exit(1);
});
