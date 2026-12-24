<template>
  <div class="stats-panel">
    <div class="stats-topline">
      <span class="topline-label">数据概览</span>
      <span v-if="updatedAt" class="updated">更新于 {{ updatedAt }}</span>
      <span class="grow" />
      <el-button text :loading="loading" class="refresh" @click="load">
        <el-icon><Refresh /></el-icon>刷新
      </el-button>
    </div>

    <div v-if="error" class="error-panel">
      <el-icon><WarningFilled /></el-icon>
      <span>{{ error }}</span>
      <el-button size="small" @click="load">重试</el-button>
    </div>

    <template v-else>
      <div v-loading="loading" class="stat-grid">
        <div class="stat-tile">
          <span class="tile-icon blue"><el-icon><Box /></el-icon></span>
          <div class="tile-copy">
            <span class="tile-label">在册资产</span>
            <strong>{{ stats ? formatNumber(stats.totalAssets) : '—' }}</strong>
            <small>覆盖全部业务状态</small>
          </div>
        </div>
        <div class="stat-tile">
          <span class="tile-icon purple"><el-icon><Collection /></el-icon></span>
          <div class="tile-copy">
            <span class="tile-label">资产组</span>
            <strong>{{ stats ? formatNumber(stats.groupCount) : '—' }}</strong>
            <small>一套设备统一编组</small>
          </div>
        </div>
        <div class="stat-tile">
          <span class="tile-icon teal"><el-icon><Tickets /></el-icon></span>
          <div class="tile-copy">
            <span class="tile-label">财务编号组</span>
            <strong>{{ stats ? formatNumber(stats.financeGroupCount) : '—' }}</strong>
            <small>可重复编号的聚合数</small>
          </div>
        </div>
        <div class="stat-tile">
          <span class="tile-icon amber"><el-icon><Grid /></el-icon></span>
          <div class="tile-copy">
            <span class="tile-label">有资产类型</span>
            <strong>{{ stats ? `${usedTypeCount} / ${stats.byType.length}` : '—' }}</strong>
            <small>类型字段模板差异化</small>
          </div>
        </div>
      </div>

      <div v-if="stats" class="chart-grid">
        <section class="chart-card status-card">
          <header class="chart-head">
            <div>
              <h3>状态分布</h3>
              <p>按操作员维护的业务状态统计</p>
            </div>
            <span class="unit">单位：台</span>
          </header>
          <div class="status-body">
            <div class="donut-wrap">
              <BaseChart v-if="stats.totalAssets > 0" :option="statusOption" height="226px" />
              <div v-else class="chart-empty small"><el-icon><PieChart /></el-icon><span>暂无资产</span></div>
              <div v-if="stats.totalAssets > 0" class="donut-center">
                <strong>{{ formatNumber(stats.totalAssets) }}</strong>
                <span>在册资产</span>
              </div>
            </div>
            <ul class="status-legend">
              <li v-for="item in stats.byStatus" :key="item.id">
                <span class="legend-dot" :style="{ background: item.color }" />
                <span class="legend-name">{{ item.name }}</span>
                <span class="legend-value">{{ item.count }}</span>
                <span class="legend-pct">{{ item.percent }}%</span>
              </li>
            </ul>
          </div>
        </section>

        <section class="chart-card type-card">
          <header class="chart-head">
            <div>
              <h3>资产类型</h3>
              <p>主机、显示器、打印机与仪器</p>
            </div>
            <span class="unit">单位：台</span>
          </header>
          <BaseChart v-if="stats.totalAssets > 0" :option="typeOption" height="254px" />
          <div v-else class="chart-empty"><el-icon><Histogram /></el-icon><span>暂无资产</span></div>
        </section>

        <section class="chart-card dept-card">
          <header class="chart-head">
            <div>
              <h3>部门分布</h3>
              <p>按资产直接归属的部门节点统计</p>
            </div>
            <span class="unit">TOP {{ Math.min(8, deptItems.length) }}</span>
          </header>
          <BaseChart v-if="deptItems.length" :option="deptOption" height="270px" />
          <div v-else class="chart-empty"><el-icon><OfficeBuilding /></el-icon><span>暂无部门归属数据</span></div>
        </section>

        <section class="chart-card area-card">
          <header class="chart-head">
            <div>
              <h3>区域分布</h3>
              <p>按区域节点统计，未分配区域单独显示</p>
            </div>
            <span class="unit">TOP {{ Math.min(8, areaItems.length) }}</span>
          </header>
          <BaseChart v-if="areaItems.length" :option="areaOption" height="270px" />
          <div v-else class="chart-empty"><el-icon><MapLocation /></el-icon><span>暂无区域归属数据</span></div>
        </section>
      </div>

      <el-collapse v-if="stats" v-model="tableOpen" class="data-collapse">
        <el-collapse-item name="data">
          <template #title>
            <span class="collapse-title">
              <el-icon><Document /></el-icon>
              数据明细（可访问表格）
            </span>
          </template>
          <el-tabs v-model="tableTab" class="stat-tabs">
            <el-tab-pane label="状态" name="status">
              <el-table :data="stats.byStatus" size="small" class="stat-table">
                <el-table-column label="状态" min-width="160">
                  <template #default="{ row }">
                    <span class="legend-dot" :style="{ background: row.color }" />
                    <span>{{ row.name }}</span>
                  </template>
                </el-table-column>
                <el-table-column prop="count" label="资产数（台）" width="140" align="right" />
                <el-table-column prop="percent" label="占比（%）" width="120" align="right" />
              </el-table>
            </el-tab-pane>
            <el-tab-pane label="类型" name="type">
              <el-table :data="stats.byType" size="small" class="stat-table">
                <el-table-column prop="name" label="资产类型" min-width="160" />
                <el-table-column prop="code" label="类型编码" width="140" />
                <el-table-column prop="count" label="资产数（台）" width="140" align="right" />
                <el-table-column prop="percent" label="占比（%）" width="120" align="right" />
              </el-table>
            </el-tab-pane>
            <el-tab-pane label="部门" name="department">
              <el-table :data="stats.byDepartment" size="small" class="stat-table">
                <el-table-column prop="name" label="部门" min-width="180" />
                <el-table-column prop="count" label="资产数（台）" width="140" align="right" />
                <el-table-column prop="percent" label="占比（%）" width="120" align="right" />
              </el-table>
            </el-tab-pane>
            <el-tab-pane label="区域" name="area">
              <el-table :data="stats.byArea" size="small" class="stat-table">
                <el-table-column prop="name" label="区域" min-width="180" />
                <el-table-column prop="count" label="资产数（台）" width="140" align="right" />
                <el-table-column prop="percent" label="占比（%）" width="120" align="right" />
              </el-table>
            </el-tab-pane>
          </el-tabs>
        </el-collapse-item>
      </el-collapse>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import BaseChart from './BaseChart.vue';
import { statsApi } from '@/api/index.js';

const BLUE = '#2a78d6';
const INK = '#475569';
const MUTED = '#64748b';
const GRID_LINE = '#e8edf3';
const TOOLTIP = {
  backgroundColor: '#0f172a',
  borderWidth: 0,
  padding: [8, 11],
  textStyle: { color: '#ffffff', fontSize: 12 },
  extraCssText: 'border-radius:8px;box-shadow:0 8px 24px rgba(15,23,42,.18);',
};
const AXIS_LABEL = { color: MUTED, fontSize: 11 };
const FONT = 'Inter, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';

const stats = ref(null);
const loading = ref(true);
const error = ref('');
const updatedAt = ref('');
const tableOpen = ref([]);
const tableTab = ref('status');

const usedTypeCount = computed(() => stats.value?.byType.filter((t) => t.count > 0).length || 0);
const deptItems = computed(() => (stats.value?.byDepartment || []).filter((d) => d.count > 0).slice(0, 8));
const areaItems = computed(() => (stats.value?.byArea || []).filter((d) => d.count > 0).slice(0, 8));

function formatNumber(value) {
  return Number(value || 0).toLocaleString('zh-CN');
}

function statusColor(status, index) {
  return status.color || ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4'][index % 5];
}

const statusOption = computed(() => {
  const data = (stats.value?.byStatus || [])
    .filter((s) => s.count > 0)
    .map((s, index) => ({
      name: s.name,
      value: s.count,
      itemStyle: { color: statusColor(s, index) },
    }));
  return {
    textStyle: { fontFamily: FONT },
    tooltip: {
      ...TOOLTIP,
      trigger: 'item',
      formatter: '{b}<br/>{c} 台 · {d}%',
    },
    series: [{
      type: 'pie',
      radius: ['63%', '83%'],
      center: ['50%', '50%'],
      startAngle: 90,
      avoidLabelOverlap: true,
      itemStyle: { borderColor: '#ffffff', borderWidth: 2 },
      label: { show: false },
      labelLine: { show: false },
      emphasis: {
        scale: true,
        scaleSize: 4,
        itemStyle: { shadowBlur: 14, shadowColor: 'rgba(15,23,42,.14)' },
      },
      data,
    }],
  };
});

function barBase() {
  return {
    textStyle: { fontFamily: FONT },
    animationDuration: 480,
    grid: { left: 6, right: 8, top: 30, bottom: 6, containLabel: true },
    tooltip: {
      ...TOOLTIP,
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(42,120,214,.06)' } },
    },
    xAxis: {
      type: 'category',
      data: (stats.value?.byType || []).map((t) => t.name),
      axisLine: { lineStyle: { color: GRID_LINE } },
      axisTick: { show: false },
      axisLabel: { ...AXIS_LABEL, interval: 0 },
    },
    yAxis: { type: 'value', show: false },
    series: [{
      type: 'bar',
      barMaxWidth: 22,
      data: (stats.value?.byType || []).map((t) => t.count),
      itemStyle: { color: BLUE, borderRadius: [4, 4, 0, 0] },
      label: {
        show: true,
        position: 'top',
        color: INK,
        fontSize: 11,
        fontWeight: 500,
        formatter: (params) => (params.value > 0 ? params.value : ''),
      },
      emphasis: { itemStyle: { color: '#1f68bf' } },
    }],
  };
}
const typeOption = computed(() => barBase());

function horizontalOption(items, { valueLabel = true } = {}) {
  const reversed = [...items].reverse();
  return {
    textStyle: { fontFamily: FONT },
    animationDuration: 480,
    grid: { left: 4, right: valueLabel ? 46 : 10, top: 8, bottom: 4, containLabel: true },
    tooltip: {
      ...TOOLTIP,
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(42,120,214,.06)' } },
      formatter: (params) => {
        const item = params[0];
        return `${item.name}<br/>${item.value} 台`;
      },
    },
    xAxis: { type: 'value', show: false },
    yAxis: {
      type: 'category',
      data: reversed.map((d) => d.name),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { ...AXIS_LABEL, width: 96, overflow: 'truncate' },
    },
    series: [{
      type: 'bar',
      barMaxWidth: 16,
      data: reversed.map((d) => d.count),
      itemStyle: { color: BLUE, borderRadius: [0, 4, 4, 0] },
      label: {
        show: valueLabel,
        position: 'right',
        color: MUTED,
        fontSize: 11,
        formatter: '{c}',
      },
      emphasis: { itemStyle: { color: '#1f68bf' } },
    }],
  };
}

const deptOption = computed(() => horizontalOption(deptItems.value));
const areaOption = computed(() => horizontalOption(areaItems.value));

async function load() {
  loading.value = true;
  error.value = '';
  try {
    stats.value = await statsApi.get();
    const now = new Date();
    updatedAt.value = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  } catch (err) {
    error.value = err.message || '统计数据加载失败';
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.stats-panel { width: 100%; }
.stats-topline { display: flex; align-items: center; gap: 10px; margin-bottom: 13px; }
.topline-label { font-size: 12px; font-weight: 600; color: #475569; letter-spacing: .02em; }
.updated { font-size: 11px; color: var(--muted-light); }
.grow { flex: 1; }
.refresh { color: var(--muted); font-size: 12px; }
.error-panel {
  display: flex; align-items: center; gap: 9px;
  padding: 18px; border: 1px solid #fde68a; background: #fffbeb; color: #92400e;
  border-radius: 12px; margin-bottom: 16px; font-size: 13px;
}
.stat-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 13px; margin-bottom: 16px; min-height: 104px; }
.stat-tile {
  display: flex; align-items: flex-start; gap: 13px;
  background: #fff; border: 1px solid var(--border); border-radius: 15px;
  padding: 17px 18px; box-shadow: var(--shadow-xs);
}
.tile-icon {
  width: 40px; height: 40px; border-radius: 11px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center; font-size: 18px;
}
.tile-icon.blue { background: #eef5ff; color: #2a78d6; }
.tile-icon.purple { background: #f4f1ff; color: #7c3aed; }
.tile-icon.teal { background: #eafaf6; color: #0f766e; }
.tile-icon.amber { background: #fff8e9; color: #b45309; }
.tile-copy { display: flex; flex-direction: column; min-width: 0; }
.tile-label { font-size: 11.5px; color: var(--muted); }
.tile-copy strong { font-size: 27px; line-height: 1.25; color: var(--ink); font-weight: 650; letter-spacing: -.025em; margin-top: 2px; }
.tile-copy small { font-size: 10.5px; color: var(--muted-light); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.chart-grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 13px; }
.chart-card {
  background: #fff; border: 1px solid var(--border); border-radius: 16px;
  padding: 17px 19px 14px; box-shadow: var(--shadow-xs);
  min-width: 0;
}
.status-card { grid-column: span 5; }
.type-card { grid-column: span 7; }
.dept-card { grid-column: span 7; }
.area-card { grid-column: span 5; }
.chart-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 6px; }
.chart-head h3 { margin: 0; font-size: 14px; font-weight: 600; color: var(--ink); }
.chart-head p { margin: 4px 0 0; font-size: 10.5px; color: var(--muted-light); }
.unit { font-size: 9.5px; color: var(--muted-light); background: #f8fafc; border: 1px solid #eef2f7; padding: 2px 7px; border-radius: 999px; white-space: nowrap; }
.status-body { display: flex; align-items: center; gap: 14px; }
.donut-wrap { position: relative; width: 226px; min-width: 200px; flex-shrink: 0; }
.donut-center {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  display: flex; flex-direction: column; align-items: center; pointer-events: none;
}
.donut-center strong { font-size: 26px; font-weight: 650; color: var(--ink); letter-spacing: -.02em; }
.donut-center span { font-size: 10px; color: var(--muted-light); margin-top: 2px; }
.status-legend { list-style: none; margin: 0; padding: 0; flex: 1; min-width: 0; max-height: 216px; overflow-y: auto; }
.status-legend li { display: flex; align-items: center; gap: 7px; padding: 6px 0; border-bottom: 1px dashed #f1f5f9; font-size: 11.5px; }
.status-legend li:last-child { border-bottom: 0; }
.legend-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; display: inline-block; }
.legend-name { color: #475569; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.legend-value { color: var(--ink); font-weight: 600; font-variant-numeric: tabular-nums; }
.legend-pct { color: var(--muted-light); width: 40px; text-align: right; font-size: 10.5px; font-variant-numeric: tabular-nums; }
.chart-empty {
  height: 254px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px;
  color: var(--muted-light); font-size: 12px;
}
.chart-empty.small { height: 226px; }
.chart-empty .el-icon { font-size: 28px; color: #cbd5e1; }
.data-collapse { margin-top: 15px; background: #fff; border: 1px solid var(--border); border-radius: 14px; padding: 0 18px; }
.collapse-title { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 500; color: #475569; }
.stat-tabs { margin-top: 2px; }
.stat-table { --el-table-border-color: #eef2f7; }
@media (max-width: 1180px) {
  .stat-grid { grid-template-columns: repeat(2, 1fr); }
  .status-card, .type-card, .dept-card, .area-card { grid-column: span 6; }
  .status-body { flex-direction: column; align-items: stretch; }
  .donut-wrap { width: 100%; }
  .status-legend { max-height: none; }
}
@media (max-width: 900px) {
  .status-card, .type-card, .dept-card, .area-card { grid-column: span 12; }
  .stat-grid { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 560px) {
  .stat-grid { grid-template-columns: 1fr; }
  .tile-copy small { white-space: normal; }
}
</style>
