#!/usr/bin/env node
'use strict';

const { program } = require('commander');
const path = require('path');
const fs = require('fs');
const readline = require('readline');
const { execSync } = require('child_process');
const { readJSON, resolveRegistryPath } = require('../lib/utils');
const { PROVIDERS } = require('../lib/providers');

function ask(rl, question) {
  return new Promise(resolve => rl.question(question, resolve));
}

async function setup(opts) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  console.log('');
  console.log('╔══════════════════════════════════════════════════════╗');
  console.log('║   OpenClaw Provider Manager - First Time Setup      ║');
  console.log('╚══════════════════════════════════════════════════════╝');
  console.log('');

  // 1. Registry path
  const defaultRegPath = opts.registryPath || resolveRegistryPath();
  const regPathInput = await ask(rl,
    `Registry file path [${defaultRegPath}]: `
  );
  const regPath = regPathInput.trim() || defaultRegPath;

  const existing = readJSON(regPath);
  if (existing && existing.version) {
    console.log(`\nExisting registry found with ${Object.keys(existing.providers || {}).length} providers.`);
    const cont = await ask(rl, 'Continue and add more keys? (y/n) [y]: ');
    if (cont.trim().toLowerCase() === 'n') {
      console.log('Setup cancelled.');
      rl.close();
      return;
    }
  }

  // 2. Choose provider
  console.log('\nAvailable providers:');
  const providerNames = Object.keys(PROVIDERS);
  providerNames.forEach((name, i) => {
    console.log(`  ${i + 1}. ${name} - ${PROVIDERS[name].name}`);
  });
  const provChoice = await ask(rl, `\nSelect provider (1-${providerNames.length}) [1]: `);
  const provIndex = parseInt(provChoice || '1', 10) - 1;
  const providerName = providerNames[provIndex] || 'bailian';
  console.log(`Selected: ${providerName} (${PROVIDERS[providerName].name})`);

  // 3. Custom base URL if needed
  let baseUrl = PROVIDERS[providerName].baseUrl;
  if (!baseUrl) {
    baseUrl = await ask(rl, 'Enter base URL (e.g., https://api.example.com/v1): ');
    if (!baseUrl.trim()) {
      console.error('Base URL is required for custom provider.');
      rl.close();
      return;
    }
    baseUrl = baseUrl.trim();
  }

  // 4. API Key
  const apiKey = await ask(rl, '\nEnter API Key: ');
  if (!apiKey.trim()) {
    console.error('API Key is required.');
    rl.close();
    return;
  }

  // 5. Label
  const label = await ask(rl, 'Label for this key (e.g., agent name): ');
  if (!label.trim()) {
    console.error('Label is required.');
    rl.close();
    return;
  }

  rl.close();

  // 6. Run add-key
  console.log('\nDiscovering models...');
  const registryScript = path.join(__dirname, 'registry.js');
  const baseUrlArg = PROVIDERS[providerName].baseUrl ? '' : `--base-url "${baseUrl}"`;
  const cmd = `node "${registryScript}" --registry "${regPath}" add-key --provider ${providerName} --key ${apiKey.trim()} --label "${label.trim()}" ${baseUrlArg}`;

  try {
    execSync(cmd, { stdio: 'inherit', timeout: 120000 });
  } catch (err) {
    console.error('\nSetup failed during model discovery.');
    process.exit(1);
  }

  // 7. Show multi-agent setup instructions
  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log('║   Multi-Agent Shared Registry Setup                 ║');
  console.log('╚══════════════════════════════════════════════════════╝');
  console.log('');
  console.log('To share model status across multiple agents, ensure all agents');
  console.log('point to the same registry file.');
  console.log('');
  console.log('Option A: Set environment variable for all agents:');
  console.log(`  PROVIDER_REGISTRY_PATH="${regPath}"`);
  console.log('');
  console.log('Option B: Add to each agent\'s openclaw.json:');
  console.log(`  "skills": {`);
  console.log(`    "entries": {`);
  console.log(`      "provider-manager": {`);
  console.log(`        "enabled": true,`);
  console.log(`        "config": {`);
  console.log(`          "registryPath": "${regPath.replace(/\\/g, '/')}"`);
  console.log(`        }`);
  console.log(`      }`);
  console.log(`    }`);
  console.log(`  }`);
  console.log('');
  console.log('Option C: Always pass --registry flag:');
  console.log(`  node registry.js --registry "${regPath}" status`);
  console.log('');
  console.log('To add more keys for other agents, run:');
  console.log(`  node scripts/registry.js --registry "${regPath}" add-key \\`);
  console.log(`    --provider ${providerName} --key <NEW_KEY> --label "<AGENT_NAME>"`);
  console.log('');
  console.log('To sync configs after adding keys:');
  console.log(`  node scripts/sync-config.js --registry "${regPath}" \\`);
  console.log(`    --format agent --config-dir <AGENTS_DIR> --provider ${providerName}`);
  console.log('');
  console.log('Setup complete!');
}

program
  .name('setup')
  .description('First-time setup wizard for provider-manager')
  .option('--registry-path <path>', 'Default registry file path')
  .action(async (opts) => {
    await setup(opts);
  });

program.parse();
