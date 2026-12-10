import { chromium } from 'playwright'
import fs from 'node:fs'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173'
const STAGE = '/tmp/pwlibs/root/usr/lib/aarch64-linux-gnu:/tmp/pwlibs/root/lib/aarch64-linux-gnu'
fs.mkdirSync('/workspace/scripts/e2e/shots', { recursive: true })
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  env: { ...process.env, LD_LIBRARY_PATH: STAGE },
})
const ctx = await browser.newContext({ viewport: { width: 1680, height: 1100 } })
const page = await ctx.newPage()
page.on('pageerror', (e) => console.log('pageerror:', e.message))

await page.goto(`${BASE}/imports`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('[data-testid="cycle-scope-panel"]')
await page.click('[data-testid="load-dataset-4"]')
await page.waitForFunction(() => document.querySelectorAll('.data-table tbody tr[data-testid^="row-"]').length === 4)
await page.click('[data-testid="cycle-scope-cycle-choice-0"]')
await page.click('[data-testid="open-original-cycle"]')
await page.waitForSelector('[data-testid="cycle-detail"]')
await page.screenshot({ path: '/workspace/scripts/e2e/shots/01-imports-cycle.png', fullPage: true })

await page.click('[data-testid="send-cycle-confirmation"]')
await page.waitForSelector('[data-testid="send-request-modal"]')
await page.screenshot({ path: '/workspace/scripts/e2e/shots/02-send-modal.png' })
await page.click('[data-testid="confirm-send-request"]')
await page.waitForSelector('[data-testid="sent-verification-CHK-0001"]')

// 用页面里的 RouterLink 客户端跳转到拆分策略
await page.click('[data-testid="goto-split-CHK-0001"]')
await page.waitForURL('**/split')
await page.waitForSelector('[data-testid="split-verification-CHK-0001"]')
console.log('RouterLink 客户端跳转 /split OK')
await page.screenshot({ path: '/workspace/scripts/e2e/shots/03-split-inbox.png', fullPage: true })

await page.click('[data-testid="submit-disposition-CHK-0001"]')
await page.waitForSelector('[data-testid="receipt-CHK-0001"]')
await page.locator('[data-testid="receipt-CHK-0001"]').scrollIntoViewIfNeeded()
await page.screenshot({ path: '/workspace/scripts/e2e/shots/04-receipt-closed.png', fullPage: true })

await page.click('[data-testid="open-recheck-CHK-0001"]')
await page.waitForSelector('[data-testid="recheck-cycle-detail"]')
await page.screenshot({ path: '/workspace/scripts/e2e/shots/05-recheck-modal.png' })
await page.click('[data-testid="recheck-close"]')

// 1800 场景回执截图（变异后待复查）
await page.goto(`${BASE}/imports`)
await page.waitForSelector('[data-testid="cycle-scope-panel"]')
await page.click('[data-testid="load-dataset-1800"]')
await page.waitForFunction(() => document.querySelectorAll('.data-table tbody tr[data-testid^="row-"]').length === 1800, null, { timeout: 40000 })
await page.click('[data-testid="cycle-scope-cycle-choice-0"]')
await page.click('[data-testid="open-original-cycle"]')
await page.click('[data-testid="send-cycle-confirmation"]')
await page.waitForSelector('[data-testid="send-request-modal"]')
await page.click('[data-testid="confirm-send-request"]')
await page.waitForSelector('[data-testid="sent-verification-CHK-0001"]')
// 同页模拟撤回 + 新版边（直接走 UI 行操作与建单）
await page.click('[data-testid="action-1-撤回记录"]')
await page.waitForSelector('[data-testid="row-1"][data-status="已撤回"]')
await page.click('[data-testid="open-create"]')
await page.waitForSelector('[data-testid="create-modal"]')
await page.fill('[data-testid="create-源模块"]', '/src/cycles/pair-001/alpha.ts')
await page.fill('[data-testid="create-目标模块"]', '/src/cycles/pair-001/beta.ts')
await page.fill('[data-testid="create-导入方式"]', '静态导入')
await page.fill('[data-testid="create-生效版本"]', '2.6.0-next')
await page.click('[data-testid="submit-create"]')
await page.waitForSelector('[data-testid="row-1801"]')
await page.goto(`${BASE}/split`)
await page.waitForSelector('[data-testid="split-verification-CHK-0001"]')
await page.click('[data-testid="submit-disposition-CHK-0001"]')
await page.waitForSelector('[data-testid="receipt-CHK-0001"]')
await page.locator('[data-testid="receipt-CHK-0001"]').scrollIntoViewIfNeeded()
await page.screenshot({ path: '/workspace/scripts/e2e/shots/06-receipt-review.png', fullPage: true })
await page.click('[data-testid="open-recheck-CHK-0001"]')
await page.waitForSelector('[data-testid="recheck-modal"]')
await page.waitForSelector('[data-testid="recheck-cycle-detail"]')
await page.screenshot({ path: '/workspace/scripts/e2e/shots/07-recheck-1800.png' })

await browser.close()
console.log('截图与 RouterLink 核查完成')
