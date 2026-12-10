<template>
  <div class="modal-backdrop cycle-recheck-backdrop" data-testid="recheck-modal" @click.self="close">
    <div class="modal cycle-recheck-modal" role="dialog" aria-modal="true" aria-label="闭环复查">
      <header class="recheck-head">
        <div>
          <h3>闭环复查 · {{ record?.id ?? verificationId }}</h3>
          <p class="recheck-sub">两个版本均可复查：旧版查验快照保留完整关系，下一版按当前登记查看。</p>
        </div>
        <button type="button" class="btn ghost" data-testid="recheck-close" @click="close">关闭</button>
      </header>

      <div v-if="!record" class="recheck-loading">正在读取查验单…</div>
      <template v-else>
        <div class="adoption-block" data-testid="adoption-block">
          <div class="adoption-row">
            <span class="adoption-label">确认采用版本</span>
            <strong class="adoption-value" data-testid="adopted-version">{{ record.result?.adoptedVersion ?? record.version }}</strong>
          </div>
          <div class="adoption-row adoption-path-row">
            <span class="adoption-label">确认采用路径</span>
            <strong class="adoption-path" data-testid="adopted-path">{{ record.result?.adoptedPath ?? record.cycle.pathText }}</strong>
          </div>
          <div class="adoption-row">
            <span class="adoption-label">原策略</span>
            <span class="adoption-value">
              {{ record.strategyCode }} {{ record.strategyName }}（生效版本 {{ record.strategyVersion }}）
            </span>
          </div>
          <div class="adoption-row">
            <span class="adoption-label">处置回执</span>
            <span
              class="receipt-badge"
              :class="record.result?.outcome === 'review' ? 'badge-review' : record.result ? 'badge-closed' : 'badge-pending'"
              data-testid="recheck-outcome-badge"
            >
              {{ record.status }}
            </span>
          </div>
        </div>

        <div v-if="record.result?.outcome === 'review'" class="recheck-review-notice" data-testid="recheck-review-notice">
          <p><strong>撤回影响：</strong>{{ record.result.summary }}</p>
          <ul v-if="record.result.withdrawnEdges.length">
            <li
              v-for="edge in record.result.withdrawnEdges"
              :key="`w-${edge.rowId}-${edge.key}`"
              :data-testid="`recheck-withdrawn-${edge.rowId}`"
            >
              已撤回原边：{{ edge.pathText }}（{{ edge.code }}，版本 {{ edge.version }}）
            </li>
          </ul>
          <ul v-if="record.result.excludedNewEdges.length">
            <li
              v-for="edge in record.result.excludedNewEdges"
              :key="`n-${edge.rowId}-${edge.key}`"
              :data-testid="`recheck-excluded-new-${edge.rowId}`"
            >
              下一版边（不用于旧版补环）：{{ edge.pathText }}（版本 {{ edge.version }}，当前状态 {{ edge.status }}）
            </li>
          </ul>
        </div>

        <div class="recheck-version-bar">
          <label class="browser-field">
            <span class="browser-label">复查版本</span>
            <select v-model="sourceValue" class="browser-select" data-testid="recheck-version">
              <option v-for="source in sources" :key="source.value" :value="source.value">{{ source.label }}</option>
            </select>
          </label>
          <span class="recheck-source-count" data-testid="recheck-source-count">
            该版本关系 {{ browserEdges.length }} 条
          </span>
        </div>

        <CycleBrowser
          v-if="browserEdges.length"
          :key="`${record.id}-${sourceValue}`"
          :edges="browserEdges"
          test-id-base="recheck-browser"
          component-test-id="recheck-outer-component"
          open-test-id="recheck-open-original-cycle"
          detail-test-id="recheck-cycle-detail"
          path-test-id="recheck-cycle-path"
          :initial-cycle-key="record.cycle.key"
          auto-open
        />
        <p v-else class="browser-empty" data-testid="recheck-no-edges">该版本暂无可复查的关系边。</p>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import CycleBrowser from './CycleBrowser.vue'
import { fetchVerification } from '@/api/cycle-check'
import { listRows } from '@/data/local-store'
import { onDataChange } from '@/data/bus'
import { buildRecheckSources, type CycleVerificationRecord } from '@/domain/cycle-scope'

const props = defineProps<{ verificationId: string }>()
const emit = defineEmits<{ (event: 'close'): void }>()

const record = ref<CycleVerificationRecord | null>(null)
const liveRows = ref(listRows('imports'))
const sourceValue = ref<'old' | 'next'>('old')

const sources = computed(() => (record.value ? buildRecheckSources(record.value, liveRows.value) : []))
const browserEdges = computed(() => sources.value.find((source) => source.value === sourceValue.value)?.edges ?? [])

function refresh() {
  record.value = fetchVerification(props.verificationId)
  liveRows.value = listRows('imports')
  if (!sources.value.some((source) => source.value === sourceValue.value)) sourceValue.value = 'old'
}

function close() {
  emit('close')
}

onMounted(() => {
  refresh()
  const off = onDataChange(refresh)
  window.addEventListener('keydown', onKeydown)
  return () => {
    off()
    window.removeEventListener('keydown', onKeydown)
  }
})

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') close()
}
</script>
