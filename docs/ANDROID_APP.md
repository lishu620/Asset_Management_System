# Android 独立 App

## 当前产物

- 安装包：`release/AMS-Android-1.5.apk`（已被 `.gitignore` 忽略）
- 包名：`com.mlishu.ams`
- 版本：`1.5` / versionCode `2`
- 默认服务器：`https://192.168.31.148`
- 签名：使用本机生成的 release keystore，APK v2 签名已验证
- 签名证书 SHA-256：`bbfff96763ff58cdd15a1df7b83db811b381ae5b31c787eae702443a8fd917b7`
- 1.5 新增：区域/位置 Excel 批量维护、位置门牌号、资产删除后列表立即移除（避免弱网缓存回显）

安装包 SHA-256 见 `release/AMS-Android-1.5.apk.sha256`：

```text
68f9addf78721e3118e45481ace89dc8fa1b95d238b07513eba53db73dbec3ec
```

服务器下载地址（内网）：

```text
http://192.168.31.148/downloads/AMS-Android-1.5.apk
https://192.168.31.148/downloads/AMS-Android-1.5.apk
```

## 技术方案

Capacitor 8 + 现有 Vue 构建产物：

- 前端静态资源打进 APK，**断网冷启动也能打开**
- 使用固定本地 Origin `https://localhost`，离线草稿按 App 本地 Origin 存储；服务器 IP 变化不会导致草稿丢失
- 继续复用现有 IndexedDB 离线队列、照片和自动上传逻辑
- 原生能力：
  - 相机：`@capacitor/camera`
  - 网络状态：`@capacitor/network`，恢复网络自动触发上传
  - 导出文件分享：`@capacitor/filesystem` + `@capacitor/share`
  - Android 返回键：关闭弹层，否则返回/退出
- 与网页区别：
  - 手机打印仍走 WebView，能力有限
  - Excel 导出通过系统“保存/分享”完成
  - 不支持浏览器 PWA 的 Service Worker（不需要，资源已在 APK 内）

## 服务器设置

App 登录页有“服务器设置”入口，登录后也可从右上角用户菜单进入。

- 地址示例：`https://192.168.31.148`
- 不需要填写 `/api`
- 服务器 IP 变化后：
  1. 在服务器上重签证书：`sudo bash scripts/setup-https.sh <新IP>`
  2. 在 App 的“服务器设置”中改为新地址
  3. 保存后需要重新登录
- 切换服务器后，旧服务器的离线草稿不会显示；切回旧地址可继续处理
- App 内置了内网 CA，可在 IP/证书变化后继续信任同一 CA 签发的服务器证书

## HTTPS / CA

- App 内置 CA：`android/app/src/main/res/raw/ams_ca.cer`
- Android 网络安全配置：`android/app/src/main/res/xml/network_security_config.xml`
- App 只允许 HTTPS，不允许明文 HTTP
- 如果重新生成 CA（不是仅重签服务器证书），需要替换 `ams_ca.cer` 并重新构建 App

## 构建环境

当前机器已安装：

- JDK 21：`C:/Program Files/Eclipse Adoptium/jdk-21.0.13.10002-hotspot`
- Android SDK：`C:/Users/mlish/AppData/Local/Android/Sdk`
  - Platform 36
  - Build-Tools 36.0.0
  - Platform-Tools
- SDK 路径写在 `frontend/android/local.properties`（该文件不提交）

## 重新构建

```bash
cd frontend
npm install
npm run build
npx cap sync android

cd android
# Windows：
set JAVA_HOME=C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot
set ANDROID_HOME=C:\Users\mlish\AppData\Local\Android\Sdk
gradlew.bat assembleRelease
```

产物：

```text
frontend/android/app/build/outputs/apk/release/app-release.apk
```

复制到发布目录：

```bash
copy frontend\android\app\build\outputs\apk\release\app-release.apk release\AMS-Android-1.5.apk
```

## 签名与升级

签名文件：

```text
frontend/android/ams-release.keystore
frontend/android/keystore.properties   # 包含密码，已 gitignore，务必离线备份
```

**必须长期备份这两个文件。** 后续版本只有使用同一 keystore、同一包名签名，才能覆盖安装并保留 App 内的离线草稿。丢失 keystore 后只能卸载重装，App 本地数据会一起丢失。

每次发布新版本：

1. 修改 `android/app/build.gradle` 中的 `versionCode`（递增）和 `versionName`
2. 重新构建
3. 用同一个 APK 签名覆盖安装

## 安装

1. 将 `AMS-Android-1.5.apk` 传到 Android 手机。
2. 允许“安装未知来源应用”。
3. 安装后打开，使用操作员账号登录。
4. 首次使用建议在线打开一次，联网加载基础数据；之后可断网新增资产。
5. 离线草稿在 App 内“离线上传”查看；联网自动上传，也可手动重试。

## 已知限制

- 开发机没有连接 Android 真机或模拟器，**尚未做真机验收**；首次安装后请重点验证相机、登录、离线保存和自动上传。
- App 关闭时不会后台自动上传；重新打开 App 或保持页面打开时才会触发。
- Android 打印（`window.print`）能力有限；建议在桌面网页打印。
- 没有上架 Google Play / 国内应用商店；当前为内部签名 APK。
- App 升级需要重新分发 APK；浏览器 PWA 则可自动更新。