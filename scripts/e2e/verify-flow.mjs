/* 端到端核查：4 条直办结 + 1800 条双标签撤回/新版边 -> 待复查 + 两种复查 */
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173'
const STAGE = '/tmp/pwlibs/root/usr/lib/aarch64-linux-gnu:/tmp/pwlibs/root/lib/aarch64-linux-gnu'
const results = []
function check(name, cond, extra = '') {
  results.push({ name, ok: Boolean(cond), extra })
  console.log(`${cond ? 'PASS' : 'FAIL'} - ${name}${extra ? ` | ${extra}` : ''}`)
  if (!cond) throw new Error(`断言失败: ${name} ${extra}`)
}

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  env: { ...process.env, LD_LIBRARY_PATH: STAGE },
})

function attachLogs(page, tag) {
  page.on('pageerror', (err) => console.log(`[pageerror:${tag}]`, err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log(`[console-error:${tag}]`, msg.text().slice(0, 300))
  })
}

const rowCount = (page) => page.locator('.data-table tbody tr[data-testid^="row-"]').count()
const quadPath = '/src/cycles/quad/a.ts -> /src/cycles/quad/b.ts -> /src/cycles/quad/c.ts -> /src/cycles/quad/d.ts -> /src/cycles/quad/a.ts'

// ============ 场景 A：4 条数据 -> 直接办结 -> 复查 ============
{
  const ctx = await browser.newContext({ viewport: { width: 1680, height: 1000 } })
  const page = await ctx.newPage()
  attachLogs(page, 'A')
  await page.goto(`${BASE}/imports`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('[data-testid="cycle-scope-panel"]', { timeout: 15000 })

  await page.click('[data-testid="load-dataset-4"]')
  await page.waitForFunction(() => document.querySelectorAll('.data-table tbody tr[data-testid^="row-"]').length === 4, null, { timeout: 20000 })
  check('A 导入图谱生成 4 行', await rowCount(page) === 4, `rows=${await rowCount(page)}`)

  await page.selectOption('[data-testid="outer-component"]', 'comp-0')
  await page.click('[data-testid="cycle-scope-cycle-choice-0"]')
  await page.click('[data-testid="open-original-cycle"]')
  await page.waitForSelector('[data-testid="cycle-detail"]', { timeout: 5000 })
  const pathA = (await page.locator('[data-testid="cycle-path"]').textContent()).trim()
  check('A 实际打开 4 节点原环路径', pathA === quadPath, pathA)
  check('A 环边明细 4 条', await page.locator('[data-testid^="cycle-scope-edge-"]').count() === 4)

  await page.click('[data-testid="send-cycle-confirmation"]')
  await page.waitForSelector('[data-testid="send-request-modal"]', { timeout: 5000 })
  check('A 默认保持旧版原策略 SPLI-0001(id=1)', (await page.inputValue('[data-testid="request-strategy"]')) === '1')
  await page.click('[data-testid="confirm-send-request"]')
  await page.waitForSelector('[data-testid="sent-verification-CHK-0001"]', { timeout: 8000 })
  check('A 确认请求已发出 CHK-0001', true)

  await page.goto(`${BASE}/split`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('[data-testid="verification-inbox"]', { timeout: 10000 })
  await page.waitForSelector('[data-testid="split-verification-CHK-0001"]', { timeout: 8000 })
  check('A 拆分页策略仍为原策略', (await page.inputValue('[data-testid="verify-strategy-CHK-0001"]')) === '1')

  await page.click('[data-testid="submit-disposition-CHK-0001"]')
  await page.waitForSelector('[data-testid="receipt-CHK-0001"]', { timeout: 8000 })
  const receiptA = (await page.locator('[data-testid="receipt-CHK-0001"]').textContent()) || ''
  check('A 回执区分：旧报告按所选闭环直接办结', receiptA.includes('旧报告按已选择的闭环直接办结'))
  check('A 回执状态已办结', (await page.locator('[data-testid="inbox-status"]').first().textContent()).includes('已办结'))
  check('A 回执采用版本 2.3.0', ((await page.locator('[data-testid="receipt-adopted-version"]').textContent()) || '').trim() === '2.3.0')
  check('A 回执采用路径为原环', ((await page.locator('[data-testid="receipt-adopted-path"]').textContent()) || '').includes('quad/a.ts'))

  await page.click('[data-testid="open-recheck-CHK-0001"]')
  await page.waitForSelector('[data-testid="recheck-modal"]', { timeout: 5000 })
  await page.waitForSelector('[data-testid="recheck-cycle-detail"]', { timeout: 8000 })
  const recheckPathA = (await page.locator('[data-testid="recheck-cycle-path"]').textContent()) || ''
  check('A 复查打开原环且路径一致', recheckPathA.trim() === quadPath, recheckPathA.trim())
  check('A 复查显示确认采用版本', ((await page.locator('[data-testid="adopted-version"]').textContent()) || '').trim() === '2.3.0')
  check('A 复查显示确认采用路径', (await page.locator('[data-testid="adopted-path"]').textContent() || '').includes('quad/d.ts -> /src/cycles/quad/a.ts'))
  check('A 复查外层分量可选(1个)', await page.locator('[data-testid="recheck-outer-component"] option').count() === 1)
  await page.selectOption('[data-testid="recheck-outer-component"]', 'comp-0')
  await page.click('[data-testid="recheck-open-original-cycle"]')
  await page.waitForSelector('[data-testid="recheck-cycle-detail"]')
  await page.click('[data-testid="recheck-close"]')

  // 循环依赖页宿主同样能打开原环，且 5 条原有登记不变
  await page.goto(`${BASE}/cycled`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('[data-testid="cycle-scope-panel"]', { timeout: 10000 })
  check('A cycled 仍只有 5 条原有登记', await rowCount(page) === 5, `rows=${await rowCount(page)}`)
  await page.selectOption('[data-testid="outer-component"]', 'comp-0')
  await page.click('[data-testid="cycle-scope-cycle-choice-0"]')
  await page.click('[data-testid="open-original-cycle"]')
  await page.waitForSelector('[data-testid="cycle-detail"]')
  check('A 在循环依赖页也能实际打开原环', ((await page.locator('[data-testid="cycle-path"]').textContent()) || '').includes('quad/a.ts'))
  await ctx.close()
}

// ============ 场景 B：1800 条 + 双标签撤回/下一版边 -> 待复查 -> 复查 ============
{
  const ctx = await browser.newContext({ viewport: { width: 1680, height: 1000 } })
  const tabA = await ctx.newPage()
  const tabB = await ctx.newPage()
  attachLogs(tabA, 'B-A')
  attachLogs(tabB, 'B-B')

  await tabA.goto(`${BASE}/imports`, { waitUntil: 'domcontentloaded' })
  await tabA.waitForSelector('[data-testid="cycle-scope-panel"]', { timeout: 15000 })
  await tabA.click('[data-testid="load-dataset-1800"]')
  await tabA.waitForFunction(() => document.querySelectorAll('.data-table tbody tr[data-testid^="row-"]').length === 1800, null, { timeout: 40000 })
  check('B 导入图谱用 1800 条两两成环数据生成 1800 行', await rowCount(tabA) === 1800, `rows=${await rowCount(tabA)}`)
  const summary = (await tabA.locator('[data-testid="cycle-scope-summary"]').textContent()) || ''
  check('B 面板统计 900 分量/900 环/1800 边', summary.includes('900') && summary.includes('1800'), summary.replace(/\s+/g, ' '))

  // 另一标签先打开循环依赖：仍只有 5 条原有登记
  await tabB.goto(`${BASE}/cycled`, { waitUntil: 'domcontentloaded' })
  await tabB.waitForSelector('[data-testid="cycle-scope-panel"]', { timeout: 10000 })
  check('B 循环依赖仍只有 5 条原有登记（不被 1800 图谱污染）', await rowCount(tabB) === 5, `rows=${await rowCount(tabB)}`)

  // 标签 A：选外层分量 comp-0（pair-001）并实际打开原环，发出确认请求
  await tabA.bringToFront()
  await tabA.selectOption('[data-testid="outer-component"]', 'comp-0')
  await tabA.click('[data-testid="cycle-scope-cycle-choice-0"]')
  await tabA.click('[data-testid="open-original-cycle"]')
  await tabA.waitForSelector('[data-testid="cycle-detail"]', { timeout: 5000 })
  const pathB = (await tabA.locator('[data-testid="cycle-path"]').textContent()) || ''
  check('B 选中的具体闭环是 pair-001 两两两环', pathB.includes('pair-001/alpha.ts') && pathB.includes('pair-001/beta.ts'), pathB.trim())
  await tabA.click('[data-testid="send-cycle-confirmation"]')
  await tabA.waitForSelector('[data-testid="send-request-modal"]')
  check('B 确认请求默认旧版原策略', (await tabA.inputValue('[data-testid="request-strategy"]')) === '1')
  await tabA.click('[data-testid="confirm-send-request"]')
  await tabA.waitForSelector('[data-testid="sent-verification-CHK-0001"]', { timeout: 8000 })
  check('B 原查验已发出并固化完整旧版 1800 条关系', true)

  // 标签 B：撤回该环的一条原边（row id=1）
  await tabB.goto(`${BASE}/imports`, { waitUntil: 'domcontentloaded' })
  await tabB.waitForSelector('[data-testid="cycle-scope-panel"]', { timeout: 10000 })
  await tabB.click('[data-testid="action-1-撤回记录"]')
  await tabB.waitForSelector('[data-testid="row-1"][data-status="已撤回"]', { timeout: 10000 })
  check('B 标签二撤回原边 row-1 成功', true)

  // 标签 A 通过 storage 事件跨标签看到撤回（不刷新）
  await tabA.waitForSelector('[data-testid="row-1"][data-status="已撤回"]', { timeout: 10000 })
  check('B 同一工作台另一标签实时看到撤回', true)

  // 标签 B：登记一条只在下一版（2.5.0）生效的边，身份与被撤回原边相同
  await tabB.click('[data-testid="open-create"]')
  await tabB.waitForSelector('[data-testid="create-modal"]', { timeout: 5000 })
  await tabB.fill('[data-testid="create-源模块"]', '/src/cycles/pair-001/alpha.ts')
  await tabB.fill('[data-testid="create-目标模块"]', '/src/cycles/pair-001/beta.ts')
  await tabB.fill('[data-testid="create-导入方式"]', '静态导入')
  await tabB.fill('[data-testid="create-生效版本"]', '2.5.0')
  await tabB.click('[data-testid="submit-create"]')
  await tabB.waitForSelector('[data-testid="row-1801"]', { timeout: 10000 })
  await tabB.waitForFunction(() => document.querySelectorAll('.data-table tbody tr[data-testid^="row-"]').length === 1801, null, { timeout: 10000 })
  check('B 下一版边已登记（导入表 1801 行，新行 id=1801 @2.5.0）', await rowCount(tabB) === 1801)

  // 标签 A：保持旧版原策略，回到拆分策略提交这次确认
  await tabA.goto(`${BASE}/split`, { waitUntil: 'domcontentloaded' })
  await tabA.waitForSelector('[data-testid="verification-inbox"]', { timeout: 10000 })
  await tabA.waitForSelector('[data-testid="split-verification-CHK-0001"]', { timeout: 8000 })
  check('B 回到原策略下拉仍为 SPLI-0001', (await tabA.inputValue('[data-testid="verify-strategy-CHK-0001"]')) === '1')
  await tabA.click('[data-testid="submit-disposition-CHK-0001"]')
  await tabA.waitForSelector('[data-testid="receipt-CHK-0001"]', { timeout: 8000 })
  const receiptB = await tabA.locator('[data-testid="receipt-CHK-0001"]')
  await receiptB.waitFor({ state: 'visible' })
  const rbText = (await receiptB.textContent()) || ''
  check('B 回执区分：因撤回转成需要复查的待办', rbText.includes('需要复查') && rbText.includes('待办'))
  check('B 回执标记 review-rereview', (await receiptB.getAttribute('data-receipt-kind')) === 'review-rereview')
  check('B 回执列出撤回原边 row-1', await tabA.locator('[data-testid="receipt-withdrawn-edge-CHK-0001-1"]').count() === 1)
  check('B 回执隔离下一版边 row-1801', await tabA.locator('[data-testid="receipt-excluded-new-edge-CHK-0001-1801"]').count() === 1)
  check('B 明确未用新版边补环', rbText.includes('未使用新版边补环'))
  check('B 旧版处置采用版本仍为 2.3.0', ((await tabA.locator('[data-testid="receipt-adopted-version"]').textContent()) || '').trim() === '2.3.0')
  check('B 旧版处置采用路径仍是 pair-001 原环', (await tabA.locator('[data-testid="receipt-adopted-path"]').textContent() || '').includes('pair-001/alpha.ts'))
  check('B 卡片状态为待复查', (await tabA.locator('[data-testid="inbox-status"]').first().textContent()).includes('待复查'))

  // 复查：默认旧版快照 -> 原环仍可打开；切到下一版只看到新边；切回旧版原环恢复
  await tabA.click('[data-testid="open-recheck-CHK-0001"]')
  await tabA.waitForSelector('[data-testid="recheck-modal"]', { timeout: 5000 })
  await tabA.waitForSelector('[data-testid="recheck-cycle-detail"]', { timeout: 8000 })
  const rpB = (await tabA.locator('[data-testid="recheck-cycle-path"]').textContent()) || ''
  check('B 复查旧版快照实际打开 pair-001 原环', rpB.includes('pair-001/alpha.ts') && rpB.includes('pair-001/beta.ts'), rpB.trim())
  check('B 复查采用版本 2.3.0', ((await tabA.locator('[data-testid="adopted-version"]').textContent()) || '').trim() === '2.3.0')
  check('B 复查采用路径可见', (await tabA.locator('[data-testid="adopted-path"]').textContent() || '').includes('pair-001'))
  await tabA.selectOption('[data-testid="recheck-version"]', 'next')
  await tabA.waitForFunction(() => (document.querySelector('[data-testid="recheck-source-count"]')?.textContent || '').includes('1 条'), null, { timeout: 5000 })
  check('B 下一版复查视图只有新登记的 1 条边', (await tabA.locator('[data-testid="recheck-source-count"]').textContent() || '').includes('1 条'))
  await tabA.selectOption('[data-testid="recheck-version"]', 'old')
  await tabA.waitForSelector('[data-testid="recheck-cycle-detail"]', { timeout: 5000 })
  check('B 切回旧版原环重新打开', (await tabA.locator('[data-testid="recheck-cycle-path"]').textContent() || '').includes('pair-001'))
  await tabA.click('[data-testid="recheck-close"]')

  // 主面板大规模下继续选取其他外层分量并实际打开原环
  await tabA.goto(`${BASE}/imports`, { waitUntil: 'domcontentloaded' })
  await tabA.waitForSelector('[data-testid="cycle-scope-panel"]', { timeout: 10000 })
  await tabA.selectOption('[data-testid="outer-component"]', 'comp-42')
  await tabA.click('[data-testid="cycle-scope-cycle-choice-0"]')
  await tabA.click('[data-testid="open-original-cycle"]')
  await tabA.waitForSelector('[data-testid="cycle-detail"]', { timeout: 5000 })
  const p43 = (await tabA.locator('[data-testid="cycle-path"]').textContent()) || ''
  check('B 可继续选取外层分量 comp-42 并打开 pair-043 原环', p43.includes('pair-043/alpha.ts') && p43.includes('pair-043/beta.ts'), p43.trim())

  await ctx.close()
}

await browser.close()
console.log(`\nE2E 全部通过：${results.length} 项断言`)
