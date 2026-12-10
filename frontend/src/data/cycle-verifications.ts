import type { CycleVerificationRecord } from '@/domain/cycle-scope'

/**
 * 闭环查验单（确认请求 + 处置回执）的本地持久化。
 * 独立于 `chunk-station:entries`：导入图谱边的撤回/新增只改登记数据，
 * 查验单保存发起时拿到的完整旧版关系快照，两个标签通过同一 localStorage 共享。
 */

const STORE_KEY = 'chunk-station:cycle-verifications:v1'

function readAll(): CycleVerificationRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return []
  const raw = window.localStorage.getItem(STORE_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as CycleVerificationRecord[]) : []
  } catch {
    return []
  }
}

function writeAll(records: CycleVerificationRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  window.localStorage.setItem(STORE_KEY, JSON.stringify(records))
}

export function listVerifications(): CycleVerificationRecord[] {
  // 最新发起的排在最前
  return readAll().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

export function getVerification(id: string): CycleVerificationRecord | null {
  return readAll().find((record) => record.id === id) ?? null
}

export function nextVerificationId(): string {
  const max = readAll().reduce((maxId, record) => {
    const match = /^CHK-(\d+)$/.exec(record.id)
    return match ? Math.max(maxId, Number(match[1])) : maxId
  }, 0)
  return `CHK-${String(max + 1).padStart(4, '0')}`
}

export function saveVerification(record: CycleVerificationRecord): void {
  const records = readAll()
  const index = records.findIndex((item) => item.id === record.id)
  if (index >= 0) records[index] = record
  else records.push(record)
  writeAll(records)
}

export function clearVerifications(): void {
  writeAll([])
}

export function verificationStorageKey(): string {
  return STORE_KEY
}
