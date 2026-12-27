# Anon Life 个人工作台 · M2 技术方案与数据库 Schema 设计文档

> 本文档延续 [M1 技术方案](file:///e:/Project/Antigravity/Web/anno-life-v2/docs/workbench-m1-design.md)，定义个人生活工作台 **第二阶段（M2：目标成长与复盘闭环）** 的业务模型、路由规划、数据库 Schema、API 清单与分步实施计划。

---

## 一、目标与核心约束

- **零破坏演进**：继续在当前单体仓库（Next.js 15 App Router + Drizzle ORM + PostgreSQL 16 / PGlite）内增量推进。现有 Anon Life 与 M1 全部表结构与数据**零改动**，通过手工幂等 SQL 迁移 `drizzle/0007_workbench_m2.sql` 扩展 M2 能力。
- **M2 核心闭环**：构建 **「专注领域 → 目标 OKR / 关键结果 → 行动项目（联动 M1 待办）→ 习惯打卡 → 周期复盘力」** 成长闭环，将日常零散的任务与闪念沉淀为可衡量的长期推进与自动数据复盘。
- **设计系统与交互一致性**：全量使用 Wensity UI（`@base-ui/react` + `motion`）+ Apple HIG 语义令牌，遵循高对比度浅/深色对称规范、数字 `tabular-nums` 与移动端触控热区标准。

---

## 二、M2 路由与导航规划

### 2.1 新增与升级路由

| 路径 | 模块 | 说明 |
| :--- | :--- | :--- |
| `/goals` | **目标力（OKR & 专注领域）** | 专注领域标签管理（如工作/健康/学习/财务/创造）、年度/季度 Objective 卡片、Key Results 进度条更新与自动聚合、关联项目一览 |
| `/projects` & `/projects/[id]` | **我的项目（行动力）** | 项目总览（状态看板 / 网格视图）与项目详情页；直接嵌入与该项目绑定的 M1 `tasks` 列表，支持项目内创建/完成任务并自动计算完成度 |
| `/habits` | **习惯打卡（习惯账户）** | 每日待打卡习惯清单、打卡备注/数值记录、连续天数（Current / Longest Streak）、近 12 周打卡热力图与月度完成率统计 |
| `/reviews` & `/reviews/[id]` | **复盘力** | 支持 **周 / 月 / 季 / 年** 四个维度；一键生成周期复盘时自动聚合该时段内的任务完成数、习惯打卡次数、Memos、兴趣档案完结数与 OKR 推进快照 |
| `/` | **工作台首页升级** | 在首页新增「今日习惯一键打卡」卡片，激活底部模块矩阵中的 M2 模块入口（`目标力 & 项目`、`习惯打卡`、`复盘力`） |
| `/tasks` | **待办关联升级** | 在创建与编辑待办时支持归属到具体「项目」与「目标」；任务完成时同步反映到项目与周期复盘指标 |

### 2.2 导航与 `⌘K` 全局检索集成
- **桌面左侧栏（`AppShell`）**：在「日常」与「生活 · 兴趣档案」之间正式上线 **「成长」** 分组（`目标 OKR`、 `我的项目`、`习惯打卡`、`周期复盘`）。
- **移动端底部栏与抽屉**：保留 4 个主 Tab +「更多」抽屉，在抽屉中补充「成长」分组全量入口。
- **`⌘K` 命令面板 & `/api/workbench/search`**：扩展检索目标（`goals`、`projects`、`habits`、`periodic_reviews`）与快速导航条目。

---

## 三、M2 数据库 Schema 设计（`drizzle/0007_workbench_m2.sql`）

M2 新增 3 个 PostgreSQL 枚举与 7 张表，并为 M1 `tasks.project_id`、`tasks.goal_id` 补充可空外键（`ON DELETE SET NULL`）。

```mermaid
erDiagram
    focus_areas ||--o{ goals : "categorizes"
    focus_areas ||--o{ projects : "categorizes"
    focus_areas ||--o{ habits : "categorizes"
    goals ||--o{ key_results : "measures"
    goals ||--o{ projects : "drives"
    goals ||--o{ tasks : "links (M1)"
    projects ||--o{ tasks : "contains (M1)"
    habits ||--o{ habit_logs : "records"

    focus_areas {
        uuid id PK
        text name
        text color
        text icon
        int sort_order
        boolean archived
    }
    goals {
        uuid id PK
        uuid area_id FK
        text title
        text status
        text timeframe
        date start_date
        date target_date
        int progress
    }
    key_results {
        uuid id PK
        uuid goal_id FK
        text title
        numeric current_value
        numeric target_value
        text unit
        int sort_order
    }
    projects {
        uuid id PK
        uuid area_id FK
        uuid goal_id FK
        text title
        text status
        text color
        date start_date
        date due_date
    }
    habits {
        uuid id PK
        uuid area_id FK
        text title
        text frequency_type
        int target_per_period
        text unit
        text color
        boolean archived
    }
    habit_logs {
        uuid id PK
        uuid habit_id FK
        date log_date
        int count
        text note
    }
    periodic_reviews {
        uuid id PK
        text period_type
        text period_key
        date start_date
        date end_date
        text title
        text summary_md
        jsonb metrics_snapshot
    }
```

### 3.1 新增枚举
- `goal_status`: `'active' | 'completed' | 'paused' | 'archived'`
- `project_status`: `'planned' | 'active' | 'on_hold' | 'completed' | 'archived'`
- `review_period_type`: `'weekly' | 'monthly' | 'quarterly' | 'yearly'`

### 3.2 新增 7 张表与 M1 外键补充
1. **`focus_areas`**：`id`, `name`, `description`, `color`, `icon`, `sort_order`, `archived`, `created_at`, `updated_at`
   - 索引：`focus_areas_archived_order_idx (archived, sort_order)`
2. **`goals`**：`id`, `area_id` (FK → `focus_areas.id` ON DELETE SET NULL), `title`, `description`, `status`, `timeframe`, `start_date`, `target_date`, `progress` (`0–100`), `completed_at`, `created_at`, `updated_at`
   - 索引：`goals_status_area_idx (status, area_id)`、`goals_target_date_idx (target_date)`
3. **`key_results`**：`id`, `goal_id` (FK → `goals.id` ON DELETE CASCADE), `title`, `start_value`, `current_value`, `target_value`, `unit`, `weight`, `sort_order`, `created_at`, `updated_at`
   - 索引：`key_results_goal_idx (goal_id, sort_order)`
4. **`projects`**：`id`, `area_id` (FK → `focus_areas.id` ON DELETE SET NULL), `goal_id` (FK → `goals.id` ON DELETE SET NULL), `title`, `description`, `status`, `color`, `start_date`, `due_date`, `completed_at`, `sort_order`, `created_at`, `updated_at`
   - 索引：`projects_status_order_idx (status, sort_order)`、`projects_goal_idx (goal_id)`、`projects_area_idx (area_id)`
5. **`habits`**：`id`, `area_id` (FK → `focus_areas.id` ON DELETE SET NULL), `title`, `description`, `frequency_type` (`'daily' | 'weekly'`), `target_per_period`, `target_days` (`int[]`), `unit`, `color`, `icon`, `sort_order`, `archived`, `created_at`, `updated_at`
   - 索引：`habits_archived_order_idx (archived, sort_order)`
6. **`habit_logs`**：`id`, `habit_id` (FK → `habits.id` ON DELETE CASCADE), `log_date` (`date`), `count`, `note`, `created_at`
   - 索引：`habit_logs_habit_date_idx UNIQUE (habit_id, log_date)`、`habit_logs_date_idx (log_date)`
7. **`periodic_reviews`**：`id`, `period_type`, `period_key` (如 `2026-W52`、`2026-12`、`2026-Q4`、`2026`), `start_date`, `end_date`, `title`, `highlights`, `challenges`, `next_focus`, `summary_md`, `metrics_snapshot` (`jsonb`), `rating`, `created_at`, `updated_at`
   - 索引：`periodic_reviews_period_key_idx UNIQUE (period_type, period_key)`、`periodic_reviews_dates_idx (period_type, start_date)`
8. **M1 `tasks` 关联补全**：为 `tasks.project_id` → `projects.id`、`tasks.goal_id` → `goals.id` 增加 `ON DELETE SET NULL` 外键，并补充 `tasks_goal_idx (goal_id)` 索引。

---

## 四、M2 API 接口清单

| 分组 | 端点 | 用途 |
| :--- | :--- | :--- |
| **专注领域** | `GET/POST /api/focus-areas`、`PATCH/DELETE /api/focus-areas/[id]` | 管理个人专注领域分类 |
| **目标 OKR** | `GET/POST /api/goals`、`GET/PATCH/DELETE /api/goals/[id]` | 目标 CRUD、筛选与手动/自动进度同步 |
| **关键结果 KR** | `POST /api/goals/[id]/key-results`、`PATCH/DELETE /api/goals/[id]/key-results/[krId]` | 更新 KR 数值后自动重算所属 Goal 的综合进度 |
| **我的项目** | `GET/POST /api/projects`、`GET/PATCH/DELETE /api/projects/[id]` | 项目看板 CRUD，聚合返回关联任务完成率 |
| **习惯打卡** | `GET/POST /api/habits`、`PATCH/DELETE /api/habits/[id]`、`POST/DELETE /api/habits/[id]/check-in`、`GET /api/habits/stats` | 习惯定义、今日/指定日期打卡（幂等 Upsert）、连续天数与热力图统计 |
| **周期复盘** | `GET/POST /api/reviews`、`GET/PATCH/DELETE /api/reviews/[id]`、`POST /api/reviews/[id]/refresh-metrics` | 根据 `periodType` + `periodKey` 自动计算起止日期并从 tasks/habits/memos/archive/goals 聚合指标快照 |

---

## 五、M2 分步实施计划

1. **M2-A（数据底座 · 本次执行）**：保存设计文档 `docs/workbench-m2-design.md`；编写 `drizzle/0007_workbench_m2.sql`；更新 `src/db/schema.ts` 与 `src/lib/validation.ts`；通过 PGlite 测试验证全部表结构、级联与幂等性。
2. **M2-B（目标力 & 我的项目）**：实现 Focus Areas / Goals / Key Results / Projects 服务端查询与 REST API；构建 `/goals`、`/projects` 与 `/projects/[id]` 页面；在 `/tasks` 中支持任务绑定项目与目标。
3. **M2-C（习惯打卡与首页联动）**：实现 Habits 打卡逻辑、Streak 连续天数与热力图计算；构建 `/habits` 页面，并在 `/` 工作台首页上线「今日习惯一键打卡」。
4. **M2-D（周期复盘力 & 全站联通）**：实现周/月/季/年自动聚合引擎与 `/reviews`、`[id]` 编辑页；上线桌面侧边栏「成长」分组、更新 `⌘K` 全局搜索与首页模块矩阵；完成 M2 全量测试与构建验收。
