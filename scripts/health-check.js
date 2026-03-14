#!/usr/bin/env node
'use strict';

const { resolveRegistryPath, readJSON } = require('../lib/utils');

/**
 * Health check: outputs JSON summary of registry status.
 * Exit code is always 0 (machine-readable output).
 * Status values: healthy, warning, critical, no-registry.
 */

// Parse --registry arg
let registryArg;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--registry' || args[i] === '-r') {
    registryArg = args[i + 1];
    break;
  }
}

const regPath = resolveRegistryPath(registryArg);
const registry = readJSON(regPath);

if (!registry || !registry.version) {
  console.log(JSON.stringify({
    status: 'no-registry',
    summary: 'Registry file not found. First-time setup needed.',
    registry_path: regPath,
    total_models: 0,
    available: 0,
    exhausted: 0,
    by_type: {},
    recently_exhausted: [],
    action_required: 'Run first-time setup: add an API key with registry add-key.'
  }));
  process.exit(0);
}

// Aggregate stats across all providers
let totalModels = 0;
let totalAvailable = 0;
let totalExhausted = 0;
const byType = {};
const recentlyExhausted = [];

for (const [provName, prov] of Object.entries(registry.providers || {})) {
  const models = prov.models || {};
  for (const [modelId, info] of Object.entries(models)) {
    totalModels++;
    const type = info.type || 'text';

    if (!byType[type]) {
      byType[type] = { total: 0, available: 0, exhausted: 0 };
    }
    byType[type].total++;

    if (info.status === 'exhausted') {
      totalExhausted++;
      byType[type].exhausted++;
      recentlyExhausted.push({
        provider: provName,
        model: modelId,
        type,
        exhausted_at: info.exhausted_at || null,
        by: info.exhausted_by || null
      });
    } else {
      totalAvailable++;
      byType[type].available++;
    }
  }
}

// Sort recently exhausted by time (newest first), limit to 10
recentlyExhausted.sort((a, b) => {
  if (!a.exhausted_at) return 1;
  if (!b.exhausted_at) return -1;
  return b.exhausted_at.localeCompare(a.exhausted_at);
});
const topExhausted = recentlyExhausted.slice(0, 10);

// Determine status based on text model exhaustion ratio
const textStats = byType.text || { total: 0, available: 0, exhausted: 0 };
let status;
let actionRequired = null;

if (textStats.total === 0) {
  // No text models at all — treat as needing setup
  status = 'no-registry';
  actionRequired = 'No text models found. Add an API key to discover models.';
} else if (textStats.available === 0) {
  status = 'critical';
  actionRequired = 'All text models are exhausted. A new API key with fresh quota is required.';
} else {
  const exhaustedRatio = textStats.exhausted / textStats.total;
  if (exhaustedRatio >= 0.25) {
    status = 'warning';
    actionRequired = `${Math.round(exhaustedRatio * 100)}% of text models exhausted. Consider adding a new API key.`;
  } else {
    status = 'healthy';
  }
}

const exhaustedPct = textStats.total > 0
  ? Math.round((textStats.exhausted / textStats.total) * 100)
  : 0;

const summary = textStats.total > 0
  ? `${textStats.exhausted}/${textStats.total} text models exhausted (${exhaustedPct}%), ${totalAvailable}/${totalModels} total available`
  : 'No text models in registry';

const output = {
  status,
  summary,
  registry_path: regPath,
  total_models: totalModels,
  available: totalAvailable,
  exhausted: totalExhausted,
  by_type: byType,
  recently_exhausted: topExhausted,
  action_required: actionRequired
};

console.log(JSON.stringify(output, null, 2));
