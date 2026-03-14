'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * Read and parse a JSON file. Returns null if file does not exist.
 * @param {string} filePath
 * @returns {object|null}
 */
function readJSON(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

/**
 * Atomic write: write to temp file then rename.
 * Ensures no partial writes on crash.
 * @param {string} filePath
 * @param {object} data
 */
function writeJSONAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = filePath + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, filePath);
}

/**
 * Backup a file by copying to .bak extension.
 * @param {string} filePath
 * @returns {string|null} backup path or null if source doesn't exist
 */
function backupFile(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const bakPath = filePath + '.bak';
  fs.copyFileSync(filePath, bakPath);
  return bakPath;
}

/**
 * Resolve registry path from CLI arg > env var > default.
 * @param {string|undefined} cliArg - --registry CLI argument
 * @returns {string}
 */
function resolveRegistryPath(cliArg) {
  if (cliArg) return path.resolve(cliArg);
  if (process.env.PROVIDER_REGISTRY_PATH) return path.resolve(process.env.PROVIDER_REGISTRY_PATH);
  return path.resolve(process.cwd(), '.provider-registry.json');
}

/**
 * Mask an API key for display: show first 5 and last 4 chars.
 * @param {string} key
 * @returns {string}
 */
function maskKey(key) {
  if (!key || key.length < 12) return '***';
  return key.slice(0, 5) + '...' + key.slice(-4);
}

/**
 * Generate a key_id from label and key suffix.
 * @param {string} label
 * @param {string} key
 * @returns {string}
 */
function makeKeyId(label, key) {
  const suffix = key.slice(-4);
  return `${label}_sk-${suffix}`;
}

/**
 * Get current ISO timestamp.
 * @returns {string}
 */
function now() {
  return new Date().toISOString();
}

module.exports = { readJSON, writeJSONAtomic, backupFile, resolveRegistryPath, maskKey, makeKeyId, now };
