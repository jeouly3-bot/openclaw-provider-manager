---
name: provider-manager
description: >
  Manage AI provider API keys and models for OpenClaw agents. Auto-discover
  available models from any OpenAI-compatible provider (Alibaba Cloud Bailian/DashScope,
  DeepSeek, Zhipu, Kimi/Moonshot, SiliconFlow, OpenAI, or custom endpoints),
  track model quota exhaustion across multiple agents with a shared registry,
  and auto-switch models at runtime without restart.
  Use when: adding a new API key, checking model availability, viewing exhausted
  models, syncing model configs, setting up multi-agent shared model tracking,
  or when a model returns 403/quota errors. Also use when user says "add API key",
  "new account key", "model used up", "switch model", "check models", or
  "reset models".
---

# Provider Manager

Manage AI provider API keys, auto-discover models, track quota exhaustion across agents, and auto-switch on failure.

## Quick Start

All scripts are in `{baseDir}/scripts/`. Run with `node`:

```bash
# Discover models for a key
node {baseDir}/scripts/discover.js --provider bailian --key sk-xxx

# Add key to shared registry
node {baseDir}/scripts/registry.js add-key --provider bailian --key sk-xxx --label "AgentName"

# Check status
node {baseDir}/scripts/registry.js status

# Sync to agent configs
node {baseDir}/scripts/sync-config.js --format agent --config-dir /path/to/agents --provider bailian
```

## When a Model Fails (403 / Quota Exhausted)

When an API call returns 403, "insufficient quota", or similar errors:

1. Mark the model as exhausted:
   ```bash
   node {baseDir}/scripts/registry.js mark-exhausted --provider {provider} --model {model_id} --by {agent_name}
   ```

2. Get the next available model:
   ```bash
   node {baseDir}/scripts/registry.js next-model --provider {provider} --type text
   ```

3. Sync updated config:
   ```bash
   node {baseDir}/scripts/sync-config.js --format gateway --config {config_path} --provider {provider}
   ```

4. Retry with the new model.

Exhausted models are **permanently marked** until a reset. They will not be retried automatically.

## Adding a New API Key

When user provides a new key (same account):

```bash
node {baseDir}/scripts/registry.js add-key --provider bailian --key sk-NEW --label "AgentName"
node {baseDir}/scripts/sync-config.js --format agent --config /path/to/openclaw.json --provider bailian --key-label "AgentName"
```

## New Account (Reset Exhausted Models)

When user provides keys from a **new account** (fresh quota), reset all exhaustion marks first:

```bash
node {baseDir}/scripts/registry.js reset --provider bailian
node {baseDir}/scripts/registry.js add-key --provider bailian --key sk-NEWACCOUNT --label "AgentName"
node {baseDir}/scripts/sync-config.js --format agent --config-dir /path/to/agents --provider bailian
```

## Supported Providers

Built-in providers: `bailian`, `deepseek`, `zhipu`, `kimi`, `openai`, `siliconflow`, `custom`.

For details, see `{baseDir}/references/providers.md`.

For custom OpenAI-compatible endpoints, use `--provider custom --base-url https://your-api/v1`.

## Multi-Agent Setup

All agents must share the same registry file. Set the path via:

- Environment variable: `PROVIDER_REGISTRY_PATH=/shared/.provider-registry.json`
- CLI flag: `--registry /shared/.provider-registry.json`

When one agent marks a model exhausted, all other agents will see it on their next registry read.

Run `node {baseDir}/scripts/setup.js` for a guided first-time setup.

## Config Formats

Two formats are supported:

**Gateway format** (`--format gateway`): Updates `models.providers.{name}.models[]` and `agents.defaults.model.primary/fallbacks[]` in OpenClaw gateway configs.

**Agent format** (`--format agent`): Updates `llm_providers[].models.primary/fallback[]` in income-engine agent configs.

## Blacklist Management

Models known to have no free quota are in `{baseDir}/references/blacklist.json`. Manage at runtime:

```bash
node {baseDir}/scripts/registry.js blacklist-add --model "model-name"
node {baseDir}/scripts/registry.js blacklist-remove --model "model-name"
```
