import type { EntryRow } from './types'
import { NEXT_VERSION, OLD_VERSION } from '@/domain/cycle-scope'

/**
 * 两组浏览器复查数据：
 * - 4 条：一条 4 节点闭环（a -> b -> c -> d -> a）；
 * - 1800 条：900 对模块两两成环（每对 alpha <-> beta，共 1800 条边）。
 * 全部为旧版（2.3.0）下已确认的真实导入关系，与循环依赖登记模块的 5 条种子互不影响。
 */

function makeImportRow(
  id: number,
  src: string,
  tgt: string,
  note: string,
  version: string = OLD_VERSION,
): EntryRow {
  return {
    id,
    status: '已确认',
    pending: false,
    abnormal: false,
    源模块: src,
    目标模块: tgt,
    导入方式: '静态导入',
    登记编号: `IMPO-${String(id).padStart(4, '0')}`,
    负责人: '经办人',
    生效版本: version,
    附注: note,
  }
}

export function buildCycleDataset(size: 4 | 1800): EntryRow[] {
  if (size === 4) {
    const a = '/src/cycles/quad/a.ts'
    const b = '/src/cycles/quad/b.ts'
    const c = '/src/cycles/quad/c.ts'
    const d = '/src/cycles/quad/d.ts'
    return [
      makeImportRow(1, a, b, '4条闭环数据：quad a -> b 原边'),
      makeImportRow(2, b, c, '4条闭环数据：quad b -> c 原边'),
      makeImportRow(3, c, d, '4条闭环数据：quad c -> d 原边'),
      makeImportRow(4, d, a, '4条闭环数据：quad d -> a 原边'),
    ]
  }

  const rows: EntryRow[] = []
  let id = 1
  for (let pair = 1; pair <= 900; pair += 1) {
    const tag = String(pair).padStart(3, '0')
    const alpha = `/src/cycles/pair-${tag}/alpha.ts`
    const beta = `/src/cycles/pair-${tag}/beta.ts`
    rows.push(makeImportRow(id, alpha, beta, `1800条成对环数据：分量 ${tag} alpha -> beta 原边`))
    id += 1
    rows.push(makeImportRow(id, beta, alpha, `1800条成对环数据：分量 ${tag} beta -> alpha 原边`))
    id += 1
  }
  return rows
}

export const DATASET_META_KEY = 'chunk-station:cycle-dataset'

export type DatasetMeta = {
  size: 4 | 1800
  kind: 'cycle-4' | 'pair-1800'
  loadedAt: string
  version: string
}

export function readDatasetMeta(): DatasetMeta | null {
  if (typeof window === 'undefined' || !window.localStorage) return null
  const raw = window.localStorage.getItem(DATASET_META_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as DatasetMeta
  } catch {
    return null
  }
}

export function writeDatasetMeta(meta: DatasetMeta): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  window.localStorage.setItem(DATASET_META_KEY, JSON.stringify(meta))
}

export { NEXT_VERSION }
