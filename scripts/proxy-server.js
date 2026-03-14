#!/usr/bin/env node
'use strict';

/**
 * proxy-server.js — 智能路由代理桥接服务
 * 
 * 读取 shared-registry.json，暴露 HTTP API 给 chat-ui dashboard。
 * 端口: 18880
 * 
 * Endpoints:
 *   GET  /status  — 返回所有模型状态 (chat-ui dashboard 轮询)
 *   POST /reset   — 重置所有耗尽模型为可用
 *   POST /mark    — 标记模型耗尽 { model, by }
 *   GET  /health  — 健康检查
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

// ─── 配置 ──────────────────────────────────────────

const PORT = parseInt(process.env.PROXY_PORT || '18880');
const REGISTRY_PATH = process.env.REGISTRY_PATH
  || path.resolve('D:/OpenClaw/workspace/income-engine/shared-registry.json');
const PROVIDER = process.env.PROVIDER || 'bailian';

// ─── 工具函数 ──────────────────────────────────────

function readRegistry() {
  try {
    return JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
  } catch (e) {
    console.error(`[proxy] Failed to read registry: ${e.message}`);
    return null;
  }
}

function writeRegistry(reg) {
  const tmp = REGISTRY_PATH + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(reg, null, 2), 'utf8');
  fs.renameSync(tmp, REGISTRY_PATH);
}

function getModelsArray(registry) {
  const prov = registry?.providers?.[PROVIDER];
  if (!prov || !prov.models) return [];

  return Object.entries(prov.models).map(([id, m]) => ({
    id,
    type: m.type || 'text',
    available: m.status === 'available',
    exhausted_at: m.exhausted_at || null,
    exhausted_by: m.exhausted_by || null
  }));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      try { resolve(JSON.parse(body)); }
      catch { resolve({}); }
    });
    req.on('error', reject);
  });
}

function sendJSON(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(data));
}

// ─── HTTP 服务 ──────────────────────────────────────

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);

  // CORS preflight
  if (req.method === 'OPTIONS') {
    sendJSON(res, 200, { ok: true });
    return;
  }

  // GET /status — chat-ui dashboard 调用
  if (url.pathname === '/status' && req.method === 'GET') {
    const registry = readRegistry();
    if (!registry) {
      sendJSON(res, 200, { models: [], timestamp: new Date().toISOString(), error: 'registry not found' });
      return;
    }

    const models = getModelsArray(registry);
    const available = models.filter(m => m.available).length;
    const exhausted = models.filter(m => !m.available).length;

    sendJSON(res, 200, {
      models,
      summary: { total: models.length, available, exhausted },
      provider: PROVIDER,
      timestamp: registry.updated_at || new Date().toISOString()
    });
    return;
  }

  // POST /reset — 重置所有耗尽模型
  if (url.pathname === '/reset' && req.method === 'POST') {
    const registry = readRegistry();
    if (!registry) {
      sendJSON(res, 500, { success: false, error: 'registry not found' });
      return;
    }

    const prov = registry.providers?.[PROVIDER];
    if (!prov) {
      sendJSON(res, 404, { success: false, error: `provider ${PROVIDER} not found` });
      return;
    }

    let count = 0;
    for (const [, m] of Object.entries(prov.models || {})) {
      if (m.status === 'exhausted') {
        m.status = 'available';
        delete m.exhausted_at;
        delete m.exhausted_by;
        count++;
      }
    }

    registry.updated_at = new Date().toISOString();
    writeRegistry(registry);

    console.log(`[proxy] Reset ${count} exhausted models`);
    sendJSON(res, 200, { success: true, reset: count });
    return;
  }

  // POST /mark — 标记模型耗尽
  if (url.pathname === '/mark' && req.method === 'POST') {
    const body = await parseBody(req);
    const { model, by } = body;

    if (!model) {
      sendJSON(res, 400, { success: false, error: 'missing model parameter' });
      return;
    }

    const registry = readRegistry();
    if (!registry) {
      sendJSON(res, 500, { success: false, error: 'registry not found' });
      return;
    }

    const prov = registry.providers?.[PROVIDER];
    if (!prov?.models?.[model]) {
      sendJSON(res, 404, { success: false, error: `model ${model} not found` });
      return;
    }

    prov.models[model].status = 'exhausted';
    prov.models[model].exhausted_at = new Date().toISOString();
    prov.models[model].exhausted_by = by || 'proxy-api';

    registry.updated_at = new Date().toISOString();
    writeRegistry(registry);

    console.log(`[proxy] Marked ${model} as exhausted (by ${by || 'proxy-api'})`);
    sendJSON(res, 200, { success: true, model, status: 'exhausted' });
    return;
  }

  // GET /health
  if (url.pathname === '/health') {
    sendJSON(res, 200, { ok: true, port: PORT, registry: REGISTRY_PATH });
    return;
  }

  // 404
  sendJSON(res, 404, { error: 'not found' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[proxy] 智能路由代理已启动 http://127.0.0.1:${PORT}`);
  console.log(`[proxy] Registry: ${REGISTRY_PATH}`);
  console.log(`[proxy] Provider: ${PROVIDER}`);
});
