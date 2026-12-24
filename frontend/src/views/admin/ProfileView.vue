<template>
  <div class="profile-page">
    <div class="admin-heading">
      <div>
        <span class="eyebrow">ACCOUNT</span>
        <h1>个人设置</h1>
        <p>查看账号信息并修改登录密码。建议首次登录后立即更换初始密码。</p>
      </div>
    </div>

    <div class="profile-grid">
      <section class="profile-card">
        <div class="profile-cover">
          <div class="avatar">{{ initial }}</div>
          <div class="profile-id">
            <h2>{{ auth.user?.displayName }}</h2>
            <span class="username mono">@{{ auth.user?.username }}</span>
          </div>
          <span class="role-pill" :class="{ admin: auth.isAdmin }">{{ auth.roleLabel }}</span>
        </div>
        <div class="profile-facts">
          <div><span>账号状态</span><strong class="active">启用中</strong></div>
          <div><span>最后登录</span><strong>{{ formatDate(auth.user?.lastLoginAt) }}</strong></div>
          <div><span>创建时间</span><strong>{{ formatDate(auth.user?.createdAt) }}</strong></div>
        </div>
        <div class="permission-box">
          <span class="permission-title">当前权限</span>
          <ul>
            <li><el-icon><View /></el-icon>查看全部资产、详情、统计与操作履历</li>
            <li v-if="auth.isOperator"><el-icon><EditPen /></el-icon>录入、编辑、批量修改、导入与删除资产</li>
            <li v-if="auth.isOperator"><el-icon><Setting /></el-icon>维护状态、部门、区域、位置、前缀与字段模板</li>
            <li v-if="auth.isAdmin"><el-icon><User /></el-icon>创建用户、分配角色、重置密码与停用账号</li>
            <li><el-icon><Lock /></el-icon>{{ auth.isAdmin ? '资产菜单为只读，不能修改资产' : '管理员仅负责用户管理' }}</li>
          </ul>
        </div>
      </section>

      <section class="password-card">
        <div class="password-head">
          <div>
            <h3>修改密码</h3>
            <p>修改成功后，当前会话保持登录，其他已签发令牌在有效期内仍可使用。</p>
          </div>
          <span class="shield"><el-icon><Lock /></el-icon></span>
        </div>

        <el-form ref="formRef" :model="form" :rules="rules" label-position="top" class="password-form">
          <el-form-item label="当前密码" prop="oldPassword">
            <el-input v-model="form.oldPassword" type="password" show-password autocomplete="current-password" placeholder="请输入当前密码" />
          </el-form-item>
          <el-form-item label="新密码" prop="newPassword">
            <el-input v-model="form.newPassword" type="password" show-password autocomplete="new-password" placeholder="至少 8 位，最多 72 位" />
          </el-form-item>
          <el-form-item label="确认新密码" prop="confirm">
            <el-input v-model="form.confirm" type="password" show-password autocomplete="new-password" placeholder="再次输入新密码" />
          </el-form-item>
          <div class="password-actions">
            <el-button type="primary" :loading="saving" @click="submit">确认修改</el-button>
            <el-button @click="reset">清空</el-button>
          </div>
        </el-form>

        <div class="security-note">
          <el-icon><InfoFilled /></el-icon>
          <span>密码至少 8 位。请勿使用姓名、生日、工号等易猜测信息；如怀疑泄露，请立即重置并通知管理员。</span>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { authApi } from '@/api/index.js';
import { useAuthStore } from '@/stores/auth.js';
import { formatDate } from '@/utils/index.js';

const auth = useAuthStore();
const formRef = ref(null);
const saving = ref(false);
const form = reactive({ oldPassword: '', newPassword: '', confirm: '' });

const initial = computed(() => (auth.user?.displayName || auth.user?.username || '?').slice(0, 1).toUpperCase());
const rules = {
  oldPassword: [{ required: true, message: '请输入当前密码', trigger: 'blur' }],
  newPassword: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 8, message: '密码至少 8 位', trigger: 'blur' },
    { max: 72, message: '密码不能超过 72 位', trigger: 'blur' },
  ],
  confirm: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    {
      validator: (rule, value, callback) => {
        if (value !== form.newPassword) callback(new Error('两次输入的新密码不一致'));
        else callback();
      },
      trigger: 'blur',
    },
  ],
};

function reset() {
  form.oldPassword = '';
  form.newPassword = '';
  form.confirm = '';
  formRef.value?.clearValidate?.();
}

async function submit() {
  try {
    await formRef.value.validate();
  } catch { return; }
  saving.value = true;
  try {
    await authApi.changePassword({ oldPassword: form.oldPassword, newPassword: form.newPassword });
    ElMessage.success('密码已修改');
    reset();
  } catch {
    // 拦截器提示
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.admin-heading { margin-bottom: 18px; }
.eyebrow { font-size: 9px; letter-spacing: .22em; font-weight: 700; color: var(--brand-600); }
.admin-heading h1 { margin: 8px 0 6px; font-size: 24px; letter-spacing: -.03em; color: var(--ink); }
.admin-heading p { margin: 0; font-size: 12.5px; color: var(--muted); }
.profile-grid { display: grid; grid-template-columns: 1.05fr 1fr; gap: 15px; }
.profile-card, .password-card { background: #fff; border: 1px solid var(--border); border-radius: 16px; overflow: hidden; box-shadow: var(--shadow-xs); }
.profile-cover {
  display: flex; align-items: center; gap: 14px;
  padding: 24px; background:
    radial-gradient(ellipse at 90% 0%, rgba(37, 99, 235, .16), transparent 55%),
    linear-gradient(135deg, #f8fbff, #eef5ff);
  border-bottom: 1px solid var(--border);
}
.avatar {
  width: 52px; height: 52px; border-radius: 14px;
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  color: #fff; font-size: 21px; font-weight: 700;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 7px 18px rgba(37, 99, 235, .25);
}
.profile-id { flex: 1; }
.profile-id h2 { margin: 0 0 5px; font-size: 19px; color: var(--ink); letter-spacing: -.02em; }
.username { font-size: 11px; color: var(--muted); }
.role-pill { font-size: 10.5px; color: #1d4ed8; background: #eef4fe; border: 1px solid #dbe7fd; border-radius: 999px; padding: 3px 10px; }
.role-pill.admin { color: #b45309; background: #fffbeb; border-color: #fde68a; }
.profile-facts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1px; background: var(--border); border-bottom: 1px solid var(--border); }
.profile-facts > div { background: #fff; padding: 14px 18px; display: flex; flex-direction: column; gap: 4px; }
.profile-facts span { font-size: 10.5px; color: var(--muted-light); }
.profile-facts strong { font-size: 12px; color: #334155; font-weight: 500; }
.profile-facts .active { color: #15803d; }
.permission-box { padding: 19px 22px 22px; }
.permission-title { font-size: 11px; font-weight: 600; color: #475569; letter-spacing: .04em; }
.permission-box ul { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 9px; }
.permission-box li { display: flex; align-items: flex-start; gap: 7px; font-size: 11.5px; color: var(--muted); line-height: 1.5; }
.permission-box li .el-icon { color: var(--brand-500); margin-top: 1px; flex-shrink: 0; }
.password-card { padding: 22px 24px; }
.password-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; padding-bottom: 16px; border-bottom: 1px solid var(--border); }
.password-head h3 { margin: 0; font-size: 15px; color: var(--ink); }
.password-head p { margin: 5px 0 0; font-size: 11px; color: var(--muted); line-height: 1.6; }
.shield { width: 36px; height: 36px; border-radius: 10px; background: #f0fdf4; color: #15803d; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.password-form { margin-top: 18px; max-width: 380px; }
.password-actions { display: flex; gap: 9px; margin-top: 4px; }
.security-note { display: flex; align-items: flex-start; gap: 7px; margin-top: 20px; padding-top: 14px; border-top: 1px solid var(--border); font-size: 10.5px; color: var(--muted-light); line-height: 1.6; }
.security-note .el-icon { color: var(--muted-light); margin-top: 1px; flex-shrink: 0; }
@media (max-width: 1000px) {
  .profile-grid { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .profile-facts { grid-template-columns: 1fr; }
}
</style>
