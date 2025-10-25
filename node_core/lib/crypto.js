const crypto = require('crypto');
const nacl = require('tweetnacl');
const fs = require('fs');
const path = require('path');

/**
 * Compute SHA256 hash of input (string or buffer)
 * @param {string|Buffer} input
 * @returns {string} Hex-encoded hash
 */
function sha256(input) {
  const hash = crypto.createHash('sha256');
  hash.update(input);
  return hash.digest('hex');
}

/**
 * Generate or load Ed25519 keypair
 * @param {string} keysPath - Path to keys.json file
 * @returns {{publicKey: string, secretKey: string}}
 */
function loadOrGenerateKeypair(keysPath) {
  if (fs.existsSync(keysPath)) {
    const keysData = JSON.parse(fs.readFileSync(keysPath, 'utf8'));
    return {
      publicKey: keysData.publicKey,
      secretKey: keysData.secretKey
    };
  }

  // Generate new keypair
  const keypair = nacl.sign.keyPair();
  const keys = {
    publicKey: Buffer.from(keypair.publicKey).toString('hex'),
    secretKey: Buffer.from(keypair.secretKey).toString('hex')
  };

  // Ensure directory exists
  fs.mkdirSync(path.dirname(keysPath), { recursive: true });
  fs.writeFileSync(keysPath, JSON.stringify(keys, null, 2));
  console.log(`Generated new Ed25519 keypair at ${keysPath}`);

  return keys;
}

/**
 * Sign a message hash with Ed25519
 * @param {string} secretKeyHex - Secret key (hex)
 * @param {string} messageHash - Message hash to sign
 * @returns {string} Signature (hex)
 */
function sign(secretKeyHex, messageHash) {
  const secretKey = Buffer.from(secretKeyHex, 'hex');
  const message = Buffer.from(messageHash, 'hex');
  const signature = nacl.sign.detached(message, secretKey);
  return Buffer.from(signature).toString('hex');
}

/**
 * Verify an Ed25519 signature
 * @param {string} publicKeyHex - Public key (hex)
 * @param {string} messageHash - Message hash that was signed
 * @param {string} signatureHex - Signature to verify (hex)
 * @returns {boolean} True if valid
 */
function verify(publicKeyHex, messageHash, signatureHex) {
  const publicKey = Buffer.from(publicKeyHex, 'hex');
  const message = Buffer.from(messageHash, 'hex');
  const signature = Buffer.from(signatureHex, 'hex');
  return nacl.sign.detached.verify(message, signature, publicKey);
}

module.exports = {
  sha256,
  loadOrGenerateKeypair,
  sign,
  verify
};
