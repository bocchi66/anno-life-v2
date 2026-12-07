# Anon Life 开发文档

> 个人兴趣管理 Web 应用 · 版本 v0.2（草案） · 2026-11-14

---

## 1. 项目概述

### 1.1 产品定位
「Anon Life」是一个**自托管、仅供本人使用**的兴趣记录应用，把游戏、影视、动漫、书籍四类内容统一管理在一个库中，提供状态追踪、评分、感想和统计功能，并通过第三方 API 自动补全元数据、导入已有数据（如 Steam 游戏库）。

### 1.2 核心目标
| 目标       | 说明                                                        |
| ---------- | ----------------------------------------------------------- |
| 统一管理   | 四大板块共用一套数据模型与交互（搜索 → 添加 → 记录 → 回顾） |
| 少手动输入 | 元数据从 API 自动拉取；Steam 等账号数据一键导入/定时同步    |
| 记录过程   | 影视、动漫、书籍记录每一次观看、阅读的日志                  |
| 回顾与统计 | 年度总结、时长统计、评分分布                                |
| 数据自主   | 支持完整导出（JSON/CSV），自托管                            |

### 1.3 使用范围与非目标
- **单用户应用**：仅本人使用，不设注册、不区分用户，数据库中不存在用户维度。
- **无任何社交功能**：不做关注、动态、评论区、公开主页、分享链接等。
- 不做移动端原生 App（用响应式 Web + PWA 替代）。
- 不做内容播放/阅读器本身。

---

## 2. 技术选型

| 层          | 选型                                             | 理由                                                         |
| ----------- | ------------------------------------------------ | ------------------------------------------------------------ |
| 前端 + 后端 | **Next.js 15（App Router）+ TypeScript**         | 全栈一体，Server Actions/Route Handlers 直接调用 DB 与第三方 API，API Key 不暴露给浏览器 |
| UI          | Tailwind CSS + shadcn/ui + lucide-react          | 组件质量高、易定制                                           |
| 数据请求    | TanStack Query（客户端交互部分）                 | 缓存、乐观更新                                               |
| 数据库      | **PostgreSQL 16**                                | JSONB 存放各源异构元数据；全文检索                           |
| ORM         | Drizzle ORM（或 Prisma）                         | 类型安全、迁移管理                                           |
| 后台任务    | pg-boss（基于 Postgres 的队列）                  | 无需额外 Redis；用于 Steam 同步、元数据刷新、图片缓存        |
| 访问保护    | 单一管理员密码（环境变量配置）+ 签名 Cookie 会话 | 单用户无需完整账号体系，仅防止他人访问                       |
| 图表        | Recharts / ECharts                               | 统计页                                                       |
| 图片        | 本地/S3 兼容存储缓存封面 + `next/image`          | 避免外链失效、加速                                           |
| 部署        | Docker Compose（app + postgres）                 | 自托管 NAS / VPS 均可                                        |
| 测试        | Vitest + Playwright                              | 单元 + E2E                                                   |

> [!NOTE]
> 若更偏好前后端分离，可替换为：前端 Vite + React，后端 NestJS / FastAPI。数据模型与 API 设计不受影响。

---

## 3. 系统架构

```mermaid
flowchart LR
    U["浏览器 / PWA"] --> N["Next.js 应用<br/>页面 + Route Handlers + Server Actions"]
    N --> DB[("PostgreSQL")]
    N --> Q["pg-boss 任务队列"]
    Q --> W["Worker 进程"]
    W --> DB
    subgraph P["Provider 适配层"]
        S["Steam Web API"]
        I["IGDB / RAWG"]
        T["TMDB"]
        B["Bangumi"]
        A["AniList"]
        O["Open Library"]
        G["Google Books"]
    end
    N --> P
    W --> P
    W --> FS["封面图存储"]
```

### 3.1 Provider 适配层（核心设计）
所有外部数据源实现统一接口，便于扩展和替换：

```ts
interface MetadataProvider {
  id: 'steam' | 'igdb' | 'rawg' | 'tmdb' | 'bangumi' | 'anilist' | 'openlibrary' | 'googlebooks';
  supports: MediaType[];                        // 支持的类型
  search(q: string, type: MediaType, opts?): Promise<SearchResult[]>;
  getDetail(externalId: string, type: MediaType): Promise<NormalizedItem>;
}

interface LibraryImporter {                     // 账号数据导入（Steam、Bangumi）
  id: string;
  fetchLibrary(account: LinkedAccount): AsyncIterable<ImportedEntry>;
}
```

- 每个 Provider 内置：**限流器**（token bucket）、**重试**（指数退避）、**响应缓存**（`provider_cache` 表，TTL 7~30 天）。
- `NormalizedItem` 是统一后的结构（标题、原名、封面、日期、简介、人员、类型标签、外部 ID），原始响应保存在 `raw` JSONB 中以备后用。

---

## 4. 数据模型

### 4.1 设计思路
采用 **"作品（Item）+ 个人记录（Entry）+ 日志（Log）"** 三层结构：
- **Item**：作品本身的客观信息，可被多数据源补全。
- **Entry**：我对这个作品的状态、评分、感想（一个作品一条）。
- **Log**：一次具体的观看或阅读行为，用于时长统计和时间线，重看/重读通过多条 Log 体现。**仅用于影视、动漫、书籍；游戏板块不产生日志、不提供时间线。**

由于是单用户应用，所有表均不含 `user_id`。

```mermaid
erDiagram
    ITEM ||--o| GAME_DETAIL : has
    ITEM ||--o| VIDEO_DETAIL : has
    ITEM ||--o| BOOK_DETAIL : has
    ITEM ||--o{ EXTERNAL_ID : "mapped by"
    ITEM ||--o{ ITEM_PERSON : credits
    PERSON ||--o{ ITEM_PERSON : in
    ITEM ||--o| ENTRY : "tracked as"
    ENTRY ||--o{ LOG : "records (non-game)"
    ENTRY ||--o{ REVIEW : has
    ENTRY }o--o{ TAG : tagged
    ENTRY }o--o{ COLLECTION : "in"
```

### 4.2 主要表结构

**`items`** — 作品
| 字段                    | 类型        | 说明                                                         |
| ----------------------- | ----------- | ------------------------------------------------------------ |
| id                      | uuid PK     |                                                              |
| type                    | enum        | `game` / `movie` / `tv` / `documentary` / `anime_series` / `anime_movie` / `book` |
| title                   | text        | 显示标题（优先中文）                                         |
| original_title          | text        | 原名                                                         |
| aliases                 | text[]      | 别名，用于搜索                                               |
| cover_url / cover_local | text        | 外链 / 本地缓存路径                                          |
| backdrop_url            | text        | 背景图                                                       |
| summary                 | text        | 简介                                                         |
| release_date            | date        | 发行/上映/出版日期                                           |
| year                    | int         | 冗余，便于筛选                                               |
| genres                  | text[]      | 类型标签                                                     |
| countries / languages   | text[]      |                                                              |
| external_rating         | jsonb       | `{tmdb: 8.1, bangumi: 7.9, steam: "94%"}`                    |
| metadata                | jsonb       | 其余异构字段                                                 |
| metadata_updated_at     | timestamptz |                                                              |

**`external_ids`** — 外部 ID 映射（一个作品可对应多个源）
| 字段                          | 说明                                                         |
| ----------------------------- | ------------------------------------------------------------ |
| item_id                       | FK                                                           |
| provider                      | `steam` / `igdb` / `tmdb` / `bangumi` / `anilist` / `imdb` / `openlibrary` / `googlebooks` / `isbn13` |
| external_id                   | text                                                         |
| UNIQUE(provider, external_id) | 防止重复导入                                                 |

**`game_details`**：`platforms[]`、`developers[]`、`publishers[]`、`steam_appid`、`achievements_total`、`hltb_main_hours`（可选）
**`video_details`**：`runtime_min`、`seasons_count`、`episodes_count`、`status`（连载/完结）、`studio[]`、`network[]`
**`book_details`**：`isbn10`、`isbn13`、`publisher`、`page_count`、`format`（纸质/电子/有声）、`series`、`series_index`

**`persons`** / **`item_persons`**：人员（导演、作者、开发商、声优等）及角色 `role`（`director` / `author` / `writer` / `studio` / `cast` …）。

**`entries`** — 个人记录（核心）
| 字段                     | 类型         | 说明                                                         |
| ------------------------ | ------------ | ------------------------------------------------------------ |
| id                       | uuid PK      |                                                              |
| item_id                  | FK           | UNIQUE(item_id)                                              |
| status                   | enum         | 见 4.3                                                       |
| rating                   | numeric(3,1) | 0–10，支持半星（前端显示 5 星制）                            |
| progress                 | int          | 游戏：成就数 / 影视：已看集数 / 书籍：已读页数或百分比       |
| progress_total           | int          |                                                              |
| total_time_min           | int          | 累计时长（游戏取 Steam 同步值或手动填写；阅读由日志累加；影视按集数×时长估算） |
| started_at / finished_at | date         | 开始/完成日期                                                |
| completion               | enum         | 游戏专用：`none` / `main` / `main_extra` / `completionist`（主线/主线+支线/全成就） |
| platform                 | text         | 游戏：在哪个平台玩；书籍：阅读载体                           |
| favorite                 | bool         |                                                              |
| private_note             | text         | 私人备注                                                     |
| source                   | enum         | `manual` / `steam_import` / `bangumi_import` / `csv_import`  |
| created_at / updated_at  | timestamptz  |                                                              |

**`logs`** — 行为日志（不用于游戏）
| 字段                        | 说明                                                         |
| --------------------------- | ------------------------------------------------------------ |
| entry_id                    | FK（关联条目类型须为非游戏，应用层校验）                     |
| kind                        | `watch` / `episode_watch` / `read_session` / `status_change` / `note` |
| occurred_at                 | 发生时间                                                     |
| duration_min                | 时长                                                         |
| progress_from / progress_to | 例如阅读从第 120 页到 168 页，或 S01E03                      |
| content                     | 读书笔记 / 摘抄 / 短评                                       |
| meta                        | jsonb（如季号、集号）                                        |

**`reviews`**：长评/观后感/游戏感想（Markdown），字段 `title`、`body`、`rating_snapshot`、`spoiler`、`created_at`。
**`tags` / `entry_tags`**：自定义标签。
**`collections` / `collection_entries`**：自定义片单/书单（如"2026 年度最佳"），仅自己可见。
**`linked_accounts`**：`provider`（steam/bangumi）、`external_user_id`（SteamID64 / Bangumi 用户名）、`settings`、`last_synced_at`。
**`settings`**：键值表，存放 API Key（加密）、显示偏好、同步策略。
**`sync_runs`**：同步任务记录（开始/结束时间、新增/更新数、错误）。
**`provider_cache`**：`provider + request_key → response jsonb + expires_at`。

### 4.3 状态枚举
| 板块        | 状态                                                         |
| ----------- | ------------------------------------------------------------ |
| 游戏        | 想玩 `wishlist` · 待玩 `backlog` · 在玩 `playing` · 已通关 `completed` · 搁置 `on_hold` · 弃坑 `dropped` |
| 影视 / 动漫 | 想看 `planned` · 在看 `watching` · 看过 `completed` · 搁置 `on_hold` · 弃了 `dropped` |
| 书籍        | 想读 `planned` · 在读 `reading` · 读过 `completed` · 搁置 `on_hold` · 弃读 `dropped` |

数据库层统一用一个 `status` 枚举（`planned / in_progress / completed / on_hold / dropped` + 游戏的 `wishlist`），前端按板块映射文案。

---

## 5. 功能模块

### 5.1 通用功能（四个板块共享）
- **统一搜索添加**：输入关键词 → 并行查询对应 Provider → 合并去重展示 → 选中后创建 Item + Entry。支持直接粘贴 URL/ID（Steam 商店链接、TMDB 链接、Bangumi 链接、ISBN）。
- **库视图**：网格（封面墙）/ 列表 两种视图；按状态、年份、类型、评分、标签、平台筛选；按添加时间、完成时间、评分、标题、时长排序。
- **详情页**：作品信息 + 我的记录（状态/评分/日期/进度）+ 感想 + 标签；影视、动漫、书籍额外展示日志时间线。
- **快速操作**：卡片上直接改状态、打分；影视/动漫 +1 集，书籍 +N 页。
- **手动条目**：API 查不到的作品可手动创建。
- **元数据刷新**：单个刷新 / 后台定期刷新（连载中的剧集、新番）。
- **活动时间线**：影视、动漫、书籍的观看/阅读记录按日期混排（不含游戏）。
- **统计仪表盘**：见 5.6。
- **导入/导出**：JSON 全量备份、CSV 导出；CSV 导入（Anon Life 自身格式、Goodreads 格式、通用模板）。

### 5.2 记录游戏
**记录字段**：游玩状态、平台、累计时长、通关情况（主线/全收集/全成就）、成就进度、开始/通关日期、评分、感想。

> [!NOTE]
> 游戏板块**不提供时间线与逐次游玩记录**，只维护累计时长与状态等汇总信息。

**数据来源**
| 用途                 | 数据源                                                      | 说明                                                         |
| -------------------- | ----------------------------------------------------------- | ------------------------------------------------------------ |
| 导入个人库与时长     | Steam Web API `IPlayerService/GetOwnedGames`                | 需 API Key + SteamID64，返回 appid、名称、`playtime_forever`（分钟）、`rtime_last_played` |
| 用户资料             | `ISteamUser/GetPlayerSummaries`、`ResolveVanityURL`         | 支持输入自定义 URL 解析 SteamID                              |
| 成就进度             | `ISteamUserStats/GetPlayerAchievements`、`GetSchemaForGame` | 计算成就完成率，可用于推断"全成就"                           |
| 商店信息             | `store.steampowered.com/api/appdetails?appids=&l=schinese`  | 非官方文档接口，中文名、简介、封面、类型；**限流约 200 次/5 分钟** |
| 非 Steam 游戏元数据  | **IGDB**（需 Twitch Client ID/Secret，4 req/s）或 RAWG      | Switch / PS / 主机游戏                                       |
| 通关时长参考（可选） | HowLongToBeat（无官方 API，谨慎使用）                       |                                                              |

**Steam 导入流程**
```mermaid
sequenceDiagram
    participant U as 我
    participant A as Anon Life
    participant W as Worker
    participant S as Steam API
    U->>A: 填写 SteamID / 个人主页 URL
    A->>S: ResolveVanityURL + GetPlayerSummaries
    S-->>A: SteamID64、昵称、头像
    A->>W: 投递 steam.import 任务
    W->>S: GetOwnedGames（include_appinfo, include_played_free_games）
    S-->>W: 游戏列表 + 时长
    loop 每个 appid（限流）
        W->>W: 按 external_ids 查重
        W->>S: appdetails（新游戏才查）
        W->>W: 创建/更新 Item + Entry
    end
    W->>A: 写入 sync_runs 结果
    A-->>U: 导入报告（新增 N / 更新 M / 失败 K）
```

**导入规则**
- 新导入游戏的初始状态：`playtime = 0` → 待玩；`> 0` → 在玩（可在导入向导中自定义规则，例如"最后游玩超过 1 年 → 搁置"）。
- 已存在的条目只更新 `total_time_min` 与成就进度，**不覆盖**手动设置的状态/评分。
- **定时同步**（默认每日）：仅覆盖更新累计时长、最后游玩时间和成就进度，不生成任何日志。
- 前置条件提示：Steam 隐私设置中"游戏详情"需设为公开。

### 5.3 记录影视（电影 / 电视剧 / 纪录片）
**记录字段**：观看状态、基本信息（导演、主演、年份、国家、类型、时长/集数）、评分、观后感、观看日期、重看记录、剧集逐集/逐季进度。

**数据来源**
| 用途             | 数据源                                                       |
| ---------------- | ------------------------------------------------------------ |
| 搜索             | TMDB `/search/multi`、`/search/movie`、`/search/tv`（`language=zh-CN`） |
| 详情             | `/movie/{id}`、`/tv/{id}` + `append_to_response=credits,external_ids,images` |
| 季/集信息        | `/tv/{id}/season/{n}`                                        |
| 图片             | `https://image.tmdb.org/t/p/{w342|w780|original}{path}`      |
| 补充评分（可选） | OMDb（IMDb / 烂番茄评分，需 Key）                            |

- **纪录片识别**：TMDB genre `99 (Documentary)` → 自动标为 `documentary`，可手动改。
- 剧集支持逐集打卡：在详情页显示季/集网格，点击即生成 `episode_watch` 日志并更新进度。
- TMDB 认证使用 v4 Read Access Token（Bearer）；遵守 TMDB 署名要求（页脚注明 "This product uses the TMDB API but is not endorsed or certified by TMDB"）。

### 5.4 记录动漫（剧集 / 剧场版）
**记录字段**：观看状态、导演、制作公司、年份/季度（如 2026 年 10 月新番）、评分、观看日期、集数进度。

**数据来源**
| 用途        | 数据源                                         | 说明                                                         |
| ----------- | ---------------------------------------------- | ------------------------------------------------------------ |
| 主数据源    | **Bangumi API**（`api.bgm.tv/v0`）             | 中文名完善；`POST /v0/search/subjects`（type=2 动画）、`GET /v0/subjects/{id}`、`/v0/subjects/{id}/persons`、`/v0/episodes`；**必须设置自定义 User-Agent** |
| 补充 / 图片 | TMDB（genre 16 Animation + 原产国 JP）         | 高清海报、背景图                                             |
| 补充        | AniList GraphQL（90 req/min）                  | 季度番表、英文/罗马音名                                      |
| 账号导入    | Bangumi `GET /v0/users/{username}/collections` | 一键导入自己在 Bangumi 上已有的动画（以及书籍、游戏）收藏状态与评分 |

- 剧集 → `anime_series`，剧场版 → `anime_movie`（依据 Bangumi `platform` 字段：TV / 剧场版 / OVA / WEB）。
- **跨源合并**：以 Bangumi 为主，通过名称 + 年份匹配 TMDB，匹配结果保存到 `external_ids`，提供手动"重新关联"入口。
- 新番季度视图：按 `year + season` 展示当季追番。

### 5.5 记录书籍
**记录字段**：阅读状态、作者、出版社、ISBN、页数、阅读进度（页码或百分比）、评分、阅读时长、读书记录（笔记/摘抄/每次阅读）。

**数据来源**
| 用途       | 数据源                                                       |
| ---------- | ------------------------------------------------------------ |
| 搜索       | Open Library `/search.json?q=`；Google Books `/books/v1/volumes?q=` |
| ISBN 查询  | Open Library `/isbn/{isbn}.json`；Google Books `q=isbn:{isbn}` |
| 作品详情   | Open Library `/works/{id}.json`、`/authors/{id}.json`        |
| 封面       | `covers.openlibrary.org/b/isbn/{isbn}-L.jpg`；Google Books `imageLinks` |
| 中文书补充 | Bangumi（type=1 书籍，适合轻小说/漫画）                      |

- 搜索策略：中文关键词优先 Google Books（中文覆盖更好），英文/ISBN 并行查询两者并合并；均查不到时提示手动创建。
- **扫码录入**：移动端调用摄像头扫描 ISBN 条形码（`@zxing/browser`），直接查询添加。
- **阅读记录**：可开启"阅读计时器"，结束时记录时长与起止页码 → 生成 `read_session` 日志；累计到 `total_time_min`。
- 读书笔记/摘抄作为 `note` 类型日志，可附页码。

### 5.6 统计与回顾
- **总览**：各板块数量、本年完成数、总时长。
- **趋势图**：按月完成数量（四个板块）、按月阅读时长与观看数量。
- **分布**：评分分布、类型分布、年代分布、国家/地区分布。
- **游戏专题**：累计时长 Top 10、待玩堆积（backlog）规模、通关率、平台分布。
- **阅读专题**：年度阅读目标进度、页数统计。
- **年度报告**：自动生成个人年度回顾页（可导出为图片自行保存）。
- **日历热力图**：每天的观看/阅读活动量（基于日志，不含游戏）。

---

## 6. 页面与路由

| 路由                                       | 页面                                                 |
| ------------------------------------------ | ---------------------------------------------------- |
| `/login`                                   | 密码登录                                             |
| `/`                                        | 首页仪表盘：在玩/在看/在读、最近观看与阅读、本月统计 |
| `/games` · `/movies` · `/anime` · `/books` | 各板块库视图（筛选、排序、网格/列表）                |
| `/[type]/[id]`                             | 条目详情页                                           |
| `/search?q=&type=`                         | 统一搜索添加                                         |
| `/timeline`                                | 活动时间线（影视 / 动漫 / 书籍）                     |
| `/stats` · `/stats/[year]`                 | 统计 / 年度报告                                      |
| `/collections` · `/collections/[id]`       | 自定义片单/书单                                      |
| `/import`                                  | 导入中心（Steam、Bangumi、CSV）                      |
| `/settings`                                | API Key、同步策略、显示偏好、数据导出、修改密码      |

**UI 风格建议**：深色优先 + 浅色模式；封面墙为主视觉；每个板块一个主题色（游戏-蓝、影视-红、动漫-粉、书籍-绿）。

---

## 7. 后端 API 设计（REST）

所有接口均需登录会话（单一管理员）。

```
# 认证
POST   /api/auth/login                    { password }
POST   /api/auth/logout

# 条目
GET    /api/entries?type=&status=&tag=&year=&sort=&page=
POST   /api/entries                       { itemId | provider+externalId, status, ... }
GET    /api/entries/:id
PATCH  /api/entries/:id                   { status, rating, progress, startedAt, ... }
DELETE /api/entries/:id

# 日志（仅非游戏条目）/ 感想
POST   /api/entries/:id/logs              { kind, occurredAt, durationMin, progressTo, content }
PATCH  /api/logs/:id
DELETE /api/logs/:id
POST   /api/entries/:id/reviews

# 搜索与元数据
GET    /api/search?q=&type=&providers=    # 聚合外部搜索
GET    /api/lookup?url=                   # 粘贴链接解析
GET    /api/lookup/isbn/:isbn
POST   /api/items/:id/refresh             # 刷新元数据
POST   /api/items/:id/link                { provider, externalId }  # 手动关联外部源

# 导入与同步
POST   /api/accounts/steam                { steamIdOrUrl }
POST   /api/import/steam                  # 触发全量导入，返回 syncRunId
POST   /api/import/bangumi                { username }
POST   /api/import/csv                    (multipart, format=anonlife|goodreads|generic)
GET    /api/sync-runs/:id                 # 查询导入进度

# 统计与导出
GET    /api/stats/overview?year=
GET    /api/stats/timeseries?type=&metric=&granularity=month
GET    /api/export?format=json|csv
```

统一响应格式：`{ data, error: { code, message } | null, meta: { page, total } }`。入参使用 Zod 校验。

---

## 8. 后台任务

| 任务               | 触发              | 说明                                                |
| ------------------ | ----------------- | --------------------------------------------------- |
| `steam.import`     | 手动              | 全量导入                                            |
| `steam.sync`       | 每日 cron         | 更新累计时长、最后游玩时间、成就进度（不生成日志）  |
| `bangumi.import`   | 手动              | 导入 Bangumi 收藏                                   |
| `metadata.refresh` | 每周 cron         | 刷新连载中剧集/新番、`metadata_updated_at` 过期条目 |
| `image.cache`      | 添加条目后        | 下载封面到本地存储，生成缩略图                      |
| `backup.export`    | 每周 cron（可选） | 自动 JSON 备份                                      |

所有任务写入 `sync_runs`，前端轮询或 SSE 展示进度。

---

## 9. 项目目录结构

```
anon-life/
├─ src/
│  ├─ app/                      # Next.js 路由
│  │  ├─ (main)/games|movies|anime|books/
│  │  ├─ api/                   # Route Handlers
│  │  └─ login/ settings/ import/ stats/ timeline/
│  ├─ components/               # UI 组件（卡片、评分、状态选择器、图表）
│  ├─ features/                 # 按领域划分：entries / search / import / stats
│  ├─ providers/                # 外部数据源适配层
│  │  ├─ steam/  igdb/  tmdb/  bangumi/  anilist/  openlibrary/  googlebooks/
│  │  ├─ types.ts               # MetadataProvider / NormalizedItem
│  │  └─ rate-limit.ts  cache.ts
│  ├─ db/
│  │  ├─ schema.ts              # Drizzle schema
│  │  └─ migrations/
│  ├─ jobs/                     # pg-boss 任务定义 + worker 入口
│  ├─ middleware.ts             # 登录会话校验
│  └─ lib/                      # 工具：session、zod schemas、日期处理
├─ tests/  (unit / e2e)
├─ docker-compose.yml
├─ Dockerfile
└─ .env.example
```

**`.env.example`**
```
DATABASE_URL=postgres://anon:anon@db:5432/anonlife
ADMIN_PASSWORD_HASH=       # bcrypt/argon2 哈希
SESSION_SECRET=
STEAM_API_KEY=
STEAM_ID=                  # 自己的 SteamID64（也可在设置页填写）
TMDB_READ_ACCESS_TOKEN=
TWITCH_CLIENT_ID=          # IGDB
TWITCH_CLIENT_SECRET=
GOOGLE_BOOKS_API_KEY=      # 可选，提升配额
BANGUMI_USER_AGENT=anon-life/0.1 (personal)
IMAGE_STORAGE_DIR=/data/images
```

---

## 10. 非功能性需求

| 方面       | 要求                                                         |
| ---------- | ------------------------------------------------------------ |
| 安全       | 所有 API Key 仅存服务端；全部页面与接口需登录；登录接口限速防暴力破解；设置页中的 Key 加密存储（AES-GCM） |
| 性能       | 库列表 1000+ 条目首屏 < 1s（分页/虚拟滚动、封面缩略图、DB 索引：`entries(status)`、`items(type, year)`、`external_ids(provider, external_id)`、`logs(occurred_at)`） |
| 第三方容错 | Provider 失败不影响本地数据浏览；搜索时单个源失败只降级不报错 |
| 限流       | 按各 API 配额配置限流器（Steam appdetails、IGDB 4/s、AniList 90/min、Google Books 日配额） |
| 国际化     | 界面简体中文；元数据优先取 `zh-CN`，缺失时回退原文           |
| 可移植     | 一条 `docker compose up -d` 启动；支持 JSON 全量导入导出     |
| 可访问性   | 键盘可操作、对比度达标                                       |

---

## 11. 开发里程碑

| 阶段                   | 周期（估） | 内容                                                         | 交付标准                            |
| ---------------------- | ---------- | ------------------------------------------------------------ | ----------------------------------- |
| **M0 基础搭建**        | 1 周       | 项目脚手架、DB schema、密码登录、布局与主题、Docker          | 可登录，看到空的四个板块            |
| **M1 核心记录**        | 2 周       | Item/Entry/Log CRUD、库视图、详情页、手动添加、状态/评分/日期/标签 | 全部板块可手动记录                  |
| **M2 影视 & 动漫**     | 2 周       | TMDB + Bangumi Provider、统一搜索、剧集逐集打卡、跨源关联    | 搜索即可添加影视动漫                |
| **M3 游戏 & Steam**    | 2 周       | Steam 导入向导、每日同步时长与成就、IGDB 非 Steam 游戏       | 一键导入个人 Steam 库，时长自动更新 |
| **M4 书籍**            | 1.5 周     | Open Library + Google Books、ISBN 扫码、阅读计时器、读书笔记 | 扫码添加书籍并记录阅读              |
| **M5 统计与回顾**      | 1.5 周     | 仪表盘、活动时间线、图表、热力图、年度报告                   | 统计页完整可用                      |
| **M6 导入导出 & 打磨** | 1 周       | Bangumi 账号导入、Goodreads/通用 CSV、JSON 备份、PWA、性能优化 | v1.0 发布                           |

```mermaid
flowchart LR
    M0["M0 基础搭建"] --> M1["M1 核心记录"]
    M1 --> M2["M2 影视/动漫"]
    M1 --> M3["M3 游戏/Steam"]
    M1 --> M4["M4 书籍"]
    M2 --> M5["M5 统计回顾"]
    M3 --> M5
    M4 --> M5
    M5 --> M6["M6 导入导出 & v1.0"]
```

---

## 12. 风险与对策

| 风险                                | 影响              | 对策                                                         |
| ----------------------------------- | ----------------- | ------------------------------------------------------------ |
| Steam 不提供"通关"状态              | 无法自动判定通关  | 通关由手动标记；成就 100% 时自动提示可标记为全成就           |
| Steam 资料隐私未公开                | 导入失败          | 导入前检测并给出设置指引                                     |
| `appdetails` 为非官方接口、限流严格 | 批量导入慢        | 队列慢速拉取 + 长期缓存；IGDB 作为备选                       |
| 中文影视/书籍元数据覆盖不足         | 部分条目信息缺失  | TMDB `zh-CN` + Bangumi + Google Books 组合；仍缺失时允许手动编辑元数据 |
| 跨数据源匹配错误（同名作品）        | 元数据错乱        | 名称+年份+类型多因子匹配，低置信度时手动确认，支持重新关联   |
| 第三方 API 条款变动                 | 功能失效          | Provider 适配层隔离，可替换；原始数据本地缓存                |
| HowLongToBeat 等无官方 API          | 可能失效/违反条款 | 设为可选功能，默认关闭                                       |