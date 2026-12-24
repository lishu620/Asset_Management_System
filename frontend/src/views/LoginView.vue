<template>
  <div class="login-page">
    <section class="brand-panel">
      <div class="brand-top">
        <span class="brand-mark"><i /><i /><i /><i /></span>
        <div>
          <strong>资产台账</strong>
          <small>ASSET LEDGER</small>
        </div>
      </div>

      <div class="brand-copy">
        <span class="eyebrow">INTERNAL ASSET MANAGEMENT</span>
        <h1>让每一台资产<br />都有迹可循</h1>
        <p>统一台账、唯一编号、动态状态与完整操作履历，为全公司资产提供清晰、可信的单一事实来源。</p>
      </div>

      <div class="feature-list">
        <div class="feature">
          <span class="feature-icon"><el-icon><View /></el-icon></span>
          <div><strong>访客即查</strong><small>无需登录查看全部资产、照片与统计</small></div>
        </div>
        <div class="feature">
          <span class="feature-icon"><el-icon><Ticket /></el-icon></span>
          <div><strong>编号唯一</strong><small>内部编号为唯一主值，多前缀自动流水</small></div>
        </div>
        <div class="feature">
          <span class="feature-icon"><el-icon><Clock /></el-icon></span>
          <div><strong>全程留痕</strong><small>状态、归属与资产组变更均记入履历</small></div>
        </div>
      </div>

      <div class="panel-foot">仅限公司内网访问 · 数据不对外公开</div>
    </section>

    <section class="form-panel">
      <router-link to="/" class="back-link">
        <el-icon><ArrowLeft /></el-icon>
        返回公开台账
      </router-link>

      <div class="login-card fade-up">
        <div class="login-heading">
          <span class="login-badge">SIGN IN</span>
          <h2>登录管理控制台</h2>
          <p>操作员可录入与维护资产，管理员负责用户管理。访客无需登录。</p>
        </div>

        <el-form ref="formRef" :model="form" :rules="rules" label-position="top" @submit.prevent="submit">
          <el-form-item label="账号" prop="username">
            <el-input
              v-model="form.username"
              size="large"
              placeholder="请输入用户名"
              autocomplete="username"
              @keyup.enter="submit"
            >
              <template #prefix><el-icon><User /></el-icon></template>
            </el-input>
          </el-form-item>
          <el-form-item label="密码" prop="password">
            <el-input
              v-model="form.password"
              size="large"
              type="password"
              show-password
              placeholder="请输入密码"
              autocomplete="current-password"
              @keyup.enter="submit"
            >
              <template #prefix><el-icon><Lock /></el-icon></template>
            </el-input>
          </el-form-item>

          <el-button type="primary" size="large" class="submit-btn" :loading="loading" @click="submit">
            登录
            <el-icon class="el-icon--right"><Right /></el-icon>
          </el-button>
        </el-form>

        <div class="login-note">
          <el-icon><InfoFilled /></el-icon>
          首次登录后请尽快在“个人设置”中修改初始密码
        </div>

        <router-link v-if="native" to="/server-settings" class="server-settings-link">
          <el-icon><Setting /></el-icon>
          服务器设置
        </router-link>
      </div>

      <p class="copyright">© {{ year }} 资产台账 · 内网版</p>
    </section>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '@/stores/auth.js';
import { isNativeApp } from '@/utils/runtime.js';

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();
const native = isNativeApp;

const formRef = ref(null);
const loading = ref(false);
const year = new Date().getFullYear();
const savedUsername = localStorage.getItem('last_username') || '';
const form = reactive({ username: savedUsername, password: '' });
const rules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
};

async function submit() {
  if (loading.value) return;
  try {
    await formRef.value.validate();
  } catch {
    return;
  }
  loading.value = true;
  try {
    const user = await auth.login(form.username.trim(), form.password);
    localStorage.setItem('last_username', form.username.trim());
    ElMessage.success(`欢迎回来，${user.displayName}`);
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/admin/assets';
    router.replace(redirect.startsWith('/admin') ? redirect : '/admin/assets');
  } catch {
    // 请求拦截器统一提示
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.login-page { min-height: 100vh; display: flex; background: #f6f8fc; }
.brand-panel {
  position: relative;
  width: 46%;
  max-width: 720px;
  padding: 46px 56px;
  display: flex;
  flex-direction: column;
  color: #e5eefc;
  background:
    radial-gradient(circle at 78% 18%, rgba(59, 130, 246, 0.34), transparent 38%),
    radial-gradient(circle at 15% 85%, rgba(20, 184, 166, 0.16), transparent 45%),
    linear-gradient(160deg, #081a36 0%, #0e2a54 55%, #0a1d3d 100%);
  overflow: hidden;
}
.brand-panel::before {
  content: "";
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(148, 197, 255, 0.055) 1px, transparent 1px),
    linear-gradient(90deg, rgba(148, 197, 255, 0.055) 1px, transparent 1px);
  background-size: 46px 46px;
  mask-image: linear-gradient(180deg, rgba(0,0,0,.7), transparent 80%);
  pointer-events: none;
}
.brand-panel::after {
  content: "";
  position: absolute;
  width: 420px; height: 420px;
  right: -160px; bottom: -190px;
  border-radius: 50%;
  border: 1px solid rgba(96, 165, 250, 0.18);
  box-shadow: 0 0 0 60px rgba(59, 130, 246, 0.03), 0 0 0 120px rgba(59, 130, 246, 0.02);
}
.brand-top { display: flex; align-items: center; gap: 12px; position: relative; z-index: 1; }
.brand-mark {
  width: 38px; height: 38px; border-radius: 11px;
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  display: grid; grid-template-columns: 1fr 1fr; gap: 3px; padding: 9px;
  box-shadow: 0 6px 20px rgba(37, 99, 235, 0.4);
}
.brand-mark i { background: #fff; border-radius: 2px; }
.brand-mark i:nth-child(2), .brand-mark i:nth-child(3) { opacity: .62; }
.brand-mark i:nth-child(4) { opacity: .35; }
.brand-top strong { display: block; color: #fff; font-size: 17px; letter-spacing: .03em; }
.brand-top small { display: block; color: rgba(191, 219, 254, 0.55); font-size: 9px; letter-spacing: .24em; margin-top: 3px; }
.brand-copy { margin-top: 13vh; position: relative; z-index: 1; }
.eyebrow { font-size: 10px; letter-spacing: .3em; color: #7dd3fc; font-weight: 600; }
.brand-copy h1 {
  margin: 18px 0 20px;
  font-size: clamp(34px, 3.2vw, 46px);
  line-height: 1.24;
  letter-spacing: -.03em;
  color: #fff;
  font-weight: 650;
}
.brand-copy p { max-width: 420px; margin: 0; color: rgba(203, 223, 252, 0.72); font-size: 14px; line-height: 1.85; }
.feature-list { display: flex; flex-direction: column; gap: 18px; margin-top: 44px; position: relative; z-index: 1; }
.feature { display: flex; align-items: flex-start; gap: 13px; }
.feature-icon {
  width: 34px; height: 34px; flex-shrink: 0; border-radius: 9px;
  display: flex; align-items: center; justify-content: center;
  background: rgba(59, 130, 246, .16); color: #93c5fd; border: 1px solid rgba(147, 197, 253, .18);
}
.feature strong { display: block; color: #e8f1ff; font-size: 13.5px; font-weight: 600; }
.feature small { display: block; color: rgba(186, 210, 243, .6); font-size: 12px; margin-top: 4px; }
.panel-foot { margin-top: auto; padding-top: 30px; font-size: 11px; color: rgba(148, 181, 227, .45); letter-spacing: .04em; position: relative; z-index: 1; }
.form-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;
  position: relative;
}
.back-link {
  position: absolute; top: 34px; right: 40px;
  display: inline-flex; align-items: center; gap: 5px;
  font-size: 12.5px; color: var(--muted);
  padding: 7px 11px; border-radius: 8px;
}
.back-link:hover { color: var(--brand-600); background: #eef4fe; }
.login-card {
  width: min(410px, 100%);
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 20px;
  padding: 36px 36px 30px;
  box-shadow: 0 24px 70px rgba(15, 35, 78, 0.09);
}
.login-heading { margin-bottom: 26px; }
.login-badge {
  display: inline-block; font-size: 9px; letter-spacing: .22em; font-weight: 700;
  color: var(--brand-600); background: #eef4fe; border-radius: 5px; padding: 3px 7px;
}
.login-heading h2 { margin: 14px 0 8px; font-size: 24px; letter-spacing: -.02em; color: var(--ink); }
.login-heading p { margin: 0; color: var(--muted); font-size: 12.5px; line-height: 1.7; }
.submit-btn { width: 100%; height: 44px; margin-top: 6px; font-size: 14px; letter-spacing: .04em; }
.login-note {
  display: flex; align-items: center; gap: 6px;
  margin-top: 22px; padding-top: 16px; border-top: 1px solid var(--border);
  color: var(--muted-light); font-size: 11.5px;
}
.copyright { margin: 24px 0 0; font-size: 11px; color: var(--muted-light); }
.server-settings-link {
  display: inline-flex; align-items: center; gap: 5px;
  margin-top: 14px; font-size: 11.5px; color: var(--muted);
}
.server-settings-link:hover { color: var(--brand-600); }
@media (max-width: 980px) {
  .brand-panel { display: none; }
  .form-panel { padding: 24px; }
  .login-card { padding: 30px 24px; }
  .back-link { top: 20px; right: 20px; }
}
</style>
