import { chromium } from 'playwright'
const STAGE = '/tmp/pwlibs/root/usr/lib/aarch64-linux-gnu:/tmp/pwlibs/root/lib/aarch64-linux-gnu'
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'], env: { ...process.env, LD_LIBRARY_PATH: STAGE } })
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)) })
for (const path of ['/', '/desk.html']) {
  await page.goto('http://127.0.0.1:5173' + path, { waitUntil: 'networkidle' })
  const h = await page.locator('h1, h2').first().textContent().catch(() => '(no heading)')
  console.log(path, '->', h.trim())
}
console.log('errors:', errors.length ? errors : 'none')
await browser.close()
process.exit(errors.length ? 1 : 0)
