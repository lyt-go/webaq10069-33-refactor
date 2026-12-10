import { chromium } from 'playwright'

const STAGE = '/tmp/pwlibs/root/usr/lib/aarch64-linux-gnu:/tmp/pwlibs/root/lib/aarch64-linux-gnu'
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  env: { ...process.env, LD_LIBRARY_PATH: STAGE },
})
const page = await browser.newPage()
const errors = []
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
await page.goto('http://127.0.0.1:5173/imports', { waitUntil: 'networkidle' })
await page.waitForSelector('[data-testid="cycle-scope-panel"]', { timeout: 10000 })
const title = await page.title()
const h2 = await page.locator('h2').first().textContent()
console.log('TITLE:', title, '| H2:', h2)
console.log('console errors:', errors.slice(0, 5))
await browser.close()
console.log('SMOKE OK')
