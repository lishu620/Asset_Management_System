#!/usr/bin/env bash
set -euo pipefail

# 为资产管理系统生成内网 HTTPS 证书。
# 用法：
#   sudo bash scripts/setup-https.sh 192.168.31.148
#   sudo AMS_DNS_NAMES="ams.example.com ams.lan" bash scripts/setup-https.sh 192.168.31.148
#
# IP 变更时重新执行即可：CA 保持不变，只重签服务器证书；已信任 CA 的手机无需重新安装。
# 证书默认保存在 /home/mlishu/asset-tls，可通过 TLS_CERT_DIR 覆盖。
#
# 注意：该脚本只生成自建 CA，不会自动把 CA 安装到浏览器或手机上。
# 新增设备请访问 http(s)://<服务器>/ams-ca.crt 下载并安装 CA。

CERT_DIR="${TLS_CERT_DIR:-/home/mlishu/asset-tls}"
PRIMARY_IP="${1:-}"
EXTRA_IPS="${AMS_EXTRA_IPS:-}"
DNS_NAMES="${AMS_DNS_NAMES:-ams.local ams.lan}"

if [ -z "$PRIMARY_IP" ]; then
  echo "用法: $0 <服务器IP> [通过 AMS_EXTRA_IPS/AMS_DNS_NAMES 增加额外地址]" >&2
  exit 1
fi

if ! command -v openssl >/dev/null 2>&1; then
  echo "未找到 openssl，请先安装。" >&2
  exit 1
fi

mkdir -p "$CERT_DIR"
chmod 700 "$CERT_DIR"

if [ ! -f "$CERT_DIR/ca.key" ] || [ ! -f "$CERT_DIR/ca.crt" ]; then
  echo "生成内网 CA..."
  openssl genrsa -out "$CERT_DIR/ca.key" 4096
  cat > "$CERT_DIR/ca.cnf" <<'EOF'
[req]
prompt = no
distinguished_name = dn
x509_extensions = v3_ca
[dn]
CN = AMS Internal CA
O = AssetManagementSystem
[v3_ca]
basicConstraints = critical, CA:true, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid:always
EOF
  openssl req -x509 -new -nodes -key "$CERT_DIR/ca.key" -sha256 -days 3650 \
    -config "$CERT_DIR/ca.cnf" -out "$CERT_DIR/ca.crt"
fi
chmod 600 "$CERT_DIR/ca.key"

echo "为 $PRIMARY_IP 签发服务器证书..."
{
  echo "[req]"
  echo "prompt = no"
  echo "distinguished_name = dn"
  echo "req_extensions = v3_req"
  echo "[dn]"
  echo "CN = $PRIMARY_IP"
  echo "O = AssetManagementSystem"
  echo "[v3_req]"
  echo "basicConstraints = critical, CA:false"
  echo "keyUsage = critical, digitalSignature, keyEncipherment"
  echo "extendedKeyUsage = serverAuth"
  echo "subjectAltName = @alt_names"
  echo "[alt_names]"
  echo "IP.1 = $PRIMARY_IP"
  echo "IP.2 = 127.0.0.1"
  n=3
  for ip in $EXTRA_IPS; do
    echo "IP.$n = $ip"
    n=$((n + 1))
  done
  echo "DNS.1 = localhost"
  n=2
  for name in $DNS_NAMES; do
    echo "DNS.$n = $name"
    n=$((n + 1))
  done
} > "$CERT_DIR/server.cnf"

openssl genrsa -out "$CERT_DIR/server.key" 2048
openssl req -new -key "$CERT_DIR/server.key" -config "$CERT_DIR/server.cnf" \
  -out "$CERT_DIR/server.csr"
openssl x509 -req -in "$CERT_DIR/server.csr" \
  -CA "$CERT_DIR/ca.crt" -CAkey "$CERT_DIR/ca.key" -CAcreateserial \
  -out "$CERT_DIR/server.crt" -days 825 -sha256 \
  -extfile "$CERT_DIR/server.cnf" -extensions v3_req

cat > "$CERT_DIR/tls.conf" <<'EOF'
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    server_name _;
    server_tokens off;

    ssl_certificate /etc/nginx/certs/server.crt;
    ssl_certificate_key /etc/nginx/certs/server.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_cache shared:AMS-TLS:10m;
    ssl_session_timeout 1d;
    ssl_session_tickets off;

    include /etc/nginx/snippets/ams-common.conf;
}
EOF

chmod 600 "$CERT_DIR/server.key"
chmod 644 "$CERT_DIR/ca.crt" "$CERT_DIR/server.crt" "$CERT_DIR/tls.conf" "$CERT_DIR/server.cnf"

echo
echo "完成。证书目录: $CERT_DIR"
echo "证书 SAN:"
openssl x509 -in "$CERT_DIR/server.crt" -noout -subject -issuer -dates -ext subjectAltName
echo "CA SHA256:"
openssl x509 -in "$CERT_DIR/ca.crt" -noout -fingerprint -sha256
echo
echo "下一步：在项目目录执行 docker compose up -d --build frontend"
echo "下载 CA: http(s)://<服务器>/ams-ca.crt"