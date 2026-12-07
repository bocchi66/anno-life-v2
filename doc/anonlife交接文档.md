# Anon Life 交接文档

> 交接对象：接手本项目的下一位 agent / 开发者  
> 代码位置：`E:\Project\DSH\web\anno-life-v2`（本机）；服务器示例路径：`/www/wwwroot/anno-life-v2`（待确认）  
> 文档状态：基于本会话实际修改与本地验证整理。生产环境是否已部署最新代码：**待确认**。  
> 重要原则：**先备份数据库，再改数据；不确定的地方不要自行“修数据”，先问用户。**

---

## 1. 项目概览

### 1.1 项目目标和背景

Anon Life 是一个**单用户、自托管**的个人兴趣档案应用，把游戏、影视、动漫、书籍/漫画收进同一个私人图书馆。

核心模型是三层：

- **Item（作品）**：统一的作品元数据，类型包括游戏、电影、剧集、纪录片、动画剧集、动画电影、书籍、漫画。
- **Entry（我的记录）**：某个作品对应的个人状态、评分、进度、日期、笔记等。一个 Item 只有一条 Entry（数据库唯一索引）。
- **Log / Review（过程与长评）**：逐集观看、阅读计时、状态变更、笔记，以及 Markdown 长评。

项目没有注册、社交或多用户概念；登录后就是一个人的档案库。

### 1.2 当前整体进度和阶段

当前处于**功能可用、维护和部署验证阶段**。

已完成并在本地验证过的能力：

- 四个库：游戏、影视、动漫、书籍；书籍库内含 `comic`（漫画）类型。
- 统一搜索、跨来源合并、手动创建、ISBN / 链接识别。
- 详情页：评分、状态、进度、日期、阅读计时、逐集打卡、日志、长评、Meta、外链。
- 多选批量操作：删除、改状态、收藏、刷新元数据。
- 详情页三点菜单：编辑元数据、刷新元数据、删除条目。
- 记录日期：开始/完成日期，以及「不记得完成日期」复选框。
- 数据源：Steam、IGDB、TMDB、Bangumi、Google Books、Open Library；AniList 适配器仍存在但**不再用于动漫搜索**。
- 动漫搜索可勾选 TMDB / Bangumi，默认 TMDB；动漫刷新元数据优先 TMDB。
- 游戏状态：待玩、在玩、长期玩、已通关、弃坑。
- 统计、时间线、片单、导入、设置、JSON/CSV 导出、图片代理缓存。
- Docker Compose + PostgreSQL + 宝塔反向代理部署方案。

最近本地验证结果：

- `pnpm test`：19 项通过（含 CSV、媒体类型、日期工具、漫画识别）。
- `pnpm smoke`：通过。
- `pnpm build`：通过。

**待确认 / 未完成：**

- 生产环境是否已经部署最新代码、数据库迁移是否已执行。
- 生产数据库实际名称、连接方式，以及是否为 Docker 内置 PostgreSQL 或外部 PostgreSQL。
- 动漫「来源国家」当前仍是旧的启发式推断，用户明确要求**改回旧逻辑**；不要擅自再次修改。
- README 的部分描述已落后于代码，见第 4 节。

---

## 2. 你的职责和工作方式

### 2.1 我一直在负责的工作

- 根据用户的中文需求修改 Next.js 页面和交互。
- 维护 Drizzle schema、数据库迁移和数据兼容逻辑。
- 接入/调整元数据 Provider（Steam、IGDB、TMDB、Bangumi、Google Books、Open Library）。
- 处理导入任务、后台任务、图片缓存和部署配置。
- 用 Playwright + 本机 Edge 做页面和移动端截图验证。
- 运行 `typecheck`、`test`、`build`、`smoke`，并在修改后清理测试数据。
- 维护 README / DEPLOY 等文档；生产命令通常由用户执行。

### 2.2 工具、连接和权限

只写名称与用途，不记录任何密钥或凭据：

| 工具 / 连接 | 用途 |
| --- | --- |
| DSH 文件读写 / 编辑工具 | 阅读代码、修改文件、创建文档 |
| PowerShell (`pwsh`) | 运行构建、测试、脚本、网络探测、启动本地服务 |
| pnpm | 安装依赖、`dev` / `start` / `build` / `test` / `smoke` / `db:generate` |
| Playwright Core + Microsoft Edge | 登录、点击、截图、移动端视口验证 |
| `web_fetch` | 读取外部 API 文档（TMDB / Bangumi / 宝塔 / 数据库说明等） |
| PGlite / PostgreSQL / `psql` | 本地数据库查看、迁移验证；生产 SQL 由用户执行 |
| Docker / Docker Compose | 生产构建、容器状态和日志排查（由用户在服务器执行） |
| 宝塔面板 | 域名、HTTPS、Nginx 反向代理、数据库管理（用户管理） |

权限边界：

- 当前工作区文件权限为**完全访问**，但生产服务器凭据、SSH、数据库密码**不在本会话中**。
- 不要索要或写入真实 API Key、数据库密码、管理员密码。
- 生产环境操作默认由用户执行；需要命令时给出可复制的命令。

### 2.3 工作约定

- 用户界面和回复使用中文。
- 修改 UI 后尽量用截图验证，移动端单独验证。
- 修改数据库前先确认是否会影响已有数据；能通过刷新/重算解决时不要直接批量 UPDATE。
- 修改后至少运行 `pnpm typecheck`、`pnpm test`；涉及构建/页面再跑 `pnpm build` 和 `pnpm smoke`。
- 测试产生的临时 Item / Entry 必须删除，避免污染用户的真实收藏。

---

## 3. 关键资源清单

### 3.1 页面与路由

本地地址：`http://127.0.0.1:3100`（先运行 `pnpm start` 或 `pnpm dev`）。  
生产域名：**待确认**，由用户通过宝塔配置。

| 页面 | 路由 | 代码入口 | 说明 |
| --- | --- | --- | --- |
| 登录 | `/login` | [登录页](<src/app/login/page.tsx>) | 单管理员密码登录 |
| 总览 | `/` | [首页](<src/app/(main)/page.tsx>) | 在玩/在看/在读、年度节奏、最近活动 |
| 游戏库 | `/games` | [游戏库](<src/app/(main)/games/page.tsx>) | 游戏封面墙、状态/年份/评分筛选、多选 |
| 影视库 | `/movies` | [影视库](<src/app/(main)/movies/page.tsx>) | 电影/剧集/纪录片，国家筛选 |
| 动漫库 | `/anime` | [动漫库](<src/app/(main)/anime/page.tsx>) | 动画剧集/动画电影，国家筛选 |
| 书籍库 | `/books` | [书籍库](<src/app/(main)/books/page.tsx>) | 书籍 + 漫画类型 |
| 详情页 | `/[section]/[itemId]` | [详情页](<src/app/(main)/[section]/[itemId]/page.tsx>) | 四个库共用；三点菜单、记录、进度、日志、长评、Meta |
| 搜索/添加 | `/search` | [搜索页](<src/app/(main)/search/page.tsx>) | 统一搜索、手动创建、ISBN/链接识别；动漫可勾选数据源 |
| 时间线 | `/timeline` | [时间线](<src/app/(main)/timeline/page.tsx>) | 活动日志 + 年度热力图 |
| 统计 | `/stats` | [统计](<src/app/(main)/stats/page.tsx>) | 总览统计 |
| 年度报告 | `/stats/[year]` | [年度报告](<src/app/(main)/stats/[year]/page.tsx>) | 可打印 / 另存 PDF |
| 片单列表 | `/collections` | [片单](<src/app/(main)/collections/page.tsx>) | 自定义集合 |
| 片单详情 | `/collections/[id]` | [片单详情](<src/app/(main)/collections/[id]/page.tsx>) | 集合内条目 |
| 导入中心 | `/import` | [导入中心](<src/app/(main)/import/page.tsx>) | Steam / Bangumi / CSV 导入和任务进度 |
| 设置 | `/settings` | [设置](<src/app/(main)/settings/page.tsx>) | 数据源、账号、同步、安全、主题、导出 |
| 健康检查 | `/api/health` | [health route](<src/app/api/health/route.ts>) | 公开的数据库健康探针 |

主要 UI/业务组件：

- [LibraryView](<src/features/library/library-view.tsx>)：库视图、筛选、多选、批量操作。
- [EntryPanel](<src/features/entry/entry-panel.tsx>)：详情页「我的记录」、进度、日期、完成日期复选框。
- [EditMetadataDialog](<src/features/entry/edit-metadata-dialog.tsx>)：详情页三点菜单中的「编辑元数据」。
- [EntryActions](<src/features/entry/entry-actions.tsx>)：详情页右上角刷新 / 编辑 / 删除菜单。
- [SearchView](<src/features/search/search-view.tsx>)：统一搜索、动漫数据源勾选、手动创建。
- [EntryCard](<src/components/media/entry-card.tsx>)：封面卡片 / 列表行、多选、悬停操作。
- [Media config](<src/lib/media.ts>)：板块、类型、状态文案、强调色。

### 3.2 API 清单

除健康检查与登录接口外，所有接口都要求会话（`src/middleware.ts`）。统一返回格式：成功 `{ data, error: null, meta }`，失败 `{ data: null, error: { code, message } }`。

| API | 代码入口 | 用途 |
| --- | --- | --- |
| `POST /api/auth/login` / `POST /api/auth/logout` | [login](<src/app/api/auth/login/route.ts>) / [logout](<src/app/api/auth/logout/route.ts>) | 登录、登出 |
| `GET/POST /api/entries` | [entries route](<src/app/api/entries/route.ts>) | 查询、创建条目；创建时接收 `provider / externalId / type / sourceType` |
| `GET/PATCH/DELETE /api/entries/:id` | [entry route](<src/app/api/entries/[id]/route.ts>) | 条目详情、状态/进度/日期更新、删除 |
| `POST /api/entries/bulk` | [bulk route](<src/app/api/entries/bulk/route.ts>) | 批量删除 / 状态 / 收藏 / 刷新元数据 |
| `POST /api/entries/:id/logs` | [logs route](<src/app/api/entries/[id]/logs/route.ts>) | 逐集、阅读、状态变更、笔记日志 |
| `POST /api/entries/:id/reviews` | [reviews route](<src/app/api/entries/[id]/reviews/route.ts>) | 新建长评 |
| `PATCH/DELETE /api/logs/:id` | [log route](<src/app/api/logs/[id]/route.ts>) | 修改/删除日志 |
| `PATCH/DELETE /api/reviews/:id` | [review route](<src/app/api/reviews/[id]/route.ts>) | 修改/删除长评 |
| `GET /api/search` | [search route](<src/app/api/search/route.ts>) | 跨 Provider 搜索；支持 `types` / `providers` |
| `GET /api/lookup` / `GET /api/lookup/isbn/:isbn` | [lookup](<src/app/api/lookup/route.ts>) / [ISBN](<src/app/api/lookup/isbn/[isbn]/route.ts>) | 链接/ISBN 识别 |
| `POST /api/items` | [items route](<src/app/api/items/route.ts>) | 手动创建作品 |
| `GET/PATCH /api/items/:id` | [item route](<src/app/api/items/[id]/route.ts>) | 读取/编辑元数据（标题、类型、封面、简介等） |
| `POST /api/items/:id/refresh` | [refresh route](<src/app/api/items/[id]/refresh/route.ts>) | 刷新单条元数据 |
| `POST /api/items/:id/link` | [link route](<src/app/api/items/[id]/link/route.ts>) | 关联外部 Provider ID |
| `POST /api/import/steam` / `POST /api/import/bangumi` / `POST /api/import/csv` | [Steam](<src/app/api/import/steam/route.ts>) / [Bangumi](<src/app/api/import/bangumi/route.ts>) / [CSV](<src/app/api/import/csv/route.ts>) | 导入 |
| `GET /api/sync-runs` / `GET /api/sync-runs/:id` | [sync-runs](<src/app/api/sync-runs/route.ts>) / [detail](<src/app/api/sync-runs/[id]/route.ts>) | 后台任务进度 |
| `GET /api/stats/overview` / `timeseries` / `report` | [overview](<src/app/api/stats/overview/route.ts>) / [timeseries](<src/app/api/stats/timeseries/route.ts>) / [report](<src/app/api/stats/report/route.ts>) | 统计数据 |
| `GET /api/export` | [export route](<src/app/api/export/route.ts>) | JSON / CSV 导出 |
| `GET /api/image` | [image route](<src/app/api/image/route.ts>) | 服务端图片代理和磁盘缓存 |
| `GET/PATCH /api/settings` / `POST /api/settings/password` | [settings](<src/app/api/settings/route.ts>) / [password](<src/app/api/settings/password/route.ts>) | 设置与密码 |
| `GET/POST /api/collections` / `PATCH/DELETE /api/collections/:id` | [collections](<src/app/api/collections/route.ts>) / [detail](<src/app/api/collections/[id]/route.ts>) | 片单 |

### 3.3 数据库

Schema 唯一来源：[src/db/schema.ts](src/db/schema.ts)。  
迁移目录：[drizzle/](drizzle/)。  
数据库初始化与双驱动：[src/db/index.ts](src/db/index.ts)。

数据库支持两种模式：

- **本地默认 PGlite**：`DATABASE_URL` 为空，数据在 `.data/pglite`，零配置；同一时间只能有一个进程访问该目录。
- **生产 PostgreSQL 16**：设置 `DATABASE_URL`，Docker Compose 默认内部连接 `db:5432/anonlife`。
- 生产实际数据库名：anonlife。

#### 核心表与字段

| 表 | 关键字段 | 用途 |
| --- | --- | --- |
| [`items`](src/db/schema.ts) | `id`, `type`, `title`, `original_title`, `aliases[]`, `cover_url`, `cover_local`, `backdrop_url`, `summary`, `release_date`, `year`, `genres[]`, `countries[]`, `languages[]`, `external_rating jsonb`, `metadata jsonb`, `metadata_updated_at`, `created_at`, `updated_at` | 作品元数据。`countries[0]` 被国家筛选使用；`metadata` 存 Provider 附加信息（TMDB URL、Bangumi URL、`tmdbMediaType` 等） |
| [`entries`](src/db/schema.ts) | `id`, `item_id`（唯一）, `status`, `rating`, `progress`, `progress_total`, `total_time_min`, `started_at`, `finished_at`, `completion`, `platform`, `favorite`, `private_note`, `source`, timestamps | 我的记录。进度单位随类型变化：游戏=成就、影视/动漫=集、书籍/漫画=页 |
| [`external_ids`](src/db/schema.ts) | `item_id`, `provider`, `external_id`, `url` | 作品与外部 Provider 的关联；`(provider, external_id)` 唯一 |
| [`game_details`](src/db/schema.ts) | `platforms[]`, `developers[]`, `publishers[]`, `steam_appid`, `achievements_total`, `achievements_unlocked`, `hltb_main_hours` | 游戏详情 |
| [`video_details`](src/db/schema.ts) | `runtime_min`, `seasons_count`, `episodes_count`, `status`, `studio[]`, `network[]`, `season_year`, `season` | 影视/动漫详情；`status` 是中文文本（如「连载」「完结」） |
| [`book_details`](src/db/schema.ts) | `isbn10`, `isbn13`, `publisher`, `page_count`, `format`, `series`, `series_index` | 书籍详情；**漫画也复用此表**，没有单独的 comic_details |
| [`persons`](src/db/schema.ts) / [`item_persons`](src/db/schema.ts) | `name`, `original_name`, `image_url` / `role`, `character`, `ordering` | 演职员与角色 |
| [`logs`](src/db/schema.ts) | `entry_id`, `kind`, `occurred_at`, `duration_min`, `progress_from`, `progress_to`, `content`, `meta` | 观看/阅读/状态/笔记日志 |
| [`reviews`](src/db/schema.ts) | `entry_id`, `title`, `body`, `rating_snapshot`, `spoiler` | Markdown 长评 |
| [`collections`](src/db/schema.ts) / [`collection_entries`](src/db/schema.ts) | `name`, `description` / `collection_id`, `entry_id`, `ordering` | 自定义片单 |
| [`settings`](src/db/schema.ts) | `key`, `value jsonb`, `updated_at` | 应用设置；密钥类值加密后存储 |
| [`provider_cache`](src/db/schema.ts) | `provider`, `request_key`, `response jsonb`, `expires_at` | Provider 响应缓存 |
| [`sync_runs`](src/db/schema.ts) | `kind`, `status`, `stats jsonb`, `error`, `log`, timestamps | 后台任务记录 |
| [`linked_accounts`](src/db/schema.ts) | `provider`, `external_user_id`, `display_name`, `avatar_url`, `settings jsonb`, `last_synced_at` | Steam / Bangumi 关联账号 |

历史遗留：`drizzle/0000_public_umar.sql` 仍创建 `tags` / `entry_tags`，但当前 schema 没有这两个表的定义。`pnpm db:generate` 可能会尝试生成删除它们的迁移；**不要盲目应用**，先备份并确认。

#### 状态、类型与命名规则

**媒体类型 `media_type`：**

```text
game | movie | tv | documentary | anime_series | anime_movie | book | comic
```

- `comic` 属于书籍库，不单独建库。
- `movie` / `anime_movie` 创建和刷新时 `video_details.status` 固定为「完结」。
- 电影 / 动画电影默认 1 集（`video_details.episodes_count` 与 entry `progress_total`）。

**记录状态 `entry_status`：**

```text
wishlist | planned | in_progress | long_term | completed | on_hold | dropped
```

各库在 UI 中的状态：

| 库 | 状态顺序 / 文案 |
| --- | --- |
| 游戏 | 待玩 `planned`、在玩 `in_progress`、长期玩 `long_term`、已通关 `completed`、弃坑 `dropped` |
| 影视 | 想看 `planned`、在看 `in_progress`、看过 `completed`、搁置 `on_hold`、弃了 `dropped` |
| 动漫 | 想看 `planned`、在看 `in_progress`、看过 `completed`、搁置 `on_hold`、弃了 `dropped` |
| 书籍 / 漫画 | 想读 `planned`、在读 `in_progress`、读过 `completed`、搁置 `on_hold`、弃读 `dropped` |

- `wishlist` 仍保留在数据库枚举中，但游戏 UI 已不再显示；旧游戏数据启动时由 [`normalizeLegacyGameStatuses`](src/db/index.ts) 处理：`wishlist → planned`，`on_hold → long_term`。
- `long_term` 与 `in_progress` 一样会设置开始日期并清空完成日期。
- 状态变更会写入 `logs`（`kind = status_change`）。

**其它枚举：**

- `entry_source`：`manual | steam_import | bangumi_import | csv_import`
- `log_kind`：`watch | episode_watch | read_session | status_change | note`
- `game_completion`：`none | main | main_extra | completionist`
- `provider`：`steam | igdb | rawg | tmdb | bangumi | anilist | openlibrary | googlebooks | imdb | isbn13 | manual`

**命名约定：**

- 数据库列使用 `snake_case`；TypeScript / Drizzle 属性使用 `camelCase`。
- 日期字段：`release_date` / `started_at` / `finished_at` 为日期；其它时间戳为带时区时间。
- 评分：`numeric(3,1)`，0–10，可一位小数。
- 时长：`total_time_min` / `duration_min` 单位为分钟。
- `progress` / `progress_total` 是通用整数：游戏表示成就数，影视/动漫表示集数，书籍/漫画表示页数。
- 外部 Provider 的 ID 只保证在 `(provider, external_id)` 内唯一。

### 3.4 迁移、任务与脚本

| 资源 | 链接 | 说明 |
| --- | --- | --- |
| 初始迁移 | [0000_public_umar.sql](drizzle/0000_public_umar.sql) | 建表、初始枚举 |
| 漫画类型迁移 | [0001_misty_blackheart.sql](drizzle/0001_misty_blackheart.sql) | `media_type` 增加 `comic` |
| 长期玩状态迁移 | [0002_far_beast.sql](drizzle/0002_far_beast.sql) | `entry_status` 增加 `long_term` |
| 数据库初始化 | [src/db/index.ts](src/db/index.ts) | PGlite / PostgreSQL 迁移；启动时规范化旧游戏状态 |
| 后台任务实现 | [src/jobs/runner.ts](src/jobs/runner.ts) | Steam 导入/同步、Bangumi 导入、元数据刷新、批量刷新 |
| 任务调度器 | [src/jobs/scheduler.ts](src/jobs/scheduler.ts) | 每小时检查 Steam 每日同步 / 元数据每周刷新 |
| 调度器启动 | [src/jobs/bootstrap.ts](src/jobs/bootstrap.ts) | 首次主布局请求惰性启动 |
| 批量刷新接口 | [bulk route](<src/app/api/entries/bulk/route.ts>) | 创建 `metadata.bulk_refresh` 任务并轮询 |
| 国家规范化脚本 | [scripts/normalize-countries.ts](scripts/normalize-countries.ts) | 一次性维护脚本；需要停止应用后运行，且使用旧的 Bangumi 国家推断逻辑 |
| 种子数据 | [scripts/seed.ts](scripts/seed.ts) | 演示数据 |
| 冒烟测试 | [scripts/smoke.mjs](scripts/smoke.mjs) | Playwright + 本机 Edge；需要 `pnpm start` |
| 密码哈希 | [scripts/hash-password.ts](scripts/hash-password.ts) | 生成 `ADMIN_PASSWORD_HASH` |

后台任务 `sync_runs.kind` 实际值：

- `steam.import`
- `steam.sync`
- `bangumi.import`
- `metadata.refresh`
- `metadata.bulk_refresh`

`sync_runs.status`：`queued / running / success / partial / failed`。

### 3.5 Provider 与数据源

Provider 注册与优先级：[src/providers/index.ts](src/providers/index.ts)。  
Provider 接口：[src/providers/types.ts](src/providers/types.ts)。  
HTTP / 代理 / 缓存：[http.ts](src/providers/http.ts)、[cache.ts](src/providers/cache.ts)、[rate-limit.ts](src/providers/rate-limit.ts)。

| Provider | 代码 | 用途 | 需要配置 |
| --- | --- | --- | --- |
| Steam | [steam.ts](src/providers/steam.ts) | 游戏搜索/详情、导入、时长 | Steam API Key；隐私需公开 |
| IGDB | [igdb.ts](src/providers/igdb.ts) | 非 Steam 游戏 | Twitch Client ID / Secret |
| TMDB | [tmdb.ts](src/providers/tmdb.ts) | 影视/纪录片/动漫；TMDB v3/v4 | `TMDB_READ_ACCESS_TOKEN` |
| Bangumi | [bangumi.ts](src/providers/bangumi.ts) | 动漫、书籍 | 自定义 User-Agent |
| AniList | [anilist.ts](src/providers/anilist.ts) | 仍注册，但**不再参与动漫搜索**；旧数据外部 ID 保留 | 无 |
| Google Books | [googlebooks.ts](src/providers/googlebooks.ts) | 书籍/漫画搜索与详情 | 可选 API Key，提高配额 |
| Open Library | [openlibrary.ts](src/providers/openlibrary.ts) | 书籍/漫画搜索与详情 | 无 |

关键行为：

- 动漫搜索默认 **TMDB**；可勾选 Bangumi；`providers=tmdb` 或 `providers=tmdb,bangumi` 传给 `/api/search`。
- 动漫 Provider 合并顺序：`tmdb → bangumi`。
- 动漫刷新元数据：优先有 TMDB 外部 ID 的记录；TMDB 失败再回退 Bangumi/其它来源。
- TMDB 纪录片必须保留 `sourceType = movie | tv`，否则会把 TV 纪录片请求成 `/movie/{id}`，导致 404 或错误条目。相关逻辑在 [tmdb.ts](src/providers/tmdb.ts) 与 [entries route](<src/app/api/entries/route.ts>)。
- 漫画（`comic`）由 Google Books / Open Library 的 `categories` / `subject` 自动识别（`Comics & Graphic Novels`、`Graphic Novels`、`Manga`、`漫画` 等）；分类逻辑在 [comic.ts](src/lib/comic.ts)。
- 图片代理允许的 CDN 列表在 [images.ts](src/lib/images.ts)；新增图片域名时必须显式加入，否则浏览器会直连原始 URL。

### 3.6 外部系统与链接

| 系统 | 用途 | 链接 |
| --- | --- | --- |
| 项目开发文档 | 原始需求/设计参考 | [Anno life v2开发文档.md](<doc/Anno life v2开发文档.md>) |
| README | 本地/部署/API 说明（部分内容已落后，见第 4 节） | [README.md](README.md) |
| 部署指南 | Docker + 宝塔部署步骤 | [DEPLOY.md](DEPLOY.md) |
| TMDB API | 影视/纪录片/动漫元数据 | <https://developer.themoviedb.org/> |
| Bangumi API | 动漫/书籍元数据 | <https://bangumi.github.io/api/> |
| Steam Web API | 游戏与时长 | <https://steamcommunity.com/dev> |
| IGDB API | 游戏元数据 | <https://api-docs.igdb.com/> |
| Google Books API | 书籍/漫画 | <https://developers.google.com/books> |
| Open Library API | 书籍/漫画 | <https://openlibrary.org/developers/api> |
| Docker Compose | 生产容器编排 | <https://docs.docker.com/compose/> |
| 宝塔面板 | 域名、SSL、Nginx 反代、数据库管理 | <https://www.bt.cn/> |

---

## 4. 注意事项与建议

### 4.1 接手时容易踩的坑

1. **生产更新必须重建镜像**  
   只 `docker compose restart` 不会加载新代码。使用：
   ```bash
   docker compose up -d --build
   ```
   改完前端后浏览器还需要强制刷新，避免旧 chunk 缓存。

2. **PGlite 单进程锁**  
   本地默认 `.data/pglite` 同一时间只能被一个进程打开。运行脚本/迁移前先停止 `pnpm start` / `pnpm dev`；否则可能报锁错误或数据损坏。

3. **迁移与 `tags` 历史表**  
   初始迁移包含 `tags` / `entry_tags`，当前 schema 未定义这两张表。`pnpm db:generate` 可能生成删除它们的迁移；**不要直接应用**，先备份并确认是否需要保留旧数据。

4. **游戏旧状态**  
   数据库仍保留 `wishlist` / `on_hold` 枚举值；游戏 UI 只显示 `planned / in_progress / long_term / completed / dropped`。应用启动时会执行一次幂等更新：
   - 游戏 `wishlist → planned`
   - 游戏 `on_hold → long_term`  
   不要把这段启动逻辑删除，除非同时做数据迁移。

5. **动漫“来源国家”是已知不准确的启发式**  
   当前逻辑（用户明确要求保留）：
   - 优先 Bangumi 的 `制片国家 / 国家 / 地区`；
   - 没有时扫描整个 infobox + 简介；
   - 命中 `中国/国产/大陆/内地/光线/十月文化/哔哩哔哩/bilibili/腾讯/爱奇艺/优酷` → 中国；
   - 命中 `韩国/韓/korean/서울` → 韩国；
   - 否则默认日本。  
   因此 Bilibili / 腾讯等播放平台会导致日本动画被误判为中国。用户**先要求修复、后又要求改回旧逻辑**；没有新的明确授权不要再次改。国家筛选只使用 `countries[0]`。

6. **TMDB 纪录片**  
   添加纪录片必须区分 TMDB 的 `movie` 和 `tv`。搜索结果的 `sourceType` 要一直传到 `/api/entries`；服务端有兜底，但不要在新代码里把它丢掉。

7. **动漫搜索数据源**  
   默认只选 TMDB；Bangumi 需要手动勾选。Provider 内部仍保留 AniList 适配器，但动漫 Provider 顺序没有 AniList，不要误以为它还在参与搜索。

8. **手动编辑会被刷新覆盖**  
   「编辑元数据」是手动修正；之后点「刷新元数据」时 Provider 返回的字段可能覆盖手动修改。

9. **图片代理白名单**  
   只代理 [images.ts](src/lib/images.ts) 中列出的 CDN。新增 Provider/图片源时要加域名，否则会绕过服务端缓存、由浏览器直连。

10. **生产数据库可能不是 Docker 内置库**  
    用户曾提到 `anonlife-public` 相关库表；Docker Compose 默认使用内部 `anonlife`。排障前先确认：
    ```bash
    docker compose exec app printenv DATABASE_URL
    ```
    不要在不确认数据库的情况下执行批量 SQL。

11. **搜索依赖网络 / 代理**  
    本机 DNS 可能污染，本地运行常需 `HTTPS_PROXY=http://127.0.0.1:7890`；服务器若无法直连 TMDB / Bangumi，需要在 `.env` 配置代理（见 DEPLOY.md）。

12. **构建时不要同时运行生产服务**  
    本机曾出现 `.next` vendor chunk / `_not-found` 异常；清理重建前先停止 `3100` 端口上的服务，再 `Remove-Item .next` 后构建。

### 4.2 不要随意改动的内容

- 不要执行 `docker compose down -v`，会删除 `anon_pgdata` 数据卷。
- 不要提交 `.env`、`.data/`、`.next/`、`node_modules/`。
- 不要在没有备份时批量清空 `items.countries`、`entries`、`logs`、`reviews`。
- 不要删除用户已有的 Steam / Bangumi / CSV 导入记录。
- 不要重新引入 AniList 作为动漫默认搜索源，除非用户明确要求。
- 不要把「来源国家」的旧启发式逻辑再次“优化”；用户已明确改回旧逻辑。
- 不要修改 TMDB / Bangumi 的 Provider 缓存 TTL 或限流参数而不评估配额。
- 不要在未确认生产数据库的情况下运行 `pnpm db:push`（可能绕开迁移历史）。

### 4.3 建议新 agent 优先做的前 2 件事

1. **确认生产状态并备份**
   - 确认服务器代码目录、`docker compose ps`、`DATABASE_URL`、数据库实际名称。
   - 先做数据库备份（`pg_dump`）和项目目录备份。
   - 确认最新代码是否已用 `docker compose up -d --build` 部署；检查 `/api/health` 和 `pnpm smoke`。
3. **整理数据质量与文档**
   - 备份后确认用户对动漫来源国家/旧数据的最终要求；不要直接批量清理。
   - 修复 README 中已落后的描述（图片缓存已不是“预留”、Provider/搜索源说明、漫画/编辑元数据等）。
   - 为 Provider 关键行为补测试（纪录片 sourceType、漫画分类、元数据刷新优先级），避免再次回归。

---

## 5. 交接验收 / 常用命令

### 本地运行

```bash
pnpm install
pnpm dev            # http://127.0.0.1:3100
# 或
pnpm start          # 需要先 build
```

本地默认 PGlite，数据在 `.data/pglite`；`pnpm seed` 可生成演示数据。

### 构建与测试

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm smoke          # 需要先启动 3100 服务；Windows 使用本机 Edge
```

### 数据库迁移

```bash
pnpm db:generate    # 生成迁移；生成后务必人工检查是否有 DROP TABLE
```

应用启动时会自动执行 `drizzle/` 下的迁移。生产迁移前先备份。

### 生产部署（用户执行）

```bash
cd /www/wwwroot/anno-life-v2   # 路径待确认
docker compose up -d --build
docker compose ps
docker compose logs -f app
curl http://127.0.0.1:3100/api/health
```

Compose 只绑定 `127.0.0.1:3100`，由宝塔 Nginx 反向代理到公网域名；HTTPS、域名和安全组由用户维护。

---

## 6. 待确认清单

- 【已确认】生产项目目录是否确为 `/www/wwwroot/anno-life-v2`。
- 【已确认是 Docker 内置 PostgreSQL】生产数据库是 Docker 内置 PostgreSQL，还是外部数据库。
- 【已确认：已部署已执行】最新代码是否已经部署；迁移 0001 / 0002 是否已执行。
- 【已确认：不存在git仓库】是否存在 Git 仓库；本地目录当前未发现 `.git`。
- 【已确认】用户对动漫来源国家的最终数据清理策略（当前只要求恢复旧推断，不代表旧数据已修复）。
- 【已确认：不保留】是否保留历史 `tags` / `entry_tags` 表。
