# 资产台账 · 内部资产管理系统

面向公司内网的资产台账系统。访客无需登录即可查询全部资产；操作员负责资产录入与配置维护；管理员只读资产并负责用户管理。

- 前端：Vue 3 + Vite + Element Plus + vxe-table + ECharts
- 后端：Node.js 22 + Fastify + Knex
- 数据库：MySQL 8（生产）/ SQLite（本地开发与自动化测试）
- 附件：MinIO（生产）/ 本地目录（开发）
- 部署：Docker Compose + Nginx 全内网部署

详细的产品决策见 [docs/决策记录-封版清单.md](docs/决策记录-封版清单.md)，接口清单见 [docs/API.md](docs/API.md)。

---

## 一、角色与权限

| 能力 | 匿名访客 | 操作员 | 管理员 |
|---|:---:|:---:|:---:|
| 资产列表、详情、照片、统计、套视图、财务编号分组 | ✅ | ✅ | ✅ |
| 操作履历、审计信息 | ❌ | ✅ | ✅ |
| 资产录入 / 编辑 / 批量修改 / 导入 / 删除 | ❌ | ✅ | ❌ |
| 照片与附件 | ❌ | ✅ | ❌ |
| 状态、资产类型、部门、区域、位置、前缀、字段、模板维护 | ❌ | ✅ | ❌ |
| 资产组维护 | ❌ | ✅ | ❌ |
| 平面图上传、标注维护 | ❌ | ✅ | ❌ |
| 查看已发布平面图（含房间与资产） | ✅ | ✅ | ✅ |
| 用户创建、角色、重置密码、停用 | ❌ | ❌ | ✅ |
| 导出资产台账 | ❌ | ✅ | ❌ |

关键规则：

- **编号类型**区分同一资产的口径：预置 电脑编号、打印机编号、显示器编号、仪器编号、仪器主机编号，操作员可在“基础配置 → 编号类型”维护。每台资产必须归属一个编号类型。
- **内部编号**在同一编号类型内对在用资产唯一（不同编号类型可复用同一字符串，如电脑编号 `BG-DN-0015` 与仪器编号 `IN-15-01-005` 互不影响），必填、创建后不可修改；前缀支持短横线（如 `BG-DN-`），可自动生成、**只填数字后缀**（如 0044 → `BG-DN-0044`）或填写完整编号；格式允许字母、数字、下划线、中划线、点、斜杠、括号（中英文）和中文，1-64 位，不能有空格；删除后的编号可以重新使用。
- **财务编号**可空、可重复；提供按财务编号分组视图。
- **状态是动态字典**：操作员可新增、改名、调色、排序、停用、删除未被引用的状态。默认预置使用中、闲置、维修中、退役、报废。
- **资产类型是可扩展字典**：操作员可新增类型、停用、删除未引用类型；新类型通过“类型模板”配置扩展字段。
- **位置必须归属区域**：例如“生物分析中心 → 2002室”；填写位置时区域必选，位置与资产区域必须一致。位置可选填写门牌号（如 A-03），在筛选、详情、打印中一并展示。
- **区域/位置支持 Excel 批量维护**：在“基础配置”顶部可下载模板、导出当前数据、上传 Excel 批量新增/更新/删除；删除仍受资产引用保护。
- **资产组**表达一套设备；成员各自独立编号；一个资产最多属一组；组内唯一主设备。
- 列表只读，单击查看详情，行尾编辑按钮打开抽屉；批量修改作用于选中资产的部门、区域、位置、状态。
- 手机照片可直接调用系统相机拍照上传，并在前端压缩；也可从相册多选。
- Android Chrome 支持离线新增：断网时表单和照片保存在手机本地，联网后自动上传，也可在“离线上传”中手动重试。
- 匿名读接口不返回审计字段与操作履历，并启用基础限流。

### 手机离线录入（Android）

1. 先联网打开一次系统（建议在 Chrome 中“添加到主屏幕”），页面资源会被缓存，之后断网或弱网也能重新打开。
2. 点击“新增资产”，填写资产并拍照；点击“保存到手机”。草稿和照片保存在浏览器 IndexedDB 中，关闭页面不会丢失。
3. 保持页面打开时，联网后会自动上传；也可打开“离线上传”查看状态、编辑失败草稿、单条重试或“全部立即上传”。关闭页面后，下次联网打开系统也会自动上传。
4. 上传顺序为先创建资产、再逐张上传照片。若中途断网，资产可能已创建、照片未传完，界面会标记为“照片待上传”，继续重试即可。
5. 离线只支持**新增**资产；查看详情和编辑已有资产仍需联网。首次使用需在线加载基础数据（类型、状态、部门、编号前缀等）。
6. “断网后重新打开页面”依赖 Service Worker，浏览器要求 **HTTPS**（localhost 除外）。默认 Docker Compose 为内网 HTTP：此时仍可在已打开页面内离线录入和恢复网络上传，但断网后刷新/重开页面可能失败；如需完整离线能力，请在 Nginx 前配置 HTTPS。

### Android 独立 App

仓库同时提供 Capacitor 打包的 Android App，安装包与构建说明见 [docs/ANDROID_APP.md](docs/ANDROID_APP.md)。

- 安装包内网下载（1.5，需先完成服务器更新）：`http://192.168.31.148/downloads/AMS-Android-1.5.apk`
- 包名 `com.mlishu.ams`，资源内置，断网冷启动可用
- 默认服务器 `https://192.168.31.148`，App 内可修改服务器地址
- 原生相机、网络状态、文件分享；离线草稿与自动上传与网页版一致
- 内置内网 CA；服务器 IP 变化时重签证书后无需重新打包

服务器 HTTPS 证书配置、CA 安装和 IP 变更流程见 [docs/HTTPS.md](docs/HTTPS.md)。

---

## 二、生产部署（Docker Compose）

### 1. 前置条件

- 一台内网 Linux 服务器，安装 Docker 24+ 与 Docker Compose v2。
- 服务器可访问镜像仓库（MySQL、MinIO、Node、Nginx）。
- 对外仅需开放前端端口（默认 8080）。

### 2. 准备配置

```bash
cd AssetManagementSystem
cp .env.example .env
```

编辑 `.env`，**必须修改所有密码与密钥**：

- `DB_PASSWORD`、`MYSQL_ROOT_PASSWORD`
- `JWT_SECRET`（至少 16 位，建议 32 位以上；可用 `openssl rand -base64 48` 生成）
- `ADMIN_PASSWORD`、`OPERATOR_PASSWORD`
- `MINIO_ACCESS_KEY`、`MINIO_SECRET_KEY`
- 可选：`APP_PORT`、限流阈值、账号显示名

> 初始账号仅在数据库中没有任何用户时创建。账号已存在时，修改 `.env` 不会重置密码。
> 首次登录后请立即到“个人设置”修改密码。

### 3. 启动

```bash
docker compose up -d --build
docker compose ps
```

首次启动会依次等待 MySQL 健康检查、执行建表与种子数据、创建 MinIO bucket，然后由 Nginx 提供前端。

访问：

- 系统入口：`http://服务器IP:8080`
- 健康检查：`http://服务器IP:8080/api/health`
- MinIO 管理控制台：仅绑定服务器本机 `127.0.0.1:9001`，需要通过 SSH 隧道访问：
  ```bash
  ssh -L 9001:127.0.0.1:9001 user@服务器IP
  # 浏览器打开 http://127.0.0.1:9001
  ```

### 4. 首次上线建议

1. 使用 `.env` 中的管理员账号登录，修改密码。
2. 使用操作员账号登录，修改密码。
3. 在“基础配置”中维护状态、资产类型、部门、区域、位置、编号前缀、扩展字段与类型模板。位置需要先建区域。
4. 在“用户管理”中创建实际使用账号，按需分配操作员/管理员。
5. 导入或录入首批资产，核对匿名访客视图、统计和照片展示。
6. 按 [docs/验收清单.md](docs/验收清单.md) 完成上线验收。

---

## 三、本地开发

### 1. 后端（SQLite，免安装 MySQL）

```bash
cd backend
npm install
npm run dev
# 默认 http://127.0.0.1:3000
```

本地默认配置无需 `.env`：

- 数据库：`backend/data/asset-management.sqlite`
- 附件：`backend/data/uploads/`
- 初始账号：`admin / Admin@123456`、`operator / Operator@123456`

可通过环境变量覆盖，例如：

```bash
DB_CLIENT=sqlite SQLITE_FILE=data/dev.sqlite PORT=3000 npm run dev
```

生产环境的相关变量见 `backend/src/config.js` 与 `.env.example`。

### 2. 演示数据（可选）

```bash
cd backend
DB_CLIENT=sqlite \
SQLITE_FILE=data/demo.sqlite \
STORAGE_DRIVER=local \
LOCAL_STORAGE_DIR=data/uploads-demo \
node src/db/demo.js
```

然后使用同一个数据库启动后端：

```bash
DB_CLIENT=sqlite \
SQLITE_FILE=data/demo.sqlite \
STORAGE_DRIVER=local \
LOCAL_STORAGE_DIR=data/uploads-demo \
PORT=3000 npm start
```

演示脚本会创建 28 台资产、3 个资产组、17 张演示照片、扩展字段模板与操作履历。脚本默认拒绝在已有资产的数据库上运行；请使用专用演示库，或在演示库中设置 `DEMO_FORCE=true`。

### 3. 前端

```bash
cd frontend
npm install
VITE_API_TARGET=http://127.0.0.1:3000 npm run dev
# 默认 http://127.0.0.1:5173
```

Windows PowerShell 可使用：

```powershell
$env:VITE_API_TARGET="http://127.0.0.1:3000"; npm run dev
```

### 4. 测试与构建

```bash
cd backend && npm test     # 14 组自动化接口测试（SQLite 临时库）
cd frontend && npm run build
```

---

## 四、目录结构

```
AssetManagementSystem/
├── backend/
│   ├── src/
│   │   ├── db/               # 建表、种子、演示数据
│   │   ├── routes/           # 公开、鉴权、资产、字典、资产组、用户、附件、平面图
│   │   ├── services/         # 资产、编号、状态、附件、导入导出、统计、平面图
│   │   ├── middleware/       # JWT 认证与角色
│   │   ├── app.js            # Fastify 应用装配
│   │   └── server.js         # 启动入口
│   ├── test/                 # 自动化接口测试 + 手工冒烟脚本
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── views/public/     # 匿名资产台账、统计、套视图、平面图
│   │   ├── views/admin/      # 资产管理、资产组、导入、配置、用户、平面图标注
│   │   ├── components/       # 表格、Excel 式筛选、抽屉、图表、配置组件
│   │   ├── stores/           # 登录状态、字典元数据
│   │   └── api/              # Axios 封装
│   ├── nginx.conf
│   └── Dockerfile
├── docs/
│   ├── 决策记录-封版清单.md
│   ├── 验收清单.md
│   └── API.md
├── docker-compose.yml
└── .env.example
```

---

## 五、Excel 导入导出

### 导入

1. 在“导入导出”页下载模板。
2. 必填列：资产名称、资产类型、资产状态。
3. “编号类型”列填写系统中的编号类型名称（如 电脑编号、打印机编号）；留空时使用导入页选择的默认编号类型。
4. 内部编号留空时按页面选定前缀自动生成；“内部编号后缀”列可只填数字，系统拼接前缀并补零（如 BG-DN- + 0044），与完整内部编号二选一；内部编号只在同一编号类型内查重。
5. 部门、区域需填写系统中已存在的名称；位置必须填写在对应区域下，且位置需先在“位置”中维护。
6. 扩展字段列头与系统中字段名称一致时自动导入；仅对该类型模板中启用的字段生效。
7. 单次最多 1000 行、10MB；逐行返回成功/失败原因，错误行不会阻塞其他行。导入不会覆盖已有资产，重复上传会新增重复资产（编号相同的行会被拒绝）。

### 导出

- 资产列表按当前筛选条件导出；
- “导入导出”页可导出全部资产；
- 导出列包含编号类型、基础字段与全部启用的扩展字段；
- **机构台账格式**（“导入导出”页 → 导出机构台账格式）：按电脑类、打印机、显示器分表，其余类型进“其他资产”表；列与机构现行 Excel 台账一致（编号 / 资产名称 / 资产类型 / 资产状态 / 部门 / 区域 / 位置 / 门牌号 / 型号 / 财务编号 / 备注），编号统一写入“编号”列；位置名在不同区域下重复时写成“区域-位置”；
- 对以 `= + - @` 开头的文本做防公式注入处理。

### 区域 / 位置批量维护

“基础配置”页顶部提供：

- **下载模板**：包含“区域”“位置”两个工作表和填写说明。
- **导出当前**：导出全部区域、位置及门牌号，可直接修改后上传。
- **上传 Excel**：按区域名称/完整路径、位置名称匹配；存在则更新，不存在则新增。
- “操作”列填 `删除` 可批量删除；区域下仍有位置、或已被资产/资产组引用时会失败并跳过该行，其他行继续处理。
- 区域支持多级路径，Excel 中“上级区域”填写完整路径，如 `园区A / 1号楼`。

---

## 六、平面图标注

按楼层/区域上传平面图，在图上点出房间并关联到系统里的“位置”，资产挂在位置上以后就能从平面图直接找到所在房间与资产清单。

**上传**：基础配置 → 平面图 → 上传平面图，选择所属区域、填写名称、上传图片（PNG / JPG / WebP，≤20MB）。同区域下名称不能重复。

**标注房间**：顶部菜单“平面图标注”，选中平面图后点“在图上添加位置”，输入房间名再点图上位置。
- 房间名与同区域内的位置同名、且该位置还没有被标注过时，会自动关联——所以直接按位置名标注即可。
- 也可以在“位置管理”里点某一行“定位”，直接为该位置在图上打点（已有标注则只更新坐标）。
- 新增资产时可在编辑抽屉里顺手把位置点到图上，无需切换到平面图页面。

**发布**：平面图默认不公开；打开“已发布”后匿名访客才能在“平面图”菜单里看到。未发布的平面图及其标注对匿名不可见。

**查看**：访客在“平面图”页选平面图 → 点房间卡片 → 看到该位置的资产列表并可直接打开资产详情；资产详情页也会显示“平面图位置”链接，点进去自动高亮对应房间。

**注意**：
- 标注坐标按图片比例保存，换一张同尺寸比例的清晰图不影响位置；换不同比例的图则标注会整体偏移，建议按区域重建。
- 平面图已打点后不能更换所属区域，需先清空该图标注。
- 删除平面图会一并删除其标注点与底图文件；位置和资产不受影响。

---

## 七、运维

### 从 v1.0 升级

- 新版会自动执行 `002_dynamic_types_and_area_locations` 迁移，为资产类型增加启用标记、为位置增加所属区域字段；并执行 `004_location_door_no` 为位置增加可选门牌号。
- `006_code_types` 会新增“编号类型”并把已有资产的内部编号归入默认编号类型（电脑编号），原“内部编号全公司唯一”改为“同一编号类型内唯一”；升级后到“基础配置 → 编号类型”核对名称，必要时新建类型并调整前缀。
- `007_floor_plans` 会新增平面图与标注点两张表，不影响已有数据。
- 旧位置默认“未分配区域”，新位置必须选择区域；请到“基础配置 → 位置”补齐。
- 旧资产若已有位置但没有区域，编辑时需先选择区域并确认位置。
- 升级前请备份 MySQL 与 MinIO 卷。

### 日志

```bash
docker compose logs -f backend
docker compose logs -f frontend
docker compose logs -f mysql
```

### 备份

```bash
# MySQL
docker compose exec -T mysql sh -c 'mysqldump -u root -p"$MYSQL_ROOT_PASSWORD" --single-transaction "$MYSQL_DATABASE"' > backup_$(date +%F).sql

# MinIO 照片（备份整个卷）
docker run --rm -v assetmanagementsystem_minio_data:/data -v "$PWD":/backup alpine \
  tar czf /backup/minio_$(date +%F).tar.gz -C /data .
```

> 卷名以 `docker volume ls` 实际输出为准；如项目目录名不同，前缀会变化。

恢复时请先停止后端，恢复 MySQL 与 MinIO 卷后再启动。

### 升级（使用 GitHub 自动构建的镜像，推荐）

推送到 `main` 或打 `v*` 标签时，GitHub Actions（[.github/workflows/docker-publish.yml](.github/workflows/docker-publish.yml)）自动构建并推送镜像到 GitHub Container Registry：

- `ghcr.io/lishu620/asset_management_system-backend:latest`（另有 `:main`、`:sha-xxxxxxx`，打 `v*` 标签后还有 `:1.5.0`）
- `ghcr.io/lishu620/asset_management_system-frontend:latest`

首次使用前，确认仓库的 Package 可见性（私有仓库需 `docker login ghcr.io`；公开仓库可直接拉取）。

**首次切换到镜像方式**（与本地构建方式的数据卷名一致，数据不迁移）：

```bash
cp .env.example .env                      # 已有时跳过
echo "AMS_IMAGE=ghcr.io/lishu620/asset_management_system" >> .env
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

**日常更新**：

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml ps
curl -s http://127.0.0.1:8080/api/health      # 返回体的 version 即当前运行的镜像版本
```

**回滚**：在 `.env` 中把 `AMS_TAG` 改为要回退的提交（如 `AMS_TAG=sha-f2b418b`），再 `pull && up -d`；打 `v*` 标签发布后也可用 `AMS_TAG=1.5.0`。

> 前后端版本需保持一致，`AMS_TAG` 会同时作用于两个镜像；版本标签只在打 `v*` 标签或推送到 `main` 时生成。

数据库迁移在容器启动时自动执行，已应用迁移记录在 `app_migrations` 表。

### 升级（本地构建）

需要自己改代码时：

```bash
git pull
docker compose build --pull
docker compose up -d
docker compose ps
```

### 常见问题

- **后端一直重启**：查看 `docker compose logs backend`，多为 `.env` 缺少必填变量、数据库密码错误或 MySQL 尚未就绪。
- **照片上传失败**：检查 MinIO 容器状态与后端日志；后端启动时会重试创建 bucket。
- **登录 429**：登录限流默认 10 次/分钟/IP，可调整 `LOGIN_RATE_LIMIT_PER_MIN`。
- **忘记管理员密码**：使用另一个管理员账号重置；若全部管理员密码丢失，需在数据库中重置密码哈希或重新初始化环境。请务必保留至少一个可用管理员账号。

---

## 八、安全与一期边界

### 安全措施

- JWT 鉴权；每次请求重新校验用户启用状态与角色。
- 默认通过内网 HTTP 部署。如内网链路不可信，请在 Nginx 前增加 HTTPS 终止；当前版本不自带证书。
- bcrypt 密码哈希；登录限流；登录错误不区分用户名是否存在。
- 所有写接口仅操作员；用户管理仅管理员；匿名仅只读。
- 请求参数使用 Zod 校验；SQL 全部参数化。
- 上传限制大小与图片类型；图片以 `nosniff` 方式代理返回；非图片附件强制下载。
- 导出防 Excel 公式注入；Nginx 增加 CSP、X-Frame-Options、Referrer-Policy 等安全头。
- MinIO 控制台仅绑定本机；数据卷持久化。

### 一期边界（不做/后续可扩展）

- 不实现部门数据权限，所有登录用户可见全部资产。
- 不实现资产恢复站（软删除资产不可在界面恢复；编号可重新使用，历史履历仍保留）。
- 不实现审批流、盘点任务、采购/折旧、二维码打印。
- 扩展附件字段目前保存附件 ID，未提供专用上传控件。
- 未自动清理“上传后未绑定资产”的孤儿附件文件。
- 移动端以可查看、可操作为目标，复杂表格建议桌面端使用。
- 手机拍照通过系统相机入口调起；iOS 可能仍弹出“拍照/照片库”选择；网页内取景框需 HTTPS，本期未做。
- 旧库升级后，历史位置默认“未分配区域”，需到基础配置补齐；历史资产/资产组的区域与位置不一致时需重新选择。
- 单后端实例部署；未接入 Redis 或分布式限流。

### 上线前务必

1. 在**真实 MySQL + MinIO 环境**按验收清单完成一次完整验收（本地自动化测试使用 SQLite）。
2. 修改所有初始密码与密钥。
3. 配置内网备份任务，分别备份 MySQL 与 MinIO 卷。
4. 明确匿名可读范围是否符合公司资产信息保密要求；如不允许，可在 Nginx 层加内网 IP 白名单或调整公开接口策略。
