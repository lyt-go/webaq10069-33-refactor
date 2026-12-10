/* 纯领域 + 服务层逻辑核查：4 条 / 1800 条数据的分量、环枚举与处置判定 */
import assert from 'node:assert/strict'
import { buildCycleDataset } from '../frontend/src/data/cycle-datasets'
import { listRows, saveRows } from '../frontend/src/data/local-store'
import {
  buildCycleModel,
  edgesFromRows,
  evaluateDisposition,
  compareVersion,
  type CycleVerificationRecord,
} from '../frontend/src/domain/cycle-scope'
import { sendCycleConfirmation, submitDisposition, loadCycleDataset } from '../frontend/src/api/cycle-check'

function makeRecord(overrides: Partial<CycleVerificationRecord>): CycleVerificationRecord {
  return {
    id: 'CHK-0001',
    createdAt: new Date().toISOString(),
    sourceModule: 'imports',
    datasetKind: 'cycle-4',
    version: '2.3.0',
    strategyId: 1,
    strategyCode: 'SPLI-0001',
    strategyName: '路由级分割',
    strategyVersion: '2.3.0',
    cycle: { key: '', nodes: [], pathText: '', edgeKeys: [], edges: [], version: '2.3.0' },
    snapshotEdges: [],
    status: '待提交',
    history: [],
    ...overrides,
  }
}

// ---- 版本比较 ----
assert.equal(compareVersion('2.5.0', '2.3.0') > 0, true)
assert.equal(compareVersion('2.4.0-beta1', '2.3.0') > 0, true)
assert.equal(compareVersion('下一版', '2.5.0') > 0, true)
assert.equal(compareVersion('2.3.0', '2.3.0'), 0)
console.log('OK 版本比较')

// ---- 4 条数据集 ----
const ds4 = buildCycleDataset(4)
assert.equal(ds4.length, 4)
const edges4 = edgesFromRows(ds4)
const model4 = buildCycleModel(edges4)
assert.equal(model4.components.length, 1, '4条数据应有1个外层分量')
assert.equal(model4.cycles.length, 1, '4条数据应枚举到1个闭环')
const cyc4 = model4.cycles[0]
assert.equal(
  cyc4.pathText,
  '/src/cycles/quad/a.ts -> /src/cycles/quad/b.ts -> /src/cycles/quad/c.ts -> /src/cycles/quad/d.ts -> /src/cycles/quad/a.ts',
)
assert.equal(cyc4.edges.length, 4)
assert.deepEqual(cyc4.edges.map((e) => e.rowId), [1, 2, 3, 4])
assert.equal(model4.components[0].label, '外层分量 01')
console.log('OK 4条数据集：1 分量 1 四环')

// ---- 1800 条数据集 ----
const ds1800 = buildCycleDataset(1800)
assert.equal(ds1800.length, 1800)
const edges1800 = edgesFromRows(ds1800)
assert.equal(edges1800.length, 1800)
const model1800 = buildCycleModel(edges1800)
assert.equal(model1800.components.length, 900, '1800条两两成环 -> 900 个外层分量')
assert.equal(model1800.cycles.length, 900, '应枚举 900 个两两环')
const firstComp = model1800.components[0]
assert.equal(firstComp.nodes.length, 2)
assert.equal(firstComp.cycleKeys.length, 1)
const firstCycle = model1800.cycles.find((c) => c.key === firstComp.cycleKeys[0])!
assert.match(firstCycle.pathText, /pair-001\/alpha\.ts -> .*pair-001\/beta\.ts -> .*pair-001\/alpha\.ts/)
assert.equal(firstCycle.edges.length, 2)
assert.deepEqual(firstCycle.edges.map((e) => e.rowId), [1, 2])
const lastCycle = model1800.cycles[model1800.cycles.length - 1]
assert.match(lastCycle.pathText, /pair-900/)
console.log('OK 1800条数据集：900 分量 / 900 成对环；首环', firstCycle.pathText)

// ---- 处置判定：4 条无撤回 -> 直接办结 ----
const record4 = makeRecord({ datasetKind: 'cycle-4', datasetSize: 4, cycle: cyc4, snapshotEdges: edges4 })
const result4 = evaluateDisposition(record4, ds4)
assert.equal(result4.outcome, 'closed')
assert.match(result4.title, /旧报告按已选择的闭环直接办结/)
assert.equal(result4.adoptedVersion, '2.3.0')
assert.equal(result4.adoptedPath, cyc4.pathText)
assert.equal(result4.withdrawnEdges.length, 0)
console.log('OK 4条处置 -> 直接办结回执')

// ---- 处置判定：1800 首环撤回一条原边 + 登记同身份下一版边 -> 待复查，新版边被隔离 ----
const mutated1800 = ds1800.map((row) => ({ ...row }))
const withdrawnRow = mutated1800[0]
assert.equal(withdrawnRow.id, 1)
withdrawnRow.status = '已撤回'
withdrawnRow.abnormal = true
mutated1800.push({
  ...mutated1800[0],
  id: 1801,
  status: '草稿',
  pending: true,
  abnormal: false,
  登记编号: 'IMPO-1801',
  生效版本: '2.5.0',
  附注: '只在下一版生效的替代边',
})
const record1800 = makeRecord({ id: 'CHK-0002', datasetKind: 'pair-1800', datasetSize: 1800, cycle: firstCycle, snapshotEdges: edges1800 })
const result1800 = evaluateDisposition(record1800, mutated1800)
assert.equal(result1800.outcome, 'review')
assert.match(result1800.title, /需要复查的待办/)
assert.equal(result1800.withdrawnEdges.length, 1)
assert.equal(result1800.withdrawnEdges[0].rowId, 1)
assert.equal(result1800.excludedNewEdges.length, 1)
assert.equal(result1800.excludedNewEdges[0].rowId, 1801)
assert.equal(result1800.adoptedVersion, '2.3.0')
assert.equal(result1800.adoptedPath, firstCycle.pathText)
assert.match(result1800.summary, /未使用新版边补环/)
console.log('OK 1800撤回+新版边 -> 待复查；新版边隔离；采用旧版路径')

// ---- 服务层（localStorage shim）：4 条全流程 ----
const loaded4 = loadCycleDataset(4)
assert.equal(loaded4.count, 4)
const stored4 = listRows('imports')
assert.equal(stored4.length, 4)
const sent4 = sendCycleConfirmation({ sourceModule: 'cycled', cycle: cyc4 })
assert.equal(sent4.status, '待提交')
assert.equal(sent4.strategyCode, 'SPLI-0001')
assert.equal(sent4.snapshotEdges.length, 4)
const submitted4 = submitDisposition(sent4.id)
assert.ok(submitted4.ok)
assert.equal(submitted4.record!.status, '已办结')
assert.equal(submitted4.record!.result!.outcome, 'closed')
console.log('OK 服务层 4 条全流程：', sent4.id, submitted4.message)

// ---- 服务层：1800 + 模拟另一标签变异 ----
const loaded1800 = loadCycleDataset(1800)
assert.equal(loaded1800.count, 1800)
const modelAgain = buildCycleModel(edgesFromRows(listRows('imports')))
assert.equal(modelAgain.cycles.length, 900)
const sent1800 = sendCycleConfirmation({ sourceModule: 'imports', cycle: modelAgain.cycles[0] })
assert.equal(sent1800.snapshotEdges.length, 1800)

const live = listRows('imports').map((row) => ({ ...row }))
live[0].status = '已撤回'
live[0].abnormal = true
live.push({
  ...live[0],
  id: 1801,
  status: '草稿',
  pending: true,
  abnormal: false,
  登记编号: 'IMPO-1801',
  生效版本: '2.5.0',
  附注: 'next only',
})
saveRows('imports', live)

const submitted1800 = submitDisposition(sent1800.id)
assert.ok(submitted1800.ok, submitted1800.message)
assert.equal(submitted1800.record!.status, '待复查')
assert.equal(submitted1800.record!.result!.outcome, 'review')
assert.equal(submitted1800.record!.result!.withdrawnEdges[0].rowId, 1)
assert.equal(submitted1800.record!.result!.excludedNewEdges[0].rowId, 1801)
console.log('OK 服务层 1800 跨标签变异流程 -> 待复查：', submitted1800.message)

// ---- 循环依赖登记不受数据集影响：cycled 始终 5 条 ----
assert.equal(listRows('cycled').length, 5)
console.log('OK cycled 登记保持 5 条')

console.log('\n全部领域核查通过')
