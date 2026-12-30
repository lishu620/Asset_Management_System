# 资产管理系统 · API 清单（v1.0）

## 通用约定

- 基础路径：`/api`
- 认证：`Authorization: Bearer <token>`（登录后获得）
- JSON 响应统一信封：
  - 成功：`{ "ok": true, "data": ... }`
  - 失败：`{ "ok": false, "error": { "code": "...", "message": "...", "details": ... } }`
- 分页响应：`{ items, total, page, pageSize }`
- 分页参数：`page`（默认 1）、`pageSize`（默认 20，最大 200）
- 角色：`ADMIN`（管理员，资产只读 + 用户管理）、`OPERATOR`（操作员，资产与配置写入，含导入导出）
- 位置必须归属区域；资产填写位置时区域不能为空，且位置所属区域必须与资产区域一致。
- 公开接口限流默认 300 次/分钟/IP；登录 10 次/分钟/IP。

## 认证与账号

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | `/auth/login` | 公开 | `{username,password}` → `{token,user}`；user 含 permissions |
| GET | `/auth/me` | 登录 | 当前用户与权限 |
| POST | `/auth/change-password` | 登录 | `{oldPassword,newPassword}` |

## 公开只读

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/public/meta` | 状态、资产类型（含启用状态）、部门/区域/位置（位置含 `areaId` 与可选 `doorNo`）、字段模板 |
| GET | `/public/assets` | 资产列表；参数见下 |
| GET | `/public/assets/:id` | 资产详情（含扩展字段、照片、资产组成员）；不含审计字段与履历 |
| GET | `/public/finance-groups` | 财务编号分组；`keyword,page,pageSize` |
| GET | `/public/groups` | 资产组列表；`keyword,page,pageSize` |
| GET | `/public/groups/:id` | 资产组成员与主设备 |
| GET | `/public/stats` | 总数、状态/类型/部门/区域分布、资产组数、财务编号组数 |
| GET | `/public/attachments/:id/content` | 照片内容（仅已绑定未删除资产的照片） |
| GET | `/public/floorplans` | 已发布平面图列表（含区域、标注点数） |
| GET | `/public/floorplans/:id` | 已发布平面图详情（含标注点、每个标注点的资产数） |
| GET | `/public/floorplans/:id/image` | 平面图底图（仅已发布） |
| GET | `/public/locations/:id/floorplans` | 某位置所在的已发布平面图与标注点 |

资产列表参数：

| 参数 | 说明 |
|---|---|
| `keyword` | 内部编号、名称、财务编号、型号模糊搜索 |
| `statusIds` | 状态 ID，多值可用逗号或重复参数 |
| `typeIds` | 资产类型 ID，多值 |
| `codeTypeIds` | 编号类型 ID，多值 |
| `departmentId` / `areaId` | 部门/区域树节点 ID；自动包含全部下级 |
| `locationId` | 位置 ID；如同时传 `areaId`，位置应属于该区域 |
| `financeCode` | 财务编号精确匹配 |
| `groupId` | 资产组筛选 |
| `sortBy` | `internal_code`（默认）/ `name` / `finance_code` / `created_at` / `updated_at` |
| `sortOrder` | `asc` / `desc` |

## 登录后可读

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/secure/assets/:id/history` | 登录 | 操作履历；`page,pageSize` |
| GET | `/secure/attachments/:id/content` | 登录 | 任意附件内容；文件类强制下载 |
| GET | `/admin/assets/:id` | 登录 | 与公开详情一致（管理端使用） |
| GET | `/admin/assets/export` | 操作员 | 导出 xlsx；支持与列表相同的筛选参数；`?format=institution-2026` 导出机构台账格式 |
| GET | `/admin/assets/import-template` | 操作员 | 下载导入模板 |

## 资产写入（仅操作员）

### 创建资产

`POST /admin/assets`

```json
{
  "mode": "auto",
  "prefixId": 1,
  "codeTypeId": 1,
  "name": "财务部主机 · 张伟",
  "typeId": 1,
  "statusId": 1,
  "departmentId": 2,
  "areaId": 1,
  "locationId": 2,
  "model": "Dell OptiPlex 7010",
  "financeCode": "FIN-2024-001",
  "remark": "",
  "customFields": [
    { "fieldId": 1, "value": "Intel Core i7-13700" },
    { "fieldId": 2, "value": "32" }
  ],
  "photoAttachmentIds": [12, 13]
}
```

- `mode=auto`：必须传 `prefixId`，系统生成内部编号。
- `mode=suffix`：必须传 `prefixId` 与 `internalCodeSuffix`（纯数字，1-10 位），系统按前缀补零生成；如 `BG-DN-` + `0044` → `BG-DN-0044`。手工后缀大于当前流水号时自动推进流水号。
- `mode=manual`：必须传 `internalCode`，在所选编号类型内唯一；支持完整历史编号。
- `codeTypeId`：必填，编号类型（`/admin/code-types`）；内部编号只在同一编号类型内查重，不同编号类型可复用同一字符串。
- `prefix` 允许大写字母、数字、短横线，长度 1-24，必须字母或数字开头。
- `customFields`：只允许当前资产类型模板中的字段；必填字段不可为空。
- `photoAttachmentIds`：先上传得到未绑定附件 ID，再随资产创建绑定。
- `clientRequestId`：选填，离线同步幂等标识（8-96 位字母、数字、`:`、`_`、`-`）。相同标识重复提交时返回首次创建的资产，不会重复创建。
- 资产类型必须存在且启用；编辑已有资产时可保留已停用的当前类型。

### 其他写入

| 方法 | 路径 | 说明 |
|---|---|---|
| PATCH | `/admin/assets/:id` | 可改名称、类型、状态、归属、型号、财务编号、备注、扩展字段；内部编号不可改 |
| DELETE | `/admin/assets/:id` | 软删除；自动移出资产组并清空主设备；内部编号归档后可由新资产重新使用 |
| POST | `/admin/assets/bulk-update` | `{ids,departmentId?,areaId?,locationId?,statusId?}`，只改选中资产，最多 500 台；仅改区域时会清空原位置 |
| POST | `/admin/assets/import?prefixId=&codeTypeId=` | multipart 字段 `file`，`.xlsx`，最多 1000 行/10MB；逐行返回结果 |
| GET | `/admin/area-locations/template` | 操作员 | 下载区域/位置批量维护模板 |
| GET | `/admin/area-locations/export` | 操作员 | 导出当前区域与位置（含可选门牌号） |
| POST | `/admin/area-locations/import` | 操作员 | multipart 字段 `file`，`.xlsx`；批量新增、更新、删除区域/位置 |
| POST | `/admin/attachments?kind=photo&assetId=&clientRequestId=` | multipart 字段 `file`；照片支持 JPG/PNG/WebP/GIF/BMP；`clientRequestId` 用于离线重试幂等 |
| DELETE | `/admin/attachments/:id` | 删除附件并记入资产履历 |

### Excel 导入约定

- 必填列：`资产名称`、`资产类型`、`资产状态`（需为启用状态）；`编号类型` 填系统中的编号类型名称（如 电脑编号、打印机编号），留空时使用导入页 `codeTypeId`。
- `内部编号` 与 `内部编号后缀` 二选一：
  - 完整编号：按完整值校验唯一性；
  - 仅数字后缀：使用导入页 `prefixId` 拼接并补零，例如 `BG-DN-` + `0044` → `BG-DN-0044`；未选前缀时该行失败。
- `区域`、`位置`、`部门` 按系统内名称匹配；填写位置时必须同时填写所属区域，位置在对应区域内查找。
- 扩展字段列头与字段名称一致时生效，仅用于该资产类型模板中启用的字段。
- 返回 `{ total, success, failed, errors:[{row,message}], created:[...] }`。

### 区域/位置 Excel 批量维护

模板包含两个工作表：

- `区域`：`区域ID`（选填）、`区域名称`（必填）、`上级区域`（填完整路径，多级用 `/` 分隔；根区域留空）、`排序`、`操作`。
- `位置`：`位置ID`（选填）、`区域名称`（可填完整路径）、`位置名称`（必填）、`门牌号`（选填）、`排序`、`操作`。

`操作` 留空表示存在则更新、不存在则新增；也可填 `新增`、`更新`、`删除`。删除仍受引用保护：区域下仍有位置，或区域/位置已被资产/资产组引用时，该行失败并返回原因；其他行继续处理。单个工作表最多 5000 行。

导入返回：

```json
{
  "areas": { "total": 10, "created": 2, "updated": 8, "deleted": 0, "failed": 0 },
  "locations": { "total": 50, "created": 5, "updated": 44, "deleted": 1, "failed": 0 },
  "errors": [{ "sheet": "位置", "row": 8, "message": "区域“...”不存在" }]
}
```

## 字典与配置（仅操作员）

| 资源 | 路径 | 方法 |
|---|---|---|
| 状态 | `/admin/statuses`、`/admin/statuses/:id` | GET（含引用数）/ POST / PATCH / DELETE |
| 资产类型 | `/admin/asset-types`、`/admin/asset-types/:id` | GET（含引用数）/ POST / PATCH / DELETE；编码系统生成 |
| 部门 | `/admin/departments`、`/admin/departments/:id` | GET / POST / PATCH / DELETE |
| 区域 | `/admin/areas`、`/admin/areas/:id` | GET / POST / PATCH / DELETE |
| 位置 | `/admin/locations`、`/admin/locations/:id` | GET / POST / PATCH / DELETE；创建/修改需传 `areaId`，可选 `doorNo` |
| 编号类型 | `/admin/code-types`、`/admin/code-types/:id` | GET（含引用数）/ POST / PATCH / DELETE；`POST /admin/code-types/:id/rename-prefix` 按类型批量改前缀 |
| 编号前缀 | `/admin/prefixes`、`/admin/prefixes/:id` | GET / POST / PATCH / DELETE |
| 扩展字段 | `/admin/fields`、`/admin/fields/:id` | GET / POST / PATCH / DELETE |
| 类型模板 | `/admin/types/:id/fields` | GET / PUT（整表替换） |

- 状态被引用时删除返回 409；停用后不出现在新建/编辑下拉，已有资产保留。
- 资产类型被引用时删除返回 409；停用后不出现在新建/导入选项，已有资产保留。
- 部门、前缀、字段被引用时删除返回 409，可改为停用（前缀/字段）或保留。
- 位置必须归属区域；被资产/资产组引用的位置不能删除，也不能直接变更所属区域。区域下存在位置时不能删除区域。
- 修改字段数据类型前需无历史值。
- 资产类型编码由系统生成，创建后不可修改。

## 资产组（仅操作员写入）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/admin/groups` | 新建资产组 |
| PATCH | `/admin/groups/:id` | 修改名称、描述、组默认归属 |
| DELETE | `/admin/groups/:id` | 仅空组可删除 |
| POST | `/admin/groups/:id/members` | `{assetId}`；资产只能属一组；首成员自动主设备 |
| DELETE | `/admin/groups/:id/members/:assetId` | 移出成员；不移除资产 |
| POST | `/admin/groups/:id/primary` | `{assetId}`，必须是本组成员 |

## 平面图与标注（仅操作员写入）

平面图底图挂在区域下，标注点用 0~1 的比例坐标表示位置，可关联到“位置”（房间），资产按位置自动落在标注点上。

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/admin/floorplans` | 操作员 | 平面图列表（含区域、标注点数、发布状态） |
| GET | `/admin/floorplans/:id` | 操作员 | 详情，含全部标注点与每个标注点的资产数 |
| GET | `/admin/floorplans/:id/image` | 操作员 | 底图（未发布的也可查看） |
| POST | `/admin/floorplans` | 操作员 | multipart：`file`（PNG/JPG/WebP，≤20MB）、`areaId`、`title`、`isPublished`；同区域标题唯一 |
| PATCH | `/admin/floorplans/:id` | 操作员 | 改 `title` / `isPublished`；改 `areaId` 前必须先清空该图上的标注点 |
| DELETE | `/admin/floorplans/:id` | 操作员 | 删除平面图、其标注点与底图文件 |
| POST | `/admin/floorplans/:id/markers` | 操作员 | `{label?,assetId?,locationId?,x,y}`；`assetId` 表示直接把一台资产标到图上，`locationId` 表示标一个位置（房间）；二者区域必须与平面图一致 |
| PATCH | `/admin/floorplans/:planId/markers/:id` | 操作员 | 改名称、坐标、关联位置/资产；可传 `planId` 同区域内换图 |
| DELETE | `/admin/floorplans/:planId/markers/:id` | 操作员 | 删除标注点（不影响位置与资产） |
| GET | `/admin/floorplans/:id/assets` | 操作员 | 该平面图所在区域下、尚未在这张图上标注过的资产；`keyword,limit` |
| GET | `/admin/locations/:id/floor-plan-markers` | 操作员 | 该位置挂在不同平面图上的标注点 |
| POST | `/admin/locations/:id/floor-plan-markers` | 操作员 | `{floorPlanId,x,y}` 在指定图上为该位置打点；已有则只更新坐标 |
| PUT | `/admin/locations/:id/floor-plan-markers` | 操作员 | `{markers:[...]}` 整表替换该位置的标注点 |

- 坐标 `x`/`y` 为 0~1 的比例值，前端按图片实际尺寸换算，换分辨率不影响位置。
- 标注点有两种 `kind`：`asset`（一台设备在图上的具体位置）与 `room`（一个位置/房间）。资产标注带 `assetId`，返回体里附 `asset{internalCode,name,model,statusName,statusColor,typeName}`。
- 同一张图上同一台资产只能有一个点：重复提交同一个 `assetId` 会更新原坐标而不是新增。换 `assetId` 到已被占用的资产返回 409 `MARKER_ASSET_EXISTS`。
- 资产标注会自动带上该资产的位置（仅当位置与平面图同区域），资产详情里的 `floorPlanMarkers` 会同时返回“本资产”的点（`kind=asset`）和“所在房间”的点（`kind=room`）。
- 房间标注名与同区域内的位置同名、且该位置尚未被标注过时，系统自动关联，操作员只需在图上写房间名。
- 新建/编辑位置时若同区域有同名未关联标注，会自动挂上（`floor-plan-markers` 随位置一起保存）。
- 匿名端只能看到 `isPublished=true` 的平面图；未发布的平面图其上标注对匿名不可见。
- 仅支持 PNG / JPG / WebP 底图；SVG 不接受（可内嵌脚本，有 XSS 风险）。
- `GET /admin/floorplans/:id/image` 供 `<img>` 直接加载，浏览器不会附带 Authorization 头，因此该接口额外接受 `?token=<JWT>`（与 Bearer 头同一令牌）。仅 `GET` 且路径以 `/image` 或 `/content` 结尾的接口支持；其他接口一律只认 Bearer 头。未发布底图对匿名仍不可访问。

## 用户管理（仅管理员）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/admin/users` | `keyword,role,page,pageSize` |
| POST | `/admin/users` | `{username,displayName,password,role}` |
| PATCH | `/admin/users/:id` | 修改显示名、角色、启用状态；不能停用自己或移除最后一个管理员 |
| POST | `/admin/users/:id/reset-password` | `{newPassword}` |

## 健康检查

`GET /api/health` → `{"ok":true,"data":{"status":"up","time":"..."}}`

## 常见错误码

| code | HTTP | 含义 |
|---|---|---|
| `VALIDATION_ERROR` | 400 | 参数校验失败，details 给出字段 |
| `UNAUTHORIZED` / `INVALID_CREDENTIALS` | 401 | 未登录 / 账号密码错误 |
| `FORBIDDEN` | 403 | 角色权限不足或账号停用 |
| `NOT_FOUND` | 404 | 数据不存在 |
| `INTERNAL_CODE_EXISTS` | 409 | 内部编号已被同编号类型的在用资产占用；已删除资产的编号可重新使用 |
| `CODE_TYPE_EXISTS` / `CODE_TYPE_IN_USE` / `CODE_TYPE_LAST` | 409 | 编号类型重名 / 已被资产引用不能删除 / 至少保留一个编号类型 |
| `MARKER_EXISTS` | 409 | 同一平面图上已有同名房间标注 |
| `MARKER_ASSET_EXISTS` | 409 | 该资产在这张平面图上已标注过 |
| `FLOOR_PLAN_EXISTS` | 409 | 同一区域下已存在同名平面图 |
| `FLOOR_PLAN_HAS_MARKERS` | 409 | 平面图上已有标注点，不能更换所属区域 |
| `STATUS_IN_USE` / `NODE_IN_USE` / `FIELD_IN_USE` / `PREFIX_IN_USE` / `ASSET_TYPE_IN_USE` | 409 | 字典被引用，禁止删除 |
| `LOCATION_AREA_LOCKED` | 409 | 已被资产/资产组使用的位置不允许变更区域 |
| `ASSET_IN_OTHER_GROUP` / `GROUP_NOT_EMPTY` | 409 | 资产组约束冲突 |
| `LAST_ADMIN` | 409 | 不能停用/降级最后一个管理员 |
| `RATE_LIMITED` | 429 | 触发限流 |
| `FILE_TOO_LARGE` | 413 | 上传文件超过限制 |
| `INTERNAL_ERROR` | 500 | 服务器内部错误（详情见日志） |
