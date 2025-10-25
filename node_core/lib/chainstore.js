const fs = require('fs');
const path = require('path');
const readline = require('readline');

class ChainStore {
  constructor(chainPath) {
    this.chainPath = chainPath;
    this._ensureChainFile();
  }

  _ensureChainFile() {
    const dir = path.dirname(this.chainPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.chainPath)) {
      fs.writeFileSync(this.chainPath, '');
    }
  }

  /**
   * Read all entries from the chain
   * @returns {Promise<Array>} Array of chain entries
   */
  async readAll() {
    const entries = [];

    if (!fs.existsSync(this.chainPath)) {
      return entries;
    }

    const fileStream = fs.createReadStream(this.chainPath);
    const rl = readline.createInterface({
      input: fileStream,
      crlfDelay: Infinity
    });

    for await (const line of rl) {
      if (line.trim()) {
        try {
          entries.push(JSON.parse(line));
        } catch (err) {
          console.error(`Failed to parse chain entry: ${line}`, err);
        }
      }
    }

    return entries;
  }

  /**
   * Append a new entry to the chain
   * @param {object} entry - Chain entry to append
   */
  append(entry) {
    const line = JSON.stringify(entry) + '\n';
    fs.appendFileSync(this.chainPath, line);
  }

  /**
   * Get the last entry in the chain
   * @returns {Promise<object|null>} Last entry or null if empty
   */
  async last() {
    const entries = await this.readAll();
    return entries.length > 0 ? entries[entries.length - 1] : null;
  }

  /**
   * Get chain length
   * @returns {Promise<number>} Number of entries
   */
  async length() {
    const entries = await this.readAll();
    return entries.length;
  }
}

module.exports = ChainStore;
