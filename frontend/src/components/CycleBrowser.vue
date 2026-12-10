<template>
  <div class="cycle-browser" :data-testid="`${testIdBase}-root`">
    <div class="browser-toolbar">
      <label class="browser-field">
        <span class="browser-label">外层分量（连通分量）</span>
        <select
          v-model="componentId"
          class="browser-select"
          :data-testid="componentTestId"
          aria-label="选择外层分量"
          @change="handleComponentChange"
        >
          <option
            v-for="component in model.components"
            :key="component.id"
            :value="component.id"
            :data-testid="`${testIdBase}-component-option-${component.index}`"
          >
            {{ component.label }}｜{{ component.nodes.length }} 个模块｜{{ component.cycleKeys.length }} 个闭环
          </option>
        </select>
      </label>
      <p class="browser-summary" :data-testid="`${testIdBase}-summary`">
        当前可见范围共 <strong>{{ model.components.length }}</strong> 个外层分量、
        <strong>{{ model.cycles.length }}</strong> 个闭环、<strong>{{ model.edges.length }}</strong> 条关系边
      </p>
    </div>

    <div v-if="model.components.length > 1" class="component-chip-strip" :data-testid="`${testIdBase}-component-chips`">
      <button
        v-for="component in model.components"
        :key="component.id"
        type="button"
        class="component-chip"
        :class="{ active: component.id === componentId }"
        :data-testid="`${testIdBase}-component-chip-${component.index}`"
        :title="`${component.label}：${component.nodes.length} 个模块、${component.cycleKeys.length} 个闭环`"
        @click="chooseComponent(component.id)"
      >
        {{ component.label }}
      </button>
    </div>

    <div class="cycle-choice-list" :data-testid="`${testIdBase}-cycle-list`">
      <button
        v-for="(cycle, index) in cyclesOfSelected"
        :key="cycle.key"
        type="button"
        class="cycle-choice"
        :class="{ active: cycle.key === cycleKey }"
        :data-testid="`${testIdBase}-cycle-choice-${index}`"
        :data-cycle-key="cycle.key"
        @click="chooseCycle(cycle)"
      >
        <span class="cycle-choice-path">{{ cycle.pathText }}</span>
        <span class="cycle-choice-meta">{{ cycle.edges.length }} 条边 · 环长 {{ cycle.nodes.length - 1 }} · 版本 {{ cycle.version || '—' }}</span>
      </button>
      <p v-if="!cyclesOfSelected.length" class="browser-empty">该外层分量内没有检测到闭环，可切换其他分量。</p>
    </div>

    <div class="browser-actions">
      <button
        type="button"
        class="btn primary"
        :data-testid="openTestId"
        :disabled="!selectedCycle"
        @click="openDetail"
      >
        打开原环
      </button>
      <span v-if="detailOpen && selectedCycle" class="browser-opened-hint" :data-testid="`${testIdBase}-opened-hint`">
        已打开所选原环
      </span>
    </div>

    <div
      v-if="detailOpen && selectedCycle"
      class="cycle-detail"
      :data-testid="detailTestId"
    >
      <div class="cycle-detail-head">
        <h4>原环明细</h4>
        <span class="cycle-detail-version" :data-testid="`${pathTestId}-version`">{{ selectedCycle.version ? `版本 ${selectedCycle.version}` : '版本未知' }}</span>
      </div>
      <p class="cycle-path-line" :data-testid="pathTestId">{{ selectedCycle.pathText }}</p>
      <ol class="cycle-node-chain" aria-label="闭环节点顺序">
        <li v-for="(node, nodeIndex) in selectedCycle.nodes" :key="`${node}-${nodeIndex}`" class="cycle-node-chip">
          <span class="cycle-node-name">{{ node }}</span>
          <span v-if="nodeIndex < selectedCycle.nodes.length - 1" class="cycle-arrow" aria-hidden="true">→</span>
        </li>
      </ol>
      <ul class="cycle-edge-list">
        <li
          v-for="edge in selectedCycle.edges"
          :key="`${edge.rowId}-${edge.key}`"
          class="cycle-edge-item"
          :data-testid="`${testIdBase}-edge-${edge.rowId}`"
        >
          <div class="cycle-edge-route">
            <strong>{{ edge.src }} → {{ edge.tgt }}</strong>
            <span class="cycle-edge-code">{{ edge.code || '无登记编号' }}</span>
          </div>
          <div class="cycle-edge-meta">
            <span class="edge-version-tag">生效版本 {{ edge.version || '—' }}</span>
            <span class="edge-status-tag" :class="`status-${edge.status}`">状态：{{ edge.status || '—' }}</span>
            <span v-if="edge.rowId === 0" class="edge-missing-tag">当前范围缺边</span>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  buildCycleModel,
  type CycleRef,
  type GraphEdge,
} from '@/domain/cycle-scope'

const props = withDefaults(
  defineProps<{
    edges: GraphEdge[]
    testIdBase?: string
    componentTestId?: string
    openTestId?: string
    detailTestId?: string
    pathTestId?: string
    initialCycleKey?: string
    autoOpen?: boolean
  }>(),
  {
    testIdBase: 'cycle-browser',
    componentTestId: '',
    openTestId: '',
    detailTestId: '',
    pathTestId: '',
    initialCycleKey: '',
    autoOpen: false,
  },
)

const emit = defineEmits<{
  (event: 'select', cycle: CycleRef | null): void
  (event: 'open', cycle: CycleRef): void
}>()

const model = computed(() => buildCycleModel(props.edges))
const componentId = ref('')
const cycleKey = ref('')
const detailOpen = ref(false)

const resolvedComponentTestId = computed(() => props.componentTestId || `${props.testIdBase}-component`)
const resolvedOpenTestId = computed(() => props.openTestId || `${props.testIdBase}-open-original`)
const resolvedDetailTestId = computed(() => props.detailTestId || `${props.testIdBase}-detail`)
const resolvedPathTestId = computed(() => props.pathTestId || `${props.testIdBase}-path`)

const cyclesOfSelected = computed<CycleRef[]>(() => {
  if (!componentId.value) return []
  return model.value.cyclesByComponent.get(componentId.value) ?? []
})

const selectedCycle = computed<CycleRef | null>(
  () => model.value.cycles.find((cycle) => cycle.key === cycleKey.value) ?? null,
)

function findComponentOfCycle(key: string): string {
  return model.value.componentByCycle.get(key) ?? model.value.components[0]?.id ?? ''
}

function initialize(preferKey?: string) {
  const preferred = preferKey && model.value.cycles.some((c) => c.key === preferKey) ? preferKey : ''
  if (preferred) {
    cycleKey.value = preferred
    componentId.value = findComponentOfCycle(preferred)
  } else if (model.value.components.length) {
    componentId.value = model.value.components[0].id
    cycleKey.value = model.value.components[0].cycleKeys[0] ?? ''
  } else {
    componentId.value = ''
    cycleKey.value = ''
  }
  detailOpen.value = props.autoOpen && Boolean(preferred)
  emit('select', selectedCycle.value)
}

watch(
  () => props.edges,
  () => initialize(props.initialCycleKey || cycleKey.value),
  { immediate: true },
)

watch(
  () => props.initialCycleKey,
  (key) => {
    if (key) initialize(key)
  },
)

function handleComponentChange() {
  const list = cyclesOfSelected.value
  cycleKey.value = list[0]?.key ?? ''
  detailOpen.value = false
  emit('select', selectedCycle.value)
}

function chooseComponent(id: string) {
  componentId.value = id
  const list = cyclesOfSelected.value
  cycleKey.value = list[0]?.key ?? ''
  // 点选分量后直接把该分量的原环打开，便于「选取外层分量并实际打开原环」
  if (selectedCycle.value) {
    detailOpen.value = true
    emit('select', selectedCycle.value)
    emit('open', selectedCycle.value)
  } else {
    detailOpen.value = false
    emit('select', null)
  }
}

function chooseCycle(cycle: CycleRef) {
  cycleKey.value = cycle.key
  detailOpen.value = true
  emit('select', cycle)
  emit('open', cycle)
}

function openDetail() {
  if (!selectedCycle.value) return
  detailOpen.value = true
  emit('open', selectedCycle.value)
}

defineExpose({
  getSelectedCycle: () => selectedCycle.value,
  openSelected: openDetail,
})
</script>
