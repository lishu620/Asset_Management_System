<template>
  <div class="server-page">
    <div class="server-card">
      <div class="server-head">
        <span class="eyebrow">APP SETTINGS</span>
        <h1>服务器设置</h1>
        <p>仅 Android 独立 App 使用。网页版始终访问当前网站，不需要此设置。</p>
      </div>

      <el-alert
        v-if="!native"
        type="info"
        :closable="false"
        show-icon
        title="当前是网页版"
        description="网页版通过当前域名访问 API；只有在 Android App 中才需要配置服务器地址。"
      />

      <template v-else>
        <el-form label-position="top" @submit.prevent="save">
          <el-form-item label="服务器地址">
            <el-input
              v-model="serverOrigin"
              size="large"
              placeholder="https://192.168.31.148"
              autocapitalize="off"
              autocorrect="off"
              spellcheck="false"
              inputmode="url"
            />
            <div class="field-hint">填写协议和地址，不需要带 `/api`。服务器 IP 变更时在这里修改。</div>
          </el-form-item>
        </el-form>

        <div class="server-actions">
          <el-button :loading="testing" @click="testConnection">测试连接</el-button>
          <el-button type="primary" :loading="saving" @click="save">保存并重新登录</el-button>
        </div>

        <el-alert
          v-if="testResult"
          :type="testResult.ok ? 'success' : 'error'"
          :title="testResult.text"
          :closable="false"
          show-icon
          class="test-result"
        />

        <div class="server-help">
          <h2>HTTPS 证书</h2>
          <p>
            服务器使用内网 CA 证书。首次在新手机使用时，请先下载并安装 CA，否则浏览器或 App
            会提示证书不受信任。
          </p>
          <a class="ca-link" :href="caUrl" target="_blank" rel="noopener">
            <el-icon><Download /></el-icon>
            下载 CA 证书（ams-ca.crt）
          </a>
          <p class="muted">Android：设置 → 安全 → 加密与凭据 → 安装证书 → CA 证书，选择下载的文件。</p>
          <p class="muted">切换服务器后，旧服务器的离线草稿不会显示；如需上传，请切换回旧地址。</p>
        </div>

        <div class="server-foot">
          <span>默认地址：{{ defaultOrigin }}</span>
          <el-button text @click="reset">恢复默认</el-button>
        </div>
      </template>

      <div class="server-back">
        <el-button text @click="goBack">
          <el-icon><ArrowLeft /></el-icon>
          {{ native ? '返回' : '返回台账' }}
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  DEFAULT_SERVER_ORIGIN, SERVER_ORIGIN_KEY, getServerOrigin, isNativeApp,
  normalizeServerOrigin, setServerOrigin,
} from '@/utils/runtime.js';

const router = useRouter();
const native = isNativeApp;
const defaultOrigin = normalizeServerOrigin(DEFAULT_SERVER_ORIGIN);
const serverOrigin = ref(getServerOrigin() || defaultOrigin);
const testing = ref(false);
const saving = ref(false);
const testResult = ref(null);

const caUrl = computed(() => {
  try {
    return `${normalizeServerOrigin(serverOrigin.value)}/ams-ca.crt`;
  } catch {
    return `${defaultOrigin}/ams-ca.crt`;
  }
});

async function testConnection() {
  let origin;
  try {
    origin = normalizeServerOrigin(serverOrigin.value);
  } catch (err) {
    ElMessage.warning(err.message);
    return;
  }
  if (!origin.startsWith('https://')) {
    ElMessage.warning('Android App 只支持 HTTPS 服务器地址');
    return;
  }
  testing.value = true;
  testResult.value = null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(`${origin}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.ok) throw new Error(`服务器返回 ${response.status}`);
    testResult.value = { ok: true, text: `连接成功：${origin}` };
  } catch (err) {
    testResult.value = {
      ok: false,
      text: `连接失败：${err.name === 'AbortError' ? '请求超时' : (err.message || '请检查地址、网络和证书')}`,
    };
  } finally {
    testing.value = false;
  }
}

function save() {
  let origin;
  try {
    origin = setServerOrigin(serverOrigin.value);
  } catch (err) {
    ElMessage.warning(err.message || '服务器地址无效');
    return;
  }
  saving.value = true;
  localStorage.removeItem('asset_token');
  localStorage.removeItem('asset_user_cache_v1');
  ElMessage.success(`服务器已设置为 ${origin}，请重新登录`);
  setTimeout(() => {
    window.location.replace('/login');
  }, 300);
}

function reset() {
  localStorage.removeItem(SERVER_ORIGIN_KEY);
  serverOrigin.value = defaultOrigin;
  ElMessage.info('已恢复默认服务器地址，保存后生效');
}

function goBack() {
  if (window.history.length > 1) router.back();
  else router.push('/');
}
</script>

<style scoped>
.server-page {
  min-height: 100dvh; display: flex; align-items: center; justify-content: center;
  padding: 24px 16px calc(24px + env(safe-area-inset-bottom, 0px));
  background: linear-gradient(160deg, #edf3ff 0%, #f8fafc 55%, #eef7f6 100%);
}
.server-card {
  width: min(520px, 100%); padding: 26px 26px 18px; border-radius: 16px;
  background: #fff; border: 1px solid var(--border); box-shadow: 0 18px 48px rgba(15, 23, 42, 0.1);
}
.server-head .eyebrow { font-size: 9px; letter-spacing: 0.22em; color: var(--brand-600); font-weight: 700; }
.server-head h1 { margin: 7px 0 6px; font-size: 23px; letter-spacing: -0.03em; color: var(--ink); }
.server-head p { margin: 0 0 18px; font-size: 12px; line-height: 1.65; color: var(--muted); }
.server-card :deep(.el-input__wrapper) { min-height: 46px; }
.server-card :deep(.el-input__inner) { font-size: 16px; }
.field-hint { font-size: 10.5px; color: var(--muted-light); line-height: 1.5; margin-top: 5px; }
.server-actions { display: flex; gap: 8px; margin-top: 6px; }
.server-actions .el-button { flex: 1; min-height: 44px; }
.test-result { margin-top: 14px; }
.server-help {
  margin-top: 18px; padding: 14px; border: 1px solid #dbeafe; border-radius: 10px;
  background: #f8fbff;
}
.server-help h2 { margin: 0 0 5px; font-size: 13px; color: var(--ink); }
.server-help p { margin: 0 0 8px; font-size: 11.5px; line-height: 1.65; color: #475569; }
.server-help .muted { color: var(--muted-light); margin: 8px 0 0; }
.ca-link {
  display: inline-flex; align-items: center; gap: 5px; font-size: 12px;
  color: var(--brand-600); text-decoration: none; font-weight: 600;
}
.server-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin-top: 14px; font-size: 10.5px; color: var(--muted-light); word-break: break-all;
}
.server-back { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--border); }
@media (max-width: 480px) {
  .server-page { padding: 12px; align-items: flex-start; }
  .server-card { padding: 20px 16px 12px; border-radius: 12px; }
}
</style>