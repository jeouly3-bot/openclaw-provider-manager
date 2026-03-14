#!/usr/bin/env node
'use strict';

const { program } = require('commander');
const https = require('https');
const http = require('http');
const path = require('path');
const { PROVIDERS, classifyModel } = require('../lib/providers');
const { readJSON, maskKey } = require('../lib/utils');

/**
 * Fetch model list from an OpenAI-compatible /v1/models endpoint.
 */
function fetchModels(baseUrl, apiKey, modelsPath = '/models') {
  return new Promise((resolve, reject) => {
    const fullUrl = baseUrl.replace(/\/+$/, '') + modelsPath;
    const urlObj = new URL(fullUrl);
    const isHttps = urlObj.protocol === 'https:';
    const mod = isHttps ? https : http;

    const options = {
      hostname: urlObj.hostname,
      port: urlObj.port || (isHttps ? 443 : 80),
      path: urlObj.pathname + urlObj.search,
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      timeout: 30000
    };

    const req = mod.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        if (res.statusCode === 401) {
          reject(new Error(`Authentication failed (401). API Key is invalid or expired. Key: ${maskKey(apiKey)}`));
          return;
        }
        if (res.statusCode === 403) {
          reject(new Error(`Access forbidden (403). Key may lack permission. Key: ${maskKey(apiKey)}`));
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}: ${body.slice(0, 200)}`));
          return;
        }
        try {
          const json = JSON.parse(body);
          resolve(json);
        } catch (e) {
          reject(new Error(`Failed to parse response as JSON: ${e.message}`));
        }
      });
    });

    req.on('error', (e) => reject(new Error(`Network error: ${e.message}`)));
    req.on('timeout', () => { req.destroy(); reject(new Error('Request timed out (30s)')); });
    req.end();
  });
}

/**
 * Load blacklist model IDs from references/blacklist.json
 */
function loadBlacklist() {
  const blPath = path.join(__dirname, '..', 'references', 'blacklist.json');
  const data = readJSON(blPath);
  return data ? new Set(data.models || []) : new Set();
}

/**
 * Main discover logic.
 */
async function discover(providerName, apiKey, baseUrlOverride) {
  const providerDef = PROVIDERS[providerName];
  if (!providerDef) {
    console.error(`Unknown provider: ${providerName}`);
    console.error(`Available: ${Object.keys(PROVIDERS).join(', ')}`);
    process.exit(1);
  }

  const baseUrl = baseUrlOverride || providerDef.baseUrl;
  if (!baseUrl) {
    console.error(`Provider "${providerName}" requires --base-url`);
    process.exit(1);
  }

  console.error(`[discover] Provider: ${providerDef.name}`);
  console.error(`[discover] Endpoint: ${baseUrl}`);
  console.error(`[discover] Key: ${maskKey(apiKey)}`);
  console.error(`[discover] Fetching model list...`);

  let response;
  try {
    response = await fetchModels(baseUrl, apiKey, providerDef.modelsPath);
  } catch (err) {
    console.error(`[discover] ERROR: ${err.message}`);
    process.exit(1);
  }

  // Parse model list - handle both OpenAI format {data: [...]} and flat array
  let rawModels = [];
  if (Array.isArray(response.data)) {
    rawModels = response.data.map(m => m.id || m.model || m);
  } else if (Array.isArray(response)) {
    rawModels = response.map(m => (typeof m === 'string') ? m : (m.id || m.model));
  }

  // Filter out non-string entries
  rawModels = rawModels.filter(id => typeof id === 'string');

  // Load blacklist
  const blacklist = loadBlacklist();

  // Classify and filter
  const models = [];
  const blacklisted = [];
  for (const id of rawModels) {
    if (blacklist.has(id)) {
      blacklisted.push(id);
      continue;
    }
    models.push({
      id,
      type: classifyModel(id),
      name: id
    });
  }

  // Sort by type then id
  models.sort((a, b) => {
    if (a.type !== b.type) return a.type.localeCompare(b.type);
    return a.id.localeCompare(b.id);
  });

  const result = {
    provider: providerName,
    provider_name: providerDef.name,
    base_url: baseUrl,
    key_suffix: apiKey.slice(-4),
    total_discovered: rawModels.length,
    available: models.length,
    blacklisted_count: blacklisted.length,
    models,
    blacklisted
  };

  // Output JSON to stdout (for programmatic use)
  console.log(JSON.stringify(result, null, 2));

  // Summary to stderr (for human readability)
  console.error(`\n[discover] Results:`);
  console.error(`  Total models discovered: ${rawModels.length}`);
  console.error(`  Available (not blacklisted): ${models.length}`);
  console.error(`  Blacklisted (skipped): ${blacklisted.length}`);

  // Type breakdown
  const typeCounts = {};
  for (const m of models) {
    typeCounts[m.type] = (typeCounts[m.type] || 0) + 1;
  }
  console.error(`  Type breakdown:`);
  for (const [type, count] of Object.entries(typeCounts).sort((a, b) => b[1] - a[1])) {
    console.error(`    ${type}: ${count}`);
  }
}

// CLI
program
  .name('discover')
  .description('Discover available models from an AI provider API')
  .requiredOption('-p, --provider <name>', `Provider name (${Object.keys(PROVIDERS).join('/')})`)
  .requiredOption('-k, --key <apikey>', 'API Key')
  .option('-u, --base-url <url>', 'Override base URL')
  .action(async (opts) => {
    await discover(opts.provider, opts.key, opts.baseUrl);
  });

program.parse();
