# Anon Life 个人工作台 · M1 技术方案与数据库 Schema 设计文档

> 本文档记录 Anon Life 从「单人兴趣档案」升级为统一自托管「个人生活工作台（LifeOS）」的总体规划与第一阶段（M1）技术规格。

---

## 一、目标与核心约束

- **单体演进，零迁移风险**：在当前 `anno-life-v2` 仓库内直接升级（Next.js 15 App Router + Drizzle ORM + PostgreSQL 16 / PGlite + 单管理员鉴权）。现有 12 张兴趣档案业务/系统表结构与生产数据**零改动**，全部新模块采用手工编写的幂等增量 SQL 迁移。
- **三期里程碑推进**：
  - **M1（核心底座 + 高频日常）**：Apple HIG + Wensity UI 组件体系、统一导航壳层与 `Cmd+K`、工作台今日仪表盘、Anon Life 迁入 `/archive/*`、日历待办规划视图、Memos 闪念流 + 轻量长文档、本地附件存储与个人 API Token。
  - **M2（目标成长与复盘闭环）**：专注领域 → 目标 OKR → 项目（关联 M1 待办）、习惯打卡与热力图、周/月/季/年自动数据复盘。
  - **M3（生活管理与游戏化激励）**：财务账户（收支 + 微信/支付宝 CSV 导入）、物品账户（长短期清单 + 日均成本）、健康账户（身体数据 + 动作库与训练日志）、番茄钟计时与金币商店。

---

## 二、整体架构与路由规划

### 2.1 全站路由重组

| 路径 | 归属模块 | 说明 |
| :--- | :--- | :--- |
| `/` | **工作台首页** | 今日仪表盘：问候与今日摘要、今日待办/日程卡片、快捷发 Memo 输入框、最近在看/在玩（来自 Anon Life）、全模块快捷入口矩阵 |
| `/tasks` | **日历待办规划（M1）** | 统一任务规划页，支持 `?view=calendar\|list\|board\|quadrant`（月/周/日历、今日/收件箱清单、状态看板、四象限） |
| `/memos` | **Memos 笔记（M1）** | 经典 `usememos` 卡片流（左侧热力图 + 标签树，右侧发布框与时间流），支持按标签、日期、置顶/归档筛选 |
| `/memos/docs` & `/memos/docs/[id]` | **轻量长文档（M1）** | 结构化长文/底层逻辑/自我认知/里程碑笔记，支持分类文件夹、Markdown 编辑与预览、与 Memo 互相引用 |
| `/archive` | **兴趣档案总览（原 `/`）** | 原 Anon Life 首页，完整保留统计、在玩/在看/在读、年度节奏与最近活动 |
| `/archive/games` `/movies` `/anime` `/books` | **兴趣档案四大库** | 完整保留类型筛选、状态筛选、网格/列表视图等既有功能 |
| `/archive/[section]/[itemId]` | **作品详情页** | 保持所有详情页、逐集打卡、日志与评论逻辑不变 |
| `/archive/timeline` `/stats` `/stats/[year]` `/collections` `/search` `/import` | **兴趣档案辅助页** | 全部收归 `/archive/*` 下 |
| `/settings` | **统一工作台设置** | 分标签管理：常规与外观、安全与**个人 API Token**、兴趣档案数据源与账号关联、数据导出与备份 |
| `/login` | **单点登录** | 沿用现有密码与 Cookie 鉴权，同步切换 Apple HIG + Wensity UI 风格 |

### 2.2 旧路径兼容
在 `next.config.ts` 中配置 `redirects()`（`permanent: false`），将 `/games`、`/movies`、`/anime`、`/books`、`/(games|movies|anime|books)/:itemId`、`/timeline`、`/stats`、`/stats/:year`、`/collections`、`/collections/:id`、`/search`、`/import` 自动重定向到 `/archive/...`，同时更新 `src/lib/media.ts` 中的 `SECTIONS[key].href` 与 `entryDetailHref()`。

---

## 三、设计系统：Wensity UI + Apple HIG（`dickwu/apple-design-skill`）

### 3.1 组件库底座
- 全站（包括现有 Anon Life 页面）统一基于 **`@base-ui/react`** + **`motion`** + **Wensity UI 免费组件原语** 重构，不依赖 Pro 授权，也不再保留 `affectUI` 与 `radix-ui` 依赖。
- 通过 `src/components/ui/*` 保持干净一致的公共组件出口（`Button`、`Badge`、`Select`、`Dialog`、`DropdownMenu`、`Switch`、`Tooltip`、`Input`、`Textarea`、`Label`、`Progress`、`Skeleton`、`Tabs`、`Popover`、`Sheet`）。

### 3.2 语义色彩令牌（Light / Dark 严格对称）

| 语义角色 | Light 模式 | Dark 模式 | 用途 |
| :--- | :--- | :--- | :--- |
| `--bg` | `#F5F5F7` | `#000000` | 应用底层分组画布（System Grouped Background） |
| `--bg-deep` | `#ECECEF` | `#0B0B0D` | 侧边栏、深层分组底色 |
| `--surface` | `#FFFFFF` | `#1C1C1E` | 一级内容卡片与主面板 |
| `--surface-2` | `#F2F2F7` | `#2C2C2E` | 二级嵌套块、输入框填充、悬停底色 |
| `--surface-3` | `#E5E5EA` | `#3A3A3C` | 胶囊控件、选中胶囊、分割高亮 |
| `--fg` | `#1D1D1F` | `#F5F5F7` | 主正文（高对比度） |
| `--fg-soft` | `#424245` | `#D1D1D6` | 次级正文 |
| `--muted` | `#6E6E73` | `#98989D` | 辅助说明、时间戳（保证 >= 4.5:1） |
| `--line` | `rgba(0,0,0,0.08)` | `rgba(255,255,255,0.10)` | Hairline 细分割线 |
| `--accent` | `#007AFF` | `#0A84FF` | Apple System Blue（主交互焦点与选中态） |
| 语义状态色 | Green `#34C759` / Orange `#FF9500` / Red `#FF3B30` / Purple `#AF52DE` / Pink `#FF2D55` | `#30D158` / `#FF9F0A` / `#FF453A` / `#BF5AF2` / `#FF375F` | 优先级、状态胶囊、模块标识色 |

- **通透材质（Vibrancy）**：`.material-bar` 与 `.material-popover` 采用 `backdrop-filter: saturate(180%) blur(20px)` 配合半透明底色。
- **字阶与触控规范**：系统字体栈优先 SF Pro / Inter / PingFang SC；数字、日期、时长统一 `tabular-nums`；禁止 `< 12px` 不可读微字；移动端可点击元素保持 `44×44px` / `min-h-[44px]` 触控热区。

### 3.3 壳层导航与 `Cmd+K` 全局命令面板
- **桌面端左侧栏（`244px`，可折叠）**：顶部 Logo + `⌘K` 快捷检索/命令面板；按「日常（今日总览、日历待办、Memos 笔记） / 成长（M2 预告） / 生活（兴趣档案可展开子菜单 + M3 预告）」分组；底部深浅色切换、设置、退出登录。
- **移动端底部栏（iOS Tab Bar）**：固定 4 个高频入口（`总览`、`待办`、`Memos`、`兴趣`）+ 快捷 `+` 弹出操作单。

---

## 四、M1 核心模块功能设计

### 4.1 工作台今日仪表盘（`/`）
- **顶部问候与摘要**：日期、今日待办数、本周 Memo 数、当前在玩/在看/在读数。
- **左主栏**：今日待办 & 日程（直接勾选、内联速记一条今日待办）+ 最近在玩/在看/在读（来自 Anon Life）。
- **右副栏**：快捷发一条 Memo（`#标签`、粘贴图片、`Ctrl+Enter` 秒发）+ 最近 3 条 Memo 预览。
- **底部模块矩阵**：工作台全模块入口卡片（已上线可直接进入，M2/M3 带规划中状态标识）。

### 4.2 日历待办规划视图（`/tasks`）
基于统一 `tasks` + `task_subtasks` 模型，Apple Segmented Control 切换四种视图：
1. **日历视图（月 / 周 / 日）**：月格点击新建 & 拖拽跨天改期；周/日时间轴 `06:00–24:00` 展示全天区与时段块。
2. **清单视图（今日 / 7天 / 收件箱 / 全部 / 已完成）**：行内改优先级/日期，右侧抽屉编辑 Markdown 备注、子任务、重复规则、关联作品。
3. **四象限视图**：映射 `p1`~`p4` 四个象限，支持跨象限拖拽改优先级。
4. **看板视图**：`todo` / `in_progress` / `done` 分列拖拽。
- **重复规则**：`recurrence_rule` JSON（`{ freq, interval, byWeekday?, until? }`），完成当前实例时保持历史记录为 `done` 并在服务端原子生成下一周期实例。

### 4.3 Memos 闪念流 & 轻量长文档（`/memos`）
顶部标签切换 **`闪念流`** 与 **`长文档`**：
- **闪念流**：左侧近 12 周热力图 + `#父/子` 层级标签树；顶部编辑器支持 Markdown、`#标签` 补全、剪贴板粘贴/上传图片、引用其他 Memo 或关联 Anon Life 作品；卡片支持置顶、归档、编辑、删除与筛选。
- **轻量长文档（`/memos/docs`）**：预设分类（`底层逻辑`、`自我认知`、`里程碑`、`心愿梦想`、`知识笔记`）+ 自定义分类，简洁 Markdown 编辑与实时预览、防抖自动保存与导出 `.md`。

### 4.4 本地附件存储与个人 API Token
- **本地附件存储**：环境变量 `UPLOADS_DIR`（本地 `.data/uploads`，Docker 挂载 `anon_uploads:/data/uploads`）。`POST /api/uploads` 校验 MIME 白名单、文件魔数与 10MB 上限后按 `YYYY/MM/<uuid>.<ext>` 落盘并记入 `attachments`；`GET /api/uploads/[id]` 必须鉴权，按数据库 `id` 读取杜绝路径穿越。
- **个人 API Token（`/api/v1/*`）**：
  - 既有 `/api/*` 路由继续在 Edge Middleware 强制验证管理员 Cookie Session，零绕过风险。
  - 新增 `/api/v1/*` 供 iOS 快捷指令 / Raycast 使用：Edge 仅放行带 `Authorization: Bearer anon_pat_...` 的请求，Node.js Route Handler 统一查库校验 SHA-256 `token_hash`、权限范围 `scopes`、过期与吊销状态并更新 `last_used_at`。

---

## 五、M1 数据库 Schema 设计（`drizzle/0005_workbench_m1.sql`）

所有新表兼容 **PostgreSQL 16** 与 **PGlite**，使用 `uuid` 主键与 `timestamptz`，为 M2 预留可空 `project_id` / `goal_id`。

```mermaid
erDiagram
    tasks ||--o{ task_subtasks : "has"
    tasks {
        uuid id PK
        text title
        text status
        text priority
        date due_date
        timestamptz start_at
        timestamptz end_at
        jsonb recurrence_rule
        uuid project_id "nullable (M2)"
        uuid goal_id "nullable (M2)"
    }
    task_subtasks {
        uuid id PK
        uuid task_id FK
        text title
        boolean completed
        int sort_order
    }
    memos ||--o{ memo_relations : "source"
    memos ||--o{ memo_relations : "target"
    memos {
        uuid id PK
        text content
        text[] tags
        boolean pinned
        boolean archived
        uuid[] attachment_ids
        timestamptz created_at
    }
    memo_relations {
        uuid id PK
        uuid memo_id FK
        uuid related_memo_id FK
        text relation_type
    }
    documents {
        uuid id PK
        text title
        text category
        text content
        text[] tags
        boolean pinned
        boolean archived
    }
    attachments {
        uuid id PK
        text filename
        text mime_type
        int size_bytes
        text storage_path
        text entity_type
        uuid entity_id
    }
    api_tokens {
        uuid id PK
        text name
        text token_prefix
        text token_hash UK
        text[] scopes
        timestamptz last_used_at
        timestamptz revoked_at
    }
```

### 新增枚举与 7 张表
1. **枚举**：
   - `task_status`: `'todo' | 'in_progress' | 'done' | 'cancelled'`
   - `task_priority`: `'p1' | 'p2' | 'p3' | 'p4'`
2. **`tasks`**：`id`, `title`, `description`, `status`, `priority`, `tags`, `is_all_day`, `due_date`, `start_at`, `end_at`, `completed_at`, `recurrence_rule`, `recurrence_parent_id`, `sort_order`, `project_id`, `goal_id`, `linked_item_id` (FK → `items.id` ON DELETE SET NULL), `created_at`, `updated_at`
   - 索引：`tasks_due_status_idx (due_date, status)`、`tasks_status_order_idx (status, sort_order)`、`tasks_completed_idx (completed_at)`、`tasks_project_idx (project_id)`
3. **`task_subtasks`**：`id`, `task_id` (FK → `tasks.id` ON DELETE CASCADE), `title`, `completed`, `sort_order`, `created_at`
   - 索引：`task_subtasks_task_idx (task_id, sort_order)`
4. **`memos`**：`id`, `content`, `tags`, `pinned`, `archived`, `attachment_ids`, `linked_item_id` (FK → `items.id` ON DELETE SET NULL), `source`, `created_at`, `updated_at`
   - 索引：`memos_archived_pinned_created_idx (archived, pinned, created_at)`、`memos_created_idx (created_at)`
5. **`memo_relations`**：`id`, `memo_id` (FK → `memos.id` ON DELETE CASCADE), `related_memo_id` (FK → `memos.id` ON DELETE CASCADE), `relation_type`, `created_at`
   - 索引：`memo_relations_unique_idx UNIQUE (memo_id, related_memo_id, relation_type)`、`memo_relations_related_idx (related_memo_id)`
6. **`documents`**：`id`, `title`, `category`, `content`, `tags`, `pinned`, `archived`, `created_at`, `updated_at`
   - 索引：`documents_category_updated_idx (archived, category, updated_at)`
7. **`attachments`**：`id`, `filename`, `mime_type`, `size_bytes`, `storage_path` UNIQUE, `entity_type`, `entity_id`, `created_at`
   - 索引：`attachments_entity_idx (entity_type, entity_id)`
8. **`api_tokens`**：`id`, `name`, `token_prefix`, `token_hash` UNIQUE, `scopes`, `last_used_at`, `expires_at`, `revoked_at`, `created_at`

---

## 六、M1 API 接口清单

| 分组 | 端点 | 用途 |
| :--- | :--- | :--- |
| **首页聚合** | `GET /api/dashboard` | 今日待办、最近 Memo、最近在玩/在看/在读、快捷统计 |
| **全局搜索** | `GET /api/workbench/search?q=...` | 为 `Cmd+K` 聚合检索任务、Memo、长文档与 Anon Life 作品 |
| **日历待办** | `GET/POST /api/tasks`、`GET/PATCH/DELETE /api/tasks/[id]`、`POST/PATCH/DELETE /api/tasks/[id]/subtasks` | 按日期范围/状态/优先级筛选，完成重复任务时自动生成下期 |
| **Memos** | `GET/POST /api/memos`、`GET/PATCH/DELETE /api/memos/[id]`、`GET /api/memos/stats`、`POST/DELETE /api/memos/[id]/relations` | 闪念流分页/过滤、标签树与热力图统计、双向引用 |
| **长文档** | `GET/POST /api/documents`、`GET/PATCH/DELETE /api/documents/[id]` | 分类筛选、自动保存与归档 |
| **附件** | `POST /api/uploads`、`GET/DELETE /api/uploads/[id]` | 校验上传、鉴权读取与清理 |
| **Token 管理** | `GET/POST /api/settings/tokens`、`DELETE /api/settings/tokens/[id]` | 创建（仅返回一次明文）、列表展示与吊销 |
| **对外快捷 API** | `POST/GET /api/v1/memos`、`POST/GET /api/v1/tasks`、`POST/api/v1/uploads` | `Authorization: Bearer anon_pat_...`（供 iOS 快捷指令 / Raycast 一键调用） |

---

## 七、M1 分步实施计划

1. **M1-A（底座与设计系统）**：安装 `@base-ui/react`、`motion` 与 Wensity UI 免费组件原语；重构 `src/components/ui/*` 并移除 `affectui` / `radix-ui`；应用 Apple HIG 令牌到 `globals.css`；编写 `drizzle/0005_workbench_m1.sql` + 更新 `src/db/schema.ts` + 单测验证；配置 `docker-compose.yml` 与 `.env.example` 的 `UPLOADS_DIR`。
2. **M1-B（路由迁移、统一壳层与 Anon Life 换装）**：构建可折叠分组侧边栏 + 移动端 Tab Bar + `⌘K` 全局命令面板；将 Anon Life 迁入 `/archive/*` 并配置旧路径重定向；全站适配新设计系统与组件并通过全套测试。
3. **M1-C（日历待办规划视图 `/tasks`）**：任务/子任务/重复规则 API + 月/周/日历、清单、四象限、看板四视图及拖拽交互。
4. **M1-D（Memos 闪念流 + 轻量长文档 + 本地附件）**：`/api/uploads`、`/api/memos`（含 `#标签` 解析与热力图）、`/api/documents` 及完整前端页面。
5. **M1-E（工作台今日首页 `/` + 个人 API Token `/api/v1/*` + 整体验收）**：今日仪表盘、设置页 Token 管理、全量校验与浅色/深色/移动端浏览验收。
