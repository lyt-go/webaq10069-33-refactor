/* 补充核查：分量芯片点选、外部直接写 localStorage 播种、既有常规动作回归 */
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173'
const STAGE = '/tmp/pwlibs/root/usr/lib/aarch64-linux-gnu:/tmp/pwlibs/root/lib/aarch64-linux-gnu'
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  env: { ...process.env, LD_LIBRARY_PATH: STAGE },
})
const logs = []

// ---- C1：外部测试直接往 localStorage 写一组自定义 4 环，不经过页面按钮 ----
{
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`))
  await page.addInitScript(() => {
    const edge = (id, s, t, v = '3.1.0') => ({
      id, status: '已确认', pending: false, abnormal: false,
      源模块: s, 目标模块: t, 导入方式: '静态导入',
      登记编号: `IMPO-${String(id).padStart(4, '0')}`, 负责人: '外部播种', 生效版本: v, 附注: 'external',
    })
    const data = {
      imports: [
        edge(1, 'pkg/core/a', 'pkg/core/b'),
        edge(2, 'pkg/core/b', 'pkg/core/c'),
        edge(3, 'pkg/core/c', 'pkg/core/a'),
      ],
    }
    window.localStorage.setItem('chunk-station:entries', JSON.stringify(data))
  })
  await page.goto(`${BASE}/imports`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('[data-testid="cycle-scope-panel"]')
  await page.waitForFunction(() => document.querySelectorAll('.data-table tbody tr[data-testid^="row-"]').length === 3)
  await page.click('[data-testid="cycle-scope-cycle-choice-0"]')
  await page.waitForSelector('[data-testid="cycle-detail"]')
  const p = (await page.locator('[data-testid="cycle-path"]').textContent()) || ''
  assert.ok(p.includes('pkg/core/a') && p.includes('pkg/core/c -> pkg/core/a'), p)
  console.log('PASS - C1 外部 localStorage 播种的自定义三环可被检查:', p.trim())

  // 既有模块登记动作回归：模块页 5 条种子，撤回 id=1
  await page.goto(`${BASE}/module`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('[data-testid="row-1"]')
  await page.click('[data-testid="action-1-撤回记录"]')
  await page.waitForSelector('[data-testid="row-1"][data-status="已撤回"]', { timeout: 8000 })
  console.log('PASS - C2 模块登记既有「撤回记录」动作行为不变')

  // 既有循环依赖常规办理：CYCL id=2 待确认 -> 确认循环 -> 已确认；表格仍 5 行
  await page.goto(`${BASE}/cycled`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('[data-testid="row-2"]')
  const before = await page.locator('[data-testid="row-2"]').getAttribute('data-status')
  assert.equal(before, '待确认')
  await page.click('[data-testid="action-2-确认循环"]')
  await page.waitForSelector('[data-testid="row-2"][data-status="已确认"]', { timeout: 8000 })
  assert.equal(await page.locator('.data-table tbody tr[data-testid^="row-"]').count(), 5)
  console.log('PASS - C3 循环依赖既有「确认循环」常规办理不变，仍 5 条登记')
  await ctx.close()
}

// ---- C4：1800 数据下用分量芯片直接点选第 8 个外层分量（comp-7 -> pair-008） ----
{
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`))
  await page.goto(`${BASE}/imports`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('[data-testid="cycle-scope-panel"]')
  await page.click('[data-testid="load-dataset-1800"]')
  await page.waitForFunction(() => document.querySelectorAll('.data-table tbody tr[data-testid^="row-"]').length === 1800, null, { timeout: 40000 })
  await page.waitForSelector('[data-testid="cycle-scope-component-chip-7"]')
  await page.click('[data-testid="cycle-scope-component-chip-7"]')
  await page.waitForSelector('[data-testid="cycle-detail"]', { timeout: 5000 })
  const p = (await page.locator('[data-testid="cycle-path"]').textContent()) || ''
  assert.ok(p.includes('pair-008/alpha.ts') && p.includes('pair-008/beta.ts'), p)
  const activeChip = await page.locator('.component-chip.active').getAttribute('data-testid')
  assert.equal(activeChip, 'cycle-scope-component-chip-7')
  console.log('PASS - C4 分量芯片点选 comp-7 并直接打开 pair-008 原环:', p.trim())
  await ctx.close()
}

if (logs.length) {
  console.log('页面错误:', logs)
  process.exit(1)
}
await browser.close()
console.log('\n补充核查全部通过')
