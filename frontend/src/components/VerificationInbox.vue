<template>
  <section class="verification-inbox" data-testid="verification-inbox">
    <header class="scope-head">
      <div>
        <h3>拆分策略 · 闭环处置核查</h3>
        <p class="scope-desc">
          接收导入图谱 / 循环依赖页选中闭环后发出的确认请求。保持旧版原策略提交核查：
          原环仍有效则旧报告按所选闭环直接办结；原边被撤回则转为需要复查的待办，新版边不得用于旧版补环。
        </p>
      </div>
      <div class="inbox-summary" data-testid="inbox-summary">
        <span class="inbox-pill">待提交 {{ counts.pending }}</span>
        <span class="inbox-pill pill-closed">已办结 {{ counts.closed }}</span>
        <span class="inbox-pill pill-review">待复查 {{ counts.review }}</span>
      </div>
    </header>

    <p v-if="notice" class="scope-notice" data-testid="inbox-notice" role="status">{{ notice }}</p>

    <p v-if="!records.length" class="inbox-empty" data-testid="inbox-empty">
      暂无闭环确认请求。请先在「导入图谱」或「循环依赖」页选中一个实际闭环，点击「向拆分策略发起确认请求」。
    </p>

    <article
      v-for="record in records"
      :key="record.id"
      class="inbox-card"
      :data-testid="`split-verification-${record.id}`"
      :data-status="record.status"
    >
      <div class="inbox-card-head">
        <strong class="inbox-id" data-testid="inbox-id">{{ record.id }}</strong>
        <span class="receipt-badge" :class="statusClass(record.status)" data-testid="inbox-status">{{ record.status }}</span>
        <span class="inbox-source">
          来源{{ record.sourceModule === 'imports' ? '导入图谱' : '循环依赖' }}
          ｜数据组：{{ record.datasetSize ? `${record.datasetSize} 条` : '自定义' }}
        </span>
      </div>

      <dl class="inbox-facts">
        <div>
          <dt>已选择的闭环</dt>
          <dd class="inbox-path" :data-testid="`inbox-path-${record.id}`">{{ record.cycle.pathText }}</dd>
        </div>
        <div>
          <dt>查验锁定版本</dt>
          <dd :data-testid="`inbox-version-${record.id}`">{{ record.version }}（完整旧版关系快照 {{ record.snapshotEdges.length }} 条）</dd>
        </div>
        <div>
          <dt>旧版原策略</dt>
          <dd>
            <select
              v-model="strategyChoices[record.id]"
              class="browser-select strategy-select"
              :data-testid="`verify-strategy-${record.id}`"
            >
              <option v-for="strategy in splitRows" :key="String(strategy.id)" :value="Number(strategy.id)">
                {{ String(strategy['登记编号'] ?? '') }}｜{{ String(strategy['策略名称'] ?? '') }}｜生效版本 {{ String(strategy['生效版本'] ?? '') }}
              </option>
            </select>
            <span class="original-strategy-tag" :data-testid="`original-strategy-${record.id}`">
              原策略：{{ record.strategyCode }} {{ record.strategyName }}（{{ record.strategyVersion }}）
            </span>
          </dd>
        </div>
      </dl>

      <div class="inbox-actions">
        <button
          type="button"
          class="btn primary big"
          :data-testid="`submit-disposition-${record.id}`"
          @click="submit(record)"
        >
          提交处置核查（按旧版原策略）
        </button>
        <button
          type="button"
          class="btn"
          :data-testid="`open-recheck-${record.id}`"
          @click="recheckId = record.id"
        >
          复查：选取外层分量并打开原环
        </button>
      </div>

      <div
        v-if="record.result"
        class="receipt"
        :class="record.result.outcome === 'review' ? 'receipt-review' : 'receipt-closed'"
        :data-testid="`receipt-${record.id}`"
        :data-receipt-kind="record.result.receiptKind"
      >
        <h4 class="receipt-title" :data-testid="`receipt-title-${record.id}`">{{ record.result.title }}</h4>
        <p class="receipt-summary" :data-testid="`receipt-summary-${record.id}`">{{ record.result.summary }}</p>
        <div class="receipt-adoption">
          <span>确认采用版本：<strong data-testid="receipt-adopted-version">{{ record.result.adoptedVersion }}</strong></span>
          <span>确认采用路径：<strong class="receipt-adopted-path" data-testid="receipt-adopted-path">{{ record.result.adoptedPath }}</strong></span>
        </div>
        <ul v-if="record.result.withdrawnEdges.length" class="receipt-withdrawn">
          <li
            v-for="edge in record.result.withdrawnEdges"
            :key="`${edge.rowId}-${edge.key}`"
            :data-testid="`receipt-withdrawn-edge-${record.id}-${edge.rowId}`"
          >
            撤回原边：{{ edge.pathText }}（{{ edge.code }}）— {{ edge.reason }}
          </li>
        </ul>
        <ul v-if="record.result.excludedNewEdges.length" class="receipt-excluded">
          <li
            v-for="edge in record.result.excludedNewEdges"
            :key="`${edge.rowId}-${edge.key}`"
            :data-testid="`receipt-excluded-new-edge-${record.id}-${edge.rowId}`"
          >
            已隔离的下一版边：{{ edge.pathText }}（生效版本 {{ edge.version }}，当前状态 {{ edge.status }}）— 未用于旧版补环
          </li>
        </ul>
        <p class="receipt-time">回执时间：{{ formatTime(record.result.checkedAt) }}</p>
      </div>

      <details class="history-details" :data-testid="`history-${record.id}`">
        <summary>查验流转记录（{{ record.history.length }}）</summary>
        <ol class="history-list">
          <li v-for="(item, index) in record.history" :key="index">
            <span class="history-time">{{ formatTime(item.at) }}</span>
            <strong>{{ item.action }}</strong>
            <span>{{ item.message }}</span>
          </li>
        </ol>
      </details>
    </article>

    <CycleRecheckModal v-if="recheckId" :verification-id="recheckId" @close="recheckId = ''" />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import CycleRecheckModal from './CycleRecheckModal.vue'
import { fetchVerifications, getSplitStrategies, submitDisposition } from '@/api/cycle-check'
import { onDataChange } from '@/data/bus'
import type { CycleVerificationRecord } from '@/domain/cycle-scope'
import type { EntryRow } from '@/data/types'

const records = ref<CycleVerificationRecord[]>([])
const splitRows = ref<EntryRow[]>([])
const strategyChoices = reactive<Record<string, number>>({})
const recheckId = ref('')
const notice = ref('')
let noticeTimer: ReturnType<typeof setTimeout> | null = null

const counts = computed(() => ({
  pending: records.value.filter((r) => r.status === '待提交').length,
  closed: records.value.filter((r) => r.status === '已办结').length,
  review: records.value.filter((r) => r.status === '待复查').length,
}))

function refresh() {
  records.value = fetchVerifications()
  splitRows.value = getSplitStrategies()
  for (const record of records.value) {
    if (strategyChoices[record.id] === undefined) {
      const fallbackId = record.strategyId || Number(splitRows.value[0]?.id ?? 0)
      strategyChoices[record.id] = fallbackId
    }
  }
}

function statusClass(status: string): string {
  if (status === '已办结') return 'badge-closed'
  if (status === '待复查') return 'badge-review'
  return 'badge-pending'
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('zh-CN', { hour12: false })
  } catch {
    return iso
  }
}

function flash(message: string) {
  notice.value = message
  if (noticeTimer) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => (notice.value = ''), 8000)
}

function submit(record: CycleVerificationRecord) {
  const strategyId = strategyChoices[record.id]
  const result = submitDisposition(record.id, strategyId || undefined)
  if (!result.ok) {
    flash(result.message)
    return
  }
  refresh()
  flash(result.message)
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
