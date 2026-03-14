'use strict';

/**
 * AI Provider preset table.
 * Maps provider identifiers to their default API endpoints and metadata.
 */

const PROVIDERS = {
  bailian: {
    name: '阿里云百炼 (DashScope)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    modelsPath: '/models',
    keyPattern: /^sk-[a-f0-9]{32}$/,
    notes: 'Alibaba Cloud Bailian marketplace. Hosts Qwen, DeepSeek, GLM, Kimi and more via unified API.'
  },
  deepseek: {
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    modelsPath: '/models',
    keyPattern: /^sk-[a-f0-9]{32}$/,
    notes: 'DeepSeek direct API.'
  },
  zhipu: {
    name: '智谱AI (Zhipu)',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    modelsPath: '/models',
    keyPattern: /^[a-f0-9]+\.[a-zA-Z0-9]+$/,
    notes: 'Zhipu GLM series. Key format: {id}.{secret}'
  },
  kimi: {
    name: 'Kimi / 月之暗面 (Moonshot)',
    baseUrl: 'https://api.moonshot.cn/v1',
    modelsPath: '/models',
    keyPattern: /^sk-/,
    notes: 'Moonshot AI Kimi series.'
  },
  openai: {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    modelsPath: '/models',
    keyPattern: /^sk-/,
    notes: 'OpenAI GPT series.'
  },
  siliconflow: {
    name: 'SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    modelsPath: '/models',
    keyPattern: /^sk-/,
    notes: 'SiliconFlow model marketplace.'
  },
  custom: {
    name: 'Custom Provider',
    baseUrl: null,
    modelsPath: '/models',
    keyPattern: null,
    notes: 'Custom OpenAI-compatible provider. Must specify --base-url.'
  }
};

/**
 * Model type classification based on model ID keywords.
 */
const MODEL_TYPE_RULES = [
  { type: 'embedding', patterns: [/embed/i, /gte-/i, /text-embedding/i, /multimodal-embedding/i] },
  { type: 'rerank', patterns: [/rerank/i] },
  { type: 'tts', patterns: [/tts/i, /sambert/i, /cosyvoice/i, /gummy/i] },
  { type: 'asr', patterns: [/asr/i, /paraformer/i, /fun-asr/i] },
  { type: 'image', patterns: [/image/i, /wanx/i, /wan2/i, /flux/i, /emoji-v/i, /aitryon/i, /wordart/i, /facechain/i, /cogview/i, /z-image/i] },
  { type: 'video', patterns: [/video/i, /i2v/i, /t2v/i, /s2v/i, /r2v/i, /kf2v/i, /animate/i, /liveportrait/i, /videoretalk/i, /emo-v/i] },
  { type: 'vision', patterns: [/vl-/i, /qvq/i, /ocr/i, /vision/i] },
  { type: 'omni', patterns: [/omni/i] },
  { type: 'code', patterns: [/coder/i] },
  { type: 'math', patterns: [/math/i] },
  { type: 'text', patterns: [/.*/] } // fallback: everything else is text
];

/**
 * Classify a model ID into a type string.
 * @param {string} modelId
 * @returns {string}
 */
function classifyModel(modelId) {
  for (const rule of MODEL_TYPE_RULES) {
    if (rule.patterns.some(p => p.test(modelId))) {
      return rule.type;
    }
  }
  return 'text';
}

/**
 * Try to auto-detect provider from a key format.
 * Returns provider id or null if ambiguous.
 * @param {string} key
 * @returns {string|null}
 */
function detectProvider(key) {
  // Zhipu has a distinctive format: hex.alphanum
  if (/^[a-f0-9]{32}\.[a-zA-Z0-9]+$/.test(key)) {
    return 'zhipu';
  }
  // sk-* is ambiguous (bailian, deepseek, kimi, openai all use it)
  return null;
}

module.exports = { PROVIDERS, MODEL_TYPE_RULES, classifyModel, detectProvider };
