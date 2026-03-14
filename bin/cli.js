#!/usr/bin/env node
'use strict';

const { execFileSync } = require('child_process');
const path = require('path');

const args = process.argv.slice(2);
const command = args[0];
const rest = args.slice(1);

const scriptsDir = path.join(__dirname, '..', 'scripts');

const commands = {
  discover:       'discover.js',
  registry:       'registry.js',
  sync:           'sync-config.js',
  setup:          'setup.js',
  'health-check': 'health-check.js',
  health:         'health-check.js'
};

if (!command || command === '--help' || command === '-h') {
  console.log(`openclaw-pm - OpenClaw Provider Manager CLI

Usage:
  openclaw-pm <command> [options]

Commands:
  discover        Discover models from a provider API
  registry        Manage the shared model registry (add-key, status, mark-exhausted, next-model, reset, etc.)
  sync            Sync registry to agent/gateway config files
  setup           Interactive first-time setup wizard
  health-check    Output JSON health status of the registry

Examples:
  openclaw-pm registry add-key --provider bailian --key sk-xxx --label "my-agent"
  openclaw-pm registry status
  openclaw-pm health-check
  openclaw-pm discover --provider bailian --key sk-xxx

More info: https://github.com/jeouly3-bot/openclaw-provider-manager`);
  process.exit(0);
}

const scriptFile = commands[command];
if (!scriptFile) {
  console.error(`Unknown command: "${command}". Run "openclaw-pm --help" for available commands.`);
  process.exit(1);
}

const scriptPath = path.join(scriptsDir, scriptFile);

try {
  execFileSync(process.execPath, [scriptPath, ...rest], { stdio: 'inherit' });
} catch (err) {
  process.exit(err.status || 1);
}
