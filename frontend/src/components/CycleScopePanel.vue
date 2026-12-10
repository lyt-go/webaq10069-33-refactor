<template>
  <section class="cycle-scope-panel" data-testid="cycle-scope-panel" :data-host="moduleKey">
    <header class="scope-head">
      <div>
        <h3>可见依赖范围 · 闭环核查</h3>
        <p class="scope-desc">
          从导入图谱里<strong>实际已确认的当前版本关系</strong>检查具体闭环；循环依赖登记仍保留原有 5 条登记与常规办理动作，两组数据互不混写。
        </p>
      </div>
      <div class="scope-dataset-actions">
        <button type="button" class="btn" data-testid="load-dataset-4" @click="onLoadDataset(4)">
          载入 4 条闭环数据
        </button>
        <button type="button" class="btn primary" data-testid="load-dataset-1800" @click="onLoadDataset(1800)">
          载入 1800 条两两成环数据
        </button>
        <button type="button" class="btn ghost" data-testid="restore-seed-imports" @click="onRestoreSeed">
          恢复示例导入
        </button>
      </div>
    </header>

    <p v-if="notice" class="scope-notice" data-testid="scope-notice" role="status">{{ notice }}</p>

    <div class="scope-controls">
      <label class="browser-field">
        <span class="browser-label">图谱关系版本范围</span>
        <select v-model="versionFilter" class="browser-select" data-testid="scope-version">
          <option value="confirmed">已确认关系（全部版本）</option>
          <option v-for="version in versionOptions" :key="version" :value="version">仅版本 {{ version }}</option>
        </select>
      </label>
      <span class="scope-dataset-meta" data-testid="scope-dataset-meta">
        {{ datasetMetaText }}
      </span>
    </div>

    <CycleBrowser
      ref="browserRef"
      :edges="scopeEdges"
      test-id-base="cycle-scope"
      component-test-id="outer-component"
      open-test-id="open-original-cycle"
      detail-test-id="cycle-detail"
      path-test-id="cycle-path"
      @select="onCycleSelect"
    />

    <div class="scope-send-bar">
      <button
        type="button"
        class="btn primary big"
        data-testid="send-cycle-confirmation"
        :disabled="!selectedCycle"
        @click="openSendModal"
      >
        选中该环 · 向拆分策略发起确认请求
      </button>
      <span v-if="selectedCycle" class="scope-selected-path" data-testid="selected-cycle-path">
        已选闭环：{{ selectedCycle.pathText }}（版本 {{ selectedCycle.version || '—' }}）
      </span>
      <span v-else class="scope-selected-path muted">请先在上方外层分量中选择并打开一个原环</span>
    </div>

    <div class="verification-list" data-testid="sent-verification-list">
      <h4>已发出的闭环确认请求（{{ verifications.length }}）</h4>
      <p v-if="!verifications.length" class="browser-empty" data-testid="no-verifications">
        还没有从闭环发出的确认请求；选中一个闭环后点击上方按钮即可发起一笔真实处置核查。
      </p>
      <article
        v-for="record in verifications"
        :key="record.id"
        class="verification-card"
        :data-testid="`sent-verification-${record.id}`"
        :data-status="record.status"
      >
        <div class="verification-card-head">
          <strong data-testid="sent-id">{{ record.id }}</strong>
          <span class="receipt-badge" :class="statusClass(record.status)" data-testid="sent-status">{{ record.status }}</span>
          <span class="verification-source">来源：{{ record.sourceModule === 'imports' ? '导入图谱' : '循环依赖' }}</span>
        </div>
        <p class="verification-path" :data-testid="`sent-path-${record.id}`">闭环路径：{{ record.cycle.pathText }}</p>
        <p class="verification-meta">
          查验版本 <strong :data-testid="`sent-version-${record.id}`">{{ record.version }}</strong>
          ｜原策略：{{ record.strategyCode }} {{ record.strategyName }}（{{ record.strategyVersion }}）
          ｜快照关系 {{ record.snapshotEdges.length }} 条
        </p>
        <div class="verification-actions">
          <RouterLink class="btn link-btn" :to="'/split'" :data-testid="`goto-split-${record.id}`">
            前往拆分策略提交处置核查
          </RouterLink>
          <button type="button" class="btn" :data-testid="`panel-recheck-${record.id}`" @click="openRecheck(record.id)">
            复查（外层分量 / 原环 / 版本路径）
          </button>
        </div>
      </article>
    </div>

    <div v-if="showSendModal && selectedCycle" class="modal-backdrop" data-testid="send-request-modal" @click.self="closeSendModal">
      <form class="modal send-modal" @submit.prevent="confirmSend">
        <h3>向拆分策略发出确认请求</h3>
        <p class="send-cycle-summary" data-testid="send-modal-path">
          闭环：{{ selectedCycle.pathText }}
        </p>
        <p class="send-cycle-version">采用关系版本：<strong data-testid="send-modal-version">{{ selectedCycle.version || '未标注' }}</strong></p>
        <label class="create-field">
          <span>保持旧版原策略（拆分策略）</span>
          <select v-model="sendStrategyId" class="browser-select" data-testid="request-strategy">
            <option v-for="strategy in splitRows" :key="String(strategy.id)" :value="Number(strategy.id)">
              {{ String(strategy['登记编号'] ?? '') }}｜{{ String(strategy['策略名称'] ?? '') }}｜生效版本 {{ String(strategy['生效版本'] ?? '') }}｜{{ String(strategy['分割依据'] ?? '') }}
            </option>
          </select>
        </label>
        <p class="send-hint">
          发出后将固化该版本的完整关系快照；另一标签撤回原边或登记下一版边，都不会改写本次旧版查验。
        </p>
        <div class="page-actions">
          <button type="button" class="btn" data-testid="cancel-send-request" @click="closeSendModal">取消</button>
          <button type="submit" class="btn primary" data-testid="confirm-send-request">发出确认请求</button>
        </div>
      </form>
    </div>

    <CycleRecheckModal v-if="recheckId" :verification-id="recheckId" @close="recheckId = ''" />
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import CycleBrowser from './CycleBrowser.vue'
import CycleRecheckModal from './CycleRecheckModal.vue'
import {
  fetchVerifications,
  loadCycleDataset,
  restoreSeedImports,
  sendCycleConfirmation,
  getSplitStrategies,
  pickOriginalStrategy,
} from '@/api/cycle-check'
import { listRows } from '@/data/local-store'
import { readDatasetMeta } from '@/data/cycle-datasets'
import { onDataChange } from '@/data/bus'
import {
  compareVersion,
  edgesFromRows,
  type CycleRef,
  type CycleVerificationRecord,
  type GraphEdge,
} from '@/domain/cycle-scope'
import type { EntryRow } from '@/data/types'

const props = defineProps<{ moduleKey: 'imports' | 'cycled' }>()

const importRows = ref<EntryRow[]>([])
const splitRows = ref<EntryRow[]>([])
const verifications = ref<CycleVerificationRecord[]>([])
const versionFilter = ref('confirmed')
const selectedCycle = ref<CycleRef | null>(null)
const notice = ref('')
const showSendModal = ref(false)
const sendStrategyId = ref<number>(0)
const recheckId = ref('')
const browserRef = ref<InstanceType<typeof CycleBrowser> | null>(null)
let noticeTimer: ReturnType<typeof setTimeout> | null = null

const scopeEdges = computed<GraphEdge[]>(() =>
  edgesFromRows(importRows.value, {
    confirmedOnly: true,
    version: versionFilter.value === 'confirmed' ? undefined : versionFilter.value,
  }),
)

const versionOptions = computed(() => {
  const versions = [...new Set(importRows.value.map((row) => String(row['生效版本'] ?? '').trim()).filter(Boolean))]
  return versions.sort((a, b) => compareVersion(b, a))
})

const datasetMetaText = computed(() => {
  const meta = readDatasetMeta()
  if (meta) return `当前分组数据：${meta.size} 条（${meta.kind === 'pair-1800' ? '900 对两两成环' : '单条 4 节点闭环'}）· 旧版 ${meta.version}`
  return `当前导入登记 ${importRows.value.length} 行；循环依赖页的 5 条登记不在此图谱内`
})

function refresh() {
  importRows.value = listRows('imports')
  splitRows.value = getSplitStrategies()
  verifications.value = fetchVerifications()
}

function flash(message: string) {
  notice.value = message
  if (noticeTimer) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    notice.value = ''
  }, 6000)
}

function onCycleSelect(cycle: CycleRef | null) {
  selectedCycle.value = cycle
}

async function onLoadDataset(size: 4 | 1800) {
  const result = loadCycleDataset(size)
  versionFilter.value = 'confirmed'
  selectedCycle.value = null
  refresh()
  flash(result.message)
  // 数据替换后 CycleBrowser 会随 edges 变化自动重新初始化到第一个外层分量
  await nextTick()
}

function onRestoreSeed() {
  const result = restoreSeedImports()
  versionFilter.value = 'confirmed'
  selectedCycle.value = null
  refresh()
  flash(result.message)
}

function openSendModal() {
  if (!selectedCycle.value) return
  const fallback = pickOriginalStrategy(selectedCycle.value.version, splitRows.value)
  sendStrategyId.value = fallback ? Number(fallback.id) : splitRows.value[0] ? Number(splitRows.value[0].id) : 0
  showSendModal.value = true
}

function closeSendModal() {
  showSendModal.value = false
}

function confirmSend() {
  if (!selectedCycle.value) return
  const record = sendCycleConfirmation({
    sourceModule: props.moduleKey,
    cycle: selectedCycle.value,
    strategyId: sendStrategyId.value || undefined,
  })
  showSendModal.value = false
  refresh()
  flash(`确认请求已发出：查验单 ${record.id} 已送达拆分策略「${record.strategyName}」，旧版 ${record.version} 完整关系已固化`)
}

function openRecheck(id: string) {
  recheckId.value = id
}

function statusClass(status: string): string {
  if (status === '已办结') return 'badge-closed'
  if (status === '待复查') return 'badge-review'
  return 'badge-pending'
}

let offChange: (() => void) | null = null
onMounted(() => {
  refresh()
  offChange = onDataChange(() => refresh())
})
onUnmounted(() => {
  offChange?.()
  if (noticeTimer) clearTimeout(noticeTimer)
})
</script>
