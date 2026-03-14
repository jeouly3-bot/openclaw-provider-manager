# Supported AI Providers

## Alibaba Cloud Bailian (DashScope)

- **Provider ID**: `bailian`
- **Base URL**: `https://dashscope.aliyuncs.com/compatible-mode/v1`
- **Key Format**: `sk-` followed by 32 hex characters
- **Notes**: Unified model marketplace. Hosts Qwen, DeepSeek, GLM, Kimi, MiniMax and many more via single API. Free quota is per-account, shared across all keys from the same account.

## DeepSeek

- **Provider ID**: `deepseek`
- **Base URL**: `https://api.deepseek.com/v1`
- **Key Format**: `sk-` prefix
- **Notes**: DeepSeek direct API. Models: deepseek-chat (V3), deepseek-reasoner (R1).

## Zhipu AI (智谱)

- **Provider ID**: `zhipu`
- **Base URL**: `https://open.bigmodel.cn/api/paas/v4`
- **Key Format**: `{hex_id}.{alpha_secret}` (e.g., `49911cfc...PvUV2ni...`)
- **Notes**: GLM series models. Key format is distinctive and auto-detectable.

## Kimi / Moonshot (月之暗面)

- **Provider ID**: `kimi`
- **Base URL**: `https://api.moonshot.cn/v1`
- **Key Format**: `sk-` prefix
- **Notes**: Kimi series models.

## OpenAI

- **Provider ID**: `openai`
- **Base URL**: `https://api.openai.com/v1`
- **Key Format**: `sk-` prefix
- **Notes**: GPT series models.

## SiliconFlow

- **Provider ID**: `siliconflow`
- **Base URL**: `https://api.siliconflow.cn/v1`
- **Key Format**: `sk-` prefix
- **Notes**: Model marketplace similar to Bailian.

## Custom Provider

- **Provider ID**: `custom`
- **Base URL**: Must be specified with `--base-url`
- **Notes**: Any OpenAI-compatible API endpoint. Must support `GET /models` for auto-discovery.
