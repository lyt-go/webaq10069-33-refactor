import type { EntryRow } from '@/data/types'

/**
 * 可见依赖范围：把「导入图谱」的登记行归一化成带版本的图边，
 * 负责外层分量（连通分量）划分、闭环枚举，以及旧版处置时的版本隔离核查。
 *
 * 约定：
 * - 一条依赖边的身份是 `源模块 -> 目标模块`；
 * - 版本归属以登记行的「生效版本」为准，处置只允许使用与查验单同版本的关系；
 * - 已撤回的原边仍保留在登记里，但不再属于当前有效范围。
 */

export const OLD_VERSION = '2.3.0'
export const NEXT_VERSION = '2.5.0'

export type GraphEdge = {
  rowId: number
  key: string
  src: string
  tgt: string
  type: string
  code: string
  owner: string
  version: string
  note: string
  status: string
  abnormal: boolean
}

export type CycleEdgeRef = {
  rowId: number
  key: string
  src: string
  tgt: string
  version: string
  status: string
  code: string
}

export type CycleRef = {
  /** 由去重后的节点序列拼成的稳定标识 */
  key: string
  /** 首尾相同的闭环节点序列，例如 [A, B, C, A] */
  nodes: string[]
  /** 用 -> 连接的完整路径文本 */
  pathText: string
  /** 沿路径顺序的边身份键 */
  edgeKeys: string[]
  /** 沿路径顺序的边引用（含行号/版本/状态） */
  edges: CycleEdgeRef[]
  /** 该环归属的版本（取边上最常见的版本） */
  version: string
}

export type ComponentInfo = {
  id: string
  index: number
  /** 「外层分量 01」这样的展示名 */
  label: string
  nodes: string[]
  edgeCount: number
  cycleKeys: string[]
}

export type CycleModel = {
  edges: GraphEdge[]
  cycles: CycleRef[]
  components: ComponentInfo[]
  cyclesByComponent: Map<string, CycleRef[]>
  componentByCycle: Map<string, string>
}

export function edgeKey(src: string, tgt: string): string {
  return `${String(src).trim()}=>${String(tgt).trim()}`
}

export function edgeFromRow(row: EntryRow): GraphEdge {
  const src = String(row['源模块'] ?? '').trim()
  const tgt = String(row['目标模块'] ?? '').trim()
  return {
    rowId: Number(row.id) || 0,
    key: edgeKey(src, tgt),
    src,
    tgt,
    type: String(row['导入方式'] ?? ''),
    code: String(row['登记编号'] ?? ''),
    owner: String(row['负责人'] ?? ''),
    version: String(row['生效版本'] ?? '').trim(),
    note: String(row['附注'] ?? ''),
    status: String(row.status ?? ''),
    abnormal: Boolean(row.abnormal),
  }
}

/** 把登记行转成图边；默认只取实际已确认的关系。 */
export function edgesFromRows(
  rows: EntryRow[],
  options: { confirmedOnly?: boolean; version?: string; allStatuses?: boolean } = {},
): GraphEdge[] {
  const { confirmedOnly = true, version, allStatuses = false } = options
  return rows
    .map(edgeFromRow)
    .filter((edge) => edge.src && edge.tgt && edge.src !== edge.tgt)
    .filter((edge) => {
      if (version !== undefined && version !== '' && version !== 'confirmed') {
        if (edge.version !== version) return false
      }
      if (allStatuses) return true
      if (confirmedOnly) return edge.status === '已确认'
      return true
    })
}

/**
 * 版本比较：支持 2.3.0 / 2.4.0-beta1 这类语义化版本，
 * 也把「下一版」「next」「latest」视为比任何具体版本都新。
 * 返回负数/0/正数，含义同 Array.sort 比较器。
 */
export function compareVersion(a: string, b: string): number {
  const norm = (v: string): number[] => {
    const text = String(v ?? '').trim().toLowerCase()
    if (/下一版|下一个版本|next|latest|main|master/.test(text)) return [Number.POSITIVE_INFINITY]
    const nums = (text.match(/\d+/g) ?? []).map((n) => Number(n))
    return nums.length ? nums : [0]
  }
  const va = norm(a)
  const vb = norm(b)
  const len = Math.max(va.length, vb.length)
  for (let i = 0; i < len; i++) {
    const x = va[i] ?? 0
    const y = vb[i] ?? 0
    if (x !== y) return x < y ? -1 : 1
  }
  return 0
}

export function isNewerVersion(version: string, base: string): boolean {
  return compareVersion(version, base) > 0
}

/** 取一组边里最新的版本标签（用于「下一版」复查入口）。 */
export function newestVersion(edges: GraphEdge[], base?: string): string {
  const versions = [...new Set(edges.map((e) => e.version).filter(Boolean))]
  if (!versions.length) return ''
  versions.sort((a, b) => compareVersion(b, a))
  if (base) {
    const newer = versions.filter((v) => isNewerVersion(v, base))
    if (newer.length) return newer.sort((a, b) => compareVersion(b, a))[0]
  }
  return versions[0]
}

function canonicalCycleKey(nodes: string[]): string {
  // nodes 首尾相同，去掉最后一个重复起点
  return nodes.slice(0, -1).join('|')
}

/**
 * 枚举有向图中的简单闭环，按「最小节点作为起点」去重，
 * 每个有向简单环只输出一次。数据规模下 SCC 都很小（成对环为 2 节点）。
 */
export function enumerateCycles(edges: GraphEdge[]): CycleRef[] {
  const adj = new Map<string, { to: string; edge: GraphEdge }[]>()
  const nodeSet = new Set<string>()
  for (const edge of edges) {
    nodeSet.add(edge.src)
    nodeSet.add(edge.tgt)
    if (!adj.has(edge.src)) adj.set(edge.src, [])
    adj.get(edge.src)!.push({ to: edge.tgt, edge })
  }
  const nodes = [...nodeSet].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
  const nodeIndex = new Map(nodes.map((node, i) => [node, i]))

  // Tarjan 强连通分量，先把不可能成环的 DAG 节点排除
  const tarjanSccs = tarjanSCC(nodes, adj)
  const cycles: CycleRef[] = []
  const seenKeys = new Set<string>()

  for (const scc of tarjanSccs) {
    if (scc.length < 2) continue // 自引用已在 edgesFromRows 排除
    const sccSet = new Set(scc)
    const sortedScc = [...scc].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))

    for (const start of sortedScc) {
      const startIdx = nodeIndex.get(start)!
      const dfs = (current: string, path: string[]) => {
        for (const { to } of adj.get(current) ?? []) {
          if (to === start && path.length >= 2) {
            const fullNodes = [...path, start]
            const key = canonicalCycleKey(fullNodes)
            if (!seenKeys.has(key)) {
              seenKeys.add(key)
              const resolved = resolveCycleEdges(fullNodes, edges)
              cycles.push({
                key,
                nodes: fullNodes,
                pathText: fullNodes.join(' -> '),
                edgeKeys: resolved.map((e) => e.key),
                edges: resolved,
                version: mostCommonVersion(resolved.map((e) => e.version)),
              })
            }
            continue
          }
          const toIdx = nodeIndex.get(to) ?? 0
          // 只允许经过序号不小于起点的节点，保证每个环只从最小节点枚举一次
          if (!sccSet.has(to) || toIdx < startIdx) continue
          if (path.includes(to)) continue
          dfs(to, [...path, to])
        }
      }
      dfs(start, [start])
    }
  }

  // 按路径文本排序，保证 1800 条数据下顺序稳定
  return cycles.sort((a, b) => a.pathText.localeCompare(b.pathText, 'zh-Hans-CN'))
}

function edgeRef(edge: GraphEdge): CycleEdgeRef {
  return {
    rowId: edge.rowId,
    key: edge.key,
    src: edge.src,
    tgt: edge.tgt,
    version: edge.version,
    status: edge.status,
    code: edge.code,
  }
}

/** 沿闭环节点序列逐跳解析登记边（同一身份优先取该版本下第一条）。 */
export function resolveCycleEdges(nodes: string[], edges: GraphEdge[]): CycleEdgeRef[] {
  const refs: CycleEdgeRef[] = []
  for (let i = 0; i < nodes.length - 1; i++) {
    const key = edgeKey(nodes[i], nodes[i + 1])
    const match = edges.find((e) => e.key === key)
    if (match) refs.push(edgeRef(match))
    else refs.push({ rowId: 0, key, src: nodes[i], tgt: nodes[i + 1], version: '', status: '缺失', code: '' })
  }
  return refs
}

function mostCommonVersion(versions: string[]): string {
  const counts = new Map<string, number>()
  for (const v of versions) {
    if (!v) continue
    counts.set(v, (counts.get(v) ?? 0) + 1)
  }
  let best = ''
  let bestCount = 0
  for (const [v, c] of counts) {
    if (c > bestCount) {
      best = v
      bestCount = c
    }
  }
  return best
}

function tarjanSCC(nodes: string[], adj: Map<string, { to: string }[]>): string[][] {
  let index = 0
  const indices = new Map<string, number>()
  const low = new Map<string, number>()
  const stack: string[] = []
  const onStack = new Set<string>()
  const sccs: string[][] = []

  const strongConnect = (v: string) => {
    indices.set(v, index)
    low.set(v, index)
    index++
    stack.push(v)
    onStack.add(v)
    for (const { to } of adj.get(v) ?? []) {
      if (!indices.has(to)) {
        strongConnect(to)
        low.set(v, Math.min(low.get(v)!, low.get(to)!))
      } else if (onStack.has(to)) {
        low.set(v, Math.min(low.get(v)!, indices.get(to)!))
      }
    }
    if (low.get(v) === indices.get(v)) {
      const component: string[] = []
      let w = ''
      do {
        w = stack.pop()!
        onStack.delete(w)
        component.push(w)
      } while (w !== v)
      sccs.push(component)
    }
  }

  for (const node of nodes) {
    if (!indices.has(node)) strongConnect(node)
  }
  return sccs
}

/** 并查集划分弱连通分量，作为界面上的「外层分量」。 */
export function buildComponents(edges: GraphEdge[], cycles: CycleRef[]): ComponentInfo[] {
  const parent = new Map<string, string>()
  const find = (x: string): string => {
    if (!parent.has(x)) parent.set(x, x)
    let root = x
    while (parent.get(root) !== root) root = parent.get(root)!
    let cur = x
    while (parent.get(cur) !== cur) {
      const next = parent.get(cur)!
      parent.set(cur, root)
      cur = next
    }
    return root
  }
  const union = (a: string, b: string) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent.set(rb, ra)
  }
  for (const edge of edges) {
    find(edge.src)
    find(edge.tgt)
    union(edge.src, edge.tgt)
  }

  const groups = new Map<string, { nodes: Set<string>; edgeCount: number }>()
  for (const edge of edges) {
    const root = find(edge.src)
    if (!groups.has(root)) groups.set(root, { nodes: new Set(), edgeCount: 0 })
    const group = groups.get(root)!
    group.nodes.add(edge.src)
    group.nodes.add(edge.tgt)
    group.edgeCount++
  }

  const componentByCycle = new Map<string, string>()
  const cyclesByComponent = new Map<string, CycleRef[]>()
  for (const cycle of cycles) {
    const root = find(cycle.nodes[0])
    componentByCycle.set(cycle.key, root)
    if (!cyclesByComponent.has(root)) cyclesByComponent.set(root, [])
    cyclesByComponent.get(root)!.push(cycle)
  }

  const orderedRoots = [...groups.keys()].sort((a, b) => {
    const na = [...groups.get(a)!.nodes].sort((x, y) => x.localeCompare(y, 'zh-Hans-CN'))[0]
    const nb = [...groups.get(b)!.nodes].sort((x, y) => x.localeCompare(y, 'zh-Hans-CN'))[0]
    return na.localeCompare(nb, 'zh-Hans-CN')
  })

  return orderedRoots.map((root, i) => {
    const group = groups.get(root)!
    const cycleKeys = (cyclesByComponent.get(root) ?? []).map((c) => c.key)
    return {
      id: `comp-${i}`,
      index: i,
      label: `外层分量 ${String(i + 1).padStart(2, '0')}`,
      nodes: [...group.nodes].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN')),
      edgeCount: group.edgeCount,
      cycleKeys,
    }
  })
}

export function buildCycleModel(edges: GraphEdge[]): CycleModel {
  const cycles = enumerateCycles(edges)
  const components = buildComponents(edges, cycles)
  const cyclesByComponent = new Map<string, CycleRef[]>()
  const componentByCycle = new Map<string, string>()
  for (const component of components) {
    const list = cycles.filter((c) => component.cycleKeys.includes(c.key))
    cyclesByComponent.set(component.id, list)
    for (const cycle of list) componentByCycle.set(cycle.key, component.id)
  }
  return { edges, cycles, components, cyclesByComponent, componentByCycle }
}

// ===== 处置核查：旧版版本隔离判定 =====

export type CycleEdgeSnapshot = CycleEdgeRef

export type CycleVerificationInput = {
  id: string
  sourceModule: 'imports' | 'cycled'
  datasetKind: 'cycle-4' | 'pair-1800' | 'custom'
  datasetSize?: number
  version: string
  strategyId: number
  strategyCode: string
  strategyName: string
  strategyVersion: string
  cycle: CycleRef
  /** 发起查验时拿到的完整旧版关系（同版本全部已确认边） */
  snapshotEdges: GraphEdge[]
  createdAt: string
}

export type WithdrawnEdgeInfo = {
  rowId: number
  key: string
  pathText: string
  version: string
  code: string
  reason: string
}

export type ExcludedNewEdgeInfo = {
  rowId: number
  key: string
  pathText: string
  version: string
  status: string
  code: string
}

export type DispositionOutcome = 'closed' | 'review'

export type DispositionResult = {
  outcome: DispositionOutcome
  receiptKind: 'closed-direct' | 'review-rereview'
  title: string
  summary: string
  adoptedVersion: string
  adoptedPath: string
  adoptedEdgeKeys: string[]
  strategyId: number
  strategyCode: string
  strategyName: string
  strategyVersion: string
  withdrawnEdges: WithdrawnEdgeInfo[]
  excludedNewEdges: ExcludedNewEdgeInfo[]
  checkedAt: string
}

export type CycleVerificationRecord = CycleVerificationInput & {
  status: '待提交' | '已办结' | '待复查'
  result?: DispositionResult
  history: { at: string; action: string; message: string }[]
}

function pathOfRef(ref: CycleEdgeRef): string {
  return `${ref.src} -> ${ref.tgt}`
}

/**
 * 提交处置核查时的真实复查：
 * 1. 以查验单锁定的旧版闭环路径为准（采用版本=旧版）；
 * 2. 逐条核对原边在当前登记里是否仍为该旧版下的有效关系；
 * 3. 被撤回的原边 -> 转待复查；
 * 4. 版本更新的边一律隔离，绝不用来在旧版处置里补环。
 */
export function evaluateDisposition(
  record: CycleVerificationRecord,
  liveRows: EntryRow[],
  strategyOverride?: { id: number; code: string; name: string; version: string },
): DispositionResult {
  const oldVersion = record.version
  const liveEdges = liveRows.map(edgeFromRow)
  const byRowId = new Map(liveEdges.map((e) => [e.rowId, e]))
  const oldVersionEdges = liveEdges.filter((e) => e.version === oldVersion)
  const cycleNodeSet = new Set(record.cycle.nodes)

  const withdrawnEdges: WithdrawnEdgeInfo[] = []
  for (const ref of record.cycle.edges) {
    const exact = ref.rowId > 0 ? byRowId.get(ref.rowId) : undefined
    const candidates = exact
      ? [exact]
      : oldVersionEdges.filter((e) => e.key === ref.key)
    const withdrawnRow = candidates.find((e) => e.status === '已撤回')
    if (withdrawnRow) {
      withdrawnEdges.push({
        rowId: withdrawnRow.rowId,
        key: withdrawnRow.key,
        pathText: pathOfRef(ref),
        version: withdrawnRow.version || oldVersion,
        code: withdrawnRow.code || ref.code,
        reason: '原边已在另一标签执行「撤回记录」，当前不再是有效旧版关系',
      })
      continue
    }
    const active = candidates.find((e) => e.status !== '已撤回')
    if (!active) {
      withdrawnEdges.push({
        rowId: ref.rowId,
        key: ref.key,
        pathText: pathOfRef(ref),
        version: oldVersion,
        code: ref.code,
        reason: '原边在当前登记中缺失或已不可用',
      })
    }
  }

  // 与本环节点相关、但生效版本严格新于旧版的边：只登记为「下一版边」，不参与旧版判定
  const excludedNewEdges: ExcludedNewEdgeInfo[] = []
  const seenExcluded = new Set<number>()
  for (const edge of liveEdges) {
    if (!edge.version || !isNewerVersion(edge.version, oldVersion)) continue
    const relevantByKey = record.cycle.edgeKeys.includes(edge.key)
    const relevantByNodes = cycleNodeSet.has(edge.src) && cycleNodeSet.has(edge.tgt)
    if ((relevantByKey || relevantByNodes) && !seenExcluded.has(edge.rowId)) {
      seenExcluded.add(edge.rowId)
      excludedNewEdges.push({
        rowId: edge.rowId,
        key: edge.key,
        pathText: `${edge.src} -> ${edge.tgt}`,
        version: edge.version,
        status: edge.status,
        code: edge.code,
      })
    }
  }

  const strategy = strategyOverride ?? {
    id: record.strategyId,
    code: record.strategyCode,
    name: record.strategyName,
    version: record.strategyVersion,
  }
  const checkedAt = new Date().toISOString()
  const adoptedPath = record.cycle.pathText

  if (withdrawnEdges.length > 0) {
    const withdrawnText = withdrawnEdges.map((e) => `「${e.pathText}」(${e.code || e.key})`).join('；')
    const excludedText = excludedNewEdges.length
      ? excludedNewEdges.map((e) => `「${e.pathText}」@${e.version}`).join('；')
      : '无'
    return {
      outcome: 'review',
      receiptKind: 'review-rereview',
      title: '回执：原边撤回，旧报告转成需要复查的待办',
      summary:
        `所选闭环 ${adoptedPath}（确认采用版本 ${oldVersion}）的 ${withdrawnEdges.length} 条原边已撤回：${withdrawnText}。` +
        `该旧版查验不能按原闭环直接办结，已转为「待复查」待办，需在两个版本均可复查的前提下重新核验。` +
        `检出的下一版边 ${excludedText} 已按版本隔离，本次旧版处置未使用新版边补环。`,
      adoptedVersion: oldVersion,
      adoptedPath,
      adoptedEdgeKeys: record.cycle.edgeKeys,
      strategyId: strategy.id,
      strategyCode: strategy.code,
      strategyName: strategy.name,
      strategyVersion: strategy.version,
      withdrawnEdges,
      excludedNewEdges,
      checkedAt,
    }
  }

  const newerNote = excludedNewEdges.length
    ? `另有 ${excludedNewEdges.length} 条下一版边（${excludedNewEdges.map((e) => `@${e.version}`).join('、')}）与本环相关，但不属于旧版处置范围，未纳入本次办结。`
    : '未发现版本更新的替代边。'
  return {
    outcome: 'closed',
    receiptKind: 'closed-direct',
    title: '回执：旧报告按已选择的闭环直接办结',
    summary:
      `旧版查验单依据经办人选中的闭环 ${adoptedPath} 直接办结：确认采用版本 ${oldVersion}，` +
      `闭环 ${record.cycle.edges.length} 条原边在当前登记的同版本关系中均仍有效，拆分策略「${strategy.name}」（${strategy.code}，生效版本 ${strategy.version}）按原策略完成本次处置核查。${newerNote}`,
    adoptedVersion: oldVersion,
    adoptedPath,
    adoptedEdgeKeys: record.cycle.edgeKeys,
    strategyId: strategy.id,
    strategyCode: strategy.code,
    strategyName: strategy.name,
    strategyVersion: strategy.version,
    withdrawnEdges: [],
    excludedNewEdges,
    checkedAt,
  }
}

/** 复查视图的两个版本来源：旧版查验快照 + 当前登记里的下一版关系。 */
export function buildRecheckSources(
  record: CycleVerificationRecord,
  liveRows: EntryRow[],
): { value: 'old' | 'next'; label: string; edges: GraphEdge[] }[] {
  const sources: { value: 'old' | 'next'; label: string; edges: GraphEdge[] }[] = [
    {
      value: 'old',
      label: `旧版 ${record.version}（查验完整关系快照）`,
      edges: record.snapshotEdges,
    },
  ]
  const live = liveRows.map(edgeFromRow)
  const nextVersion = newestVersion(live, record.version)
  if (nextVersion) {
    sources.push({
      value: 'next' as const,
      label: `下一版 ${nextVersion}（当前登记关系）`,
      edges: live.filter((e) => e.version === nextVersion),
    })
  }
  return sources
}
