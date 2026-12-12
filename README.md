# Anon Life

> 自托管、仅供本人使用的兴趣档案应用。游戏、影视、动漫、书籍/漫画，收进同一座私人图书馆。

---

## 它是什么

Anon Life 是一个单用户的全栈 Web 应用：

- **统一数据模型**：作品（Item）+ 我的记录（Entry）+ 日志（Log）三层结构，四个板块共用。
- **少手动输入**：Steam / TMDB / Bangumi / IGDB / Google Books / Open Library 等数据源适配器，带限流、重试与响应缓存。
- **记录过程**：影视 / 动漫逐集打卡、书籍/漫画阅读计时与笔记、Steam 时长同步。
- **回顾与统计**：月度节奏、评分分布、类型偏好、热力图、年度报告（可打印为 PDF）。
- **数据自主**：全量 JSON 备份、CSV 导出，SQLite 式的零配置嵌入式数据库或自己的 PostgreSQL。

没有注册、没有社交、没有用户维度。

---

## 界面

**总览** · 在玩/在看/在读、年度节奏、最近活动

![总览](docs/screenshots/dashboard.jpg)

**库视图** · 封面墙、状态筛选、排序与快速操作

![库视图](docs/screenshots/games.jpg)

**详情页** · 我的记录、逐集打卡、日志时间线与长评

![详情页](docs/screenshots/detail.jpg)

**统计** · 月度完成、评分分布、类型偏好、热力图

![统计](docs/screenshots/stats.jpg)

**移动端** · 首页、游戏库、卡片视图与列表视图

| 首页 | 游戏 | 卡片视图 | 列表视图 |
| :---: | :---: | :---: | :---: |
| ![移动端首页](docs/screenshots/mobile/01首页.jpg) | ![移动端游戏](docs/screenshots/mobile/02游戏.jpg) | ![移动端卡片视图](docs/screenshots/mobile/03卡片视图.jpg) | ![移动端列表视图](docs/screenshots/mobile/04列表视图.jpg) |

---

## 技术栈

| 层 | 选型 |
| --- | --- |
| 全栈框架 | Next.js 15（App Router）+ TypeScript |
| UI | Tailwind CSS v4 + [affectUI](https://www.affectui.com)（Button / Badge / Select）+ Radix UI + lucide-react |
| 数据 | Drizzle ORM + PostgreSQL 16 / **PGlite**（嵌入式 Postgres，默认） |
| 图表 | Recharts |
| 认证 | 单管理员密码 + HMAC 签名 Cookie（scrypt 哈希，AES-256-GCM 加密 API Key） |
| 后台任务 | 进程内任务队列 + 每小时调度器（替代 pg-boss，见下方说明） |
| 测试 | Vitest（单元）+ Playwright Core（浏览器冒烟） |

### 组件库

界面组件使用 [affectUI](https://www.affectui.com/docs)（MIT，单文件 React 组件，无额外依赖）。

- `src/components/affectui/` 存放上游组件源码；`button.tsx` 额外支持 `asChild`（用于把按钮渲染成链接）。
- `src/components/ui/button.tsx`、`badge.tsx`、`select.tsx` 是项目适配层：保留原有 `variant` / `size` / `asChild` 等 API（Select 使用 affectUI 的 `options` API），内部渲染 affectUI 组件，因此业务页面无需关心组件库的底层实现。
- 所有原生 `<select>` 已替换为 affectUI Select：支持键盘导航、输入首字母跳转、选中高亮与浮层定位。
- 主题通过 `globals.css` 中的 `--aui-*` 变量桥接到项目色板，深浅色自动跟随。
- 新增组件时，把 `https://www.affectui.com/r/<name>.json` 里的 `files[0].content` 写入 `src/components/affectui/<name>.tsx`，再按需在 `ui/` 中加适配层。

---

## 快速开始

```bash
pnpm install
pnpm dev            # http://localhost:3100
```

首次打开会跳转到 `/login`，默认密码是 **`anonlife`**，登录后请在「设置 → 安全」中修改。

**零配置数据库**：默认使用 PGlite，数据保存在 `./.data/pglite`，无需安装 PostgreSQL。
第一次启动时会自动执行 `drizzle/` 下的 SQL 迁移。

想要一份演示数据（23 个作品、日志、片单，封面来自真实数据源）：

```bash
pnpm seed            # 仅在库为空时写入
pnpm seed --reset    # 清空后重新生成
pnpm seed --clear    # 清空演示数据，回到空档案
```

> `seed` 会通过真实 Provider 拉取元数据；没有网络时自动回退到内置数据。

### 使用 PostgreSQL（推荐长期使用）

```bash
# .env.local
DATABASE_URL=postgres://anon:anon@localhost:5432/anonlife
SESSION_SECRET=<随机字符串>
```

启动时会自动迁移；也可以 `pnpm db:generate` / `pnpm db:push` 管理 schema。

### Docker Compose

```bash
cp .env.example .env
# 必填：POSTGRES_PASSWORD / SESSION_SECRET / ADMIN_PASSWORD
docker compose up -d --build
```

应用只监听 `127.0.0.1:3100`，由服务器的 Nginx / 宝塔反向代理对外提供 HTTPS；Postgres 数据持久化在 `anon_pgdata` 卷中。完整步骤见下方 [部署到服务器（Docker + 宝塔面板）](#部署到服务器docker--宝塔面板)。

### 服务端缓存

- 搜索结果与条目详情由服务端请求 TMDB / Bangumi 等 Provider，并写入 `provider_cache` 表；搜索缓存 24 小时、详情缓存 7 天，Provider 临时故障时会回退到旧缓存。
- 封面、剧照与头像通过 `/api/image` 由服务器下载并缓存到 `IMAGE_CACHE_DIR`（Docker 为 `anon_images` 卷），浏览器只访问本站路径，因此设备本身不需要能打开 Bangumi / TMDB 的图片 CDN。

---

## 配置

所有 API Key 也可以在应用内「设置」页填写，保存时使用 AES-256-GCM 加密入库；环境变量仅作为兜底。

| 变量 | 用途 |
| --- | --- |
| `DATABASE_URL` | 留空使用 PGlite；填写则连接 PostgreSQL |
| `POSTGRES_PASSWORD` | Docker Compose 内置 PostgreSQL 的密码（必填） |
| `ADMIN_PASSWORD` / `ADMIN_PASSWORD_HASH` | 管理员密码或 `pnpm exec tsx scripts/hash-password.ts <密码>` 生成的哈希 |
| `SESSION_SECRET` | 会话签名与密钥加密的根密钥，生产环境务必设置 |
| `TMDB_READ_ACCESS_TOKEN` | 影视、纪录片与动漫默认主数据源（v4 Bearer Token） |
| `STEAM_API_KEY` / `STEAM_ID` | Steam 导入与每日同步 |
| `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` | IGDB 非 Steam 游戏 |
| `GOOGLE_BOOKS_API_KEY` | 可选，提高书籍检索配额 |
| `BANGUMI_USER_AGENT` | Bangumi 强制要求自定义 UA |
| `IMAGE_CACHE_DIR` | 服务端封面缓存目录（Docker 默认 `/data/images`） |
| `IMAGE_STORAGE_DIR` | 旧版兼容变量（实际服务端缓存目录请使用 `IMAGE_CACHE_DIR`） |
| `ANON_DISABLE_SCHEDULER` | 设为 `1` 关闭后台调度器 |
| `HTTPS_PROXY` / `HTTP_PROXY` | 可选：服务器无法直连 TMDB / Bangumi 时配置出站代理 |

各数据源说明：

- **游戏（Steam / IGDB）**：Steam 商店搜索无需配置即可用；Steam 导入需要 API Key，并在 Steam 隐私设置中把「游戏详情」设为公开；IGDB 需要 Twitch 应用凭据。
- **影视与纪录片（TMDB）**：未配置 `TMDB_READ_ACCESS_TOKEN` 时搜索会给出提示，不影响本地数据浏览；纪录片会保留 `movie` / `tv` 来源类型。
- **动漫（TMDB / Bangumi）**：搜索默认使用 TMDB，搜索页可手动勾选 Bangumi；刷新元数据优先 TMDB，失败时回退 Bangumi。AniList 适配器仅作旧数据外部 ID 兼容保留，不再参与动漫搜索。
- **书籍与漫画（Bangumi / Google Books / Open Library）**：均无需配置即可用（Google Books API Key 为可选），搜索默认按 Bangumi → Google Books → Open Library 合并，并按分类/主题自动识别小说、轻小说、散文、知识与漫画并归入书籍库。

---

## 功能地图

| 路由 | 说明 |
| --- | --- |
| `/` | 总览：在玩/在看/在读、月度节奏、最近活动 |
| `/games` `/movies` `/anime` `/books` | 库视图：搜索、状态/年份/类型/评分筛选（游戏含待玩/在玩/长期玩/已通关/弃坑；影视、动漫额外支持国家筛选）、7 种排序、网格/列表、多选批量操作 |
| `/[section]/[id]` | 详情：封面头部、三点菜单（编辑元数据 / 刷新元数据 / 删除条目）、同步/删除、评分、进度、开始/完成日期（「不记得完成日期」复选框）、笔记、逐集打卡、阅读计时、日志、Markdown 长评、演职员、外链 |
| `/search` | 统一搜索：跨源合并去重、链接/ISBN 识别、手动创建、书籍扫码；影视合并电影/剧集/纪录片，动漫合并剧集/剧场版（支持勾选 TMDB / Bangumi，默认 TMDB），书籍合并小说/轻小说/散文/知识/漫画 |
| `/timeline` | 活动时间线 + 年度热力图 |
| `/stats` · `/stats/[year]` | 统计仪表盘、年度报告（打印 / 另存 PDF） |
| `/collections` | 自定义片单 |
| `/import` | Steam / Bangumi / CSV 导入与任务进度 |
| `/settings` | 数据源（折叠卡片与明文/复制/清除）、已关联账号（支持解除关联）、同步策略、阅读目标、主题、密码、分库/全量导出 |

### 数据导入

- **Steam**：填写 SteamID64 / 主页链接 / 自定义 ID → 解析 → 全量导入 → 每日自动同步时长。批量导入只写入名称、AppID 与封面，避免 `appdetails` 严格限流；条目页可单独「刷新元数据」。
- **Bangumi**：按用户名导入动画收藏（评分、进度、状态）。
- **CSV**：Anon Life 自身格式、Goodreads 导出、通用模板（`title,type,year,status,rating`）。
- **导出**：支持导出全部数据或单独导出某个库（游戏 / 影视 / 动漫 / 书籍）；JSON 包含相关表（不含密钥），CSV 是扁平化条目表。

---

## 项目结构

```
src/
├─ app/
│  ├─ (main)/…              # 登录后的页面（layout 统一鉴权 + 侧边栏）
│  ├─ login/                # 登录
│  └─ api/                  # Route Handlers（REST）
├─ components/              # UI 原子组件（affectui/ 上游组件 + ui/ 适配层）、封面、评分、状态、图表
├─ features/                # library / entry / search / stats / import / settings
├─ providers/               # 数据源适配层：types、http、cache、rate-limit、七个 Provider
├─ db/                      # Drizzle schema 与双驱动客户端
├─ jobs/                    # 进程内任务、调度器
└─ lib/                     # session、密码、设置、统计、CSV、校验
drizzle/                    # SQL 迁移
scripts/                    # seed / hash-password / smoke
```

---

## API

所有接口都要求会话（`middleware.ts` 统一校验）。成功格式 `{ data, error: null, meta }`，失败 `{ data: null, error: { code, message } }`。

```
GET    /api/health                      GET    /api/image?url=
POST   /api/auth/login                  POST   /api/auth/logout
GET    /api/entries                     POST   /api/entries
POST   /api/entries/bulk                批量删除 / 修改状态 / 收藏 / 刷新元数据
GET    /api/entries/:id                 PATCH  /api/entries/:id      DELETE /api/entries/:id
POST   /api/entries/:id/logs            POST   /api/entries/:id/reviews
PATCH  /api/logs/:id                    DELETE /api/logs/:id
PATCH  /api/reviews/:id                 DELETE /api/reviews/:id
GET    /api/search?q=&types=&providers= 兼容 type= 参数
GET    /api/lookup?url=                 GET    /api/lookup/isbn/:isbn
POST   /api/items                       GET/PATCH /api/items/:id
POST   /api/items/:id/refresh           POST   /api/items/:id/link
POST   /api/accounts/steam              DELETE /api/accounts/:provider
POST   /api/import/steam                POST   /api/import/bangumi
POST   /api/import/csv
GET    /api/sync-runs                   GET    /api/sync-runs/:id
GET    /api/stats/overview              GET    /api/stats/timeseries
GET    /api/stats/report
GET    /api/export?format=json|csv&section=all|games|movies|anime|books
GET    /api/collections                 POST   /api/collections
PATCH  /api/collections/:id             DELETE /api/collections/:id
GET    /api/settings                    PATCH  /api/settings
POST   /api/settings/password
```

---

## 测试

```bash
pnpm typecheck     # TypeScript
pnpm test          # Vitest 单元测试（格式化、CSV、板块映射、漫画识别、Provider 行为与刷新优先级）
pnpm build         # 生产构建
pnpm smoke         # 浏览器冒烟（需先 pnpm start；Windows 使用本机 Edge）
```

`pnpm smoke` 会真实登录并访问全部主要页面，可用 `BASE_URL` / `ADMIN_PASSWORD` / `BROWSER_PATH` 覆盖默认值。



## 部署到服务器（Docker + 宝塔面板）

以下按「服务器已安装 Docker / Docker Compose，使用宝塔面板配置域名与 HTTPS，服务器全新开始」编写。

> 服务器数据不会自动从本地迁移。若需迁移现有记录，可先用应用内的 JSON / CSV 导出，再在新服务器导入，或单独做数据库迁移。

### 1. 准备与上传代码

- Linux 服务器（x86_64 / arm64 均可），已安装 Docker 24+ 与 Docker Compose v2（`docker compose version` 可用）。
- 宝塔面板已安装 Nginx，并准备一个已解析到服务器 IP 的域名。
- 任选其一将代码放到 `/www/wwwroot/anno-life-v2`（上传时不要带上本地的 `.data/`、`.next/`、`node_modules/`、`.env`，`.dockerignore` 已排除）：
  - 宝塔「文件」上传项目压缩包并解压；
  - 或在服务器终端执行 `git clone <你的仓库地址> /www/wwwroot/anno-life-v2`。

### 2. 创建生产环境变量

```bash
cd /www/wwwroot/anno-life-v2
cp .env.example .env

# 生成两个随机值
openssl rand -hex 32     # 填到 SESSION_SECRET
openssl rand -hex 24     # 填到 POSTGRES_PASSWORD

nano .env                # 或使用宝塔文件编辑器
chmod 600 .env
```

`.env` 至少要有：

```dotenv
POSTGRES_PASSWORD=<上面生成的 hex>
SESSION_SECRET=<上面生成的 hex>
ADMIN_PASSWORD=<首次登录密码，登录后到设置里修改>
TZ=Asia/Shanghai
```

- `POSTGRES_PASSWORD` 请使用 hex（不要包含 `@ : / #` 等字符），因为它会拼进 `DATABASE_URL`。
- `ADMIN_PASSWORD` 只在数据库里还没有密码哈希时生效；首次登录后到「设置 → 安全」修改密码，之后以数据库中的哈希为准。

### 3. 构建、启动与常用命令

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f app
```

首次启动会自动执行 `drizzle/` 下的数据库迁移。看到 `Ready` 后检查健康接口：

```bash
curl http://127.0.0.1:3100/api/health
# {"ok":true}
```

常用运维命令：

```bash
docker compose restart app        # 重启应用
docker compose logs -f app        # 查看应用日志
docker compose logs -f db         # 查看数据库日志
docker compose down               # 停止（保留数据卷）
docker compose down -v            # 停止并删除数据库卷（会清空数据！）
```

### 4. 宝塔：域名、SSL、反向代理

1. 宝塔「网站」→「添加站点」：填写域名，PHP 版本选「纯静态」即可。
2. 「SSL」→「Let's Encrypt」申请证书，开启「强制 HTTPS」。
3. 该站点「反向代理」→「添加反向代理」：目标 URL 填 `http://127.0.0.1:3100`，发送域名 `$host`。
4. 确认反向代理配置包含以下请求头（宝塔默认通常已有）：

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_http_version 1.1;
```

`X-Forwarded-Proto https` 很重要：应用据此判断是否给登录 Cookie 加 `Secure`，否则在 HTTPS 下可能反复跳回登录页。

5. 浏览器访问 `https://你的域名`，用 `.env` 中的 `ADMIN_PASSWORD` 登录，立即到「设置 → 安全」修改密码；再到「设置 → 数据源」填写 TMDB / Steam 等 API Key。

### 5. 数据备份与版本更新

数据库数据在 Docker 卷 `anon_pgdata` 中，重建容器不会丢失；封面缓存图片在 `anon_images` 卷中，可随时重新生成。

```bash
# 手动备份数据库（建议加入宝塔计划任务每日执行）
cd /www/wwwroot/anno-life-v2
docker compose exec -T db pg_dump -U anon -d anonlife > "backup-$(date +%F-%H%M).sql"

# 恢复数据库
cat backup-2026-01-01-1200.sql | docker compose exec -T db psql -U anon -d anonlife

# 更新版本（更新前建议先备份数据库）
git pull                       # 如果使用 Git 部署
docker compose up -d --build
docker compose ps
```

### 6. 排查与出站代理

| 现象 | 处理 |
| --- | --- |
| `docker compose` 提示 `POSTGRES_PASSWORD is required` | `.env` 未创建或变量为空；补全后重新执行 |
| 宝塔访问 502 | `docker compose ps` 看 app 是否 healthy；`docker compose logs app` 看报错；确认代理目标是 `127.0.0.1:3100` |
| 登录成功但立刻跳回登录页 | 反代没有传 `X-Forwarded-Proto https`；补上后重载 Nginx |
| 搜索提示 `fetch failed (getaddrinfo ENOTFOUND ...)` 或 `ETIMEDOUT` | 容器 DNS 解析失败或无法直连外网；检查服务器 DNS 或配置下方出站代理 |
| 搜索提示 `上游返回 401` | TMDB Token 无效或已过期；到「设置 → 数据源」重新填写 |
| 端口被占用 | 修改 compose 中 `127.0.0.1:3100:3100` 的主机端口，并同步修改宝塔反代目标 |
| 数据库连接失败 | `docker compose logs db`；确认 `POSTGRES_PASSWORD` 未改过（改密码不会改已有数据卷的密码） |

如果服务器无法直连 TMDB / Bangumi，可在 `.env` 中配置标准出站代理并重建容器（若代理在宿主机上可使用 `host.docker.internal`）：

```dotenv
HTTPS_PROXY=http://host.docker.internal:7890
HTTP_PROXY=http://host.docker.internal:7890
NO_PROXY=db,localhost,127.0.0.1
```

```bash
docker compose up -d app
docker compose exec app node -e "fetch('https://api.themoviedb.org/3').then(r=>console.log('tmdb',r.status)).catch(e=>console.error('tmdb',e.cause||e))"
docker compose exec app node -e "fetch('https://api.bgm.tv/v0/subjects/400602').then(r=>console.log('bangumi',r.status)).catch(e=>console.error('bangumi',e.cause||e))"
```

---

## 安全提醒

- 防火墙只放行 80 / 443（以及你的 SSH 端口），不要把 3100 或 5432 暴露到公网。
- `.env` 权限设为 `600`，不要提交到 Git；`SESSION_SECRET` 与 `POSTGRES_PASSWORD` 使用随机值，不要沿用示例。
- 首次登录后立即修改默认密码，并定期备份 `anon_pgdata` 卷。
- Cookie 依据请求协议自动加 `Secure`；通过 HTTPS 反代访问时请确保 `X-Forwarded-Proto: https`。
- 登录接口有内存级限流（10 分钟 8 次）；这是单用户应用，不建议暴露到公网而不加反代层认证 / IP 白名单。
