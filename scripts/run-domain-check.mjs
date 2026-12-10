// 用 esbuild 把领域核查脚本打包成 CJS，并注入 localStorage/window 垫片后在 Node 运行。
import { build } from '/workspace/frontend/node_modules/esbuild/lib/main.js'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const outfile = path.join(here, 'domain-check.cjs')

const shim = `
const __mem = new Map();
const __ls = {
  getItem: (k) => (__mem.has(k) ? __mem.get(k) : null),
  setItem: (k, v) => { __mem.set(k, String(v)); },
  removeItem: (k) => { __mem.delete(k); },
  clear: () => __mem.clear(),
};
globalThis.window = globalThis.window || { localStorage: __ls, addEventListener: () => {}, removeEventListener: () => {} };
globalThis.localStorage = __ls;
`

await build({
  entryPoints: [path.join(here, 'domain-check.ts')],
  outfile,
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node20',
  alias: { '@': path.join(root, 'frontend', 'src') },
  banner: { js: shim },
  logLevel: 'info',
})

await import(pathToFileURL(outfile).href)
