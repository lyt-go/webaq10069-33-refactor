/**
 * 工作台内的数据变更总线：
 * - 同一标签内的跨组件动作（如载入压测数据）通过 notifyDataChange 通知；
 * - 其他标签写入 localStorage 时，浏览器触发 storage 事件，这里统一转发。
 * 组件订阅后自行重新读取最新数据，避免模块级缓存造成跨标签旧数据。
 */

type ChangeListener = () => void

const listeners = new Set<ChangeListener>()

export function notifyDataChange(): void {
  for (const listener of [...listeners]) {
    try {
      listener()
    } catch {
      /* 单个订阅者失败不影响其他刷新 */
    }
  }
}

export function onDataChange(listener: ChangeListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (
      event.key === 'chunk-station:entries' ||
      event.key === 'chunk-station:cycle-verifications:v1' ||
      event.key === 'chunk-station:cycle-dataset'
    ) {
      notifyDataChange()
    }
  })
}
