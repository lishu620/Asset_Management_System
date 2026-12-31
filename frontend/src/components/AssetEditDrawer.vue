<template>
  <el-drawer
    :model-value="modelValue"
    :size="isMobile ? '100%' : '780px'"
    :class="['asset-edit-drawer', { 'is-mobile': isMobile }]"
    append-to-body
    :close-on-click-modal="false"
    :before-close="handleBeforeClose"
    @update:model-value="handleVisible"
  >
    <template #header>
      <div class="edit-heading">
        <span class="eyebrow">{{ isEdit ? 'EDIT ASSET' : isDraft ? 'OFFLINE DRAFT' : 'NEW ASSET' }}</span>
        <div class="heading-line">
          <h3>{{ isEdit ? '编辑资产' : isDraft ? '编辑离线草稿' : '新增资产' }}</h3>
          <span v-if="isEdit && detail" class="head-code mono">{{ detail.internalCode }}</span>
          <span v-if="draftRecord?.remoteInternalCode" class="head-code mono">{{ draftRecord.remoteInternalCode }}</span>
          <span v-if="isEdit && detail?.group" class="group-tip">
            <el-icon><Collection /></el-icon>{{ detail.group.name }}
          </span>
          <button
            v-if="isMobile"
            type="button"
            class="mobile-camera-btn"
            :disabled="loading || uploadingPhoto || allPhotos.length >= 20"
            @click="takePhoto"
          >
            <el-icon><Camera /></el-icon>
            拍照
          </button>
        </div>
      </div>
    </template>

    <div v-loading="loading" class="edit-body">
      <el-alert
        v-if="isDraft"
        class="offline-form-alert"
        type="info"
        :closable="false"
        show-icon
        title="这是一条保存在手机上的离线草稿"
        :description="draftRecord?.remoteAssetId ? '资产已在服务器创建，剩余照片将在联网后继续上传。' : '保存后仍可在“离线上传”中继续修改；联网后会自动上传。'"
      />
      <el-alert
        v-else-if="!offline.online"
        class="offline-form-alert"
        type="warning"
        :closable="false"
        show-icon
        title="当前离线，录入内容会先保存在本机"
        description="保持页面打开并恢复网络时会自动上传，也可在“离线上传”中手动上传。自动编号将在上传时由服务器生成。"
      />
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
        class="asset-form"
        scroll-to-error
        :validate-on-rule-change="false"
        @submit.prevent
      >
        <section class="form-section section-basic">
          <div class="form-section-title">
            <span class="step-badge">1</span>
            <span>基础信息</span>
            <small>{{ isEdit ? '修改后将记入操作履历' : '录入资产主数据' }}</small>
          </div>

          <div class="form-grid">
            <el-form-item label="资产名称" prop="name" class="span-2">
              <el-input v-model="form.name" maxlength="128" show-word-limit placeholder="例如：财务部主机 — 张伟" />
            </el-form-item>

            <el-form-item label="资产类型" prop="typeId">
              <el-select v-model="form.typeId" placeholder="选择类型" popper-class="asset-form-popper" style="width: 100%">
                <el-option
                  v-for="t in typeOptions"
                  :key="t.id"
                  :label="t.isActive ? t.name : `${t.name}（已停用）`"
                  :value="t.id"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="资产状态" prop="statusId">
              <el-select v-model="form.statusId" placeholder="选择状态" popper-class="asset-form-popper" style="width: 100%">
                <el-option v-for="s in statusOptions" :key="s.id" :label="s.isActive ? s.name : `${s.name}（已停用）`" :value="s.id">
                  <span class="status-option-dot" :style="{ background: s.color }" />{{ s.name }}
                </el-option>
              </el-select>
            </el-form-item>

            <el-form-item v-if="!isEdit" label="内部编号方式" class="span-2">
              <div class="code-mode">
                <el-select
                  v-if="isMobile"
                  v-model="form.mode"
                  class="mobile-mode-select"
                  popper-class="asset-form-popper"
                  @change="modeChanged"
                >
                  <el-option label="系统自动生成" value="auto" />
                  <el-option label="前缀 + 数字后缀" value="suffix" />
                  <el-option label="填写完整编号" value="manual" />
                </el-select>
                <el-radio-group v-else v-model="form.mode" @change="modeChanged">
                  <el-radio-button value="auto">系统自动生成</el-radio-button>
                  <el-radio-button value="suffix">前缀 + 后缀</el-radio-button>
                  <el-radio-button value="manual">完整编号</el-radio-button>
                </el-radio-group>
                <div v-if="form.mode !== 'manual'" class="code-input-row">
                  <el-form-item prop="prefixId" class="inline-form-item">
                    <el-select
                      v-model="form.prefixId"
                      placeholder="选择编号前缀"
                      popper-class="asset-form-popper"
                      style="width: 100%"
                      :disabled="!activePrefixes.length"
                    >
                      <el-option
                        v-for="p in prefixes"
                        :key="p.id"
                        :label="`${p.prefix} · ${p.name}`"
                        :value="p.id"
                        :disabled="!p.isActive"
                      >
                        <div class="prefix-option">
                          <span>{{ p.prefix }} · {{ p.name }}</span>
                          <small>{{ p.isActive ? `下一个 ${p.preview}` : '已停用' }}</small>
                        </div>
                      </el-option>
                    </el-select>
                  </el-form-item>
                  <el-form-item v-if="form.mode === 'suffix'" prop="internalCodeSuffix" class="suffix-item">
                    <el-input
                      v-model="form.internalCodeSuffix"
                      placeholder="只填数字，如 0044"
                      maxlength="10"
                      inputmode="numeric"
                      enterkeyhint="done"
                      @input="onSuffixInput"
                    />
                  </el-form-item>
                  <span class="prefix-preview mono">
                    {{ form.mode === 'suffix' ? `预计编号 ${suffixPreview}` : `预计编号 ${selectedPrefix?.preview || '—'}` }}
                  </span>
                </div>
                <el-form-item v-else prop="internalCode" class="inline-form-item">
                  <el-input
                    :model-value="form.internalCode"
                    placeholder="例如：ZC0012、BG-DN-0044、IN-20-06-069(计算)"
                    maxlength="64"
                    autocapitalize="characters"
                    autocorrect="off"
                    spellcheck="false"
                    enterkeyhint="done"
                    @update:model-value="onInternalCodeInput"
                  />
                </el-form-item>
                <div v-if="form.mode === 'suffix'" class="field-hint">
                  只填数字后缀，系统会拼接所选前缀并按补零位数生成；例如 BG-DN- + 44 → BG-DN-0044。
                </div>
              </div>
              <div v-if="!activePrefixes.length && form.mode !== 'manual'" class="field-alert">
                尚未配置可用的编号前缀，请先到“基础配置 → 编号前缀”新增，或改用完整编号。
              </div>
            </el-form-item>

            <el-form-item v-else label="内部编号" prop="internalCode">
              <el-input
                :model-value="form.internalCode"
                maxlength="64"
                autocapitalize="characters"
                autocorrect="off"
                spellcheck="false"
                enterkeyhint="done"
                @update:model-value="onInternalCodeInput"
              />
              <div class="field-hint">编号可以随时修改，改动会记入操作履历；系统不强制编号唯一（旧账中存在同号资产）。</div>
            </el-form-item>

            <el-form-item label="财务编号">
              <el-input v-model="form.financeCode" maxlength="64" placeholder="选填，可重复、可留空" />
            </el-form-item>

            <el-form-item label="型号">
              <el-input v-model="form.model" maxlength="128" placeholder="选填，例如 OptiPlex 7010" />
            </el-form-item>
          </div>
        </section>

        <section class="form-section section-attribution">
          <div class="form-section-title">
            <span class="step-badge">3</span>
            <span>归属信息</span>
            <small>资产组归属在“资产组”中维护</small>
          </div>
          <div class="form-grid form-grid-3">
            <el-form-item label="部门">
              <el-tree-select
                v-model="form.departmentId"
                :data="meta.departmentTree"
                :props="{ label: 'name', children: 'children' }"
                node-key="id"
                check-strictly
                clearable
                filterable
                :render-after-expand="false"
                popper-class="asset-form-popper"
                placeholder="选择部门"
                style="width: 100%"
              />
            </el-form-item>
            <el-form-item label="区域">
              <el-tree-select
                v-model="form.areaId"
                :data="meta.areaTree"
                :props="{ label: 'name', children: 'children' }"
                node-key="id"
                check-strictly
                clearable
                filterable
                :render-after-expand="false"
                popper-class="asset-form-popper"
                placeholder="选择区域"
                style="width: 100%"
              />
            </el-form-item>
            <el-form-item label="位置">
              <div class="location-field">
                <el-select
                  v-model="form.locationId"
                  clearable
                  filterable
                  popper-class="asset-form-popper"
                  :disabled="!form.areaId"
                  :placeholder="form.areaId ? '选择位置' : '请先选择区域'"
                  style="width: 100%"
                >
                  <el-option
                    v-for="location in locationOptions"
                    :key="location.id"
                    :label="locationLabel(location)"
                    :value="location.id"
                  />
                </el-select>
                <el-button
                  v-if="form.areaId"
                  size="small"
                  :type="planEditorOpen ? 'warning' : 'default'"
                  @click="togglePlanEditor"
                >
                  <el-icon><MapLocation /></el-icon>
                  {{ planEditorOpen ? '收起平面图' : (planMarkerCount ? `平面图 ${planMarkerCount}` : '图上定位') }}
                </el-button>
              </div>
            </el-form-item>
            <div v-if="planEditorOpen && form.areaId" class="plan-editor span-3">
              <div class="plan-editor-head">
                <el-select v-model="planChoice" placeholder="选择该区域的平面图" style="width: 240px" @change="loadPlanEditor">
                  <el-option v-for="p in areaPlans" :key="p.id" :label="p.title" :value="p.id" />
                </el-select>
                <el-button
                  size="small"
                  :type="planPlacing ? 'warning' : 'primary'"
                  :disabled="!planChoice || (!form.locationId && !form.name)"
                  @click="planPlacing = !planPlacing"
                >
                  <el-icon><Location /></el-icon>{{ planPlacing ? '取消放置' : '在图上标注' }}
                </el-button>
                <span class="plan-editor-tip">
                  {{ isEdit ? '点击平面图把这台资产标到图上（可拖动微调）' : (form.locationId ? '点击平面图：这台资产标注到图上（同时记录所在位置）' : '先填写资产名称或在“位置”中选择位置，再在图上标注') }}
                </span>
              </div>
              <FloorPlanCanvas
                v-if="planChoice"
                :markers="planEditorMarkers"
                :image-url="planEditorImage"
                :active-id="planMarkerId"
                interactive
                :placing="planPlacing && (form.locationId || form.name) ? { label: form.name || selectedLocationName } : null"
                @place="onPlanPlace"
                @move="onPlanMove"
              />
              <p v-else class="plan-editor-tip">该区域还没有平面图，可先保存资产，再到“基础配置 → 平面图”上传并标注。</p>
            </div>
            <el-form-item label="备注" class="span-3">
              <el-input
                v-model="form.remark"
                type="textarea"
                :rows="3"
                maxlength="2000"
                show-word-limit
                placeholder="补充说明，例如采购日期、使用人、维修记录等"
              />
            </el-form-item>
          </div>
        </section>

        <section class="form-section section-fields">
          <div class="form-section-title">
            <span class="step-badge">4</span>
            <span>扩展属性</span>
            <small>{{ templateFields.length ? `${templateFields.length} 个字段` : '当前类型未配置模板' }}</small>
          </div>
          <div v-if="templateFields.length" class="form-grid">
            <el-form-item
              v-for="field in templateFields"
              :key="field.fieldId"
              :label="field.label"
              :required="field.required"
              :class="{ 'span-2': field.dataType === 'textarea' || isRefField(field) }"
            >
              <!-- 关联资产字段：下拉直接选另一类资产，避免手工输入编号出错 -->
              <el-select
                v-if="isRefField(field)"
                v-model="customValues[field.fieldId]"
                multiple
                collapse-tags
                collapse-tags-tooltip
                clearable
                filterable
                popper-class="asset-form-popper"
                :placeholder="refPlaceholder(field)"
                style="width: 100%"
              >
                <el-option
                  v-for="option in refOptionsMap[field.fieldId] || []"
                  :key="option.id"
                  :label="`${option.code || option.internalCode || '（无编号）'} · ${option.name}`"
                  :value="String(option.id)"
                />
              </el-select>
              <el-select
                v-else-if="field.dataType === 'select'"
                v-model="customValues[field.fieldId]"
                clearable
                filterable
                popper-class="asset-form-popper"
                placeholder="请选择"
                style="width: 100%"
              >
                <el-option v-for="option in field.options" :key="option" :label="option" :value="option" />
              </el-select>
              <el-date-picker
                v-else-if="field.dataType === 'date'"
                v-model="customValues[field.fieldId]"
                type="date"
                value-format="YYYY-MM-DD"
                placeholder="选择日期"
                popper-class="asset-form-popper"
                style="width: 100%"
              />
              <el-input
                v-else-if="field.dataType === 'textarea'"
                v-model="customValues[field.fieldId]"
                type="textarea"
                :rows="2"
                maxlength="5000"
                placeholder="选填"
              />
              <el-input
                v-else-if="field.dataType === 'number'"
                v-model="customValues[field.fieldId]"
                inputmode="decimal"
                placeholder="请输入数字"
              />
              <el-input
                v-else-if="field.dataType === 'attachment'"
                v-model="customValues[field.fieldId]"
                placeholder="附件 ID，多个用英文逗号分隔"
              />
              <el-input
                v-else
                v-model="customValues[field.fieldId]"
                maxlength="1000"
                placeholder="选填"
              />
              <div v-if="field.dataType === 'attachment'" class="field-hint">扩展附件暂以附件标识存储，可在资产组或主照片区上传文件。</div>
            </el-form-item>
          </div>
          <div v-else class="empty-inline">
            <el-icon><InfoFilled /></el-icon>
            该资产类型尚未配置扩展字段模板。可在“基础配置 → 类型模板”中设置。
          </div>
        </section>

        <section class="form-section section-photos">
          <div class="form-section-title">
            <span class="step-badge">2</span>
            <span>资产照片</span>
            <small>{{ photos.length + pendingPhotos.length }} / 20 张</small>
          </div>
          <div class="photo-editor">
            <div
              v-for="(photo, index) in allPhotos"
              :key="photo.key"
              class="photo-card"
            >
              <el-image :src="photo.url" fit="cover" :preview-src-list="photoPreviewUrls" :initial-index="index" preview-teleported />
              <span v-if="index === 0" class="cover-badge">封面</span>
              <button type="button" class="remove-photo" title="移除照片" @click.stop="removePhoto(photo)">
                <el-icon><Close /></el-icon>
              </button>
            </div>
            <button
              v-if="allPhotos.length < 20"
              type="button"
              class="upload-tile camera-tile"
              :disabled="uploadingPhoto"
              @click="takePhoto"
            >
              <el-icon v-if="!uploadingPhoto"><Camera /></el-icon>
              <el-icon v-else class="is-loading"><Loading /></el-icon>
              <span>{{ uploadingPhoto ? '处理中' : '拍照上传' }}</span>
            </button>
            <button
              v-if="allPhotos.length < 20"
              type="button"
              class="upload-tile"
              :disabled="uploadingPhoto"
              @click="fileInput?.click()"
            >
              <el-icon v-if="!uploadingPhoto"><Picture /></el-icon>
              <el-icon v-else class="is-loading"><Loading /></el-icon>
              <span>{{ uploadingPhoto ? '上传中' : '从相册选择' }}</span>
            </button>
            <input
              ref="cameraInput"
              type="file"
              accept="image/*"
              capture="environment"
              class="hidden-input"
              @change="onFilesSelected"
            />
            <input
              ref="fileInput"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/bmp"
              multiple
              class="hidden-input"
              @change="onFilesSelected"
            />
          </div>
          <p class="photo-hint">手机可直接点“拍照上传”调用相机；支持 JPG / PNG / WebP / GIF / BMP，单张不超过 10MB。第一张作为列表封面。{{ isEdit ? '编辑已有资产时，新照片上传后会立即保存。' : isDraft || !offline.online ? '照片会先保存在手机，上传资产时一并提交。' : '新增资产时，照片随保存一并提交；也可以先暂存到手机。' }}</p>
        </section>
      </el-form>
    </div>

    <template #footer>
      <div class="edit-footer">
        <el-button
          v-if="isEdit"
          type="danger"
          plain
          class="footer-delete"
          :disabled="saving"
          @click="handleDelete"
        >
          <el-icon><Delete /></el-icon>删除资产
        </el-button>
        <span class="footer-spacer" />
        <span v-if="!isEdit && !isDraft && !offline.online" class="offline-footer-note">离线保存，不会立即上传</span>
        <el-button :disabled="saving" @click="requestClose">取消</el-button>
        <el-button
          v-if="!isEdit && !isDraft && offline.online"
          :disabled="saving"
          class="offline-save-btn"
          @click="saveToDevice()"
        >
          <el-icon><Download /></el-icon>暂存到手机
        </el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">
          {{ isEdit ? '保存修改' : isDraft ? '保存草稿' : offline.online ? '创建资产' : '保存到手机' }}
        </el-button>
      </div>
    </template>
  </el-drawer>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { assetApi, attachmentApi, dictApi, floorPlanApi } from '@/api/index.js';
import { useMetaStore } from '@/stores/meta.js';
import { useOfflineSyncStore } from '@/stores/offlineSync.js';
import { locationLabel, readStorage, writeStorage } from '@/utils/index.js';
import { isNativeApp, resolveApiUrl, scopedStorageKey } from '@/utils/runtime.js';
import { compressImage } from '@/utils/image.js';
import { getDraft, getDraftPhotos, newLocalId } from '@/utils/offlineDb.js';
import FloorPlanCanvas from '@/components/FloorPlanCanvas.vue';
import { useMediaQuery } from '@/composables/useMediaQuery.js';

const PREFIX_CACHE_KEY = scopedStorageKey('asset_prefix_cache_v1');

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  assetId: { type: [Number, String], default: null },
  draftId: { type: String, default: null },
});
const emit = defineEmits(['update:modelValue', 'saved', 'deleted']);
const meta = useMetaStore();
const offline = useOfflineSyncStore();
const floorPlans = shallowRef([]);
const planEditorOpen = ref(false);
const areaPlans = ref([]);
const planChoice = ref(null);
const planDetail = ref(null);
const planPlacing = ref(false);
const planMarkerId = ref(null);
const router = useRouter();
const isMobile = useMediaQuery('(max-width: 768px)');

const isEdit = computed(() => Boolean(props.assetId));
const isDraft = computed(() => Boolean(props.draftId));
const formRef = ref(null);
const fileInput = ref(null);
const cameraInput = ref(null);
const loading = ref(false);
const saving = ref(false);
const uploadingPhoto = ref(false);
const prefixes = ref([]);
const detail = ref(null);
const draftRecord = ref(null);
const photos = ref([]);
const pendingPhotos = ref([]);
let tempPhotoId = 0;
let createRequestId = '';
let cleanSnapshot = '';

const form = reactive({
  mode: 'auto',
  prefixId: null,
  internalCode: '',
  internalCodeSuffix: '',
  name: '',
  typeId: null,
  statusId: null,
  departmentId: null,
  areaId: null,
  locationId: null,
  model: '',
  financeCode: '',
  remark: '',
});
const customValues = reactive({});
// 关联资产字段的可选项：fieldId -> [{ id, code, name, typeName }]
const refOptionsMap = reactive({});

const internalCodePattern = /^[A-Z0-9_.\-/()（）\u4e00-\u9fa5]{1,64}$/;
const internalCodeMessage = '1-64 位，可含字母、数字、下划线、中划线、点、斜杠、括号和中文，不能有空格';

const rules = computed(() => ({
  name: [{ required: true, message: '请输入资产名称', trigger: 'blur' }],
  typeId: [{ required: true, message: '请选择资产类型', trigger: 'change' }],
  statusId: [{ required: true, message: '请选择资产状态', trigger: 'change' }],
  prefixId: !isEdit.value && form.mode !== 'manual'
    ? [{ required: true, message: '请选择编号前缀', trigger: 'change' }]
    : [],
  internalCodeSuffix: form.mode === 'suffix' && !isEdit.value
    ? [
        { required: true, message: '请输入编号后缀', trigger: 'blur' },
        { pattern: /^\d{1,10}$/, message: '编号后缀只能是 1-10 位数字', trigger: 'blur' },
      ]
    : [],
  // 手工填写（新建）与编辑已有资产时都校验编号：允许修改，但字符规则一致。
  internalCode: (isEdit.value || form.mode === 'manual')
    ? [
        { required: true, message: '请输入内部编号', trigger: 'blur' },
        { pattern: internalCodePattern, message: internalCodeMessage, trigger: 'blur' },
      ]
    : [],
}));

const templateFields = computed(() => meta.fieldsForType(form.typeId));
const activePrefixes = computed(() => prefixes.value.filter((p) => p.isActive));
const selectedPrefix = computed(() => prefixes.value.find((p) => p.id === form.prefixId) || null);
const typeOptions = computed(() => {
  const list = [...meta.activeAssetTypes];
  if (isEdit.value && detail.value) {
    const current = meta.assetTypes.find((type) => Number(type.id) === Number(detail.value.type.id));
    if (current && !list.some((type) => Number(type.id) === Number(current.id))) list.push(current);
  }
  return list;
});
const locationOptions = computed(() =>
  form.areaId
    ? meta.locations.filter((location) => Number(location.areaId) === Number(form.areaId))
    : [],
);
const selectedLocationName = computed(() => {
  const hit = meta.locations.find((location) => Number(location.id) === Number(form.locationId));
  return hit?.name || '';
});
const planEditorMarkers = computed(() => {
  const list = (planDetail.value?.markers || []).filter((m) => m.kind === 'asset' || !m.locationId || Number(m.locationId) === Number(form.locationId));
  return list;
});
// 资产尚未创建时的待打点坐标：保存成功后自动把新资产标到图上。
const pendingPlanMarker = ref(null);
const planEditorImage = computed(() => (planDetail.value ? resolveApiUrl(floorPlanApi.imageUrl(planDetail.value.id, { admin: true })) : ''));
const planMarkerCount = computed(() => (areaPlans.value.find((p) => p.id === planChoice.value)?.markerCount ?? 0));

async function loadAreaPlans() {
  if (!form.areaId || offline.online === false) { areaPlans.value = []; return; }
  const all = await floorPlanApi.list().catch(() => []);
  floorPlans.value = all;
  areaPlans.value = all.filter((p) => Number(p.areaId) === Number(form.areaId));
  if (!areaPlans.value.some((p) => p.id === planChoice.value)) planChoice.value = areaPlans.value[0]?.id ?? null;
  await loadPlanEditor();
}

// 展开/收起平面图；编辑已有资产时打开抽屉不会预加载平面图，展开时再取。
async function togglePlanEditor() {
  planEditorOpen.value = !planEditorOpen.value;
  if (planEditorOpen.value) await loadAreaPlans();
  else planPlacing.value = false;
}

async function loadPlanEditor() {
  planPlacing.value = false;
  planDetail.value = planChoice.value ? await floorPlanApi.detail(planChoice.value).catch(() => null) : null;
  const markers = planDetail.value?.markers || [];
  const mine = isEdit.value
    ? markers.find((m) => m.kind === 'asset' && Number(m.assetId) === Number(props.assetId))
    : markers.find((m) => m.kind === 'room' && Number(m.locationId) === Number(form.locationId));
  planMarkerId.value = mine?.id ?? null;
}

watch(() => form.areaId, () => {
  if (planEditorOpen.value) loadAreaPlans();
});
watch(() => form.locationId, () => {
  if (!planEditorOpen.value) return;
  planMarkerId.value = (planDetail.value?.markers || [])
    .find((m) => m.kind === 'room' && Number(m.locationId) === Number(form.locationId))?.id ?? null;
});

async function onPlanPlace({ x, y }) {
  // 新增资产时资产还没有 ID，先记住坐标，保存成功后一起提交。
  if (!isEdit.value) {
    pendingPlanMarker.value = planChoice.value
      ? { floorPlanId: planChoice.value, x, y, locationId: form.locationId || null }
      : null;
    planPlacing.value = false;
    if (pendingPlanMarker.value) {
      planDetail.value = planDetail.value
        ? {
            ...planDetail.value,
            markers: [
              ...(planDetail.value.markers || []).filter((m) => m.kind !== 'asset' || Number(m.assetId) !== Number(detail.value?.id)),
              {
                id: 'pending', kind: 'asset', isPending: true,
                label: form.name || selectedLocationName.value || '新资产',
                asset: { internalCode: '保存后生成', name: form.name || '' },
                x, y, locationId: form.locationId || null,
              },
            ],
          }
        : planDetail.value;
    }
    ElMessage.success('已标记位置，保存资产后会自动标注到平面图');
    return;
  }
  if (!isEdit.value) { ElMessage.warning('请先填写资产名称或选择位置'); return; }
  try {
    // 编辑已有资产：把“这台资产”标到图上（而不是标房间）
    const mine = (planDetail.value?.markers || []).find((m) => m.kind === 'asset' && Number(m.assetId) === Number(props.assetId));
    const marker = mine
      ? await floorPlanApi.updateMarker(planChoice.value, mine.id, { x, y })
      : await floorPlanApi.addMarker(planChoice.value, { assetId: props.assetId, x, y }, { silent: true });
    planMarkerId.value = marker.id;
    planPlacing.value = false;
    planDetail.value = await floorPlanApi.detail(planChoice.value);
    ElMessage.success('已把这台资产标注到平面图');
  } catch (err) {
    ElMessage.error(err?.message || '标注失败');
  }
}

async function onPlanMove({ id, x, y }) {
  try {
    await floorPlanApi.updateMarker(planChoice.value, id, { x, y });
    planDetail.value = await floorPlanApi.detail(planChoice.value);
  } catch (err) {
    ElMessage.error(err?.message || '移动失败');
  }
}

const suffixPreview = computed(() => {
  if (!selectedPrefix.value) return '请选择前缀';
  const suffix = String(form.internalCodeSuffix || '').trim();
  if (!suffix) return '填写数字后缀';
  return `${selectedPrefix.value.prefix}${suffix.padStart(Number(selectedPrefix.value.padWidth), '0')}`;
});
const statusOptions = computed(() => {
  const list = [...meta.activeStatuses];
  if (isEdit.value && detail.value) {
    const current = meta.statuses.find((s) => s.id === detail.value.status.id);
    if (current && !list.some((s) => s.id === current.id)) list.push(current);
  }
  return list;
});

const allPhotos = computed(() => [
  ...photos.value.map((p) => ({
    key: `saved-${p.id}`,
    id: p.id,
    url: p.url,
    fileName: p.fileName,
    saved: true,
  })),
  ...pendingPhotos.value.map((p) => ({
    key: `pending-${p.tmpId}`,
    tmpId: p.tmpId,
    file: p.file,
    url: p.url,
    fileName: p.file.name,
    saved: false,
  })),
]);
const photoPreviewUrls = computed(() => allPhotos.value.map((p) => p.url));

watch(
  () => form.areaId,
  (areaId) => {
    if (!form.locationId) return;
    const location = meta.locations.find((item) => Number(item.id) === Number(form.locationId));
    if (!location || Number(location.areaId) !== Number(areaId)) form.locationId = null;
  },
);

watch(
  () => [props.modelValue, props.assetId, props.draftId],
  ([visible]) => {
    if (visible) openDrawer();
  },
);

// 关联资产字段：是否关联、下拉占位、可选项加载。
function isRefField(field) {
  return Boolean(field?.refAssetTypeId && field?.refFieldKey);
}

function refPlaceholder(field) {
  const typeName = meta.typeMap.get(Number(field.refAssetTypeId))?.name;
  return typeName ? `从“${typeName}”中选择（可多选）` : '从关联资产中选择（可多选）';
}

async function loadRefOptions() {
  for (const field of templateFields.value) {
    if (!isRefField(field) || refOptionsMap[field.fieldId]) continue;
    if (!offline.online) continue;
    try {
      const data = await dictApi.refOptions(field.fieldId);
      refOptionsMap[field.fieldId] = data?.items || [];
    } catch {
      refOptionsMap[field.fieldId] = [];
    }
  }
}

watch(() => form.typeId, () => {
  // 切换资产类型后按新模板加载关联字段选项
  for (const key of Object.keys(refOptionsMap)) delete refOptionsMap[key];
  loadRefOptions();
});

async function loadPrefixes() {
  const hasCache = Array.isArray(cached) && cached.length > 0;
  if (hasCache) prefixes.value = cached;
  const commit = (data) => {
    prefixes.value = data || [];
    writeStorage(PREFIX_CACHE_KEY, prefixes.value);
  };
  if (hasCache && navigator.onLine) {
    dictApi.prefixes({ silent: true, timeout: 5000 })
      .then(commit)
      .catch(() => { /* 弱网时继续使用缓存 */ });
    return;
  }
  try {
    const data = await dictApi.prefixes({ silent: !offline.online, timeout: 10000 });
    commit(data);
  } catch (err) {
    if (!hasCache && err?.status === 401) throw err;
  }
}

function applyDraftToForm(record, identityPhotos) {
  const payload = record.payload || {};
  detail.value = null;
  form.mode = payload.mode || 'manual';
  form.prefixId = payload.prefixId ?? null;
  form.internalCode = payload.internalCode || '';
  form.internalCodeSuffix = payload.internalCodeSuffix || '';
  form.name = payload.name || '';
  form.typeId = payload.typeId ?? null;
  form.statusId = payload.statusId ?? null;
  form.departmentId = payload.departmentId ?? null;
  form.areaId = payload.areaId ?? null;
  form.locationId = payload.locationId ?? null;
  form.model = payload.model || '';
  form.financeCode = payload.financeCode || '';
  form.remark = payload.remark || '';
  for (const key of Object.keys(customValues)) delete customValues[key];
  const draftTemplate = meta.fieldsForType(form.typeId);
  for (const field of payload.customFields || []) {
    const def = draftTemplate.find((f) => Number(f.fieldId) === Number(field.fieldId));
    const raw = String(field.value ?? '');
    // 关联资产字段存的是逗号分隔的资产 ID，下拉需要数组。
    customValues[field.fieldId] = def && isRefField(def)
      ? raw.split(',').filter(Boolean)
      : raw;
  }
  if (form.mode !== 'manual' && !activePrefixes.value.length) form.mode = 'manual';
  pendingPhotos.value = identityPhotos.map((photo) => {
    const tmpId = ++tempPhotoId;
    return {
      tmpId,
      photoId: photo.id,
      file: photo.file,
      url: URL.createObjectURL(photo.file),
    };
  });
}

async function openDrawer() {
  loading.value = true;
  detail.value = null;
  draftRecord.value = null;
  photos.value = [];
  createRequestId = '';
  clearPending();
  resetForm();
  try {
    if (isEdit.value && !offline.online) {
      throw new Error('离线时无法编辑已有资产，请联网后重试；仍可新增资产并保存到手机');
    }
    await meta.fetch();
    if (offline.online) {
      floorPlans.value = await floorPlanApi.list().catch(() => []);
    }
    await loadPrefixes();
    if (isDraft.value) {
      const record = await getDraft(props.draftId);
      if (!record) throw new Error('离线草稿不存在或已经上传');
      if (record.remoteAssetId) {
        throw new Error('该资产已创建，仅剩照片待上传，请在“离线上传”中直接重试');
      }
      const identityPhotos = await getDraftPhotos(record.id);
      applyDraftToForm(record, identityPhotos);
      draftRecord.value = record;
      createRequestId = record.id;
      offline.setEditingDraft(record.id);
    } else if (isEdit.value) {
      const data = await assetApi.detail(props.assetId);
      detail.value = data;
      form.name = data.name;
      form.typeId = data.type.id;
      form.statusId = data.status.id;
      form.departmentId = data.department?.id ?? null;
      form.areaId = data.area?.id ?? null;
      form.locationId = data.location?.id ?? null;
      form.model = data.model || '';
      form.financeCode = data.financeCode || '';
      form.remark = data.remark || '';
      form.internalCode = data.internalCode;
      for (const key of Object.keys(customValues)) delete customValues[key];
      for (const field of data.customFields || []) {
        // 关联资产字段回显为 ID 数组（后端另有 value 为编号文本，仅用于展示）。
        customValues[field.fieldId] = field.refIds
          ? String(field.refIds).split(',').filter(Boolean)
          : (field.value ?? '');
      }
      photos.value = (data.photos || []).map((p) => ({ ...p }));
      form.prefixId = activePrefixes.value[0]?.id ?? null;
    } else {
      form.typeId = meta.activeAssetTypes[0]?.id ?? null;
      form.statusId = meta.activeStatuses[0]?.id ?? null;
      form.prefixId = activePrefixes.value[0]?.id ?? null;
      planEditorOpen.value = floorPlans.value.length > 0;
      if (!activePrefixes.value.length) form.mode = 'manual';
      createRequestId = newLocalId();
    }
    await loadRefOptions();
  } catch (err) {
    ElMessage.error(err.message || '加载资产失败');
    emit('update:modelValue', false);
  } finally {
    loading.value = false;
    await nextTick();
    formRef.value?.clearValidate?.();
    cleanSnapshot = formSnapshot();
  }
}

function resetForm() {
  form.mode = 'auto';
  form.prefixId = null;
  form.internalCode = '';
  form.internalCodeSuffix = '';
  form.name = '';
  form.typeId = null;
  planEditorOpen.value = false;
  planPlacing.value = false;
  planMarkerId.value = null;
  planDetail.value = null;
  planChoice.value = null;
  form.statusId = null;
  form.departmentId = null;
  form.areaId = null;
  form.locationId = null;
  form.model = '';
  form.financeCode = '';
  form.remark = '';
  for (const key of Object.keys(customValues)) delete customValues[key];
  formRef.value?.clearValidate?.();
}

function modeChanged() {
  formRef.value?.clearValidate?.(['prefixId', 'internalCode', 'internalCodeSuffix']);
}

function onInternalCodeInput(value) {
  form.internalCode = String(value || '').toUpperCase();
}

function onSuffixInput(value) {
  form.internalCodeSuffix = String(value || '').replace(/\D/g, '').slice(0, 10);
}

function formSnapshot() {
  return JSON.stringify({
    // 编辑已有资产时编号也可修改，快照里一并记录，关闭前提示未保存。
    internalCodeCurrent: isEdit.value ? form.internalCode : undefined,
    mode: form.mode,
    prefixId: form.prefixId,
    internalCode: form.internalCode,
    internalCodeSuffix: form.internalCodeSuffix,
    name: form.name,
    typeId: form.typeId,
    statusId: form.statusId,
    departmentId: form.departmentId,
    areaId: form.areaId,
    locationId: form.locationId,
    model: form.model,
    financeCode: form.financeCode,
    remark: form.remark,
    customFields: Object.keys(customValues).sort().map((key) => [key, customValues[key]]),
    pendingPhotos: pendingPhotos.value.map((photo) => photo.tmpId),
  });
}

function isDirty() {
  return Boolean(cleanSnapshot) && formSnapshot() !== cleanSnapshot;
}

function confirmDiscard() {
  return ElMessageBox.confirm(
    '当前填写的内容尚未保存，关闭后将会丢失。',
    '未保存的修改',
    { type: 'warning', confirmButtonText: '放弃修改', cancelButtonText: '继续填写' },
  ).then(() => true).catch(() => false);
}

async function handleBeforeClose(done) {
  if (saving.value) return;
  if (!isDirty()) { done(); return; }
  if (await confirmDiscard()) done();
}

async function requestClose() {
  if (saving.value) return;
  if (isDirty() && !(await confirmDiscard())) return;
  emit('update:modelValue', false);
  clearPending();
}

function handleVisible(value) {
  if (!value) {
    if (saving.value) return;
    clearPending();
    cleanSnapshot = '';
    draftRecord.value = null;
    offline.clearEditingDraft(props.draftId);
  }
  emit('update:modelValue', value);
}

function handleBeforeUnload(event) {
  if (!props.modelValue || !isDirty()) return;
  event.preventDefault();
  event.returnValue = '';
}

function hasUnsavedChanges() {
  return Boolean(props.modelValue) && isDirty();
}

defineExpose({ hasUnsavedChanges });

onMounted(() => window.addEventListener('beforeunload', handleBeforeUnload));
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload);
  offline.clearEditingDraft(props.draftId);
  clearPending();
});

function validateCustomFields() {
  const missing = templateFields.value.filter(
    (field) => field.required && !String(customValues[field.fieldId] ?? '').trim(),
  );
  if (missing.length) {
    ElMessage.warning(`请填写扩展字段：${missing.map((f) => f.label).join('、')}`);
    return false;
  }
  for (const field of templateFields.value) {
    const value = String(customValues[field.fieldId] ?? '').trim();
    if (!value) continue;
    if (field.dataType === 'number' && !/^-?\d+(\.\d+)?$/.test(value)) {
      ElMessage.warning(`扩展字段“${field.label}”必须是数字`);
      return false;
    }
    if (field.dataType === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      ElMessage.warning(`扩展字段“${field.label}”日期格式应为 YYYY-MM-DD`);
      return false;
    }
    if (field.dataType === 'select' && !field.options.includes(value)) {
      ElMessage.warning(`扩展字段“${field.label}”的选项无效`);
      return false;
    }
  }
  return true;
}

function buildCustomFields() {
  return templateFields.value.map((field) => {
    const raw = customValues[field.fieldId];
    // 关联资产字段的下拉是数组，提交时拼成逗号分隔的资产 ID。
    const value = Array.isArray(raw) ? raw.join(',') : String(raw ?? '').trim();
    return { fieldId: field.fieldId, value };
  });
}

function buildCreatePayload() {
  return {
    mode: form.mode,
    prefixId: form.mode !== 'manual' ? form.prefixId : undefined,
    internalCode: form.mode === 'manual' ? form.internalCode : undefined,
    internalCodeSuffix: form.mode === 'suffix' ? form.internalCodeSuffix : undefined,
    name: form.name,
    typeId: form.typeId,
    statusId: form.statusId,
    departmentId: form.departmentId ?? null,
    areaId: form.areaId ?? null,
    locationId: form.locationId ?? null,
    model: form.model,
    financeCode: form.financeCode,
    remark: form.remark,
    customFields: buildCustomFields(),
  };
}

function isNetworkFailure(err) {
  return !err?.status;
}

async function validateBeforeSave() {
  try {
    await formRef.value.validate();
  } catch {
    return false;
  }
  if (form.mode !== 'manual' && !isEdit.value && !activePrefixes.value.length) {
    ElMessage.warning('尚未配置可用的编号前缀，请先到基础配置新增');
    return false;
  }
  if (!validateCustomFields()) return false;
  return true;
}

async function saveToDevice({ auto = false } = {}) {
  if (saving.value) return false;
  if (isDraft.value && draftRecord.value?.remoteAssetId) {
    ElMessage.warning('该资产已在服务器创建，仅剩照片待上传，请直接重试上传');
    return false;
  }
  if (!(await validateBeforeSave())) return false;
  saving.value = true;
  try {
    const draft = await offline.saveDraft({
      draftId: props.draftId || createRequestId || null,
      payload: buildCreatePayload(),
      photos: pendingPhotos.value.map((photo) => ({
        photoId: photo.photoId || null,
        file: photo.file,
      })),
    });
    ElMessage.success(
      auto
        ? '网络不稳定，资产已保存到手机；联网后会在“离线上传”中自动上传'
        : '已保存到手机，可在“离线上传”中手动上传',
    );
    emit('saved', { offline: true, draftId: draft.id });
    emit('update:modelValue', false);
    return true;
  } catch (err) {
    ElMessage.error(`保存到手机失败：${err.message || '请检查手机存储空间'}`);
    return false;
  } finally {
    saving.value = false;
  }
}

async function handleSave() {
  if (saving.value) return;
  if (isDraft.value || (!isEdit.value && !offline.online)) {
    await saveToDevice();
    return;
  }
  if (!(await validateBeforeSave())) return;

  saving.value = true;
  try {
    if (isEdit.value) {
      const updated = await assetApi.update(props.assetId, {
        // 内部编号允许修改：只有与原编号不同时才提交，避免把未改动也算作变更。
        internalCode: form.internalCode && form.internalCode !== detail.value?.internalCode
          ? form.internalCode
          : undefined,
        name: form.name,
        typeId: form.typeId,
        statusId: form.statusId,
        departmentId: form.departmentId ?? null,
        areaId: form.areaId ?? null,
        locationId: form.locationId ?? null,
        model: form.model,
        financeCode: form.financeCode,
        remark: form.remark,
        customFields: buildCustomFields(),
      });
      ElMessage.success('资产已更新');
      emit('saved');
      emit('update:modelValue', false);
      if (updated.group?.isPrimary && /退役|报废/.test(updated.status?.name || '')) {
        setTimeout(async () => {
          try {
            await ElMessageBox.confirm(
              `「${updated.group.name}」的主设备已变更为“${updated.status.name}”。是否前往资产组更换主设备？`,
              '主设备提醒',
              { type: 'warning', confirmButtonText: '前往资产组', cancelButtonText: '暂不处理' },
            );
            router.push('/admin/groups');
          } catch { /* 用户选择暂不处理 */ }
        }, 300);
      }
    } else {
      const uploadedIds = [];
      let asset;
      try {
        for (const pending of pendingPhotos.value) {
          const attachment = await attachmentApi.upload(pending.file, { kind: 'photo', silent: true });
          uploadedIds.push(attachment.id);
        }
        asset = await assetApi.create({
          ...buildCreatePayload(),
          photoAttachmentIds: uploadedIds,
          clientRequestId: createRequestId || undefined,
        }, { silent: true });
      } catch (err) {
        for (const id of uploadedIds) attachmentApi.remove(id).catch(() => {});
        if (isNetworkFailure(err)) {
          saving.value = false;
          await saveToDevice({ auto: true });
          return;
        }
        ElMessage.error(err.message || '创建资产失败');
        return;
      }
      ElMessage.success(`资产已创建，编号 ${asset.internalCode}`);
      // 新建时在图上点过的位置：资产创建成功后自动标到平面图上
      if (pendingPlanMarker.value) {
        const target = pendingPlanMarker.value;
        pendingPlanMarker.value = null;
        floorPlanApi.addMarker(target.floorPlanId, { assetId: asset.id, x: target.x, y: target.y }, { silent: true })
          .catch((err) => ElMessage.warning(`资产已创建，但平面图标注失败：${err?.message || '请到“平面图标注”中重新标注'}`));
      }
      clearPending();
      emit('saved', asset);
      emit('update:modelValue', false);
    }
  } catch {
    // 错误提示由请求拦截器统一展示
  } finally {
    saving.value = false;
  }
}

async function onFilesSelected(event) {
  const files = [...(event.target.files || [])];
  event.target.value = '';
  await processSelectedFiles(files);
}

async function processSelectedFiles(files) {
  if (!files.length) return;
  const remaining = 20 - allPhotos.value.length;
  if (remaining <= 0) {
    ElMessage.warning('最多只能添加 20 张照片');
    return;
  }
  if (files.length > remaining) {
    ElMessage.warning(`最多还能上传 ${remaining} 张照片`);
  }
  uploadingPhoto.value = true;
  try {
    for (const original of files.slice(0, remaining)) {
      if (!original.type.startsWith('image/')) {
        ElMessage.warning(`${original.name} 不是图片文件`);
        continue;
      }
      if (original.size > 30 * 1024 * 1024) {
        ElMessage.warning(`${original.name} 超过 30MB，无法处理`);
        continue;
      }
      const file = isMobile.value
        ? await compressImage(original, { maxEdge: 1920, quality: 0.82 })
        : await compressImage(original);
      if (file.size > 10 * 1024 * 1024) {
        ElMessage.warning(`${file.name} 压缩后仍超过 10MB`);
        continue;
      }
      if (isEdit.value) {
        try {
          const attachment = await attachmentApi.upload(file, { kind: 'photo', assetId: props.assetId });
          photos.value.push({
            id: attachment.id,
            url: attachment.url,
            fileName: attachment.fileName,
            contentType: attachment.contentType,
            size: attachment.size,
          });
          ElMessage.success('照片已上传并保存到资产');
        } catch {
          // 拦截器已提示
        }
      } else {
        pendingPhotos.value.push({
          tmpId: ++tempPhotoId,
          photoId: newLocalId(),
          file,
          url: URL.createObjectURL(file),
        });
      }
    }
  } finally {
    uploadingPhoto.value = false;
  }
}

async function takePhoto() {
  if (!isNativeApp) {
    cameraInput?.click();
    return;
  }
  if (uploadingPhoto.value || loading.value || allPhotos.value.length >= 20) return;
  try {
    const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera');
    const photo = await Camera.getPhoto({
      quality: 85,
      allowEditing: false,
      resultType: CameraResultType.Uri,
      source: CameraSource.Camera,
      saveToGallery: false,
      correctOrientation: true,
    });
    if (!photo.webPath) throw new Error('未获取到照片数据');
    const response = await fetch(photo.webPath);
    const blob = await response.blob();
    const ext = (photo.format || 'jpeg').replace('jpg', 'jpeg');
    const type = blob.type || `image/${ext === 'jpeg' ? 'jpeg' : ext}`;
    const file = new File([blob], `camera-${Date.now()}.${ext === 'jpeg' ? 'jpg' : ext}`, { type });
    await processSelectedFiles([file]);
  } catch (err) {
    const message = String(err?.message || '');
    if (!/cancel/i.test(message)) ElMessage.error(message || '调用相机失败');
  }
}

async function removePhoto(photo) {
  if (photo.saved) {
    try {
      await ElMessageBox.confirm('确定移除这张照片吗？', '移除照片', {
        type: 'warning',
        confirmButtonText: '移除',
        cancelButtonText: '取消',
      });
    } catch { return; }
    try {
      await attachmentApi.remove(photo.id);
      photos.value = photos.value.filter((p) => p.id !== photo.id);
      ElMessage.success('照片已移除');
    } catch {
      // 拦截器提示
    }
  } else {
    const item = pendingPhotos.value.find((p) => p.tmpId === photo.tmpId);
    if (item) URL.revokeObjectURL(item.url);
    pendingPhotos.value = pendingPhotos.value.filter((p) => p.tmpId !== photo.tmpId);
  }
}

function clearPending() {
  for (const photo of pendingPhotos.value) URL.revokeObjectURL(photo.url);
  pendingPhotos.value = [];
}

async function handleDelete() {
  if (!isEdit.value || !detail.value) return;
  try {
    await ElMessageBox.confirm(
      `确定删除资产「${detail.value.name}」吗？删除后资产将从台账中隐藏，内部编号可重新使用；该资产的履历仍保留。`,
      '删除资产',
      {
        type: 'warning',
        confirmButtonText: '确认删除',
        cancelButtonText: '取消',
        confirmButtonClass: 'el-button--danger',
      },
    );
  } catch { return; }
  try {
    await assetApi.remove(props.assetId);
    ElMessage.success('资产已删除');
    emit('deleted', props.assetId);
    emit('update:modelValue', false);
  } catch {
    // 拦截器提示
  }
}
</script>

<style scoped>
.edit-heading { display: flex; flex-direction: column; gap: 6px; }
.eyebrow { font-size: 9px; letter-spacing: 0.22em; color: var(--muted-light); font-weight: 600; }
.heading-line { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.heading-line h3 { margin: 0; font-size: 19px; color: var(--ink); letter-spacing: -0.02em; }
.head-code { font-size: 11.5px; color: var(--brand-700); background: #eef4fe; border: 1px solid #dbe7fd; padding: 2px 8px; border-radius: 5px; }
.group-tip { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: #6d28d9; background: #f5f3ff; border: 1px solid #ede9fe; padding: 2px 8px; border-radius: 999px; }
.mobile-camera-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid #c6d8fb;
  border-radius: 999px;
  background: #f7faff;
  color: var(--brand-600);
  font-size: 12px;
  cursor: pointer;
}
.mobile-camera-btn:disabled { opacity: 0.5; cursor: default; }
.edit-body { min-height: 300px; }
.offline-form-alert { margin-bottom: 16px; }
.offline-footer-note { font-size: 10px; color: #b45309; max-width: 130px; line-height: 1.35; }
.offline-save-btn { color: #0f766e; border-color: #99f6e4; background: #f0fdfa; }
.offline-save-btn:hover { color: #0d9488; border-color: #5eead4; background: #ecfdf5; }
.form-section { padding-bottom: 22px; margin-bottom: 20px; border-bottom: 1px solid var(--border); }
.form-section:last-child { border-bottom: 0; margin-bottom: 0; padding-bottom: 4px; }
.form-section-title { display: flex; align-items: baseline; gap: 9px; margin-bottom: 14px; }
.form-section-title span { font-size: 14px; font-weight: 600; color: var(--ink); }
.form-section-title small { font-size: 10.5px; color: var(--muted-light); }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 18px; }
.form-grid-3 { grid-template-columns: 1fr 1fr 1fr; }
.span-2 { grid-column: span 2; }
.span-3 { grid-column: 1 / -1; }
.asset-form :deep(.el-form-item) { margin-bottom: 15px; }
.asset-form :deep(.el-form-item__label) { font-size: 12px; padding-bottom: 5px; color: #475569; }
.code-mode { width: 100%; display: flex; flex-direction: column; gap: 10px; }
.code-input-row { display: flex; align-items: flex-end; gap: 10px; }
.inline-form-item { flex: 1; margin-bottom: 0 !important; }
.suffix-item { flex: 0 0 150px; margin-bottom: 0 !important; }
.prefix-option { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.prefix-option small { color: var(--muted-light); font-size: 10.5px; }
.prefix-preview { font-size: 11px; color: var(--teal-700); background: #f0fdfa; border: 1px solid #ccfbf1; padding: 4px 8px; border-radius: 6px; white-space: nowrap; }
.field-hint { font-size: 10.5px; color: var(--muted-light); line-height: 1.5; margin-top: 4px; }
.field-alert { margin-top: 8px; font-size: 11.5px; color: #b45309; background: #fffbeb; border: 1px solid #fde68a; border-radius: 7px; padding: 7px 10px; }
.status-option-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 6px; vertical-align: 1px; }
.empty-inline { display: flex; align-items: center; gap: 7px; color: var(--muted-light); font-size: 12.5px; padding: 16px; border: 1px dashed var(--border); border-radius: 10px; }
.photo-editor { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.photo-card { position: relative; width: 96px; height: 96px; border-radius: 10px; overflow: hidden; border: 1px solid var(--border); }
.photo-card :deep(.el-image) { width: 100%; height: 100%; }
.cover-badge { position: absolute; left: 5px; bottom: 5px; background: rgba(15, 23, 42, 0.7); color: #fff; font-size: 9px; padding: 1px 6px; border-radius: 999px; }
.remove-photo {
  position: absolute; right: 4px; top: 4px; width: 20px; height: 20px;
  border: 0; border-radius: 50%; background: rgba(15, 23, 42, 0.62); color: #fff;
  display: flex; align-items: center; justify-content: center; cursor: pointer; font-size: 11px;
}
.remove-photo:hover { background: #dc2626; }
.upload-tile {
  width: 96px; height: 96px; border: 1px dashed #cbd5e1; border-radius: 10px;
  background: #fbfcfe; color: var(--muted); display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 5px; cursor: pointer; font-size: 11px;
  transition: border-color 0.18s, color 0.18s;
}
.upload-tile:hover { border-color: var(--brand-500); color: var(--brand-600); }
.camera-tile { background: #f7faff; border-color: #c6d8fb; color: var(--brand-600); }
.camera-tile:hover { background: #eef5ff; border-color: var(--brand-500); }
.upload-tile:disabled { cursor: wait; }
.hidden-input { display: none; }
.photo-hint { font-size: 10.5px; color: var(--muted-light); margin: 9px 0 0; }
.edit-footer { display: flex; align-items: center; gap: 8px; width: 100%; }
.footer-spacer { flex: 1; }
.step-badge { display: none; }

@media (max-width: 768px) {
  .edit-heading { padding-right: 32px; }
  /* 移动端流程：基础信息 → 照片 → 归属 → 扩展属性 */
  .asset-form { display: flex; flex-direction: column; }
  .asset-form .section-basic { order: 1; }
  .asset-form .section-photos { order: 2; }
  .asset-form .section-attribution { order: 3; }
  .asset-form .section-fields { order: 4; }
  .asset-form .form-section {
    border-bottom: 1px solid var(--border);
    margin-bottom: 20px;
    padding-bottom: 22px;
  }
  .asset-form .section-fields {
    border-bottom: 0;
    margin-bottom: 0;
    padding-bottom: 4px;
  }

  .form-section-title { gap: 8px; align-items: center; }
  .form-section-title .step-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--brand-600);
    color: #fff;
    font-size: 10.5px;
    font-weight: 700;
    flex-shrink: 0;
  }

  .form-grid, .form-grid-3 { grid-template-columns: 1fr; }
  .span-2, .span-3 { grid-column: auto; }
  .code-input-row { flex-direction: column; align-items: stretch; }
  .mobile-mode-select { width: 100%; }
  .prefix-preview { white-space: normal; }

  /* 16px 可避免 iOS 在聚焦输入框时自动放大；44px 为可点击高度 */
  .asset-form :deep(.el-input__wrapper),
  .asset-form :deep(.el-select__wrapper) { min-height: 44px; }
  .asset-form :deep(.el-input__inner),
  .asset-form :deep(.el-select__wrapper),
  .asset-form :deep(.el-select__input),
  .asset-form :deep(.el-textarea__inner) { font-size: 16px; }
  .asset-form :deep(.el-textarea__inner) { padding: 10px 12px; }
  .asset-form :deep(.el-form-item) { margin-bottom: 16px; }
  .asset-form :deep(.el-form-item__label) { font-size: 13px; padding-bottom: 6px; }

  .photo-editor { gap: 10px; }
  .photo-card { width: 86px; height: 86px; }
  .upload-tile {
    order: -1;
    width: 100%;
    height: 48px;
    flex-direction: row;
    justify-content: center;
    gap: 8px;
    font-size: 13px;
  }
  .upload-tile :deep(.el-icon) { font-size: 18px; }
  .photo-hint { margin-top: 8px; font-size: 11px; }

  .edit-footer { gap: 8px; }
  .footer-spacer { display: none; }
  .offline-footer-note { display: none; }
  .edit-footer :deep(.el-button) { margin-left: 0; height: 44px; }
  .edit-footer :deep(.el-button--primary) { flex: 1; }
  .offline-save-btn { flex: 1; padding: 0 8px; }
  .edit-footer :deep(.footer-delete) { padding: 0 12px; }
}
.location-field { display: flex; align-items: center; gap: 8px; width: 100%; }
.plan-editor { grid-column: 1 / -1; display: flex; flex-direction: column; gap: 10px; padding: 12px; border: 1px dashed var(--border); border-radius: 12px; background: #fbfcff; }
.plan-editor-head { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.plan-editor-tip { font-size: 11.5px; color: var(--muted-light); }
</style>
