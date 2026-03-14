#!/usr/bin/env node
'use strict';

const { program } = require('commander');
const path = require('path');
const { execSync } = require('child_process');
const { withLock } = require('../lib/file-lock');
const { readJSON, writeJSONAtomic, resolveRegistryPath, maskKey, makeKeyId, now } = require('../lib/utils');
const { PROVIDERS } = require('../lib/providers');

/**
 * Load or initialize the registry file.
 */
function loadRegistry(registryPath) {
  const data = readJSON(registryPath);
  if (data && data.version) return data;
  return {
    version: 1,
    updated_at: now(),
    providers: {},
    blacklist: []
  };
}

/**
 * Save registry with timestamp update.
 */
function saveRegistry(registryPath, registry) {
  registry.updated_at = now();
  writeJSONAtomic(registryPath, registry);
}

// ─── Subcommands ──────────────────────────────────────────

/**
 * status: Show registry status.
 */
async function cmdStatus(opts) {
  const regPath = resolveRegistryPath(opts.registry);
  const registry = loadRegistry(regPath);

  if (opts.provider) {
    const prov = registry.providers[opts.provider];
    if (!prov) {
      console.log(`Provider "${opts.provider}" not found in registry.`);
      return;
    }
    printProviderStatus(opts.provider, prov);
  } else {
    const providerNames = Object.keys(registry.providers);
    if (providerNames.length === 0) {
      console.log('Registry is empty. Use "add-key" to add a provider.');
      return;
    }
    for (const name of providerNames) {
      printProviderStatus(name, registry.providers[name]);
      console.log('');
    }
  }

  if (registry.blacklist.length > 0) {
    console.log(`Blacklisted models (${registry.blacklist.length}): ${registry.blacklist.slice(0, 5).join(', ')}${registry.blacklist.length > 5 ? '...' : ''}`);
  }
}

function printProviderStatus(name, prov) {
  const models = prov.models || {};
  const modelIds = Object.keys(models);
  const available = modelIds.filter(id => models[id].status === 'available');
  const exhausted = modelIds.filter(id => models[id].status === 'exhausted');
  const keys = prov.keys || [];

  console.log(`[${name}] ${prov.name || name}`);
  console.log(`  Base URL: ${prov.base_url}`);
  console.log(`  Keys: ${keys.length}`);
  for (const k of keys) {
    console.log(`    - ${k.label} (${maskKey(k.key)})`);
  }
  console.log(`  Models: ${modelIds.length} total, ${available.length} available, ${exhausted.length} exhausted`);

  if (exhausted.length > 0) {
    console.log(`  Exhausted:`);
    for (const id of exhausted) {
      const m = models[id];
      console.log(`    - ${id} (by ${m.exhausted_by || '?'}, at ${m.exhausted_at || '?'})`);
    }
  }
}

/**
 * mark-exhausted: Mark a model as quota exhausted.
 */
async function cmdMarkExhausted(opts) {
  const regPath = resolveRegistryPath(opts.registry);

  await withLock(regPath, () => {
    const registry = loadRegistry(regPath);
    const prov = registry.providers[opts.provider];
    if (!prov) {
      console.error(`Provider "${opts.provider}" not found. Use "add-key" first.`);
      process.exit(1);
    }
    if (!prov.models[opts.model]) {
      console.error(`Model "${opts.model}" not found in provider "${opts.provider}".`);
      process.exit(1);
    }

    prov.models[opts.model].status = 'exhausted';
    prov.models[opts.model].exhausted_at = now();
    prov.models[opts.model].exhausted_by = opts.by || 'unknown';
    prov.models[opts.model].error_count = (prov.models[opts.model].error_count || 0) + 1;

    saveRegistry(regPath, registry);
    console.log(`Marked ${opts.provider}/${opts.model} as exhausted (by ${opts.by || 'unknown'}).`);
  });
}

/**
 * next-model: Get the next available model of a given type.
 */
async function cmdNextModel(opts) {
  const regPath = resolveRegistryPath(opts.registry);
  const registry = loadRegistry(regPath);
  const prov = registry.providers[opts.provider];
  if (!prov) {
    console.error(`Provider "${opts.provider}" not found.`);
    process.exit(1);
  }

  const excluded = new Set((opts.exclude || '').split(',').map(s => s.trim()).filter(Boolean));
  const models = prov.models || {};
  const candidates = Object.entries(models)
    .filter(([id, m]) => m.status === 'available' && !excluded.has(id))
    .filter(([id, m]) => !opts.type || m.type === opts.type);

  if (candidates.length === 0) {
    // If no models of requested type, try any available model
    const anyAvailable = Object.entries(models)
      .filter(([id, m]) => m.status === 'available' && !excluded.has(id));
    if (anyAvailable.length === 0) {
      console.error(`No available models in ${opts.provider}. All exhausted.`);
      process.exit(1);
    }
    console.log(JSON.stringify({ model: anyAvailable[0][0], type: anyAvailable[0][1].type, fallback: true }));
    return;
  }

  // Prefer models with higher success counts
  candidates.sort((a, b) => (b[1].success_count || 0) - (a[1].success_count || 0));
  console.log(JSON.stringify({ model: candidates[0][0], type: candidates[0][1].type, fallback: false }));
}

/**
 * add-key: Add a new API key and discover models.
 */
async function cmdAddKey(opts) {
  const regPath = resolveRegistryPath(opts.registry);

  // Run discover to get model list
  const discoverScript = path.join(__dirname, 'discover.js');
  let discoverResult;
  try {
    const baseUrlArg = opts.baseUrl ? `--base-url "${opts.baseUrl}"` : '';
    const cmd = `node "${discoverScript}" --provider ${opts.provider} --key ${opts.key} ${baseUrlArg}`;
    const stdout = execSync(cmd, { encoding: 'utf8', timeout: 60000 });
    discoverResult = JSON.parse(stdout);
  } catch (err) {
    console.error(`Model discovery failed: ${err.message}`);
    process.exit(1);
  }

  await withLock(regPath, () => {
    const registry = loadRegistry(regPath);
    const providerDef = PROVIDERS[opts.provider] || {};

    // Initialize provider if not exists
    if (!registry.providers[opts.provider]) {
      registry.providers[opts.provider] = {
        name: providerDef.name || opts.provider,
        base_url: opts.baseUrl || providerDef.baseUrl || discoverResult.base_url,
        keys: [],
        models: {}
      };
    }

    const prov = registry.providers[opts.provider];

    // Add key (check for duplicates)
    const keyId = makeKeyId(opts.label, opts.key);
    const exists = prov.keys.find(k => k.key === opts.key);
    if (exists) {
      console.error(`Key ${maskKey(opts.key)} already registered as "${exists.label}".`);
    } else {
      prov.keys.push({
        key_id: keyId,
        key: opts.key,
        label: opts.label,
        added_at: now()
      });
      console.log(`Added key: ${opts.label} (${maskKey(opts.key)})`);
    }

    // Merge discovered models (don't overwrite existing status)
    let newCount = 0;
    for (const model of discoverResult.models) {
      if (!prov.models[model.id]) {
        prov.models[model.id] = {
          type: model.type,
          status: 'available',
          last_success: null,
          error_count: 0,
          success_count: 0
        };
        newCount++;
      }
    }

    // Merge blacklist
    const blSet = new Set(registry.blacklist);
    for (const bl of discoverResult.blacklisted || []) {
      blSet.add(bl);
    }
    registry.blacklist = [...blSet].sort();

    saveRegistry(regPath, registry);
    console.log(`Discovered ${discoverResult.models.length} models, ${newCount} new. Blacklisted: ${discoverResult.blacklisted_count}.`);
  });
}

/**
 * reset: Clear all exhausted marks for a provider (new account = fresh quota).
 */
async function cmdReset(opts) {
  const regPath = resolveRegistryPath(opts.registry);

  await withLock(regPath, () => {
    const registry = loadRegistry(regPath);
    const prov = registry.providers[opts.provider];
    if (!prov) {
      console.error(`Provider "${opts.provider}" not found.`);
      process.exit(1);
    }

    let resetCount = 0;
    for (const [id, model] of Object.entries(prov.models)) {
      if (model.status === 'exhausted') {
        model.status = 'available';
        model.exhausted_at = null;
        model.exhausted_by = null;
        model.error_count = 0;
        resetCount++;
      }
    }

    saveRegistry(regPath, registry);
    console.log(`Reset ${resetCount} exhausted models to available in "${opts.provider}".`);
  });
}

/**
 * blacklist-add / blacklist-remove: Manage the blacklist.
 */
async function cmdBlacklistAdd(opts) {
  const regPath = resolveRegistryPath(opts.registry);
  await withLock(regPath, () => {
    const registry = loadRegistry(regPath);
    const blSet = new Set(registry.blacklist);
    blSet.add(opts.model);
    registry.blacklist = [...blSet].sort();

    // Also mark in all providers
    for (const prov of Object.values(registry.providers)) {
      if (prov.models[opts.model]) {
        delete prov.models[opts.model];
      }
    }

    saveRegistry(regPath, registry);
    console.log(`Added "${opts.model}" to blacklist.`);
  });
}

async function cmdBlacklistRemove(opts) {
  const regPath = resolveRegistryPath(opts.registry);
  await withLock(regPath, () => {
    const registry = loadRegistry(regPath);
    registry.blacklist = registry.blacklist.filter(m => m !== opts.model);
    saveRegistry(regPath, registry);
    console.log(`Removed "${opts.model}" from blacklist.`);
  });
}

// ─── CLI Setup ──────────────────────────────────────────

program
  .name('registry')
  .description('Shared model registry: track model availability across agents')
  .option('-r, --registry <path>', 'Path to registry JSON file');

program
  .command('status')
  .description('Show registry status')
  .option('-p, --provider <name>', 'Filter by provider')
  .action(async (cmdOpts) => {
    const opts = { ...program.opts(), ...cmdOpts };
    await cmdStatus(opts);
  });

program
  .command('mark-exhausted')
  .description('Mark a model as quota exhausted (permanent until reset)')
  .requiredOption('-p, --provider <name>', 'Provider name')
  .requiredOption('-m, --model <id>', 'Model ID')
  .option('-b, --by <agent>', 'Agent that exhausted the model')
  .action(async (cmdOpts) => {
    const opts = { ...program.opts(), ...cmdOpts };
    await cmdMarkExhausted(opts);
  });

program
  .command('next-model')
  .description('Get the next available model')
  .requiredOption('-p, --provider <name>', 'Provider name')
  .option('-t, --type <type>', 'Model type filter (text/code/vision/...)')
  .option('-e, --exclude <models>', 'Comma-separated model IDs to exclude')
  .action(async (cmdOpts) => {
    const opts = { ...program.opts(), ...cmdOpts };
    await cmdNextModel(opts);
  });

program
  .command('add-key')
  .description('Add an API key and auto-discover models')
  .requiredOption('-p, --provider <name>', 'Provider name')
  .requiredOption('-k, --key <apikey>', 'API Key')
  .requiredOption('-l, --label <name>', 'Label for this key (e.g., agent name)')
  .option('-u, --base-url <url>', 'Override base URL')
  .action(async (cmdOpts) => {
    const opts = { ...program.opts(), ...cmdOpts };
    await cmdAddKey(opts);
  });

program
  .command('reset')
  .description('Reset all exhausted models to available (for new account keys)')
  .requiredOption('-p, --provider <name>', 'Provider name')
  .action(async (cmdOpts) => {
    const opts = { ...program.opts(), ...cmdOpts };
    await cmdReset(opts);
  });

program
  .command('blacklist-add')
  .description('Add a model to the blacklist')
  .requiredOption('-m, --model <id>', 'Model ID')
  .action(async (cmdOpts) => {
    const opts = { ...program.opts(), ...cmdOpts };
    await cmdBlacklistAdd(opts);
  });

program
  .command('blacklist-remove')
  .description('Remove a model from the blacklist')
  .requiredOption('-m, --model <id>', 'Model ID')
  .action(async (cmdOpts) => {
    const opts = { ...program.opts(), ...cmdOpts };
    await cmdBlacklistRemove(opts);
  });

program.parse();
