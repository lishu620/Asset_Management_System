<template>
  <div class="floor-plan" :class="{ interactive }">
    <div
      ref="stageRef"
      class="floor-plan-stage"
      :style="{ aspectRatio: `${aspectRatio}`, cursor }"
      @click="onStageClick"
    >
      <img
        v-if="imageUrl"
        :src="imageUrl"
        class="floor-plan-image"
        :alt="title || '平面图'"
        draggable="false"
        @load="onImageLoad"
      />
      <div v-else class="floor-plan-image placeholder">
        <el-icon><Picture /></el-icon>
        <span>平面图未上传</span>
      </div>

      <button
        v-for="marker in visibleMarkers"
        :key="marker.id"
        type="button"
        class="marker"
        :class="{
          active: activeId != null && Number(activeId) === Number(marker.id),
          'is-draft': marker.draft,
          'is-asset': marker.kind === 'asset',
        }"
        :style="{ left: `${marker.x * 100}%`, top: `${marker.y * 100}%` }"
        :title="markerTitle(marker)"
        @pointerdown.prevent="startDrag(marker, $event)"
        @click.stop="onMarkerClick(marker)"
      >
        <span class="marker-dot" />
        <span class="marker-label">{{ marker.label }}</span>
        <span v-if="marker.assetCount" class="marker-count">{{ marker.assetCount }}</span>
      </button>
    </div>
    <p v-if="interactive" class="floor-plan-hint">
      {{ placing ? `点击平面图放置「${placing.label}」` : '拖动标注可微调位置；单击空白处取消选中' }}
    </p>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';

const props = defineProps({
  // 后端返回的标注：{ id, label, x, y, locationId?, assetCount? }
  markers: { type: Array, default: () => [] },
  imageUrl: { type: String, default: '' },
  title: { type: String, default: '' },
  activeId: { type: [Number, String], default: null },
  // 编辑模式：可放置新点、可拖动已有标注
  interactive: { type: Boolean, default: false },
  // 放置模式：{ label } —— 下一次点击平面图时把坐标交给父组件
  placing: { type: Object, default: null },
  // 连续放置时把每个点都交出去（不结束放置模式）
  repeatPlacement: { type: Boolean, default: false },
  // 是否把未关联位置的标注也显示出来（访客视图只显示有位置的）
  showUnlinked: { type: Boolean, default: true },
});
const emit = defineEmits(['place', 'select', 'move']);

const stageRef = ref(null);
const aspectRatio = ref('16 / 9');
const drag = ref(null);

const visibleMarkers = computed(() =>
  (props.markers || []).filter((m) => props.showUnlinked || m.locationId != null || m.draft),
);

const cursor = computed(() => {
  if (props.placing) return 'crosshair';
  if (drag.value) return 'grabbing';
  return props.interactive ? 'default' : 'pointer';
});

function markerTitle(marker) {
  const parts = [marker.label];
  if (marker.kind === 'asset') {
    parts.push(marker.asset?.internalCode || '资产');
    if (marker.asset?.statusName) parts.push(marker.asset.statusName);
  } else {
    if (marker.doorNo) parts.push(`门牌 ${marker.doorNo}`);
    if (marker.assetCount) parts.push(`${marker.assetCount} 台资产`);
  }
  return parts.filter(Boolean).join(' · ');
}

function onImageLoad(event) {
  const { naturalWidth, naturalHeight } = event.target;
  if (naturalWidth && naturalHeight) aspectRatio.value = `${naturalWidth} / ${naturalHeight}`;
}

function relativePosition(clientX, clientY) {
  const rect = stageRef.value.getBoundingClientRect();
  const x = (clientX - rect.left) / rect.width;
  const y = (clientY - rect.top) / rect.height;
  return {
    x: Math.min(1, Math.max(0, Math.round(x * 100000) / 100000)),
    y: Math.min(1, Math.max(0, Math.round(y * 100000) / 100000)),
  };
}

function onStageClick(event) {
  if (!props.interactive || !props.placing || drag.value?.moved) return;
  const { x, y } = relativePosition(event.clientX, event.clientY);
  emit('place', { x, y, label: props.placing.label });
  if (!props.repeatPlacement) emit('select', null);
}

function onMarkerClick(marker) {
  if (marker.draft) return;
  emit('select', marker);
}

function startDrag(marker, event) {
  if (!props.interactive || marker.draft || props.placing) return;
  drag.value = { id: marker.id, moved: false, startX: event.clientX, startY: event.clientY };
  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onDragEnd, { once: true });
}

function onDragMove(event) {
  if (!drag.value) return;
  const distance = Math.hypot(event.clientX - drag.value.startX, event.clientY - drag.value.startY);
  if (distance > 4) drag.value.moved = true;
}

function onDragEnd(event) {
  window.removeEventListener('pointermove', onDragMove);
  const current = drag.value;
  drag.value = null;
  if (!current || !current.moved) return;
  emit('move', { id: current.id, ...relativePosition(event.clientX, event.clientY) });
}
</script>

<style scoped>
.floor-plan { width: 100%; }
.floor-plan-stage {
  position: relative;
  width: 100%;
  overflow: hidden;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: #f8fafc;
  user-select: none;
}
.floor-plan-image { display: block; width: 100%; height: 100%; object-fit: fill; }
.floor-plan-image.placeholder {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 8px; color: var(--muted-light); font-size: 12px;
}
.marker {
  position: absolute;
  transform: translate(-50%, -50%);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px 3px 4px;
  border: 1px solid rgba(30, 64, 175, 0.25);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.12);
  cursor: pointer;
  font-size: 11.5px;
  color: var(--ink);
  white-space: nowrap;
  transition: transform 0.12s, box-shadow 0.12s;
}
.interactive .marker { cursor: grab; }
.marker:hover { transform: translate(-50%, -50%) scale(1.06); box-shadow: 0 4px 14px rgba(15, 23, 42, 0.18); }
.marker.active { border-color: var(--brand-600, #2563eb); box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.18); }
.marker.is-draft { border-style: dashed; opacity: 0.85; }
/* 资产标注：方角 + 品牌色边框，与房间标注（圆角白底）区分 */
.marker.is-asset {
  border-radius: 8px;
  border-color: rgba(37, 99, 235, 0.55);
  background: rgba(239, 246, 255, 0.96);
}
.marker.is-asset .marker-dot { background: #0f172a; box-shadow: 0 0 0 3px rgba(15, 23, 42, 0.16); }
.marker.is-asset.active { box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.28); }
.marker-dot {
  width: 10px; height: 10px; border-radius: 50%;
  background: #2563eb; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.2);
}
.marker.is-draft .marker-dot { background: #f59e0b; box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.22); }
.marker-label { max-width: 140px; overflow: hidden; text-overflow: ellipsis; }
.marker-count {
  margin-left: 2px; padding: 0 5px; border-radius: 999px;
  background: #eff6ff; color: #1d4ed8; font-size: 10px; line-height: 16px;
}
.floor-plan-hint { margin: 8px 2px 0; font-size: 11px; color: var(--muted); }
</style>
