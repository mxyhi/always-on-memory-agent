<p align="center">
  <img src="docs/gemini_flash_lite_agent_banner.jpeg" alt="Always-On Agent Memory Layer" width="100%">
</p>

English version: [README.md](README.md)

当前仓库地址：`https://github.com/mxyhi/always-on-memory-agent`  
原始仓库地址：`https://github.com/GoogleCloudPlatform/generative-ai`  
原始仓库对应目录：`https://github.com/GoogleCloudPlatform/generative-ai/tree/main/gemini/agents/always-on-memory-agent`

# Always On Memory Agent

**一个基于 Google ADK、Gemini、aiohttp 和 shadcn/ui Web 控制台构建的可部署常驻记忆服务。**

这个 fork 已经不再把 dashboard 当成独立客户端。`server.py` 仍然是统一应用入口，但容器部署改成了前后端分离：

- 浏览器用户使用 `邮箱 + 密码 + Bearer JWT`
- 程序化调用可选使用 `X-API-Key`
- `auth.db` 存 `users / api_keys / auth settings`
- 原有每用户 `memory.db` 继续作为核心记忆库
- 本地单进程模式下，`server.py` 仍可直接托管构建后的 `web/`
- Docker / Compose 使用分离的 `api` 与 `web` 容器，由 nginx 保持外部访问同源

## 架构

![Architecture Diagram](docs/architecture.png)

```text
data/
├── auth.db
└── users/
    └── <user_id>/
        ├── inbox/
        └── memory.db
```

- `auth.db`：登录、API key、JWT 签名配置等控制面数据
- `data/users/<user_id>/memory.db`：记忆事实、consolidation、已处理文件
- `data/users/<user_id>/inbox/`：待处理上传文件

## 支持的输入类型

记忆流水线共支持 27 种文件类型：

| 类别 | 扩展名 |
|---|---|
| 文本 | `.txt`, `.md`, `.json`, `.csv`, `.log`, `.xml`, `.yaml`, `.yml` |
| 图片 | `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.bmp`, `.svg` |
| 音频 | `.mp3`, `.wav`, `.ogg`, `.flac`, `.m4a`, `.aac` |
| 视频 | `.mp4`, `.webm`, `.mov`, `.avi`, `.mkv` |
| 文档 | `.pdf` |

## 配置

先创建本地 `.env`：

```bash
cp .env.example .env
```

可用环境变量如下：

| 变量 | 是否必填 | 说明 |
|---|---|---|
| `GOOGLE_API_KEY` | 是 | Gemini / Google AI Studio API key |
| `MODEL` | 否 | 默认 `gemini-3.1-flash-lite-preview` |
| `MEMORY_DATA_DIR` | 否 | 数据根目录，默认 `./data` |
| `JWT_SECRET` | 否 | 多实例部署时可选的固定 JWT 签名密钥 |

补充说明：

- API key 是可选能力。
- API key 由用户登录后在 Web 控制台里创建，不再通过 env 配置。
- `auth.db` 默认落在 `data/auth.db`。
- 如果未设置 `JWT_SECRET`，API 会自动生成一个，并持久化到 `auth.db`。

## 本地开发

### 1. 安装依赖

```bash
pip install -r requirements.txt
pnpm --dir web install
```

### 2. 启动后端

```bash
python server.py --port 8888 --data-dir ./data --auth-db ./data/auth.db
```

这会启动：

- `http://localhost:8888/api/*` 下的统一 API
- `web/dist` 存在时的同源 Web 控制台
- inbox 轮询
- 已知用户的周期 consolidation

### 3. 用开发模式运行前端

```bash
pnpm --dir web dev
```

Vite 会把 `/api` 和 `/healthz` 代理到 `http://localhost:8888`。

### 4. 本地跑生产式前端构建

```bash
pnpm --dir web build
python server.py --port 8888 --data-dir ./data --auth-db ./data/auth.db --web-dist ./web/dist
```

然后直接打开 `http://localhost:8888`。

## 认证模型

### 浏览器流程

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`

`register` 和 `login` 都会返回 access token。Web 控制台会保存这个 JWT，并在请求时发送 `Authorization: Bearer ...`。

### 程序化流程

- 用户登录后在 Web 控制台创建 API key
- 外部调用方可发送 `X-API-Key: ma_...`
- 如果同时带 Bearer token 和 `X-API-Key`，显式 `X-API-Key` 优先

## HTTP API

### 公开接口

| Endpoint | Method | 说明 |
|---|---|---|
| `/healthz` | GET | 匿名健康检查 |
| `/api/healthz` | GET | `/api` 命名空间下的同一健康检查 |

### 认证接口

| Endpoint | Method | 说明 |
|---|---|---|
| `/api/auth/register` | POST | 创建账号并返回 Bearer token |
| `/api/auth/login` | POST | 返回 Bearer token |
| `/api/auth/logout` | POST | 前端退出确认接口 |
| `/api/auth/me` | GET | 返回当前认证用户 |
| `/api/auth/api-keys` | GET | 列出当前用户的 API key |
| `/api/auth/api-keys` | POST | 创建一个 API key，并一次性返回明文 token |
| `/api/auth/api-keys/{api_key_id}` | DELETE | 撤销一个 API key |

### 记忆接口

| Endpoint | Method | 说明 |
|---|---|---|
| `/api/memories/status` | GET | 当前用户的记忆统计 |
| `/api/memories` | GET | 列出当前用户记忆 |
| `/api/memories/ingest` | POST | 写入文本：`{"text":"...","source":"..."}` |
| `/api/memories/ingest-file` | POST | 通过 multipart 的 `file` 字段上传文件 |
| `/api/memories/query?q=...` | GET | 查询当前用户记忆 |
| `/api/memories/consolidate` | POST | 触发 consolidation |
| `/api/memories/delete` | POST | 删除单条记忆：`{"memory_id": 1}` |
| `/api/memories/clear` | POST | 清空当前用户记忆 |

## Docker

先构建 API 镜像：

```bash
docker build -t always-on-memory-agent-api .
```

再构建 Web 镜像：

```bash
docker build -t always-on-memory-agent-web -f web/Dockerfile web
```

运行 API 容器：

```bash
docker network create always-on-memory-agent

docker run --rm \
  --env-file .env \
  -e MEMORY_DATA_DIR=/app/data \
  -v "$(pwd)/data:/app/data" \
  --network always-on-memory-agent \
  --name always-on-memory-agent-api \
  always-on-memory-agent-api
```

运行 Web 容器：

```bash
docker run --rm \
  --network always-on-memory-agent \
  -p 8888:80 \
  always-on-memory-agent-web
```

然后访问 `http://localhost:8888`。

## Docker Compose

```bash
docker compose up --build
```

现在会启动两个服务：

- `api`：仅在内部 Docker 网络中暴露
- `web`：地址 `http://localhost:8888`

compose 细节：

- `./data` 会挂载到 `api` 容器内 `/app/data`
- `web` 中的 nginx 负责托管 SPA，并把 `/api/*` 与 `/healthz` 反代到 `api:8888`
- 虽然容器拆分了，但对外访问仍然保持同源
- `auth.db` 会落在挂载目录 `data/` 中

## 项目结构

```text
always-on-memory-agent/
├── agent.py
├── server.py
├── dashboard.py
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── web/
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── src/
│   └── dist/
├── docs/
└── data/
    ├── auth.db
    └── users/
        └── <user_id>/
            ├── inbox/
            └── memory.db
```

`dashboard.py` 仍然保留在仓库中，但已经不是主 UI 路径。

## 技术栈

- [Google ADK](https://google.github.io/adk-docs/)：agent 编排
- [Gemini 3.1 Flash-Lite](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/models/gemini/3-1-flash-lite)：LLM 能力
- SQLite：`auth.db` 与每用户 `memory.db`
- aiohttp：API 服务
- React + shadcn/ui + Tailwind CSS：Web 控制台
- nginx：前后端分离部署下的同源反向代理

## 许可证
