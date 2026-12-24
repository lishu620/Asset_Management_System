# HTTPS 部署与内网 CA

## 当前状态

服务器：`192.168.31.148`

- HTTP：`http://192.168.31.148/` 仍可用（兼容旧链接）
- HTTPS：`https://192.168.31.148/` 已启用
- 端口：80、443
- Nginx 在 `assetmanagementsystem-frontend` 容器内同时监听 80/443
- 证书目录：`/home/mlishu/asset-tls`
- 证书通过 Docker 以只读方式挂载到容器 `/etc/nginx/certs`
- 后端 CORS 已允许 Capacitor App 的 `https://localhost` Origin

当前服务器证书 SAN：

```text
IP:192.168.31.148
IP:127.0.0.1
DNS:localhost
DNS:ams.local
DNS:ams.lan
```

## 为什么使用内网 CA

服务器是内网私有 IP，公共 CA（Let's Encrypt 等）不能给私有 IP 签发证书。因此使用自建 CA：

- 浏览器/手机需要先信任 `ams-ca.crt`，HTTPS 才不报警
- Android App 已内置该 CA，不需要在系统里额外安装
- 以后服务器 IP 变化时，只要 CA 不变，重签服务器证书即可，手机无需重新安装 CA

CA 私钥和服务器私钥**只保存在服务器**：

```text
/home/mlishu/asset-tls/ca.key
/home/mlishu/asset-tls/server.key
```

这两个文件不能提交到 Git，也不能发给普通用户。CA 公钥 `ca.crt` 可以公开下载。

## 下载并安装 CA

下载地址：

```text
http://192.168.31.148/ams-ca.crt
https://192.168.31.148/ams-ca.crt
```

Android：

1. 用浏览器打开下载地址，保存 `ams-ca.crt`。
2. 设置 → 安全 → 加密与凭据 → 安装证书 → CA 证书。
3. 选择下载的文件并确认。
4. 重新打开 Chrome，访问 `https://192.168.31.148`。
   - 不同 Android 厂商菜单名称可能略有差异。

Windows 浏览器：

1. 双击 `ams-ca.crt` → 安装证书。
2. 选择“当前用户” → 将证书放入“受信任的根证书颁发机构”。

> 只安装公钥 `ca.crt`，不要分发 `ca.key`。

## 首次生成证书

```bash
cd /home/mlishu/AssetManagementSystem
sudo bash scripts/setup-https.sh 192.168.31.148
```

可选 DNS：

```bash
sudo AMS_DNS_NAMES="ams.example.com ams.lan" bash scripts/setup-https.sh 192.168.31.148
```

可选额外 IP：

```bash
sudo AMS_EXTRA_IPS="192.168.31.149" bash scripts/setup-https.sh 192.168.31.148
```

脚本会：

1. 不存在时生成 10 年有效的内网 CA
2. 生成/重签 825 天有效的服务器证书
3. 生成 `/home/mlishu/asset-tls/tls.conf`
4. 输出证书 SAN 和 CA SHA-256

## 服务器 IP 变化

1. 用新 IP 重签服务器证书：

   ```bash
   sudo bash scripts/setup-https.sh <新IP>
   ```

2. 重新加载/重启前端容器：

   ```bash
   cd /home/mlishu/AssetManagementSystem
   docker compose up -d --no-deps --force-recreate frontend
   ```

3. 手机浏览器访问新地址；
4. Android App 进入“服务器设置”，改成新地址并重新登录。

CA 不变，**不需要**重新在手机系统里安装 CA；App 也不需要重新打包。

如果未来更换了 CA，需要：

1. 把新的 `ca.crt` 复制为 `frontend/android/app/src/main/res/raw/ams_ca.cer`
2. 重新构建 Android App
3. 重新分发/安装 App

## Docker Compose 配置

相关变量写在服务器 `.env`：

```text
HTTPS_PORT=443
TLS_CERT_DIR=/home/mlishu/asset-tls
```

`docker-compose.yml` 中前端服务会：

- 映射 80、443
- 把 `TLS_CERT_DIR` 挂载到 `/etc/nginx/certs:ro`
- 基础 HTTP 配置在 `frontend/nginx.conf`
- 公共 location 在 `frontend/nginx-common.conf`
- HTTPS server 块由证书目录中的 `tls.conf` 提供

没有证书目录时，`include /etc/nginx/certs/*.conf` 不匹配任何文件，HTTP 仍正常工作。

## 验证

服务器上：

```bash
curl -sk https://127.0.0.1/api/health
curl -s http://127.0.0.1/api/health
```

本机信任 CA 后：

```bash
curl --cacert ams-ca.crt https://192.168.31.148/api/health
```

注意 Windows 自带 curl 使用 Schannel 时可能会因吊销检查失败报错；这是本地 curl 的行为，可用 `--ssl-no-revoke` 验证证书本身，不代表浏览器/App 一定有问题。

## 安全建议

- HTTP 80 目前没有强制跳转 HTTPS，方便还没安装 CA 的设备继续使用；确认所有业务设备都信任 CA 后，可以把 HTTP 改成 301 跳转。
- 服务器 root 密码与 SSH 账号密码相同，建议尽快改为 SSH 密钥登录，并更换强密码。
- 不要把 `ca.key`、`server.key`、`.env`、Android keystore 提交到 Git。
- 当前内网 CA 和 Android 签名文件都需要离线备份。