# 部署到服务器（Docker + 宝塔面板）

本文按「服务器已安装 Docker / Docker Compose，使用宝塔面板配置域名与 HTTPS，服务器全新开始」编写。

> 当前服务器数据不会自动从本地迁移。若之后需要迁移现有记录，可先用应用内的 JSON / CSV 导出，再在新服务器导入，或单独做数据库迁移。

## 0. 准备

- Linux 服务器（x86_64 / arm64 均可），已安装 Docker 24+ 与 Docker Compose v2（`docker compose version` 可用）。
- 宝塔面板已安装 Nginx。
- 一个已解析到服务器 IP 的域名（HTTPS 在宝塔中申请）。
- 项目目录示例：`/www/wwwroot/anno-life-v2`。

检查：

```bash
docker --version
docker compose version
```

## 1. 上传代码

任选其一：

- 宝塔「文件」上传项目压缩包，解压到 `/www/wwwroot/anno-life-v2`；
- 或在服务器终端 `git clone <你的仓库地址> /www/wwwroot/anno-life-v2`。

上传/克隆时不要带上本地的 `.data/`、`.next/`、`node_modules/`、`.env`；这些已经在 `.dockerignore` 中排除。

进入目录：

```bash
cd /www/wwwroot/anno-life-v2
```

## 2. 创建生产环境变量

```bash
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

说明：

- `POSTGRES_PASSWORD` 请使用 hex（不要包含 `@ : / #` 等字符），因为它会拼进 `DATABASE_URL`。
- `ADMIN_PASSWORD` 只在数据库里还没有密码哈希时生效；首次登录后到「设置 → 安全」修改密码，之后以数据库中的哈希为准。
- 不要提交 `.env`，也不要把 Postgres 端口暴露到公网。

## 3. 构建并启动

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

Compose 只把应用绑定到 `127.0.0.1:3100`，不直接对公网开放；对外访问由宝塔 Nginx 反向代理。封面图由服务器经 `/api/image` 拉取并缓存到 `anon_images` 卷，设备本身不需要能访问 Bangumi / TMDB 的图片 CDN。

常用命令：

```bash
docker compose restart app        # 重启应用
docker compose logs -f app        # 看应用日志
docker compose logs -f db         # 看数据库日志
docker compose down               # 停止（保留数据卷）
docker compose down -v            # 停止并删除数据库卷（会清空数据！）
```

## 4. 宝塔：域名、SSL、反向代理

1. 宝塔「网站」→「添加站点」：填写域名，PHP 版本选「纯静态」即可。
2. 「SSL」→「Let's Encrypt」申请证书，开启「强制 HTTPS」。
3. 该站点「反向代理」→「添加反向代理」：
   - 目标 URL：`http://127.0.0.1:3100`
   - 发送域名：`$host`
4. 确认反向代理配置包含以下请求头（宝塔默认通常已有）：

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_http_version 1.1;
```

`X-Forwarded-Proto https` 很重要：应用据此判断是否给登录 Cookie 加 `Secure`，否则在 HTTPS 下可能反复跳回登录页。

5. 浏览器访问 `https://你的域名`，用 `.env` 中的 `ADMIN_PASSWORD` 登录。
6. 登录后立即到「设置 → 安全」修改密码；再到「设置 → 数据源」填写 TMDB / Steam 等 API Key（也可以在 `.env` 中配置后重启）。

## 5. 数据与备份

数据库数据在 Docker 卷 `anon_pgdata` 中，重建容器不会丢失；`docker compose down -v` 才会删除。封面缓存图片在 `anon_images` 卷中，可随时重新生成，不必备份。

手动备份：

```bash
cd /www/wwwroot/anno-life-v2
docker compose exec -T db pg_dump -U anon -d anonlife > "backup-$(date +%F-%H%M).sql"
```

恢复：

```bash
cat backup-2026-01-01-1200.sql | docker compose exec -T db psql -U anon -d anonlife
```

建议在宝塔「计划任务」中每天执行一次 `pg_dump`，并把备份文件同步到另一块磁盘/对象存储。

## 6. 更新版本

```bash
cd /www/wwwroot/anno-life-v2
git pull                       # 如果使用 Git 部署
docker compose up -d --build
docker compose ps
```

构建会重新执行 `pnpm build`；启动时自动跑新迁移。更新前建议先做一次数据库备份。

## 7. 排查

| 现象 | 处理 |
| --- | --- |
| `docker compose` 提示 `POSTGRES_PASSWORD is required` | `.env` 未创建或变量为空；补全后重新执行 |
| 宝塔访问 502 | `docker compose ps` 看 app 是否 healthy；`docker compose logs app` 看报错；确认代理目标是 `127.0.0.1:3100` |
| 登录成功但立刻跳回登录页 | 反代没有传 `X-Forwarded-Proto https`；补上后重载 Nginx |
| 搜索提示 `fetch failed (getaddrinfo ENOTFOUND ...)` | 容器 DNS 解析失败；检查服务器 DNS / Docker DNS，或配置代理（见下） |
| 搜索提示 `fetch failed (ETIMEDOUT / ECONNREFUSED)` | 服务器无法直连外网；给容器配置代理（见下） |
| 搜索提示 `上游返回 401` | TMDB Token 无效或已过期；到「设置 → 数据源」重新填写 |
| 端口被占用 | 修改 compose 中 `127.0.0.1:3100:3100` 的主机端口，并同步修改宝塔反代目标 |
| 数据库连接失败 | `docker compose logs db`；确认 `POSTGRES_PASSWORD` 未改过（改密码不会改已有数据卷的密码） |
| 首次启动很慢 | 首次要拉取 Node/Postgres 镜像并安装依赖，属正常；看 `docker compose logs -f app` |

### 服务器无法直连 TMDB / Bangumi

如果搜索报错形如 `请求 api.themoviedb.org 失败：fetch failed (getaddrinfo ENOTFOUND ...)` 或 `ETIMEDOUT`，说明容器没有可用的外网 DNS/线路。应用支持标准 `HTTPS_PROXY`：

1. 在服务器上准备一个 HTTP 代理（例如宿主机上的 Clash / mihomo，端口 7890）。
2. 在 `.env` 中增加：

```dotenv
HTTPS_PROXY=http://host.docker.internal:7890
HTTP_PROXY=http://host.docker.internal:7890
NO_PROXY=db,localhost,127.0.0.1
```

如果代理在另一台机器，把 `host.docker.internal` 换成代理机 IP。

3. 重建应用容器让环境变量生效：

```bash
docker compose up -d app
```

4. 在容器内验证：

```bash
docker compose exec app node -e "fetch('https://api.themoviedb.org/3').then(r=>console.log('tmdb',r.status)).catch(e=>console.error('tmdb',e.cause||e))"
docker compose exec app node -e "fetch('https://api.bgm.tv/v0/subjects/400602').then(r=>console.log('bangumi',r.status)).catch(e=>console.error('bangumi',e.cause||e))"
```

代理生效后，回到搜索页重试即可；之前显示「尚未配置 Token」的问题也已修正（网络失败不再被误判为未配置）。

## 8. 安全清单

- 防火墙只放行 80/443（以及你的 SSH 端口），不要放行 3100 / 5432。
- `.env` 权限设为 `600`，不要提交到 Git。
- `SESSION_SECRET`、`POSTGRES_PASSWORD` 使用随机值，不要沿用示例。
- 首次登录后立即修改管理员密码。
- 定期备份 `anon_pgdata` 卷。
- 应用是单用户自托管工具，不建议直接暴露多实例或公网数据库。
