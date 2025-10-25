const fs = require('fs');
const path = require('path');
const crypto = require('./lib/crypto');
const ChainStore = require('./lib/chainstore');

const CHAIN_PATH = path.join(__dirname, '../data/chain.jsonl');
const KEYS_PATH = path.join(__dirname, '../data/keys.json');
const IMAGES_DIR = path.join(__dirname, '../images');

const chainStore = new ChainStore(CHAIN_PATH);
const keys = crypto.loadOrGenerateKeypair(KEYS_PATH);

/**
 * Ingest a frame and create a provenance chain entry
 * @param {string} timestamp - Timestamp identifier (ISO string or numeric)
 * @returns {Promise<object>} The created chain entry
 */
async function ingestFrame(timestamp) {
  const framePath = path.join(IMAGES_DIR, `${timestamp}.jpg`);
  const detectionPath = path.join(IMAGES_DIR, `${timestamp}.json`);

  // Read raw frame
  if (!fs.existsSync(framePath)) {
    throw new Error(`Frame not found: ${framePath}`);
  }
  const frameBuffer = fs.readFileSync(framePath);
  const frameHash = crypto.sha256(frameBuffer);

  // Read detections (if available)
  let inferenceHash = crypto.sha256(''); // Empty if no detections
  let modelInfo = { model: 'unknown', runtime: 'unknown', imgsz: 0 };

  if (fs.existsSync(detectionPath)) {
    const detectionsData = fs.readFileSync(detectionPath, 'utf8');
    const detections = JSON.parse(detectionsData);

    // Canonicalize detections for hashing (stable JSON serialization)
    const canonicalized = JSON.stringify(detections, Object.keys(detections).sort());
    inferenceHash = crypto.sha256(canonicalized);

    // Extract model info
    modelInfo = {
      model: detections.model || 'yolov8n',
      runtime: detections.runtime || 'torch',
      imgsz: detections.imgsz || 640
    };
  }

  // Get previous hash
  const lastEntry = await chainStore.last();
  const prevHash = lastEntry
    ? crypto.sha256(JSON.stringify(lastEntry))
    : '0'.repeat(64); // Genesis

  const index = lastEntry ? lastEntry.index + 1 : 0;

  // Build entry (without signature)
  const entry = {
    index,
    timestamp,
    prevHash,
    frameHash,
    inferenceHash,
    modelInfo
  };

  // Compute entry hash and sign
  const entryHash = crypto.sha256(JSON.stringify(entry));
  const signature = crypto.sign(keys.secretKey, entryHash);

  // Add signature to entry
  entry.signature = signature;

  // Append to chain
  chainStore.append(entry);

  console.log(`Ingested frame ${timestamp} as chain entry #${index}`);
  return entry;
}

module.exports = {
  ingestFrame
};
