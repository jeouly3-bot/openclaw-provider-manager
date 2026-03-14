#!/usr/bin/env node
'use strict';

const { program } = require('commander');
const fs = require('fs');
const path = require('path');
const { readJSON, writeJSONAtomic, backupFile, resolveRegistryPath, maskKey } = require('../lib/utils');

// Preferred text models in priority order (primary candidates)
const PREFERRED_TEXT_MODELS = [
  'qwen3.5-plus', 'qwen-plus-latest', 'qwen-max-latest',
  'deepseek-v3', 'deepseek-r1', 'glm-5', 'qwq-plus',
  'deepseek-v3.1', 'kimi-k2-thinking', 'qwen-turbo', 'qwen-flash',
  'qwen3-235b-a22b', 'qwen3-32b', 'qwen3-30b-a3b'
];

/**
 * Get available models from registry for a provider (status=available only).
 * Sorted: preferred text models first, then text, then code, then others.
 */
function getAvailableModels(registry, providerName) {
  const prov = registry.providers[providerName];
  if (!prov) return [];
  const models = Object.entries(prov.models || {})
    .filter(([, m]) => m.status === 'available')
    .map(([id, m]) => ({ id, type: m.type }));

  // Sort: preferred list first (by index), then text, then code, then other
  models.sort((a, b) => {
    const aIdx = PREFERRED_TEXT_MODELS.indexOf(a.id);
    const bIdx = PREFERRED_TEXT_MODELS.indexOf(b.id);
    // Both in preferred list: sort by list order
    if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
    // One in preferred list: it goes first
    if (aIdx !== -1) return -1;
    if (bIdx !== -1) return 1;
    // text before code before others
    const typeOrder = { text: 0, code: 1 };
    const aType = typeOrder[a.type] ?? 2;
    const bType = typeOrder[b.type] ?? 2;
    if (aType !== bType) return aType - bType;
    return a.id.localeCompare(b.id);
  });

  return models;
}

/**
 * Get key info from registry for a provider+label.
 */
function getKeyByLabel(registry, providerName, label) {
  const prov = registry.providers[providerName];
  if (!prov) return null;
  return prov.keys.find(k => k.label === label) || prov.keys[0] || null;
}

// ─── Format A: OpenClaw Gateway Config ─────────────────────

function syncGateway(configPath, registry, providerName, keyLabel) {
  const config = readJSON(configPath);
  if (!config) {
    console.error(`Config file not found: ${configPath}`);
    process.exit(1);
  }

  const available = getAvailableModels(registry, providerName);
  const textModels = available.filter(m => m.type === 'text' || m.type === 'code');
  if (textModels.length === 0) {
    console.error(`No available text/code models for ${providerName}. Skipping.`);
    return false;
  }

  const keyInfo = getKeyByLabel(registry, providerName, keyLabel);
  const prov = registry.providers[providerName];

  // Backup
  const bakPath = backupFile(configPath);
  if (bakPath) console.log(`  Backup: ${bakPath}`);

  // Update models.providers.<providerName>
  if (config.models && config.models.providers && config.models.providers[providerName]) {
    const provConfig = config.models.providers[providerName];
    if (keyInfo) provConfig.apiKey = keyInfo.key;
    if (prov) provConfig.baseUrl = prov.base_url;

    // Rebuild models array
    provConfig.models = textModels.map(m => {
      // Preserve existing model config (contextWindow, maxTokens) if present
      const existing = (provConfig.models || []).find(em => em.id === m.id);
      return existing || { id: m.id, name: m.id };
    });
  }

  // Update agents.defaults.model primary + fallbacks
  if (config.agents && config.agents.defaults && config.agents.defaults.model) {
    const modelConfig = config.agents.defaults.model;
    const prefix = `${providerName}/`;

    modelConfig.primary = prefix + textModels[0].id;

    // Build fallbacks from remaining text models + keep non-provider fallbacks
    const existingNonProvider = (modelConfig.fallbacks || [])
      .filter(f => !f.startsWith(prefix));

    const newFallbacks = textModels.slice(1).map(m => prefix + m.id);
    modelConfig.fallbacks = [...newFallbacks, ...existingNonProvider];
  }

  writeJSONAtomic(configPath, config);
  console.log(`  Updated: ${configPath}`);
  console.log(`  Primary: ${providerName}/${textModels[0].id}`);
  console.log(`  Fallbacks: ${textModels.length - 1} ${providerName} models + existing non-${providerName} fallbacks`);
  return true;
}

// ─── Format B: Income-Engine Agent Config ──────────────────

function syncAgent(configPath, registry, providerName, keyLabel) {
  const config = readJSON(configPath);
  if (!config) {
    console.error(`Config file not found: ${configPath}`);
    process.exit(1);
  }

  const available = getAvailableModels(registry, providerName);
  const textModels = available.filter(m => m.type === 'text' || m.type === 'code');
  if (textModels.length === 0) {
    console.error(`No available text/code models for ${providerName}. Skipping ${configPath}`);
    return false;
  }

  // Determine label: use keyLabel or agent_name from config
  const effectiveLabel = keyLabel || config.agent_name;
  const keyInfo = getKeyByLabel(registry, providerName, effectiveLabel);
  const prov = registry.providers[providerName];

  // Backup
  const bakPath = backupFile(configPath);
  if (bakPath) console.log(`  Backup: ${bakPath}`);

  // Find or create the provider entry in llm_providers
  if (!config.llm_providers) config.llm_providers = [];

  let provEntry = config.llm_providers.find(p =>
    p.provider === providerName ||
    p.provider === `aliyun-${providerName}` ||
    p.provider === 'aliyun-bailian' && providerName === 'bailian'
  );

  if (!provEntry) {
    provEntry = {
      provider: providerName === 'bailian' ? 'aliyun-bailian' : providerName,
      api_key: '',
      base_url: '',
      models: { primary: '', fallback: [] },
      usage_tracking: true
    };
    config.llm_providers.push(provEntry);
  }

  if (keyInfo) provEntry.api_key = keyInfo.key;
  if (prov) provEntry.base_url = prov.base_url;

  provEntry.models.primary = textModels[0].id;
  provEntry.models.fallback = textModels.slice(1).map(m => m.id);

  writeJSONAtomic(configPath, config);
  const agentName = config.agent_name || path.basename(path.dirname(configPath));
  console.log(`  [${agentName}] Updated: ${configPath}`);
  console.log(`  Primary: ${textModels[0].id}, Fallbacks: ${textModels.length - 1}`);
  return true;
}

// ─── Batch Mode ─────────────────────────────────────────

function syncBatchAgents(configDir, registry, providerName) {
  if (!fs.existsSync(configDir)) {
    console.error(`Directory not found: ${configDir}`);
    process.exit(1);
  }

  const entries = fs.readdirSync(configDir, { withFileTypes: true });
  let updated = 0;
  let skipped = 0;

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const configPath = path.join(configDir, entry.name, 'openclaw.json');
    if (!fs.existsSync(configPath)) continue;

    const config = readJSON(configPath);
    const agentName = config ? config.agent_name : entry.name;
    console.log(`\nSyncing ${agentName}...`);

    const success = syncAgent(configPath, registry, providerName, agentName);
    if (success) updated++;
    else skipped++;
  }

  console.log(`\nBatch complete: ${updated} updated, ${skipped} skipped.`);
}

// ─── CLI ────────────────────────────────────────────────

program
  .name('sync-config')
  .description('Sync registry model status to OpenClaw config files')
  .requiredOption('-f, --format <type>', 'Config format: "gateway" or "agent"')
  .requiredOption('-p, --provider <name>', 'Provider name to sync')
  .option('-c, --config <path>', 'Path to a single config file')
  .option('-d, --config-dir <path>', 'Path to directory containing agent subdirs (batch mode)')
  .option('-l, --key-label <name>', 'Key label to use (matches agent name)')
  .option('-r, --registry <path>', 'Path to registry JSON file')
  .action(async (opts) => {
    const regPath = resolveRegistryPath(opts.registry);
    const registry = readJSON(regPath);
    if (!registry) {
      console.error(`Registry not found: ${regPath}`);
      console.error('Run "setup.js" first or use "registry.js add-key" to create one.');
      process.exit(1);
    }

    if (opts.configDir) {
      // Batch mode
      syncBatchAgents(opts.configDir, registry, opts.provider);
    } else if (opts.config) {
      // Single file mode
      console.log(`Syncing ${opts.format} config...`);
      if (opts.format === 'gateway') {
        syncGateway(opts.config, registry, opts.provider, opts.keyLabel);
      } else if (opts.format === 'agent') {
        syncAgent(opts.config, registry, opts.provider, opts.keyLabel);
      } else {
        console.error(`Unknown format: ${opts.format}. Use "gateway" or "agent".`);
        process.exit(1);
      }
    } else {
      console.error('Specify --config (single file) or --config-dir (batch mode).');
      process.exit(1);
    }
  });

program.parse();
