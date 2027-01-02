# Anon Life

> 自托管、仅供本人使用的个人工作台（LifeOS）与兴趣档案应用。将日程待办、Memos 笔记与长文档、目标习惯、生活管理与游戏化、全站回望（人生日历 / 时间线 / 统计与年度报告），以及游戏 / 影视 / 动漫 / 书籍私人图书馆收进同一套个人系统。

---

## 它是什么

Anon Life 是一个单用户的全栈 Web 应用，没有注册、没有社交、没有多用户维度：

- **工作台总览 & `⌘K` 全局命令面板 & 全局右键菜单**：统一 15 模块矩阵、今日聚焦看板与跨模块实时检索（任务、备忘录、长文档、目标、项目、习惯、财务、物品、奖品与兴趣条目）；侧边栏分为「日常 · 成长 · 生活管理 · 回望与统计」四组（支持全局骨架屏过渡、悬停按需预取与即时高亮反馈），并支持在设置中自定义工作台名称、默认首页与各模块显隐。全站禁用浏览器原生右键菜单（输入框/编辑器、选中文本及 `Shift+右键` 自动保留原生复制粘贴与调试），并为全站核心模块条目统一接入自定义快捷右键菜单。
- **行动与知识（M1）**：Notion 风格日程待办（月 / 周 / 日视图、多日跨度、边缘拖拽调整起止日期、单格溢出就地自适应展开、右键菜单完成/优先级 `P1–P4`/安排到今天/日历格新建/删除、宽屏待办详情弹窗支持一键大屏展开、双击预览区直编与长文本自动增高无视口回跳的分栏 Markdown 编辑器，以及自定义多选类型），并支持日历自定义设置（标签显隐、默认展开、宽高、周末浅绿区分等样式、字体大小、着色方式与每周起始日）；Memos 碎片流（自适应输入、正文 `#标签` 高亮与标签树右键管理、日历筛选、50 条分页加载、Markdown、双向关联、点击/粘贴/拖拽图片上传）与专业长文档工作区（Obsidian 风格多级嵌套文件夹树与拖拽移动、安全移出/级联删除、胶囊标签与标签筛选、格式工具栏、`/` 斜杠块命令、智能缩进与回车、章节大纲跳转、专注模式、5 套文档模板与底部统计栏）；全站 Markdown 编辑器均支持上传/粘贴/拖拽图片与灯箱预览；Personal API Tokens（`anon_pat_*`）与 `/api/v1/*` 外部写入接口。
- **长期成长（M2）**：专注领域管理（支持在线编辑与删除）、支持 Markdown 说明（含图片上传）与「长期」截止期限切换的 OKR 目标 / 关键结果与项目管理（项目详情页支持关联待办清单排序与拖拽重排）、每日 / 每周 / 每月习惯打卡与近 12 周热力图、周 / 月 / 季 / 年度周期复盘（支持一键汇总对应周期真实业务数据，正文支持 Markdown 图片上传）。
- **生活管理与游戏化（M3）**：财务收支记账与月度预算（支持微信 `.xlsx` / `.csv` 与支付宝 `.csv` 导入、外部账单分类智能映射、自动去重、任意时间段统计、自适应收支趋势与自定义账户/分类管理）、物品台账（支持自定义类型/分类/当前状态及日均持有成本核算）、身体指标与运动日志（内置 12 项预设动作）、番茄专注计时（含 **全屏沉浸专注模式**：内置 3 张预设壁纸 + 最多 6 张云端自定义壁纸；支持哔哩哔哩、抖音与 YouTube 视频背景，内置 6 个预设白噪音视频与云端解析历史，B 站 / 抖音通过 TikHub API 解析与服务端流式 `Range` 代理防盗链播放并支持在「设置 → 安全与 API」加密配置与验证 B 站 Cookie 解锁 720P / 1080P / 1080P+ / 4K 多画质缓存切换，YouTube 采用官方 IFrame 播放器浏览器直连；支持专注组件自由拖拽定位与 60%–150% 缩放、可选毛玻璃卡片背景、暗角/模糊度调节、竖屏视频智能氛围填边适配及底部播放进度与音量/静音控制）+ 自定义金币发放规则（每分钟金币数、起发门槛时长与提前结算比例）+ 金币账本 + 个人奖励商店。
- **全站回望与统计（人生日历 / 时间线 / 统计与年度报告）**：
  - **人生日历（`/calendar`）**：宽屏月历聚合全系统与兴趣档案每日足迹，支持独立自定义设置（宽高/样式/字体/角标/每周起始日）与同日同作品兴趣条目合并，点击日期滑出右侧详情抽屉查看完整记录。
  - **全站时间线（`/timeline`）**：默认融合待办、笔记、习惯、财务、物品、健康、专注、成长与兴趣档案日志，支持按模块胶囊筛选（含「仅工作台」一键切换）与年度足迹热力图。
  - **全站统计与年度人生报告（`/stats` · `/stats/[year]`）**：覆盖 8 大维度月度趋势图表、全站活跃热力图与可打印 PDF 年度人生报告，右上角提供一键「隐藏金额」隐私开关（同步脱敏数值卡片、Recharts 坐标轴/悬浮提示与打印视图）。
- **兴趣档案（`/archive/*`）**：作品（Item）+ 我的记录（Entry）+ 日志（Log）三层统一模型；进入后页面顶部提供统一横向子导航栏（总览 / 四库 / 时间线 / 统计 / 片单 / 搜索添加 / 导入中心）；支持 Steam / TMDB / Bangumi / IGDB / Google Books / Open Library 多源适配器、逐集打卡、阅读计时、年度报告与分库 / 全量 JSON / CSV 导出。

---

## 界面

> 以下为桌面端实测截图，工作台与兴趣档案全站支持浅色 / 深色主题切换及自动跟随系统。

**今日总览** · 15 模块状态入口、今日待办、习惯打卡与 Memos 速览

![今日总览](docs/screenshots/01主页.png)

**日历待办（`/tasks`）** · 跨天甘特条、边缘拖拽改期、快速添加、右键快捷操作与样式自定义

![日历待办](docs/screenshots/02待办日历.png)

**全屏沉浸专注 · 视频背景（`/focus`）** · B 站 / 抖音 / YouTube 视频背景、画质切换、组件拖拽缩放与底部播放进度/音量条

![全屏沉浸专注视频背景](docs/screenshots/16专注与金币商店视频背景.png)

**全屏沉浸专注 · 壁纸背景（`/focus`）** · 内置预设 + 最多 6 张云端壁纸、毛玻璃计时组件、暗角与模糊度调节

![全屏沉浸专注壁纸背景](docs/screenshots/16专注与金币商店图片背景.png)

**Memos 笔记（`/memos`）** · 正文 `#标签` 样式高亮、12 周热力图、标签树与 Markdown 卡片流

![Memos 笔记](docs/screenshots/06笔记.png)

**轻量长文档（`/memos/docs`）** · Obsidian 风格嵌套文件夹树、胶囊标签筛选、快捷工具栏与斜杠块命令

![轻量长文档](docs/screenshots/07长文档.png)

**人生日历（`/calendar`）** · 按月回望全工作台与兴趣档案每日足迹

![人生日历](docs/screenshots/22人生日历.png)

**兴趣档案总览（`/archive`）** · 在玩 / 在看 / 在读、年度节奏、顶部横向子导航与近期动态

![兴趣档案总览](docs/screenshots/17兴趣档案.png)

<details>
<summary>展开查看：日程待办更多视图（4 张）</summary>

**添加 / 编辑待办弹窗** · 支持分栏 Markdown 编辑、双击预览编辑与自定义多选类型

![添加待办](docs/screenshots/03添加待办.png)

**待办清单视图** · 分组清单与快捷筛选

![清单视图](docs/screenshots/04清单视图.png)

**四象限视图** · 按 P1–P4 重要紧急程度象限排布

![四象限视图](docs/screenshots/05四象限视图.png)

**看板视图** · 按待办状态分列管理与流转

![看板视图](docs/screenshots/06看板视图.png)

</details>

<details>
<summary>展开查看：目标、项目与习惯打卡（4 张）</summary>

**目标 OKR（`/goals`）** · 年度 / 季度 / 长期目标、专注领域与关键结果追踪

![目标 OKR](docs/screenshots/08目标.png)

**我的项目（`/projects`）** · 项目进度、长期项目切换与关联关系

![我的项目](docs/screenshots/09项目.png)

**项目详情（`/projects/[id]`）** · Markdown 图文说明与关联待办清单排序/重排

![项目详情](docs/screenshots/10项目详情.png)

**习惯打卡（`/habits`）** · 每日 / 每周 / 每月打卡、近 30 天达成率与近 12 周热力图

![习惯打卡](docs/screenshots/11习惯打卡.png)

</details>

<details>
<summary>展开查看：生活管理与专注商店（5 张）</summary>

**财务账户（`/finance`）** · 任意时间段统计、自定义账户与分类管理及收支趋势

![财务账户](docs/screenshots/12财务账户.png)

**导入账单** · 支持微信 `.xlsx` / `.csv` 与支付宝 `.csv` 导入及外部账单分类映射

![导入账单](docs/screenshots/13导入账单.png)

**物品账户（`/assets`）** · 资产类型/状态自定义、持有天数与日均使用成本核算

![物品账户](docs/screenshots/14物品账户.png)

**健康账户（`/health`）** · 身体指标曲线与训练日志

![健康账户](docs/screenshots/15健康账户.png)

**专注与金币商店（`/focus`）** · 番茄计时、自定义发币规则、金币账本与奖励兑换

![专注与金币商店](docs/screenshots/16专注与金币商店.png)

</details>

<details>
<summary>展开查看：兴趣档案子页面（4 张）</summary>

**游戏库（`/archive/games`）** · 多维筛选、排序与网格封面墙

![兴趣档案游戏页](docs/screenshots/18兴趣档案游戏页.png)

**动漫库（`/archive/anime`）** · 追番进度、年份筛选与统一横向子导航

![兴趣档案动漫页](docs/screenshots/19兴趣档案动漫页.png)

**作品详情（`/archive/[section]/[id]`）** · 进度/时长维护、评分、日志时间线与长评

![兴趣档案详情页](docs/screenshots/20兴趣档案详情页.png)

**跨源统一搜索（`/archive/search`）** · Steam / IGDB / TMDB / Bangumi / Books 多源聚合与 ISBN 识别

![兴趣档案搜索页](docs/screenshots/21兴趣档案搜索页.png)

</details>

<details>
<summary>展开查看：回望统计、周期复盘与系统设置（8 张）</summary>

**人生日历当日详情** · 右侧滑出抽屉汇总当天全工作台与兴趣档案明细

![人生日历详情](docs/screenshots/23人生日历详情.png)

**全站时间线（`/timeline`）** · 全模块与兴趣档案足迹汇总及模块筛选

![全站时间线](docs/screenshots/24时间线.png)

**全站数据统计（`/stats`）** · 8 维度月度趋势与一键「隐藏金额」隐私开关

![全站数据统计](docs/screenshots/25数据统计.png)

**年度人生报告（`/stats/[year]`）** · 全年工作台与兴趣档案汇总报告（支持打印导出 PDF）

![年度总结](docs/screenshots/26年度总结.png)

**周期复盘（`/reviews`）** · 周 / 月 / 季 / 年度复盘与指标自动汇总

![周期复盘](docs/screenshots/27周期复盘.png)

**新增 / 编辑复盘** · 自动聚合对应周期业务数据，正文支持 Markdown 图文编辑

![新增复盘](docs/screenshots/28新增复盘.png)

**系统设置（`/settings`）** · 通用偏好、主题切换、TikHub API 与 B 站 Cookie 配置及安全设置

![设置页](docs/screenshots/29设置页.png)

**兴趣档案设置** · Steam / TMDB / IGDB / Bangumi 数据源密钥配置与同步策略

![兴趣档案设置](docs/screenshots/30兴趣档案设置.png)

</details>

---

## 技术栈

| 层 | 选型 |
| --- | --- |
| 全栈框架 | Next.js 15（App Router + Turbopack 开发引擎）+ React 19 + TypeScript |
| UI | Tailwind CSS v4 + Wensity UI（`@base-ui/react` + 纯 CSS 过渡，MIT）+ lucide-react |
| 数据 | Drizzle ORM + PostgreSQL 16 / **PGlite**（嵌入式 Postgres，默认） |
| 性能与缓存 | `pg_trgm` GIN 与复合索引（`0009_perf_indexes.sql`）、`WeakMap<DB>` RYOW 缓存（Drizzle 写日志自动失效高开销页面快照）、`loading.tsx` 全局过渡骨架屏 + 悬停按需预取、`React.cache()` 请求去重与动态组件懒加载 |
| 图表 | Recharts（客户端按需动态加载） |
| 认证 | 单管理员密码 + HMAC 签名 Cookie（scrypt 哈希、`session_version` 即时吊销旧会话、AES-256-GCM 加密 API Key）+ 作用域受控 Personal API Token（`anon_pat_*`） |
| 后台任务 | 进程内任务队列 + 每小时调度器 |
| 测试 | Vitest（单元与集成，48 个测试文件 / 198 项用例）+ Playwright Core（29 路由端到端冒烟） |

### 组件库

界面基础组件采用 Wensity UI 免费组件体系（基于 `@base-ui/react` 与原生 CSS 过渡，MIT 协议）：

- `src/components/wensity/` 存放 Wensity UI 组件源码，包含 Button、Badge、Input、Label、Select、Dialog、Sheet、Popover、DropdownMenu、Tabs、Switch、Progress、Skeleton 等。
- `src/components/ui/` 为项目统一适配层：保留业务侧语义属性（如 Button `variant="danger"`、Select `options` / `onValueChange`、`RingProgress` 服务端纯组件），业务页面无需耦合底层实现。
- 主题色板在 `src/app/globals.css` 中基于 Apple HIG 语义变量配置，自动跟随系统与切换的浅色 / 深色主题。

---

## 快速开始

```bash
pnpm install
pnpm dev            # http://localhost:3100
```

首次打开会跳转到 `/login`，默认密码是 **`anonlife`**，登录后请在「设置 → 账号与安全」中修改。

**零配置数据库**：默认使用 PGlite，数据保存在 `./.data/pglite`，无需安装 PostgreSQL。
第一次启动时会自动执行 `drizzle/` 下的幂等手写 SQL 迁移（`0000 ~ 0014`）。

想要一份兴趣档案演示数据（23 个作品、日志、片单，封面来自真实数据源）：

```bash
pnpm seed            # 仅在库为空时写入
pnpm seed --reset    # 清空后重新生成
pnpm seed --clear    # 清空演示数据，回到空档案
```

> `seed` 会通过真实 Provider 拉取元数据；没有网络时自动回退到内置数据。

### 使用 PostgreSQL（推荐长期使用）

```bash
# .env.local（把尖括号内的参数替换为你自己的数据库信息与随机密钥）
DATABASE_URL=postgres://<数据库用户名>:<数据库密码>@localhost:5432/<数据库名>
SESSION_SECRET=<随机字符串，可用 openssl rand -hex 32 生成>
```

启动时会自动执行 `drizzle/` 下的 SQL 迁移；Schema 变更通过新增 `drizzle/` 下的幂等手写 SQL 迁移维护并自动生效。

### Docker Compose

默认拉取官方公开的 `linux/amd64` 精简镜像 `ghcr.io/bocchi66/anon-life:latest`（无需在低配服务器上编译）。首次启动需先生成非空 `.env`（把下面 `<替换为你的初始登录密码>` 改成你自己的密码）：

```bash
cat > .env <<EOF
APP_IMAGE=ghcr.io/bocchi66/anon-life:latest
POSTGRES_PASSWORD=$(openssl rand -hex 24)
SESSION_SECRET=$(openssl rand -hex 32)
ADMIN_PASSWORD=<替换为你的初始登录密码>
TZ=Asia/Shanghai
EOF
chmod 600 .env

docker compose pull && docker compose up -d
```

应用只监听 `127.0.0.1:3100`，由服务器的 Nginx / 宝塔反向代理对外提供 HTTPS；PostgreSQL 数据持久化在 `anon_pgdata` 卷中，封面缓存与上传附件分别持久化在 `anon_images` 和 `anon_uploads` 卷中。完整步骤（含阿里云 ACR / Docker Hub 等自定义镜像或本地构建）见下方 [部署到服务器（Docker + 宝塔面板）](#部署到服务器docker--宝塔面板)。

### 服务端缓存与存储

- **Provider 缓存**：搜索结果与条目详情由服务端请求 TMDB / Bangumi 等数据源并写入 `provider_cache` 表；搜索缓存 24 小时、详情缓存 7 天，数据源临时故障时会回退到旧缓存。
- **封面镜像缓存**：封面、剧照与头像通过 `/api/image` 由服务器下载并缓存到 `IMAGE_CACHE_DIR`（本地默认 `.data/image-cache`，Docker 为 `anon_images` 卷），浏览器只访问本站路径。
- **工作台附件存储**：Memos、长文档上传的图片附件以及全屏专注模式的自定义云端壁纸均保存在 `UPLOADS_DIR`（本地默认 `.data/uploads`，Docker 为 `anon_uploads` 卷），统一通过鉴权接口 `/api/uploads/:id` 访问（支持浏览器会话及 `read` 权限的 Personal API Token），删除备忘录、长文档或壁纸时会自动清理已无引用的孤立附件；系统预设壁纸与预设视频封面位于 `public/wallpapers/`。

---

## 配置

所有数据源 API Key 也可以在应用内「设置 → 兴趣档案」填写，保存时使用 AES-256-GCM 加密入库；环境变量仅作为兜底。

| 变量 | 用途 |
| --- | --- |
| `APP_IMAGE` | Docker Compose 拉取的镜像地址（默认 `ghcr.io/bocchi66/anon-life:latest`，可改为阿里云 ACR / Docker Hub 等任意仓库） |
| `DATABASE_URL` | 留空使用 PGlite；填写则连接 PostgreSQL |
| `POSTGRES_PASSWORD` | Docker Compose 内置 PostgreSQL 的密码（必填） |
| `ADMIN_PASSWORD` / `ADMIN_PASSWORD_HASH` | 管理员密码或 `pnpm exec tsx scripts/hash-password.ts <密码>` 生成的哈希 |
| `SESSION_SECRET` | 会话签名与密钥加密的根密钥，生产环境务必设置 |
| `TMDB_READ_ACCESS_TOKEN` | 影视、纪录片与动漫默认主数据源（v4 Bearer Token） |
| `STEAM_API_KEY` / `STEAM_ID` | Steam 导入与每日同步 |
| `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` | IGDB 非 Steam 游戏 |
| `GOOGLE_BOOKS_API_KEY` | 可选，提高书籍检索配额 |
| `BANGUMI_USER_AGENT` | Bangumi 强制要求自定义 UA |
| `TIKHUB_API_KEY` | 可选，全屏沉浸专注解析 B 站 / 抖音 / YouTube 视频背景元数据的 TikHub 密钥（推荐在「设置 → 安全与 API」加密保存） |
| `BILIBILI_COOKIE` | 可选，全屏沉浸专注解锁 B 站 720P / 1080P / 1080P+ / 4K 高清视频背景的 Cookie（支持在「设置 → 安全与 API」加密配置与一键验证） |
| `IMAGE_CACHE_DIR` | 服务端封面缓存目录（本地默认 `.data/image-cache`，Docker 默认 `/data/images`） |
| `UPLOADS_DIR` | 工作台上传图片附件目录（本地默认 `.data/uploads`，Docker 默认 `/data/uploads`） |
| `PGLITE_DATA_DIR` | 本地嵌入式 PGlite 数据目录（默认 `.data/pglite`） |
| `IMAGE_STORAGE_DIR` | 旧版兼容变量（实际服务端封面缓存请使用 `IMAGE_CACHE_DIR`） |
| `TZ` | 应用与数据库时区（默认 `Asia/Shanghai`，Docker Compose 同步注入 `app` 与 `db` 的 `TZ`/`PGTZ`） |
| `ANON_DISABLE_SCHEDULER` | 设为 `1` 关闭后台调度器 |
| `HTTPS_PROXY` / `HTTP_PROXY` | 可选：服务器无法直连 TMDB / Bangumi 时配置出站代理 |

各数据源说明：

- **游戏（Steam / IGDB）**：Steam 商店搜索无需配置即可用；Steam 导入需要 API Key，并在 Steam 隐私设置中把「游戏详情」设为公开；IGDB 需要 Twitch 应用凭据。
- **影视与纪录片（TMDB）**：未配置 `TMDB_READ_ACCESS_TOKEN` 时搜索会给出提示，不影响本地数据浏览；纪录片会保留 `movie` / `tv` 来源类型。
- **动漫（TMDB / Bangumi）**：搜索默认使用 TMDB，搜索页可手动勾选 Bangumi；刷新元数据优先 TMDB，失败时回退 Bangumi。AniList 适配器仅作旧数据外部 ID 兼容保留，不再参与动漫搜索。
- **书籍与漫画（Bangumi / Google Books / Open Library）**：均无需配置即可用（Google Books API Key 为可选），搜索默认按 Bangumi → Google Books → Open Library 合并，并按分类/主题自动识别小说、轻小说、散文、知识与漫画并归入书籍库。

---

## 功能地图

### 工作台路由（按侧边栏四组排列）

| 分组 | 路由 | 说明 |
| --- | --- | --- |
| 日常 | `/` | 今日总览：15 模块矩阵、今日待办、习惯打卡与 Memos 速览 |
| 日常 | `/tasks` | 日历待办：月 / 周 / 日日历（跨天任务、边缘拖拽改期、溢出就地展开、右键快捷切换优先级/安排到今天/日历格新建/删除、宽屏/大屏待办弹窗配自动增高无视口回跳分栏 Markdown 编辑器、双击预览直编与图片上传、自定义多选类型、样式宽高自定义）、列表、看板、四象限、回收站、重复任务与子任务 |
| 日常 | `/memos` | Memos 笔记：自适应输入、正文 `#标签` 高亮、日历与热力筛选、标签树与卡片右键菜单、Markdown 编辑器、拖拽/粘贴图片上传、双向关联与分页流 |
| 日常 | `/memos/docs` | 长文档工作区：Obsidian 风格多级嵌套文件夹树（拖拽归类、安全移出/级联删除）、胶囊标签与标签筛选、格式工具栏、`/` 斜杠块命令、右侧章节大纲、专注模式、5 套模板、自动防抖保存与 Markdown 图片上传 |
| 成长 | `/goals` | 目标 OKR：专注领域增删改、年度 / 季度 / 长期目标（Markdown 图文说明）与关键结果（KR）进度追踪 |
| 成长 | `/projects` | 我的项目：项目状态流转、支持「长期」期限与 Markdown 图文说明、看板/卡片右键菜单、里程碑进度与项目详情待办清单排序/重排 |
| 成长 | `/habits` | 习惯打卡：每日 / 每周 / 每月习惯打卡、达成率胶囊统计与近 12 周热力图 |
| 生活管理 | `/finance` | 财务账户：收支流水、任意时间段统计、自定义账户与分类管理、预算告警、微信 `.xlsx` / `.csv` 与支付宝 `.csv` 导入及分类映射 |
| 生活管理 | `/assets` | 物品账户：自定义资产类型 / 分类 / 当前状态、持有天数与日均使用成本折旧核算 |
| 生活管理 | `/health` | 健康账户：体重 / 体脂 / 心率等身体指标曲线、内置 12 项预设动作与训练日志 |
| 生活管理 | `/focus` | 专注与金币商店：番茄专注计时器、全屏沉浸专注模式（云端自定义壁纸、B 站 / 抖音 / YouTube 视频背景、画质与竖屏适配、组件拖拽缩放与毛玻璃背景、底部播放进度与音量控制）、自定义金币发放规则（每分钟金币 / 起发门槛 / 中途比例）、金币账本、奖励兑换 |
| 生活管理 | `/archive` | 兴趣档案：侧边栏统一单入口，进入后由顶部横向子导航直达总览、四库、时间线、统计与导入中心 |
| 回望与统计 | `/calendar` | 人生日历：宽屏跨全系统每日记录回顾、独立日历外观自定义、同日同作品兴趣条目合并与右侧详情抽屉 |
| 回望与统计 | `/timeline` | 全站时间线：聚合全部工作台板块与兴趣档案活动、模块筛选胶囊与年度足迹热力图 |
| 回望与统计 | `/stats` · `/stats/[year]` | 全站数据统计与年度人生报告：8 维度年度趋势、活跃热力图、一键「隐藏金额」隐私脱敏与打印导出 PDF |
| 回望与统计 | `/reviews` | 周期复盘：周 / 月 / 季 / 年度复盘，支持一键汇总对应周期真实业务数据 |
| 系统 | `/settings` | 系统设置：通用偏好、模块显隐、兴趣档案数据源、已关联账号、API Token、TikHub / B 站 Cookie 配置与一键验证、同步策略、主题、密码安全、分库 / 全量导出 |

> 全站工作台与兴趣档案的所有核心条目（含首页总览、人生日历、目标/项目、习惯、复盘、财务流水、物品台账、金币商店、健康训练、兴趣档案作品卡片与片单）均已接入统一自定义右键菜单。

### 兴趣档案路由（`/archive/*`，含顶部统一横向子导航）

| 路由 | 说明 |
| --- | --- |
| `/archive` | 兴趣档案总览：在玩 / 在看 / 在读、年度节奏与最近活动 |
| `/archive/games` `/archive/movies` `/archive/anime` `/archive/books` | 库视图：搜索、状态 / 年份 / 类型 / 评分 / 国家筛选、7 种排序、网格 / 列表、多选批量操作 |
| `/archive/[section]/[id]` | 详情页：封面头部、编辑 / 刷新元数据、同步、评分、进度、日期、逐集打卡、阅读计时、日志与 Markdown 长评 |
| `/archive/search` | 统一搜索：跨源合并去重、链接 / ISBN 识别、手动创建、书籍扫码 |
| `/archive/timeline` | 兴趣档案活动时间线与年度热力图 |
| `/archive/stats` · `/archive/stats/[year]` | 兴趣档案统计仪表盘与年度报告（支持打印 / 另存 PDF） |
| `/archive/collections` | 自定义片单与合集 |
| `/archive/import` | Steam / Bangumi / 档案 CSV 导入中心与任务进度 |

> 兼容重定向：原有的 `/games`、`/movies`、`/anime`、`/books`、`/collections`、`/search`、`/import` 访问时会自动重定向到对应的 `/archive/*` 路由；`/timeline`、`/stats`、`/stats/[year]` 现已升级为工作台全站页面，兴趣档案专属版本位于 `/archive/timeline` 与 `/archive/stats`。

### 数据导入与导出

- **Steam**：填写 SteamID64 / 主页链接 / 自定义 ID → 解析 → 全量导入 → 每日自动同步时长。批量导入仅写入名称、AppID 与封面，避免 `appdetails` 严格限流；条目页可单独「刷新元数据」，同步会保留手动平台与更高的手动时长。
- **Bangumi**：按用户名导入动画收藏（评分、进度、状态）。
- **兴趣档案 CSV**：支持 Anon Life 格式、Goodreads 导出与通用模板（`title,type,year,status,rating`）。
- **财务账单导入（`.xlsx` / `.csv`）**：在 `/finance` 支持上传微信支付（原生 `.xlsx` 与 `.csv`）和支付宝（`.csv`）原始账单，自动解析交易时间、收支方向、退款标记，支持外部账单分类智能映射、记忆规则与跨格式指纹去重。
- **导出**：在 `/settings` 支持导出全量工作台 / 档案数据或按板块导出（`games` / `movies` / `anime` / `books`）；JSON 不含加密密钥，CSV 为扁平化条目表。

---

## 项目结构

```
src/
├─ app/
│  ├─ (main)/
│  │  ├─ loading.tsx                      # 全局工作台切页骨架屏
│  │  ├─ page.tsx                         # 今日总览
│  │  ├─ tasks/ memos/                    # M1：日程待办、Memos 与长文档 (/memos/docs)
│  │  ├─ goals/ projects/ habits/         # M2：OKR、项目、习惯
│  │  ├─ finance/ assets/ health/ focus/  # M3：财务、物品、健康、专注与商店
│  │  ├─ calendar/ timeline/ stats/ reviews/ # 回望与统计：人生日历、全站时间线、全站统计与年度报告、周期复盘
│  │  ├─ archive/                         # 兴趣档案（layout 顶部子导航 + 总览、四库、搜索、时间线、统计、片单、导入）
│  │  └─ settings/                        # 设置与 API Token 管理
│  ├─ login/                              # 登录
│  └─ api/                                # Route Handlers（含 /api/life-calendar、/api/v1/* 与 /api/wellness/*）
├─ components/
│  ├─ wensity/                            # Wensity UI 基础组件源码
│  ├─ ui/                                 # 项目适配层
│  ├─ media/                              # 封面、评分、状态等档案组件
│  ├─ charts/                             # 通用热力图组件
│  ├─ app-shell.tsx                       # 统一四分组侧栏（居中放大 Logo）与移动顶栏
│  ├─ archive-subnav.tsx                  # /archive/* 页面顶部横向子导航
│  ├─ mobile-nav-sheet.tsx                # 移动端四分组抽屉导航
│  └─ command-palette.tsx                 # ⌘K 全局命令面板
├─ features/                              # assets / calendar / collections / dashboard / entry / finance /
│                                         # focus / goals / habits / health / import / library /
│                                         # memos / reviews / search / settings / stats / tasks
├─ providers/                             # 数据源适配层：Steam / IGDB / TMDB / Bangumi / Google Books / Open Library / AniList
├─ db/                                    # Drizzle schema 与双驱动客户端（PGlite / PostgreSQL）
├─ jobs/                                  # 进程内任务、每小时同步调度器
└─ lib/                                   # 业务服务、RYOW 缓存（perf-cache）、全站时间线与统计聚合、鉴权与校验
docs/                                     # M1–M3 设计文档（workbench-m1~m3-design.md）与界面截图
public/wallpapers/                        # 沉浸专注模式内置预设壁纸与预设视频本地封面
drizzle/                                  # 幂等 SQL 迁移（0000 ~ 0014，含 0013_focus_immersive_videos.sql 与 0014_focus_video_qualities.sql）
scripts/                                  # seed / hash-password / perf-bench / smoke
```

---

## API 概览

浏览器端接口均通过 `src/middleware.ts` 校验会话，成功返回 `{ data, error: null, meta }`，失败返回 `{ data: null, error: { code, message } }`。`GET /api/health` 为公开容器健康检查，健康管理模块业务接口统一位于 `/api/wellness/*`；`/api/v1/*` 与 `GET /api/uploads/:id` 支持使用 Personal API Token（`Authorization: Bearer anon_pat_...`）鉴权。

- **基础、认证与系统**
  - `GET /api/health`、`GET /api/image?url=`
  - `POST /api/auth/login`、`POST /api/auth/logout`
  - `GET /api/dashboard`、`GET /api/workbench/search`
  - `GET /api/life-calendar?month=YYYY-MM`、`GET/PUT /api/life-calendar/prefs`
  - `GET/PATCH /api/settings`、`POST /api/settings/password`、`POST /api/settings/tikhub/test`、`POST /api/settings/bilibili/test`
  - `GET/POST /api/settings/tokens`、`DELETE /api/settings/tokens/:id`
  - `GET /api/export?format=json|csv&section=all|games|movies|anime|books`
- **工作台（M1–M3）**
  - `GET/POST /api/tasks`、`GET/PATCH/DELETE /api/tasks/:id`、`POST/PATCH/DELETE /api/tasks/:id/subtasks(/:subtaskId)`、`GET/PUT /api/tasks/categories`、`GET/PUT /api/tasks/calendar-prefs`
  - `GET/POST /api/memos`、`GET/PATCH/DELETE /api/memos/:id`、`POST/DELETE /api/memos/:id/relations`、`GET /api/memos/stats`
  - `GET/POST /api/documents`、`GET/PATCH/DELETE /api/documents/:id`、`GET/POST /api/documents/folders`、`PATCH/DELETE /api/documents/folders/:id`、`GET/PUT /api/documents/categories`
  - `POST /api/uploads`、`GET/DELETE /api/uploads/:id`（`GET` 同时支持会话与 `read` 权限 PAT）
  - `GET/POST /api/focus-areas(/:id)`、`GET/POST/PATCH/DELETE /api/goals(/:id)`、`POST/PATCH/DELETE /api/goals/:id/key-results(/:krId)`
  - `GET/POST/PATCH/DELETE /api/projects(/:id)`、`GET/POST/PATCH/DELETE /api/habits(/:id)`、`POST /api/habits/:id/check-in`、`GET /api/habits/stats`
  - `GET/POST/PATCH/DELETE /api/periodic-reviews(/:id)`、`POST /api/periodic-reviews/:id/refresh-metrics`
  - `GET/POST/PATCH/DELETE /api/finance/transactions(/:id)`、`GET/PUT /api/finance/budgets`、`GET/PUT /api/finance/config`、`GET /api/finance/summary`、`POST /api/finance/import/csv`
  - `GET/POST/PATCH/DELETE /api/assets(/:id)`、`GET/PUT /api/assets/config`
  - `GET/POST /api/wellness/metrics`、`GET/POST/PATCH/DELETE /api/wellness/exercises(/:id)`、`GET/POST/PATCH/DELETE /api/wellness/workouts(/:id)`
  - `GET/POST /api/focus/sessions`、`GET/PUT /api/focus/config`、`GET/PUT /api/focus/immersive`、`POST /api/focus/wallpapers`、`DELETE /api/focus/wallpapers/:id`、`POST /api/focus/videos/parse`、`DELETE /api/focus/videos/:id`、`POST /api/focus/videos/:id/play`、`GET /api/focus/videos/:id/stream`、`GET /api/coins/ledger`、`GET/POST/PATCH/DELETE /api/shop/rewards(/:id)`、`POST /api/shop/rewards/:id/redeem`
- **外部集成 Open API（`/api/v1/*`，需携带 `Authorization: Bearer anon_pat_...`）**
  - `GET/POST /api/v1/tasks`、`GET/POST /api/v1/memos`、`POST /api/v1/uploads`
- **兴趣档案**
  - `GET/POST /api/entries`、`POST /api/entries/bulk`、`GET/PATCH/DELETE /api/entries/:id`
  - `POST /api/entries/:id/logs`、`PATCH/DELETE /api/logs/:id`、`POST /api/entries/:id/reviews`、`PATCH/DELETE /api/reviews/:id`
  - `GET /api/search?q=&types=&providers=`、`GET /api/lookup?url=`、`GET /api/lookup/isbn/:isbn`
  - `POST /api/items`、`GET/PATCH /api/items/:id`、`POST /api/items/:id/refresh`、`POST /api/items/:id/link`
  - `POST /api/accounts/steam`、`DELETE /api/accounts/:provider`、`POST /api/import/{steam,bangumi,csv}`、`GET /api/sync-runs(/:id)`
  - `GET /api/stats/{overview,timeseries,report}`、`GET/POST/PATCH/DELETE /api/collections(/:id)`

---

## 测试

```bash
pnpm typecheck     # TypeScript 类型检查
pnpm test          # Vitest 单元测试与集成测试（48 个文件，198 项用例）
pnpm build         # 生产构建
pnpm smoke         # 浏览器冒烟（内置 /api/health 预检；需先启动 pnpm dev 或 pnpm start）
```

`pnpm smoke` 会真实登录并逐一检查工作台与兴趣档案全部 29 个核心路由（HTTP 200、无重定向错位且无控制台 `pageerror`），可用 `BASE_URL` / `ADMIN_PASSWORD` / `BROWSER_PATH` 覆盖默认值。

---

## 部署到服务器（Docker + 宝塔面板）

以下按「服务器已安装 Docker / Docker Compose，使用宝塔面板配置域名与 HTTPS，服务器全新开始」编写。

> 服务器数据不会自动从本地迁移。若需迁移现有记录，可先用应用内的 JSON / CSV 导出，再在新服务器导入，或单独做数据库迁移。

### 1. 准备与上传代码

- Linux 服务器（x86_64 / arm64 均可），已安装 Docker 24+ 与 Docker Compose v2（`docker compose version` 可用）。
- 宝塔面板已安装 Nginx，并准备一个已解析到服务器 IP 的域名。
- 任选其一将代码放到 `<你的部署目录>`（例如 `/www/wwwroot/anon-life`；上传时不要带上本地的 `.data/`、`.next/`、`node_modules/`、`.env`，`.dockerignore` 已排除）：
  - 宝塔「文件」上传项目压缩包并解压；
  - 或在服务器终端执行 `git clone https://github.com/bocchi66/anon-life.git <你的部署目录>`（如果自己 Fork 了仓库，替换为 `<你Fork后的仓库地址>`）。

### 2. 创建生产环境变量

`docker-compose.yml` 会在解析配置时校验 `POSTGRES_PASSWORD`、`SESSION_SECRET`、`ADMIN_PASSWORD` 三个必填变量；**请先在与 `docker-compose.yml` 同级的目录生成非空的 `.env` 文件再执行 `docker compose pull` / `up -d`**（文件名必须是 `.env`，不能写成 `.env.local`）：

```bash
cd <你的部署目录>  # 例如 /www/wwwroot/anon-life

# 方式 A：一条命令自动生成随机密钥并写入 .env（把 <替换为你的初始登录密码> 改成你想设置的密码）
# 若使用 Fork 自建或自定义镜像仓库，将 APP_IMAGE 替换为你的镜像地址
cat > .env <<EOF
APP_IMAGE=ghcr.io/bocchi66/anon-life:latest
POSTGRES_PASSWORD=$(openssl rand -hex 24)
SESSION_SECRET=$(openssl rand -hex 32)
ADMIN_PASSWORD=<替换为你的初始登录密码>
TZ=Asia/Shanghai
EOF
chmod 600 .env
```

如果你习惯从模板手动编辑，也可以：

```bash
cp .env.example .env
openssl rand -hex 32     # 填到 SESSION_SECRET=
openssl rand -hex 24     # 填到 POSTGRES_PASSWORD=
nano .env                # 补全上面两项以及 ADMIN_PASSWORD=，也可用宝塔文件编辑器修改
chmod 600 .env
```

- `POSTGRES_PASSWORD` 请使用纯 hex（不要包含 `@ : / #` 等字符），因为它会拼进 `DATABASE_URL`。
- `ADMIN_PASSWORD` 只在数据库里还没有密码哈希时生效；首次登录后到「设置 → 安全」修改密码，之后以数据库中的哈希为准。
- 如果是从旧服务器迁移数据，请沿用旧服务器 `.env` 中的 `SESSION_SECRET`，否则数据库中加密保存的 TMDB / Steam API Key 无法解密。

### 3. 拉取镜像、启动与常用命令

> 为避免低配云服务器在 `pnpm build` 时因内存/CPU 不足卡死，默认 `docker-compose.yml` 直接拉取预构建的 `linux/amd64` 瘦身镜像，不在服务器上编译。

按你的镜像托管偏好任选一种方式：

#### 方式一：直接拉取 GitHub Actions 构建的 GHCR 镜像（推荐）

默认 `ghcr.io/bocchi66/anon-life:latest` 为公开镜像，直接执行 `docker compose pull && docker compose up -d` 即可，无需登录。如果你 Fork 了本仓库并通过自己的 GitHub Actions（[docker-publish.yml](.github/workflows/docker-publish.yml)）自动推送（每次推送 `main` 会构建 `linux/amd64` 镜像并在临时 PostgreSQL 16 容器中跑通冒烟测试）：

```bash
# 1) 若你自己 Fork 后的 GHCR Package 仍为 Private（私有），首次拉取前先登录（使用带 read:packages 权限的 PAT）
echo "<你的GITHUB_PAT>" | docker login ghcr.io -u <你的GitHub用户名> --password-stdin
#    若已在 GitHub Package 设置里改为 Public，则无需登录

# 2) 若使用了你自己 Fork 的仓库，请把 .env 中的 APP_IMAGE 改为：
#    APP_IMAGE=ghcr.io/<你的GitHub用户名>/anon-life:latest

# 3) 拉取并后台启动
docker compose pull && docker compose up -d
docker compose ps
docker compose logs -f app
```

#### 方式二：在本地电脑构建并推送到阿里云 ACR / Docker Hub 等

如果服务器访问 `ghcr.io` 较慢，可以在本地电脑（安装 Docker Desktop 后）直接交叉构建 `linux/amd64` 镜像并推送到阿里云容器镜像服务 ACR 或 Docker Hub：

```bash
# 在本地电脑执行（替换为你自己的镜像仓库域名与命名空间，例如 registry.cn-hangzhou.aliyuncs.com）
docker login <你的镜像仓库域名>
docker buildx build --platform linux/amd64 \
  -t <你的镜像仓库域名>/<你的命名空间>/anon-life:latest \
  --push .
```

然后在服务器 `.env` 中覆盖 `APP_IMAGE`，再拉取启动：

```dotenv
APP_IMAGE=<你的镜像仓库域名>/<你的命名空间>/anon-life:latest
```

```bash
docker compose pull && docker compose up -d
```

#### 方式三：仅高配机器 / 服务器本机编译

如果服务器配置充裕需要本机直接从源码构建，可叠加覆盖文件 `docker-compose.build.yml`：

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

---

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

- `X-Real-IP $remote_addr` 用于登录接口按真实客户端 IP 进行防爆破限流。
- `X-Forwarded-Proto $scheme` 用于 HTTPS 下为登录 Cookie 自动加 `Secure` 标记，缺少它可能导致登录后反复跳回登录页。

5. 浏览器访问 `https://<你的域名>`，用 `.env` 中的 `ADMIN_PASSWORD` 登录，立即到「设置 → 安全」修改密码；再到「设置 → 兴趣档案」填写 TMDB / Steam 等 API Key。

### 5. 数据备份与版本更新

- 数据库数据保存在 Docker 卷 `anon_pgdata` 中；
- 工作台备忘录与文档上传的图片附件保存在 `anon_uploads` 卷中（建议随数据库一同定期备份）；
- 兴趣档案的封面镜像缓存保存在 `anon_images` 卷中，可随时重新拉取生成。

```bash
# 手动备份数据库（建议加入宝塔计划任务每日执行）
cd <你的部署目录>  # 例如 /www/wwwroot/anon-life
docker compose exec -T db pg_dump -U anon -d anonlife > "backup-$(date +%F-%H%M).sql"

# 备份上传附件（通过 running 中的 app 容器打包，不依赖目录名或 Docker 卷前缀）
docker compose exec -T app tar czf - -C /data/uploads . > "uploads-$(date +%F-%H%M).tar.gz"

# 恢复数据库（将 <数据库备份文件名.sql> 替换为实际文件名，例如 backup-2026-01-01-1200.sql）
docker compose exec -T db psql -U anon -d anonlife < "<数据库备份文件名.sql>"

# 恢复上传附件（将 <附件备份文件名.tar.gz> 替换为实际文件名）
docker compose exec -T app tar xzf - -C /data/uploads < "<附件备份文件名.tar.gz>"

# 更新版本（更新前建议先备份数据库）
git pull                       # 若通过 git 部署，同步 compose / .env.example 等配置更新
docker compose pull && docker compose up -d
docker compose ps
```

### 6. 排查与出站代理

| 现象 | 处理 |
| --- | --- |
| `error while interpolating ... required variable ADMIN_PASSWORD / SESSION_SECRET / POSTGRES_PASSWORD is missing a value` | 同目录下缺少 `.env`（不能写成 `.env.local`），或三项必填变量仍是空的；按上方「2. 创建生产环境变量」生成并填好非空值后再执行 `docker compose pull && docker compose up -d` |
| 宝塔访问 502 | `docker compose ps` 看 app 是否 healthy；`docker compose logs app` 看报错；确认代理目标是 `127.0.0.1:3100` |
| 登录成功但立刻跳回登录页 | 反代没有传 `X-Forwarded-Proto https`；补上后重载 Nginx |
| 搜索提示 `fetch failed (getaddrinfo ENOTFOUND ...)` 或 `ETIMEDOUT` | 容器 DNS 解析失败或无法直连外网；检查服务器 DNS 或配置下方出站代理 |
| 搜索提示 `上游返回 401` | TMDB Token 无效或已过期；到「设置 → 兴趣档案」重新填写 |
| 端口被占用 | 修改 compose 中 `127.0.0.1:3100:3100` 的主机端口，并同步修改宝塔反代目标 |
| 数据库连接失败 | `docker compose logs db`；确认 `POSTGRES_PASSWORD` 未改过（改密码不会改已有数据卷的密码） |

如果服务器无法直连 TMDB / Bangumi，可在 `.env` 中配置标准出站代理并重建容器（若代理在宿主机上可使用 `host.docker.internal`，把 `<你的代理端口>` 替换为实际端口，例如 `7890`）：

```dotenv
HTTPS_PROXY=http://host.docker.internal:<你的代理端口>
HTTP_PROXY=http://host.docker.internal:<你的代理端口>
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
- 首次登录后立即修改默认密码；修改密码会通过数据库 `session_version` **立即吊销全部已签发的旧会话**，并在密码安全、设置保存、Token 管理、数据导出、附件删除等高危接口上实时校验当前会话版本。
- 登录接口内置内存级防爆破限流：单 IP 10 分钟内最多 8 次失败尝试，且同一窗口期全局累计失败上限 24 次。建议同时在反代层配置 IP 白名单或 WAF 规则。
- Personal API Token（`anon_pat_*`）仅在创建时返回一次明文，服务端仅存 SHA-256 哈希，支持按作用域（`read` / `write`）与撤销状态独立管理；请勿在不可信环境中长期暴露具有写权限的 Token。
- Cookie 依据请求协议自动加 `Secure`；通过 HTTPS 反代访问时请确保已配置 `X-Real-IP` 与 `X-Forwarded-Proto: https`，并定期备份 `anon_pgdata` 与 `anon_uploads` 卷。

---

## 开源协议

本项目基于 [GNU Affero General Public License v3.0 (AGPL-3.0)](LICENSE) 协议开源。
