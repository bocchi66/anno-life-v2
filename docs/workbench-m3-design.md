# Anon Life 个人工作台 · M3 技术方案与数据库 Schema 设计文档

> 本文档延续 [M1 技术方案](file:///e:/Project/Antigravity/Web/anno-life-v2/docs/workbench-m1-design.md) 与 [M2 技术方案](file:///e:/Project/Antigravity/Web/anno-life-v2/docs/workbench-m2-design.md)，定义个人生活工作台 **第三阶段（M3：生活管理与游戏化激励）** 的业务模型、路由规划、数据库 Schema、API 清单与分步实施计划。

---

## 一、目标与核心约束

- **零破坏演进**：在当前单体仓库内直接扩展，现有 Anon Life、M1 与 M2 全部表结构与生产数据**零改动**，全部 M3 表结构通过手工幂等增量 SQL 迁移 `drizzle/0008_workbench_m3.sql` 创建。
- **数据精确性**：所有财务与物品持有成本金额统一采用整数「分（`*_cents`）」存储，杜绝二进制浮点精度误差。
- **设计系统与交互一致性**：全量沿用 Wensity UI（`@base-ui/react` + `motion`）+ Apple HIG 语义令牌，移动端保持 44px 触控热区，数字与金额统一 `tabular-nums`。

---

## 二、M3 核心模块与路由规划

| 路径 | 模块 | 核心功能 |
| :--- | :--- | :--- |
| `/finance` | **财务账户** | 收支与转账流水账单、按月/年收支概览与分类占比、月度分类预算进度条、**微信支付 / 支付宝账单 CSV 智能解析导入**（基于 `import_hash` 自动去重） |
| `/assets` | **物品账户** | 长期耐用品（设备/家具/工具）与短期消耗品/订阅清单；支持在役/闲置/退役/已出状态、转手回血净成本与 **日均持有成本** 自动计算 |
| `/health` | **健康账户** | 每日身体数据记录（体重、体脂率、睡眠时长、静息心率、步数与趋势）、个人运动动作库、训练/运动日志记录 |
| `/focus` | **专注计时与金币商店** | 番茄钟 / 正计时工作台（可绑定 M1 `tasks` 或 M2 `projects`）、专注完成自动奖励金币、金币账本流水、自定义奖励商店与一键兑换 |
| 导航与全站接入 | **壳层 & `⌘K` & 首页** | 桌面侧边栏与移动端抽屉新增「生活管理」入口（财务、物品、健康、专注金币），`⌘K` 全局检索与首页模块矩阵全面激活 |

---

## 三、M3 数据库 Schema 设计（`drizzle/0008_workbench_m3.sql`）

M3 新增 4 个 PostgreSQL 枚举与 9 张表：

```mermaid
erDiagram
    finance_transactions {
        uuid id PK
        text tx_type
        int amount_cents
        text category
        text account_name
        date occurred_on
        text source
        text import_hash UK
    }
    finance_budgets {
        uuid id PK
        text period_key
        text category
        int limit_cents
    }
    assets {
        uuid id PK
        text name
        text kind
        text status
        int purchase_price_cents
        int resale_price_cents
        date purchase_date
        date retired_date
    }
    body_metrics {
        uuid id PK
        date recorded_on UK
        numeric weight_kg
        numeric body_fat_pct
        numeric sleep_hours
        int steps
    }
    exercise_library ||--o{ workout_logs : "referenced in jsonb"
    exercise_library {
        uuid id PK
        text name UK
        text category
        text muscle_group
    }
    workout_logs {
        uuid id PK
        date workout_date
        text title
        int duration_min
        jsonb exercises
    }
    tasks ||--o{ focus_sessions : "optional M1 link"
    projects ||--o{ focus_sessions : "optional M2 link"
    focus_sessions {
        uuid id PK
        uuid task_id FK
        uuid project_id FK
        int planned_min
        int duration_min
        text status
        int coins_earned
    }
    shop_rewards {
        uuid id PK
        text title
        int cost_coins
        int redeemed_count
        boolean archived
    }
    coin_ledger {
        uuid id PK
        int delta
        text reason
        text source_type
        uuid source_id
    }
```

### 3.1 新增枚举
- `finance_tx_type`: `'expense' | 'income' | 'transfer'`
- `asset_kind`: `'long_term' | 'short_term'`
- `asset_status`: `'in_use' | 'idle' | 'retired' | 'sold'`
- `focus_session_status`: `'completed' | 'aborted'`

### 3.2 新增 9 张表
1. **`finance_transactions`**：`id`, `tx_type`, `amount_cents`, `currency` (`'CNY'`), `category`, `account_name`, `counterparty`, `note`, `occurred_on` (`date`), `occurred_at` (`timestamptz`), `source` (`'manual' | 'wechat_csv' | 'alipay_csv'`), `import_hash` (UNIQUE nullable), `created_at`, `updated_at`
   - 索引：`finance_tx_date_type_idx (occurred_on, tx_type)`、`finance_tx_category_idx (category)`、`finance_tx_import_hash_idx UNIQUE (import_hash)`
2. **`finance_budgets`**：`id`, `period_key` (`YYYY-MM`), `category`, `limit_cents`, `created_at`, `updated_at`
   - 索引：`finance_budgets_period_cat_idx UNIQUE (period_key, category)`
3. **`assets`**：`id`, `name`, `kind`, `status`, `category`, `brand`, `purchase_price_cents`, `resale_price_cents`, `purchase_date` (`date`), `retired_date` (`date`), `warranty_until` (`date`), `note`, `created_at`, `updated_at`
   - 索引：`assets_status_kind_idx (status, kind)`、`assets_purchase_date_idx (purchase_date)`
4. **`body_metrics`**：`id`, `recorded_on` (`date` UNIQUE), `weight_kg` (`numeric(5,2)`), `body_fat_pct` (`numeric(4,1)`), `sleep_hours` (`numeric(4,1)`), `resting_hr` (`int`), `steps` (`int`), `water_ml` (`int`), `note`, `created_at`, `updated_at`
5. **`exercise_library`**：`id`, `name` (UNIQUE), `category`, `muscle_group`, `default_unit`, `note`, `created_at`
6. **`workout_logs`**：`id`, `workout_date` (`date`), `title`, `duration_min`, `calories`, `exercises` (`jsonb` `WorkoutExerciseEntry[]`), `note`, `created_at`, `updated_at`
   - 索引：`workout_logs_date_idx (workout_date)`
7. **`focus_sessions`**：`id`, `title`, `task_id` (FK → `tasks.id` ON DELETE SET NULL), `project_id` (FK → `projects.id` ON DELETE SET NULL), `planned_min`, `duration_min`, `status`, `coins_earned`, `started_at`, `ended_at`, `note`, `created_at`
   - 索引：`focus_sessions_started_idx (started_at)`
8. **`shop_rewards`**：`id`, `title`, `description`, `cost_coins`, `stock`, `redeemed_count`, `archived`, `created_at`, `updated_at`
   - 索引：`shop_rewards_archived_idx (archived)`
9. **`coin_ledger`**：`id`, `delta`, `reason`, `source_type` (`'focus' | 'habit' | 'task' | 'shop_redeem' | 'manual'`), `source_id`, `created_at`
   - 索引：`coin_ledger_created_idx (created_at)`

---

## 四、M3 API 接口清单

| 分组 | 端点 | 用途 |
| :--- | :--- | :--- |
| **财务账单** | `GET/POST /api/finance/transactions`、`PATCH/DELETE /api/finance/transactions/[id]`、`POST /api/finance/import/csv`、`GET/PUT /api/finance/budgets`、`GET /api/finance/summary` | 流水账单 CRUD、微信/支付宝 CSV 解析导入与去重、月度/年度收支聚合与预算管理 |
| **物品账户** | `GET/POST /api/assets`、`PATCH/DELETE /api/assets/[id]` | 物品管理与日均持有成本 / 总资产核算 |
| **健康账户** | `GET/POST /api/wellness/metrics`、`GET/POST /api/wellness/exercises`、`DELETE /api/wellness/exercises/[id]`、`GET/POST /api/wellness/workouts`、`PATCH/DELETE /api/wellness/workouts/[id]` | 每日身体指标 Upsert 与趋势、动作库、运动训练日志（因 `/api/health` 为容器公开健康检查端点，业务 API 挂载于受鉴权的 `/api/wellness/*`） |
| **专注与金币** | `GET/POST /api/focus/sessions`、`GET/POST /api/shop/rewards`、`PATCH/DELETE /api/shop/rewards/[id]`、`POST /api/shop/rewards/[id]/redeem`、`GET/POST /api/coins/ledger` | 番茄钟计时落库与发币、奖励商品管理、事务式金币扣减兑换 |

---

## 五、M3 分步实施计划

1. **M3-A（数据底座 · 本次执行）**：设计文档 `docs/workbench-m3-design.md`；增量迁移 `drizzle/0008_workbench_m3.sql`；更新 `src/db/schema.ts` 与 `src/lib/validation.ts`；编写 `src/db/workbench-m3.test.ts` 完成 PGlite 验证。
2. **M3-B（财务账户 `/finance`）**：实现收支统计、预算对比、微信/支付宝 CSV 智能识别（含编码/表头容错与哈希去重）及 `/finance` 前端页面。
3. **M3-C（物品 `/assets` & 健康 `/health`）**：实现日均成本核算模型与 `/assets` 页面；实现身体指标趋势、动作仓库与训练日志 `/health` 页面。
4. **M3-D（专注番茄钟 & 金币商店 `/focus` + 全站联通验收）**：实现专注计时、奖励兑换原子扣币与 `/focus` 页面；更新 `AppShell` 侧边栏、`⌘K` 全局检索与首页模块矩阵，完成 M3 全量验收。
