import { listRows, saveRows, resetRows } from '@/data/local-store'
import {
  buildCycleDataset,
  writeDatasetMeta,
  type DatasetMeta,
} from '@/data/cycle-datasets'
import {
  clearVerifications,
  getVerification,
  listVerifications,
  nextVerificationId,
  saveVerification,
} from '@/data/cycle-verifications'
import { notifyDataChange } from '@/data/bus'
import {
  edgesFromRows,
  evaluateDisposition,
  type CycleRef,
  type CycleVerificationRecord,
} from '@/domain/cycle-scope'
import type { ActionResult, EntryRow } from '@/data/types'

/**
 * 闭环核查工作台的跨模块编排：
 * 导入图谱（边/版本） -> 闭环查验单（旧版完整快照） -> 拆分策略（原策略处置回执）。
 * 所有函数都在调用时重新读取 localStorage，保证另一标签的撤回/登记可见。
 */

export type DatasetLoadResult = ActionResult & { count: number; size: number }

/** 载入 4 条或 1800 条分组数据：只替换 imports 边，循环依赖的 5 条登记保持不动。 */
export function loadCycleDataset(size: 4 | 1800): DatasetLoadResult {
  const rows = buildCycleDataset(size)
  saveRows('imports', rows)
  // 换一组数据后旧查验单不再对应同一图谱，清空避免回执串组
  clearVerifications()
  const meta: DatasetMeta = {
    size,
    kind: size === 4 ? 'cycle-4' : 'pair-1800',
    loadedAt: new Date().toISOString(),
    version: '2.3.0',
  }
  writeDatasetMeta(meta)
  notifyDataChange()
  return {
    ok: true,
    count: rows.length,
    size,
    message:
      size === 4
        ? '已载入 4 条闭环依赖：导入图谱生成 4 行，循环依赖仍为 5 条原有登记'
        : '已载入 1800 条两两成环依赖：导入图谱生成 1800 行，循环依赖仍为 5 条原有登记',
  }
}

/** 恢复内置示例导入（5 条种子边），并清空核查记录。 */
export function restoreSeedImports(): ActionResult {
  resetRows('imports')
  clearVerifications()
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem('chunk-station:cycle-dataset')
  }
  notifyDataChange()
  return { ok: true, message: '导入图谱已恢复为示例数据，闭环核查记录已清空' }
}

export function getSplitStrategies(): EntryRow[] {
  return listRows('split')
}

/** 按闭环版本匹配旧版原策略：优先同生效版本的策略，其次第一条。 */
export function pickOriginalStrategy(cycleVersion: string, strategies: EntryRow[]): EntryRow | null {
  const sameVersion = strategies.find((row) => String(row['生效版本'] ?? '').trim() === cycleVersion)
  return sameVersion ?? strategies[0] ?? null
}

export type SendConfirmationInput = {
  sourceModule: 'imports' | 'cycled'
  cycle: CycleRef
  strategyId?: number
  datasetKind?: 'cycle-4' | 'pair-1800' | 'custom'
  datasetSize?: number
}

/**
 * 经办人选中闭环后，向拆分策略发出确认请求（查验单）。
 * 发起瞬间把同版本的完整已确认关系固化为快照，之后另一标签的撤回/新版边都不改写快照。
 */
export function sendCycleConfirmation(input: SendConfirmationInput): CycleVerificationRecord {
  const liveImportRows = listRows('imports')
  const snapshotEdges = edgesFromRows(liveImportRows, {
    confirmedOnly: true,
    version: input.cycle.version || undefined,
  })
  // 若按版本过滤后没取到（理论上不会），退回全部已确认边，保证快照完整
  const snapshot = snapshotEdges.length ? snapshotEdges : edgesFromRows(liveImportRows, { confirmedOnly: true })

  const strategies = getSplitStrategies()
  const chosen =
    strategies.find((row) => Number(row.id) === Number(input.strategyId)) ??
    pickOriginalStrategy(input.cycle.version, strategies)
  const strategyId = chosen ? Number(chosen.id) : 0
  const strategyCode = chosen ? String(chosen['登记编号'] ?? '') : ''
  const strategyName = chosen ? String(chosen['策略名称'] ?? '') : ''
  const strategyVersion = chosen ? String(chosen['生效版本'] ?? '') : input.cycle.version

  const id = nextVerificationId()
  const now = new Date().toISOString()
  const cycleLength = input.cycle.nodes.length - 1
  const datasetKind =
    input.datasetKind ?? (cycleLength === 4 ? 'cycle-4' : cycleLength === 2 ? 'pair-1800' : 'custom')
  const datasetSize = input.datasetSize ?? (datasetKind === 'cycle-4' ? 4 : datasetKind === 'pair-1800' ? 1800 : undefined)
  const record: CycleVerificationRecord = {
    id,
    createdAt: now,
    sourceModule: input.sourceModule,
    datasetKind,
    datasetSize,
    version: input.cycle.version || '2.3.0',
    strategyId,
    strategyCode,
    strategyName,
    strategyVersion,
    cycle: input.cycle,
    snapshotEdges: snapshot,
    status: '待提交',
    history: [
      {
        at: now,
        action: '发出确认请求',
        message: `已按闭环 ${input.cycle.pathText} 固化旧版 ${input.cycle.version} 的 ${snapshot.length} 条完整关系，送达拆分策略「${strategyName}」（${strategyCode}）`,
      },
    ],
  }
  saveVerification(record)
  notifyDataChange()
  return record
}

export function fetchVerifications(): CycleVerificationRecord[] {
  return listVerifications()
}

export function fetchVerification(id: string): CycleVerificationRecord | null {
  return getVerification(id)
}

/**
 * 回到旧版原策略提交这次确认（处置核查）。
 * 结果由纯领域判定给出：原边仍有效 -> 旧报告按所选闭环直接办结；
 * 原边被撤回 -> 转待复查；下一版边永远不参与旧版补环。
 */
export function submitDisposition(
  id: string,
  strategyId?: number,
): { ok: boolean; message: string; record?: CycleVerificationRecord } {
  const record = getVerification(id)
  if (!record) return { ok: false, message: `没有找到核查单 ${id}` }

  const strategies = getSplitStrategies()
  const chosen = strategyId ? strategies.find((row) => Number(row.id) === Number(strategyId)) : undefined
  const strategyOverride = chosen
    ? {
        id: Number(chosen.id),
        code: String(chosen['登记编号'] ?? record.strategyCode),
        name: String(chosen['策略名称'] ?? record.strategyName),
        version: String(chosen['生效版本'] ?? record.strategyVersion),
      }
    : undefined

  const liveImportRows = listRows('imports')
  const result = evaluateDisposition(record, liveImportRows, strategyOverride)

  const updated: CycleVerificationRecord = {
    ...record,
    status: result.outcome === 'closed' ? '已办结' : '待复查',
    result,
    strategyId: result.strategyId,
    strategyCode: result.strategyCode,
    strategyName: result.strategyName,
    strategyVersion: result.strategyVersion,
    history: [
      ...record.history,
      {
        at: result.checkedAt,
        action: '提交处置核查',
        message: result.title,
      },
    ],
  }
  saveVerification(updated)
  notifyDataChange()
  return {
    ok: true,
    message: result.outcome === 'closed' ? '处置核查已提交：旧报告按已选择的闭环直接办结' : '处置核查已提交：因原边撤回，已转为需要复查的待办',
    record: updated,
  }
}
