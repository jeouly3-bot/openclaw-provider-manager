'use strict';

const lockfile = require('proper-lockfile');
const fs = require('fs');
const path = require('path');

/**
 * Acquire a file lock on the given file path.
 * Creates the file if it does not exist.
 * @param {string} filePath - Path to the file to lock
 * @param {object} [options]
 * @param {number} [options.stale=10000] - Lock staleness threshold in ms
 * @param {number} [options.retries=5] - Number of retries
 * @returns {Promise<Function>} release function
 */
async function acquireLock(filePath, options = {}) {
  const { stale = 10000, retries = 5 } = options;

  // Ensure the file exists (proper-lockfile requires it)
  if (!fs.existsSync(filePath)) {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, '{}', 'utf8');
  }

  const release = await lockfile.lock(filePath, {
    stale,
    retries: {
      retries,
      minTimeout: 200,
      maxTimeout: 2000,
      factor: 2
    }
  });

  return release;
}

/**
 * Execute a function with file lock protection.
 * Automatically acquires and releases the lock.
 * @param {string} filePath
 * @param {Function} fn - async function to execute while lock is held
 * @param {object} [lockOptions]
 * @returns {Promise<*>} result of fn
 */
async function withLock(filePath, fn, lockOptions = {}) {
  const release = await acquireLock(filePath, lockOptions);
  try {
    return await fn();
  } finally {
    await release();
  }
}

module.exports = { acquireLock, withLock };
