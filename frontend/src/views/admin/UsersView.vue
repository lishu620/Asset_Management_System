<template>
  <div class="users-page">
    <div class="admin-heading">
      <div>
        <span class="eyebrow">ACCESS CONTROL</span>
        <h1>用户管理</h1>
        <p>管理员负责创建账号、分配角色、重置密码与停用账号；不参与资产数据维护。</p>
      </div>
      <el-button type="primary" @click="openCreate">
        <el-icon><Plus /></el-icon>新建用户
      </el-button>
    </div>

    <div class="filter-card user-filter">
      <el-input
        v-model="keyword"
        class="user-search"
        clearable
        placeholder="搜索用户名或显示名称"
      >
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <el-select v-model="roleFilter" clearable placeholder="全部角色" style="width: 140px">
        <el-option label="管理员" value="ADMIN" />
        <el-option label="操作员" value="OPERATOR" />
      </el-select>
    </div>

    <div class="table-card">
      <el-table v-loading="loading" :data="users" class="users-table" row-key="id">
        <el-table-column label="用户" min-width="220">
          <template #default="{ row }">
            <div class="user-cell">
              <span class="avatar" :class="{ admin: row.role === 'ADMIN' }">{{ initial(row) }}</span>
              <div class="user-text">
                <div class="user-name">
                  {{ row.displayName }}
                  <span v-if="row.id === auth.user?.id" class="self-tag">当前账号</span>
                </div>
                <span class="username mono">@{{ row.username }}</span>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="角色" width="120">
          <template #default="{ row }">
            <el-tag size="small" :type="row.role === 'ADMIN' ? 'warning' : 'primary'" effect="light">
              {{ row.role === 'ADMIN' ? '管理员' : '操作员' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100" align="center">
          <template #default="{ row }">
            <el-switch
              :model-value="row.isActive"
              size="small"
              :disabled="row.id === auth.user?.id"
              @change="toggleActive(row, $event)"
            />
          </template>
        </el-table-column>
        <el-table-column label="最后登录" width="160">
          <template #default="{ row }"><span class="time-text">{{ formatDate(row.lastLoginAt) }}</span></template>
        </el-table-column>
        <el-table-column label="创建时间" width="160">
          <template #default="{ row }"><span class="time-text">{{ formatDate(row.createdAt) }}</span></template>
        </el-table-column>
        <el-table-column label="操作" width="200" align="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
            <el-button link size="small" @click="openReset(row)">重置密码</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <div class="empty-block">
            <el-icon class="icon"><User /></el-icon>
            <h4>暂无用户</h4>
            <p>点击“新建用户”创建操作员或管理员账号。</p>
          </div>
        </template>
      </el-table>
      <div class="table-footer">
        <span class="summary">共 {{ total }} 个账号</span>
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :total="total"
          :page-sizes="[10, 20, 50]"
          layout="sizes, prev, pager, next"
          background
          @current-change="load"
          @size-change="onSizeChange"
        />
      </div>
    </div>

    <el-dialog v-model="createVisible" title="新建用户" width="500px" :close-on-click-modal="false">
      <el-form ref="createRef" :model="createForm" :rules="createRules" label-position="top">
        <div class="form-grid">
          <el-form-item label="用户名" prop="username">
            <el-input v-model="createForm.username" maxlength="32" placeholder="登录账号，创建后不可修改" />
          </el-form-item>
          <el-form-item label="显示名称" prop="displayName">
            <el-input v-model="createForm.displayName" maxlength="64" placeholder="例如：张伟" />
          </el-form-item>
        </div>
        <el-form-item label="初始密码" prop="password">
          <el-input v-model="createForm.password" type="password" show-password maxlength="72" placeholder="至少 8 位" />
        </el-form-item>
        <el-form-item label="角色" prop="role">
          <el-radio-group v-model="createForm.role">
            <el-radio-button value="OPERATOR">操作员</el-radio-button>
            <el-radio-button value="ADMIN">管理员</el-radio-button>
          </el-radio-group>
          <p class="form-hint">操作员维护资产与配置；管理员只读资产并管理用户。</p>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="createUser">创建</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="editVisible" title="编辑用户" width="500px" :close-on-click-modal="false">
      <el-form ref="editRef" :model="editForm" label-position="top">
        <el-form-item label="用户名">
          <el-input :model-value="editingUser?.username" disabled />
        </el-form-item>
        <el-form-item label="显示名称">
          <el-input v-model="editForm.displayName" maxlength="64" />
        </el-form-item>
        <el-form-item label="角色">
          <el-radio-group v-model="editForm.role" :disabled="editingUser?.id === auth.user?.id">
            <el-radio-button value="OPERATOR">操作员</el-radio-button>
            <el-radio-button value="ADMIN">管理员</el-radio-button>
          </el-radio-group>
          <p v-if="editingUser?.id === auth.user?.id" class="form-hint">不能修改自己的角色或停用当前账号。</p>
        </el-form-item>
        <el-form-item label="账号状态">
          <el-switch v-model="editForm.isActive" :disabled="editingUser?.id === auth.user?.id" />
          <span class="form-hint inline">停用后该账号将无法登录</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveEdit">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="resetVisible" title="重置密码" width="440px" :close-on-click-modal="false">
      <p class="reset-tip">
        正在为 <strong>{{ editingUser?.displayName }}</strong>（@{{ editingUser?.username }}）设置新密码。
      </p>
      <el-form ref="resetRef" :model="resetForm" :rules="resetRules" label-position="top">
        <el-form-item label="新密码" prop="password">
          <el-input v-model="resetForm.password" type="password" show-password maxlength="72" placeholder="至少 8 位" />
        </el-form-item>
        <el-form-item label="确认新密码" prop="confirm">
          <el-input v-model="resetForm.confirm" type="password" show-password maxlength="72" placeholder="再次输入" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="resetVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="resetPassword">重置密码</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { userApi } from '@/api/index.js';
import { useAuthStore } from '@/stores/auth.js';
import { formatDate } from '@/utils/index.js';

const auth = useAuthStore();
const users = ref([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const keyword = ref('');
const roleFilter = ref('');
const loading = ref(false);
const saving = ref(false);

const createVisible = ref(false);
const editVisible = ref(false);
const resetVisible = ref(false);
const editingUser = ref(null);
const createRef = ref(null);
const editRef = ref(null);
const resetRef = ref(null);

const createForm = reactive({ username: '', displayName: '', password: '', role: 'OPERATOR' });
const editForm = reactive({ displayName: '', role: 'OPERATOR', isActive: true });
const resetForm = reactive({ password: '', confirm: '' });

const usernamePattern = /^[a-z0-9][a-z0-9_.-]{2,31}$/;
const createRules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    { pattern: usernamePattern, message: '3-32 位小写字母、数字、点、下划线或中划线', trigger: 'blur' },
  ],
  displayName: [{ required: true, message: '请输入显示名称', trigger: 'blur' }],
  password: [
    { required: true, message: '请输入初始密码', trigger: 'blur' },
    { min: 8, message: '密码至少 8 位', trigger: 'blur' },
  ],
  role: [{ required: true, message: '请选择角色', trigger: 'change' }],
};
const resetRules = {
  password: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 8, message: '密码至少 8 位', trigger: 'blur' },
  ],
  confirm: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    {
      validator: (rule, value, callback) => {
        if (value !== resetForm.password) callback(new Error('两次输入的密码不一致'));
        else callback();
      },
      trigger: 'blur',
    },
  ],
};

function initial(row) {
  return (row.displayName || row.username || '?').slice(0, 1).toUpperCase();
}

let keywordTimer = null;
watch(keyword, () => {
  clearTimeout(keywordTimer);
  keywordTimer = setTimeout(() => { page.value = 1; load(); }, 300);
});
watch(roleFilter, () => { page.value = 1; load(); });

async function load() {
  loading.value = true;
  try {
    const data = await userApi.list({
      keyword: keyword.value.trim() || undefined,
      role: roleFilter.value || undefined,
      page: page.value,
      pageSize: pageSize.value,
    });
    users.value = data.items;
    total.value = data.total;
  } finally {
    loading.value = false;
  }
}

function onSizeChange() {
  page.value = 1;
  load();
}

function openCreate() {
  createForm.username = '';
  createForm.displayName = '';
  createForm.password = '';
  createForm.role = 'OPERATOR';
  createVisible.value = true;
  createRef.value?.clearValidate?.();
}

async function createUser() {
  try {
    await createRef.value.validate();
  } catch { return; }
  saving.value = true;
  try {
    await userApi.create({ ...createForm, username: createForm.username.trim() });
    ElMessage.success('用户已创建');
    createVisible.value = false;
    await load();
  } catch {
    // 拦截器提示
  } finally {
    saving.value = false;
  }
}

function openEdit(row) {
  editingUser.value = row;
  editForm.displayName = row.displayName;
  editForm.role = row.role;
  editForm.isActive = row.isActive;
  editVisible.value = true;
}

async function saveEdit() {
  if (!editForm.displayName.trim()) {
    ElMessage.warning('显示名称不能为空');
    return;
  }
  saving.value = true;
  try {
    await userApi.update(editingUser.value.id, {
      displayName: editForm.displayName.trim(),
      role: editForm.role,
      isActive: editForm.isActive,
    });
    ElMessage.success('用户已更新');
    editVisible.value = false;
    await load();
  } catch {
    // 拦截器提示
  } finally {
    saving.value = false;
  }
}

async function toggleActive(row, value) {
  try {
    await userApi.update(row.id, { isActive: value });
    row.isActive = value;
    ElMessage.success(value ? '账号已启用' : '账号已停用');
  } catch {
    // 拦截器提示
  }
}

function openReset(row) {
  editingUser.value = row;
  resetForm.password = '';
  resetForm.confirm = '';
  resetVisible.value = true;
  resetRef.value?.clearValidate?.();
}

async function resetPassword() {
  try {
    await resetRef.value.validate();
  } catch { return; }
  saving.value = true;
  try {
    await userApi.resetPassword(editingUser.value.id, resetForm.password);
    ElMessage.success('密码已重置');
    resetVisible.value = false;
  } catch {
    // 拦截器提示
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.admin-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; margin-bottom: 18px; }
.eyebrow { font-size: 9px; letter-spacing: .22em; font-weight: 700; color: var(--brand-600); }
.admin-heading h1 { margin: 8px 0 6px; font-size: 24px; letter-spacing: -.03em; color: var(--ink); }
.admin-heading p { margin: 0; font-size: 12.5px; color: var(--muted); }
.user-filter { display: flex; align-items: center; gap: 10px; padding: 13px 16px; }
.user-search { width: 300px; }
.user-cell { display: flex; align-items: center; gap: 10px; }
.avatar {
  width: 34px; height: 34px; border-radius: 9px; flex-shrink: 0;
  background: #eef4fe; color: var(--brand-700);
  display: flex; align-items: center; justify-content: center;
  font-size: 13px; font-weight: 700;
}
.avatar.admin { background: #fff7e6; color: #b45309; }
.user-text { min-width: 0; }
.user-name { font-size: 13px; color: var(--ink); font-weight: 500; display: flex; align-items: center; gap: 7px; }
.self-tag { font-size: 9.5px; color: #15803d; background: #f0fdf4; border: 1px solid #dcfce7; border-radius: 4px; padding: 0 5px; font-weight: 400; }
.username { display: block; font-size: 10.5px; color: var(--muted-light); margin-top: 2px; }
.time-text { font-size: 11.5px; color: var(--muted); }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
.form-hint { font-size: 10.5px; color: var(--muted-light); line-height: 1.6; margin-top: 6px; }
.form-hint.inline { margin: 0 0 0 10px; }
.reset-tip { margin: 0 0 16px; font-size: 12.5px; color: var(--muted); background: #f8fafc; border: 1px solid #eef2f7; border-radius: 8px; padding: 10px 12px; }
.reset-tip strong { color: var(--ink); }
@media (max-width: 760px) {
  .admin-heading { flex-direction: column; align-items: flex-start; }
  .user-filter { flex-direction: column; align-items: stretch; }
  .user-search { width: 100%; }
  .form-grid { grid-template-columns: 1fr; }
}
</style>
