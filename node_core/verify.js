const crypto = require('./lib/crypto');
const ChainStore = require('./lib/chainstore');
const fs = require('fs');
const path = require('path');

const CHAIN_PATH = path.join(__dirname, '../data/chain.jsonl');
const KEYS_PATH = path.join(__dirname, '../data/keys.json');

async function verifyChain() {
  console.log('Verifying provenance chain...\n');

  // Load keypair
  if (!fs.existsSync(KEYS_PATH)) {
    console.error('ERROR: Keys file not found. Chain cannot be verified.');
    process.exit(1);
  }
  const keys = JSON.parse(fs.readFileSync(KEYS_PATH, 'utf8'));

  const chainStore = new ChainStore(CHAIN_PATH);
  const entries = await chainStore.readAll();

  if (entries.length === 0) {
    console.log('Chain is empty. Nothing to verify.');
    return;
  }

  console.log(`Verifying ${entries.length} entries...\n`);

  let valid = true;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const { signature, ...entryWithoutSig } = entry;

    // 1. Verify index sequence
    if (entry.index !== i) {
      console.error(`[FAIL] Entry ${i}: Index mismatch (expected ${i}, got ${entry.index})`);
      valid = false;
      continue;
    }

    // 2. Verify prevHash linkage
    const expectedPrevHash = i === 0
      ? '0'.repeat(64)
      : crypto.sha256(JSON.stringify(entries[i - 1]));

    if (entry.prevHash !== expectedPrevHash) {
      console.error(`[FAIL] Entry ${i}: prevHash mismatch`);
      console.error(`   Expected: ${expectedPrevHash}`);
      console.error(`   Got:      ${entry.prevHash}`);
      valid = false;
      continue;
    }

    // 3. Verify signature
    const entryHash = crypto.sha256(JSON.stringify(entryWithoutSig));
    const sigValid = crypto.verify(keys.publicKey, entryHash, signature);

    if (!sigValid) {
      console.error(`[FAIL] Entry ${i}: Invalid signature`);
      valid = false;
      continue;
    }

    console.log(`[OK] Entry ${i} (${entry.timestamp}): Valid`);
  }

  console.log('\n' + '='.repeat(60));
  if (valid) {
    console.log('[PASS] Chain verification PASSED. All entries are valid.');
    process.exit(0);
  } else {
    console.error('[FAIL] Chain verification FAILED. Tampering detected.');
    process.exit(1);
  }
}

verifyChain().catch(err => {
  console.error('Verification error:', err);
  process.exit(1);
});
