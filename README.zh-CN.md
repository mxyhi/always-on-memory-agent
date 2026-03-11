<p align="center">
  <img src="docs/gemini_flash_lite_agent_banner.jpeg" alt="Always-On Agent Memory Layer" width="100%">
</p>

English version: [README.md](README.md)

当前仓库地址：`https://github.com/mxyhi/always-on-memory-agent`
原始仓库地址：`https://github.com/GoogleCloudPlatform/generative-ai`
原始仓库对应目录：`https://github.com/GoogleCloudPlatform/generative-ai/tree/main/gemini/agents/always-on-memory-agent`

# Always On Memory Agent

**一个基于 [Google ADK](https://google.github.io/adk-docs/) + Gemini 3.1 Flash-Lite 构建的常驻 AI 记忆代理**

大多数 AI agent 都有“失忆症”。它们只会在被提问时处理信息，然后很快忘掉一切。这个项目为 agent 提供了一个持久、可演化的记忆层：它以轻量后台进程的形式 24/7 持续运行，不断处理、整合、连接信息。

不需要向量数据库。不需要 embedding。只用一个会读取、思考、写入结构化记忆的 LLM。

## 要解决的问题

当前常见的 LLM 记忆方案都不够理想：

| 方案 | 局限 |
|---|---|
| **向量数据库 + RAG** | 被动式。只在写入时做 embedding，之后依赖检索，没有主动处理。 |
| **对话摘要** | 细节会随时间流失，也缺少跨记忆关联。 |
| **知识图谱** | 构建和维护成本高。 |

真正的缺口在于：几乎没有系统会像人脑那样主动整合信息。人类不会只“存储”记忆。睡眠期间，大脑会重放、连接、压缩信息。这个 agent 做的就是类似的事情。

## 架构

![Architecture Diagram](docs/architecture.png)

每个 agent 都有自己读写记忆存储的工具。调度器会把外部请求路由到正确的专职 agent。

## 工作方式

### 1. 摄入

你可以把**任意文件**交给 agent：文本、图片、音频、视频、PDF 都可以。**IngestAgent** 会利用 Gemini 的多模态能力，从这些输入中提取结构化信息：

```
输入: "Anthropic reports 62% of Claude usage is code-related.
      AI agents are the fastest growing category."
           │
           ▼
   ┌─────────────────────────────────────────────┐
   │ Summary:  Anthropic reports 62% of Claude   │
   │           usage is code-related...          │
   │ Entities: [Anthropic, Claude, AI agents]    │
   │ Topics:   [AI, code generation, agents]     │
   │ Importance: 0.8                             │
   └─────────────────────────────────────────────┘
```

**支持的文件类型（共 27 种）：**

| 类别 | 扩展名 |
|---|---|
| 文本 | `.txt`, `.md`, `.json`, `.csv`, `.log`, `.xml`, `.yaml`, `.yml` |
| 图片 | `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.bmp`, `.svg` |
| 音频 | `.mp3`, `.wav`, `.ogg`, `.flac`, `.m4a`, `.aac` |
| 视频 | `.mp4`, `.webm`, `.mov`, `.avi`, `.mkv` |
| 文档 | `.pdf` |

**三种摄入方式：**
- **文件监听**：把任意受支持文件丢进 `./inbox` 目录，agent 会自动拾取并处理。
- **Dashboard 上传**：在 Streamlit 控制台中使用 📎 Upload 按钮上传。
- **HTTP API**：通过 `POST /ingest` 发送文本内容。

### 2. 整合

**ConsolidateAgent** 会按定时器运行（默认每 30 分钟一次）。它的行为类似人类睡眠时的大脑，会：

- 回顾尚未整合的记忆
- 找出记忆之间的联系
- 生成跨主题洞察
- 压缩相近信息

```
记忆 #1: "AI agents are growing fast but reliability is a challenge"
记忆 #2: "Q1 priority: reduce inference costs by 40%"
记忆 #3: "Current LLM memory approaches all have gaps"
记忆 #4: "Smart inbox idea: persistent AI memory for email"
                   │
                   ▼  ConsolidateAgent
   ┌─────────────────────────────────────────────┐
   │ Connections:                                │
   │   #1 ↔ #3: Agent reliability needs better   │
   │            memory architectures             │
   │   #2 ↔ #1: Cost reduction enables scaling   │
   │            agent deployment                 │
   │   #3 ↔ #4: Smart inbox is an application    │
   │            of reconstructive memory         │
   │                                             │
   │ Insight: "The bottleneck for next-gen AI    │
   │  tools is the transition from static RAG    │
   │  to dynamic memory systems"                 │
   └─────────────────────────────────────────────┘
```

### 3. 查询

你可以直接提问。**QueryAgent** 会读取所有记忆和整合结果，然后综合生成带来源引用的回答：

```
问: "What should I focus on?"

答: "Based on your memories, prioritize:
     1. Ship the API by March 15 [Memory 2]
     2. The agent reliability gap [Memory 1] could be addressed
        by the reconstructive memory approach [Memory 3]
     3. The smart inbox concept [Memory 4] validates the
        market need for persistent AI memory"
```

## 快速开始

### 1. 安装

```bash
git clone https://github.com/mxyhi/always-on-memory-agent.git
cd always-on-memory-agent
pip install -r requirements.txt
```

### 2. 设置 API Key

```bash
export GOOGLE_API_KEY="your-gemini-api-key"
```

或者在项目根目录创建本地 `.env` 文件：

```bash
cp .env.example .env
```

你可以从 [Vertex AI Studio](https://vertexai.google.com/) 或 [Google AI Studio](https://aistudio.google.com/) 获取 API Key。

### 3. 启动 agent

```bash
python agent.py
```

启动后，agent 会开始：
- 监听 `./inbox/` 中的新文件（文本、图片、音频、视频、PDF）
- 每 30 分钟执行一次整合
- 在 `http://localhost:8888` 提供查询接口

### 4. 喂给它信息

**方式 A：直接丢文件**
```bash
echo "Some important information" > inbox/notes.txt
cp photo.jpg inbox/
cp meeting.mp3 inbox/
cp report.pdf inbox/
# Agent 会在 5-10 秒内自动摄入
```

**方式 B：HTTP API**
```bash
curl -X POST http://localhost:8888/ingest \
  -H "Content-Type: application/json" \
  -d '{"text": "AI agents are the future", "source": "article"}'
```

### 5. 查询

```bash
curl "http://localhost:8888/query?q=what+do+you+know"
```

### 6. Dashboard（可选）

```bash
streamlit run dashboard.py
# 默认打开 http://localhost:8501
```

这个 Streamlit 控制台会连接到已运行的 agent，并提供可视化界面用于：

- **摄入**文本和上传文件（图片、音频、视频、PDF）
- 用自然语言**查询**记忆
- **浏览**和**删除**已存储记忆
- 按需手动触发**整合**

## API 参考

| Endpoint | Method | 说明 |
|---|---|---|
| `/status` | GET | 返回记忆统计信息（数量等） |
| `/memories` | GET | 列出所有已存储记忆 |
| `/ingest` | POST | 摄入新文本（`{"text": "...", "source": "..."}`） |
| `/query?q=...` | GET | 用问题查询记忆 |
| `/consolidate` | POST | 手动触发一次整合 |
| `/delete` | POST | 删除一条记忆（`{"memory_id": 1}`） |
| `/clear` | POST | 删除所有记忆（完全重置） |

## CLI 参数

```bash
python agent.py [options]

  --watch DIR              要监听的目录（默认：./inbox）
  --port PORT              HTTP API 端口（默认：8888）
  --consolidate-every MIN  整合间隔，单位分钟（默认：30）
```

## 项目结构

```text
always-on-memory-agent/
├── agent.py          # 常驻 ADK agent（核心实现）
├── dashboard.py      # Streamlit UI（连接 agent API）
├── requirements.txt  # 依赖列表
├── inbox/            # 支持自动摄入的投递目录
├── docs/             # 图片与文档资源
└── memory.db         # SQLite 数据库（自动创建）
```

## 为什么选 Gemini 3.1 Flash-Lite？

这个 agent 是持续运行的后台进程，因此成本和速度比单次最强推理能力更重要：

- **快**：低延迟摄入与检索，适合持续后台运行
- **便宜**：单次会话成本极低，24/7 常驻更现实
- **足够聪明**：能提取结构、发现联系、综合生成答案

## 技术栈

- [Google ADK](https://google.github.io/adk-docs/)：负责 agent 编排
- [Gemini 3.1 Flash-Lite](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/models/gemini/3-1-flash-lite)：负责全部 LLM 能力
- SQLite：持久化记忆存储
- aiohttp：HTTP API
- Streamlit：Dashboard 界面

## 许可证

MIT
