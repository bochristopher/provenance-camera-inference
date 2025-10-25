const http = require('http');
const fs = require('fs');
const path = require('path');
const { ingestFrame } = require('./ingest');
const ChainStore = require('./lib/chainstore');

const PORT = process.env.PORT || 8080;
const IMAGES_DIR = path.join(__dirname, '../images');
const DATA_DIR = path.join(__dirname, '../data');
const CHAIN_PATH = path.join(DATA_DIR, 'chain.jsonl');

// Ensure directories exist
[IMAGES_DIR, DATA_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

const chainStore = new ChainStore(CHAIN_PATH);

// SSE clients
const sseClients = [];

// Track processed frames to avoid duplicates
const processedFrames = new Set();

/**
 * Watch images directory for new frames
 */
function watchImages() {
  console.log(`Watching ${IMAGES_DIR} for new frames...`);

  fs.watch(IMAGES_DIR, async (eventType, filename) => {
    if (!filename || !filename.endsWith('.jpg') || filename.includes('_annotated')) {
      return;
    }

    // Extract timestamp from filename
    const timestamp = filename.replace('.jpg', '');

    if (processedFrames.has(timestamp)) {
      return;
    }

    // Wait briefly to ensure file is fully written
    await new Promise(resolve => setTimeout(resolve, 100));

    try {
      const entry = await ingestFrame(timestamp);
      processedFrames.add(timestamp);

      // Notify SSE clients
      notifyClients(entry);
    } catch (err) {
      console.error(`Failed to ingest frame ${timestamp}:`, err.message);
    }
  });
}

/**
 * Notify all SSE clients of new entry
 */
function notifyClients(entry) {
  const data = JSON.stringify(entry);
  sseClients.forEach(client => {
    client.write(`data: ${data}\n\n`);
  });
}

/**
 * HTTP request handler
 */
async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);

  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // GET /latest - Return last chain entry
  if (url.pathname === '/latest') {
    try {
      const lastEntry = await chainStore.last();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(lastEntry || {}, null, 2));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // GET /stream - SSE stream of new entries
  if (url.pathname === '/stream') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    });

    // Send initial connection message
    res.write('data: {"status": "connected"}\n\n');

    // Add to clients list
    sseClients.push(res);

    req.on('close', () => {
      const index = sseClients.indexOf(res);
      if (index !== -1) {
        sseClients.splice(index, 1);
      }
    });
    return;
  }

  // GET /image/raw - Latest raw frame
  if (url.pathname === '/image/raw') {
    try {
      const files = fs.readdirSync(IMAGES_DIR)
        .filter(f => f.endsWith('.jpg') && !f.includes('_annotated'))
        .sort()
        .reverse();

      if (files.length === 0) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('No frames available');
        return;
      }

      const imagePath = path.join(IMAGES_DIR, files[0]);
      const imageBuffer = fs.readFileSync(imagePath);
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      res.end(imageBuffer);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end(err.message);
    }
    return;
  }

  // GET /image/annotated - Latest annotated frame
  if (url.pathname === '/image/annotated') {
    try {
      const files = fs.readdirSync(IMAGES_DIR)
        .filter(f => f.includes('_annotated.jpg'))
        .sort()
        .reverse();

      if (files.length === 0) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('No annotated frames available');
        return;
      }

      const imagePath = path.join(IMAGES_DIR, files[0]);
      const imageBuffer = fs.readFileSync(imagePath);
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      res.end(imageBuffer);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end(err.message);
    }
    return;
  }

  // GET / - Simple status page
  if (url.pathname === '/') {
    const count = await chainStore.length();
    const html = `
<!DOCTYPE html>
<html>
<head>
  <title>Provenance Camera Inference</title>
  <style>
    body { font-family: monospace; padding: 20px; background: #1a1a1a; color: #00ff00; }
    h1 { color: #00ff00; }
    a { color: #00aaff; }
    pre { background: #000; padding: 10px; overflow-x: auto; }
  </style>
</head>
<body>
  <h1>Provenance Camera Inference</h1>
  <p>Chain entries: ${count}</p>
  <ul>
    <li><a href="/latest">/latest</a> - Latest chain entry JSON</li>
    <li><a href="/stream">/stream</a> - SSE stream</li>
    <li><a href="/image/raw">/image/raw</a> - Latest raw frame</li>
    <li><a href="/image/annotated">/image/annotated</a> - Latest annotated frame</li>
  </ul>
</body>
</html>
    `;
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html);
    return;
  }

  // 404
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not Found');
}

// Start server
const server = http.createServer(handleRequest);

server.listen(PORT, () => {
  console.log(`Provenance server listening on http://localhost:${PORT}`);
  watchImages();
});
