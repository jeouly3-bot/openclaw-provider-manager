# openclaw-provider-manager

OpenClaw Skill：AI 模型供应商管理器 — 自动发现模型、追踪额度、多 Agent 共享状态、额度用完自动切换。

## 功能

- **模型自动发现**：通过 `/v1/models` API 自动获取供应商所有可用模型
- **额度追踪**：标记耗尽的模型，多 Agent 间共享状态（文件锁保证并发安全）
- **自动切换**：模型额度用完后，自动选择下一个可用模型
- **批量同步**：一条命令更新所有 Agent 的配置文件
- **多供应商**：内置阿里云百炼、DeepSeek、智谱、Kimi、OpenAI、SiliconFlow，支持任何 OpenAI 兼容端点

## 内置供应商

| 供应商 | 端点 |
|---|---|
| 阿里云百炼 (bailian) | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| DeepSeek | `https://api.deepseek.com/v1` |
| 智谱 (zhipu) | `https://open.bigmodel.cn/api/paas/v4` |
| Kimi (Moonshot) | `https://api.moonshot.cn/v1` |
| OpenAI | `https://api.openai.com/v1` |
| SiliconFlow | `https://api.siliconflow.cn/v1` |

也支持 `--provider custom --base-url <your-endpoint>` 接入任何 OpenAI 兼容服务。

## 安装

```bash
git clone https://github.com/<your-username>/openclaw-provider-manager.git
cd openclaw-provider-manager
npm install
```

## 快速开始

### 1. 首次设置（交互式向导）

```bash
npm run setup
```

### 2. 手动添加 Key 并发现模型

```bash
node scripts/registry.js add-key \
  --provider bailian \
  --key sk-your-api-key \
  --label "我的百炼账户"
```

### 3. 查看模型状态

```bash
node scripts/registry.js status --provider bailian
```

### 4. 标记模型额度用完

```bash
node scripts/registry.js mark-exhausted \
  --provider bailian \
  --model qwen3.5-plus \
  --by "Agent-小艺"
```

### 5. 获取下一个可用模型

```bash
node scripts/registry.js next-model --provider bailian --type text
```

### 6. 同步到 Agent 配置

```bash
# 单个 Agent
node scripts/sync-config.js \
  --format agent \
  --provider bailian \
  --config ./path/to/openclaw.json \
  --key-label "小艺"

# 批量同步所有 Agent
node scripts/sync-config.js \
  --format agent \
  --provider bailian \
  --config-dir ./agents/
```

### 7. 新账户重置

当用户提供新的账户 Key 时，重置所有模型状态：

```bash
node scripts/registry.js reset --provider bailian
node scripts/registry.js add-key --provider bailian --key sk-new-key --label "新账户"
```

## 命令参考

### discover.js — 模型发现

```bash
node scripts/discover.js --provider <name> --key <api-key> [--base-url <url>]
```

### registry.js — 注册表管理

| 子命令 | 说明 |
|---|---|
| `add-key` | 添加 Key 并自动发现模型 |
| `status` | 查看模型状态统计 |
| `mark-exhausted` | 标记模型额度用完 |
| `next-model` | 获取下一个可用模型 |
| `reset` | 重置所有模型为可用 |
| `blacklist-add` | 添加模型到黑名单 |
| `blacklist-remove` | 从黑名单移除模型 |

### sync-config.js — 配置同步

```bash
# Gateway 格式
node scripts/sync-config.js --format gateway --provider bailian --config ./openclaw_gateway.json

# Agent 格式（单个）
node scripts/sync-config.js --format agent --provider bailian --config ./openclaw.json --key-label "小艺"

# Agent 格式（批量）
node scripts/sync-config.js --format agent --provider bailian --config-dir ./agents/
```

## 作为 OpenClaw Skill 使用

将此仓库克隆到你的 OpenClaw 工作目录，Agent 会自动识别 `SKILL.md` 并获得模型管理能力。

Agent 遇到 403/额度不足错误时，可以：
1. 调用 `registry.js mark-exhausted` 标记当前模型
2. 调用 `registry.js next-model` 获取替代模型
3. 调用 `sync-config.js` 更新配置
4. 继续工作，无需人工干预

## 架构

```
openclaw-provider-manager/
├── SKILL.md                    # OpenClaw Skill 定义
├── package.json
├── lib/
│   ├── providers.js            # 供应商配置 + 模型分类
│   ├── file-lock.js            # 文件锁（并发安全）
│   └── utils.js                # JSON I/O、原子写入、备份
├── scripts/
│   ├── discover.js             # 模型自动发现
│   ├── registry.js             # 共享注册表管理
│   ├── sync-config.js          # 配置文件同步
│   └── setup.js                # 首次设置向导
├── references/
│   ├── blacklist.json          # 无免费额度的模型黑名单
│   └── providers.md            # 供应商端点参考
└── assets/
    └── registry-template.json  # 注册表模板
```

## 许可证

MIT
