
const __mem = new Map();
const __ls = {
  getItem: (k) => (__mem.has(k) ? __mem.get(k) : null),
  setItem: (k, v) => { __mem.set(k, String(v)); },
  removeItem: (k) => { __mem.delete(k); },
  clear: () => __mem.clear(),
};
globalThis.window = globalThis.window || { localStorage: __ls, addEventListener: () => {}, removeEventListener: () => {} };
globalThis.localStorage = __ls;

var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../scripts/domain-check.ts
var import_strict = __toESM(require("node:assert/strict"));

// src/domain/cycle-scope.ts
var OLD_VERSION = "2.3.0";
function edgeKey(src, tgt) {
  return `${String(src).trim()}=>${String(tgt).trim()}`;
}
function edgeFromRow(row) {
  const src = String(row["\u6E90\u6A21\u5757"] ?? "").trim();
  const tgt = String(row["\u76EE\u6807\u6A21\u5757"] ?? "").trim();
  return {
    rowId: Number(row.id) || 0,
    key: edgeKey(src, tgt),
    src,
    tgt,
    type: String(row["\u5BFC\u5165\u65B9\u5F0F"] ?? ""),
    code: String(row["\u767B\u8BB0\u7F16\u53F7"] ?? ""),
    owner: String(row["\u8D1F\u8D23\u4EBA"] ?? ""),
    version: String(row["\u751F\u6548\u7248\u672C"] ?? "").trim(),
    note: String(row["\u9644\u6CE8"] ?? ""),
    status: String(row.status ?? ""),
    abnormal: Boolean(row.abnormal)
  };
}
function edgesFromRows(rows, options = {}) {
  const { confirmedOnly = true, version, allStatuses = false } = options;
  return rows.map(edgeFromRow).filter((edge) => edge.src && edge.tgt && edge.src !== edge.tgt).filter((edge) => {
    if (version !== void 0 && version !== "" && version !== "confirmed") {
      if (edge.version !== version) return false;
    }
    if (allStatuses) return true;
    if (confirmedOnly) return edge.status === "\u5DF2\u786E\u8BA4";
    return true;
  });
}
function compareVersion(a, b) {
  const norm = (v) => {
    const text = String(v ?? "").trim().toLowerCase();
    if (/下一版|下一个版本|next|latest|main|master/.test(text)) return [Number.POSITIVE_INFINITY];
    const nums = (text.match(/\d+/g) ?? []).map((n) => Number(n));
    return nums.length ? nums : [0];
  };
  const va = norm(a);
  const vb = norm(b);
  const len = Math.max(va.length, vb.length);
  for (let i = 0; i < len; i++) {
    const x = va[i] ?? 0;
    const y = vb[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}
function isNewerVersion(version, base) {
  return compareVersion(version, base) > 0;
}
function canonicalCycleKey(nodes) {
  return nodes.slice(0, -1).join("|");
}
function enumerateCycles(edges) {
  const adj = /* @__PURE__ */ new Map();
  const nodeSet = /* @__PURE__ */ new Set();
  for (const edge of edges) {
    nodeSet.add(edge.src);
    nodeSet.add(edge.tgt);
    if (!adj.has(edge.src)) adj.set(edge.src, []);
    adj.get(edge.src).push({ to: edge.tgt, edge });
  }
  const nodes = [...nodeSet].sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
  const nodeIndex = new Map(nodes.map((node, i) => [node, i]));
  const tarjanSccs = tarjanSCC(nodes, adj);
  const cycles = [];
  const seenKeys = /* @__PURE__ */ new Set();
  for (const scc of tarjanSccs) {
    if (scc.length < 2) continue;
    const sccSet = new Set(scc);
    const sortedScc = [...scc].sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
    for (const start of sortedScc) {
      const startIdx = nodeIndex.get(start);
      const dfs = (current, path) => {
        for (const { to } of adj.get(current) ?? []) {
          if (to === start && path.length >= 2) {
            const fullNodes = [...path, start];
            const key = canonicalCycleKey(fullNodes);
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              const resolved = resolveCycleEdges(fullNodes, edges);
              cycles.push({
                key,
                nodes: fullNodes,
                pathText: fullNodes.join(" -> "),
                edgeKeys: resolved.map((e) => e.key),
                edges: resolved,
                version: mostCommonVersion(resolved.map((e) => e.version))
              });
            }
            continue;
          }
          const toIdx = nodeIndex.get(to) ?? 0;
          if (!sccSet.has(to) || toIdx < startIdx) continue;
          if (path.includes(to)) continue;
          dfs(to, [...path, to]);
        }
      };
      dfs(start, [start]);
    }
  }
  return cycles.sort((a, b) => a.pathText.localeCompare(b.pathText, "zh-Hans-CN"));
}
function edgeRef(edge) {
  return {
    rowId: edge.rowId,
    key: edge.key,
    src: edge.src,
    tgt: edge.tgt,
    version: edge.version,
    status: edge.status,
    code: edge.code
  };
}
function resolveCycleEdges(nodes, edges) {
  const refs = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const key = edgeKey(nodes[i], nodes[i + 1]);
    const match = edges.find((e) => e.key === key);
    if (match) refs.push(edgeRef(match));
    else refs.push({ rowId: 0, key, src: nodes[i], tgt: nodes[i + 1], version: "", status: "\u7F3A\u5931", code: "" });
  }
  return refs;
}
function mostCommonVersion(versions) {
  const counts = /* @__PURE__ */ new Map();
  for (const v of versions) {
    if (!v) continue;
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  let best = "";
  let bestCount = 0;
  for (const [v, c] of counts) {
    if (c > bestCount) {
      best = v;
      bestCount = c;
    }
  }
  return best;
}
function tarjanSCC(nodes, adj) {
  let index = 0;
  const indices = /* @__PURE__ */ new Map();
  const low = /* @__PURE__ */ new Map();
  const stack = [];
  const onStack = /* @__PURE__ */ new Set();
  const sccs = [];
  const strongConnect = (v) => {
    indices.set(v, index);
    low.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);
    for (const { to } of adj.get(v) ?? []) {
      if (!indices.has(to)) {
        strongConnect(to);
        low.set(v, Math.min(low.get(v), low.get(to)));
      } else if (onStack.has(to)) {
        low.set(v, Math.min(low.get(v), indices.get(to)));
      }
    }
    if (low.get(v) === indices.get(v)) {
      const component = [];
      let w = "";
      do {
        w = stack.pop();
        onStack.delete(w);
        component.push(w);
      } while (w !== v);
      sccs.push(component);
    }
  };
  for (const node of nodes) {
    if (!indices.has(node)) strongConnect(node);
  }
  return sccs;
}
function buildComponents(edges, cycles) {
  const parent = /* @__PURE__ */ new Map();
  const find = (x) => {
    if (!parent.has(x)) parent.set(x, x);
    let root = x;
    while (parent.get(root) !== root) root = parent.get(root);
    let cur = x;
    while (parent.get(cur) !== cur) {
      const next = parent.get(cur);
      parent.set(cur, root);
      cur = next;
    }
    return root;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  for (const edge of edges) {
    find(edge.src);
    find(edge.tgt);
    union(edge.src, edge.tgt);
  }
  const groups = /* @__PURE__ */ new Map();
  for (const edge of edges) {
    const root = find(edge.src);
    if (!groups.has(root)) groups.set(root, { nodes: /* @__PURE__ */ new Set(), edgeCount: 0 });
    const group = groups.get(root);
    group.nodes.add(edge.src);
    group.nodes.add(edge.tgt);
    group.edgeCount++;
  }
  const componentByCycle = /* @__PURE__ */ new Map();
  const cyclesByComponent = /* @__PURE__ */ new Map();
  for (const cycle of cycles) {
    const root = find(cycle.nodes[0]);
    componentByCycle.set(cycle.key, root);
    if (!cyclesByComponent.has(root)) cyclesByComponent.set(root, []);
    cyclesByComponent.get(root).push(cycle);
  }
  const orderedRoots = [...groups.keys()].sort((a, b) => {
    const na = [...groups.get(a).nodes].sort((x, y) => x.localeCompare(y, "zh-Hans-CN"))[0];
    const nb = [...groups.get(b).nodes].sort((x, y) => x.localeCompare(y, "zh-Hans-CN"))[0];
    return na.localeCompare(nb, "zh-Hans-CN");
  });
  return orderedRoots.map((root, i) => {
    const group = groups.get(root);
    const cycleKeys = (cyclesByComponent.get(root) ?? []).map((c) => c.key);
    return {
      id: `comp-${i}`,
      index: i,
      label: `\u5916\u5C42\u5206\u91CF ${String(i + 1).padStart(2, "0")}`,
      nodes: [...group.nodes].sort((a, b) => a.localeCompare(b, "zh-Hans-CN")),
      edgeCount: group.edgeCount,
      cycleKeys
    };
  });
}
function buildCycleModel(edges) {
  const cycles = enumerateCycles(edges);
  const components = buildComponents(edges, cycles);
  const cyclesByComponent = /* @__PURE__ */ new Map();
  const componentByCycle = /* @__PURE__ */ new Map();
  for (const component of components) {
    const list = cycles.filter((c) => component.cycleKeys.includes(c.key));
    cyclesByComponent.set(component.id, list);
    for (const cycle of list) componentByCycle.set(cycle.key, component.id);
  }
  return { edges, cycles, components, cyclesByComponent, componentByCycle };
}
function pathOfRef(ref) {
  return `${ref.src} -> ${ref.tgt}`;
}
function evaluateDisposition(record, liveRows, strategyOverride) {
  const oldVersion = record.version;
  const liveEdges = liveRows.map(edgeFromRow);
  const byRowId = new Map(liveEdges.map((e) => [e.rowId, e]));
  const oldVersionEdges = liveEdges.filter((e) => e.version === oldVersion);
  const cycleNodeSet = new Set(record.cycle.nodes);
  const withdrawnEdges = [];
  for (const ref of record.cycle.edges) {
    const exact = ref.rowId > 0 ? byRowId.get(ref.rowId) : void 0;
    const candidates = exact ? [exact] : oldVersionEdges.filter((e) => e.key === ref.key);
    const withdrawnRow2 = candidates.find((e) => e.status === "\u5DF2\u64A4\u56DE");
    if (withdrawnRow2) {
      withdrawnEdges.push({
        rowId: withdrawnRow2.rowId,
        key: withdrawnRow2.key,
        pathText: pathOfRef(ref),
        version: withdrawnRow2.version || oldVersion,
        code: withdrawnRow2.code || ref.code,
        reason: "\u539F\u8FB9\u5DF2\u5728\u53E6\u4E00\u6807\u7B7E\u6267\u884C\u300C\u64A4\u56DE\u8BB0\u5F55\u300D\uFF0C\u5F53\u524D\u4E0D\u518D\u662F\u6709\u6548\u65E7\u7248\u5173\u7CFB"
      });
      continue;
    }
    const active = candidates.find((e) => e.status !== "\u5DF2\u64A4\u56DE");
    if (!active) {
      withdrawnEdges.push({
        rowId: ref.rowId,
        key: ref.key,
        pathText: pathOfRef(ref),
        version: oldVersion,
        code: ref.code,
        reason: "\u539F\u8FB9\u5728\u5F53\u524D\u767B\u8BB0\u4E2D\u7F3A\u5931\u6216\u5DF2\u4E0D\u53EF\u7528"
      });
    }
  }
  const excludedNewEdges = [];
  const seenExcluded = /* @__PURE__ */ new Set();
  for (const edge of liveEdges) {
    if (!edge.version || !isNewerVersion(edge.version, oldVersion)) continue;
    const relevantByKey = record.cycle.edgeKeys.includes(edge.key);
    const relevantByNodes = cycleNodeSet.has(edge.src) && cycleNodeSet.has(edge.tgt);
    if ((relevantByKey || relevantByNodes) && !seenExcluded.has(edge.rowId)) {
      seenExcluded.add(edge.rowId);
      excludedNewEdges.push({
        rowId: edge.rowId,
        key: edge.key,
        pathText: `${edge.src} -> ${edge.tgt}`,
        version: edge.version,
        status: edge.status,
        code: edge.code
      });
    }
  }
  const strategy = strategyOverride ?? {
    id: record.strategyId,
    code: record.strategyCode,
    name: record.strategyName,
    version: record.strategyVersion
  };
  const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
  const adoptedPath = record.cycle.pathText;
  if (withdrawnEdges.length > 0) {
    const withdrawnText = withdrawnEdges.map((e) => `\u300C${e.pathText}\u300D(${e.code || e.key})`).join("\uFF1B");
    const excludedText = excludedNewEdges.length ? excludedNewEdges.map((e) => `\u300C${e.pathText}\u300D@${e.version}`).join("\uFF1B") : "\u65E0";
    return {
      outcome: "review",
      receiptKind: "review-rereview",
      title: "\u56DE\u6267\uFF1A\u539F\u8FB9\u64A4\u56DE\uFF0C\u65E7\u62A5\u544A\u8F6C\u6210\u9700\u8981\u590D\u67E5\u7684\u5F85\u529E",
      summary: `\u6240\u9009\u95ED\u73AF ${adoptedPath}\uFF08\u786E\u8BA4\u91C7\u7528\u7248\u672C ${oldVersion}\uFF09\u7684 ${withdrawnEdges.length} \u6761\u539F\u8FB9\u5DF2\u64A4\u56DE\uFF1A${withdrawnText}\u3002\u8BE5\u65E7\u7248\u67E5\u9A8C\u4E0D\u80FD\u6309\u539F\u95ED\u73AF\u76F4\u63A5\u529E\u7ED3\uFF0C\u5DF2\u8F6C\u4E3A\u300C\u5F85\u590D\u67E5\u300D\u5F85\u529E\uFF0C\u9700\u5728\u4E24\u4E2A\u7248\u672C\u5747\u53EF\u590D\u67E5\u7684\u524D\u63D0\u4E0B\u91CD\u65B0\u6838\u9A8C\u3002\u68C0\u51FA\u7684\u4E0B\u4E00\u7248\u8FB9 ${excludedText} \u5DF2\u6309\u7248\u672C\u9694\u79BB\uFF0C\u672C\u6B21\u65E7\u7248\u5904\u7F6E\u672A\u4F7F\u7528\u65B0\u7248\u8FB9\u8865\u73AF\u3002`,
      adoptedVersion: oldVersion,
      adoptedPath,
      adoptedEdgeKeys: record.cycle.edgeKeys,
      strategyId: strategy.id,
      strategyCode: strategy.code,
      strategyName: strategy.name,
      strategyVersion: strategy.version,
      withdrawnEdges,
      excludedNewEdges,
      checkedAt
    };
  }
  const newerNote = excludedNewEdges.length ? `\u53E6\u6709 ${excludedNewEdges.length} \u6761\u4E0B\u4E00\u7248\u8FB9\uFF08${excludedNewEdges.map((e) => `@${e.version}`).join("\u3001")}\uFF09\u4E0E\u672C\u73AF\u76F8\u5173\uFF0C\u4F46\u4E0D\u5C5E\u4E8E\u65E7\u7248\u5904\u7F6E\u8303\u56F4\uFF0C\u672A\u7EB3\u5165\u672C\u6B21\u529E\u7ED3\u3002` : "\u672A\u53D1\u73B0\u7248\u672C\u66F4\u65B0\u7684\u66FF\u4EE3\u8FB9\u3002";
  return {
    outcome: "closed",
    receiptKind: "closed-direct",
    title: "\u56DE\u6267\uFF1A\u65E7\u62A5\u544A\u6309\u5DF2\u9009\u62E9\u7684\u95ED\u73AF\u76F4\u63A5\u529E\u7ED3",
    summary: `\u65E7\u7248\u67E5\u9A8C\u5355\u4F9D\u636E\u7ECF\u529E\u4EBA\u9009\u4E2D\u7684\u95ED\u73AF ${adoptedPath} \u76F4\u63A5\u529E\u7ED3\uFF1A\u786E\u8BA4\u91C7\u7528\u7248\u672C ${oldVersion}\uFF0C\u95ED\u73AF ${record.cycle.edges.length} \u6761\u539F\u8FB9\u5728\u5F53\u524D\u767B\u8BB0\u7684\u540C\u7248\u672C\u5173\u7CFB\u4E2D\u5747\u4ECD\u6709\u6548\uFF0C\u62C6\u5206\u7B56\u7565\u300C${strategy.name}\u300D\uFF08${strategy.code}\uFF0C\u751F\u6548\u7248\u672C ${strategy.version}\uFF09\u6309\u539F\u7B56\u7565\u5B8C\u6210\u672C\u6B21\u5904\u7F6E\u6838\u67E5\u3002${newerNote}`,
    adoptedVersion: oldVersion,
    adoptedPath,
    adoptedEdgeKeys: record.cycle.edgeKeys,
    strategyId: strategy.id,
    strategyCode: strategy.code,
    strategyName: strategy.name,
    strategyVersion: strategy.version,
    withdrawnEdges: [],
    excludedNewEdges,
    checkedAt
  };
}

// src/data/cycle-datasets.ts
function makeImportRow(id, src, tgt, note, version = OLD_VERSION) {
  return {
    id,
    status: "\u5DF2\u786E\u8BA4",
    pending: false,
    abnormal: false,
    \u6E90\u6A21\u5757: src,
    \u76EE\u6807\u6A21\u5757: tgt,
    \u5BFC\u5165\u65B9\u5F0F: "\u9759\u6001\u5BFC\u5165",
    \u767B\u8BB0\u7F16\u53F7: `IMPO-${String(id).padStart(4, "0")}`,
    \u8D1F\u8D23\u4EBA: "\u7ECF\u529E\u4EBA",
    \u751F\u6548\u7248\u672C: version,
    \u9644\u6CE8: note
  };
}
function buildCycleDataset(size) {
  if (size === 4) {
    const a = "/src/cycles/quad/a.ts";
    const b = "/src/cycles/quad/b.ts";
    const c = "/src/cycles/quad/c.ts";
    const d = "/src/cycles/quad/d.ts";
    return [
      makeImportRow(1, a, b, "4\u6761\u95ED\u73AF\u6570\u636E\uFF1Aquad a -> b \u539F\u8FB9"),
      makeImportRow(2, b, c, "4\u6761\u95ED\u73AF\u6570\u636E\uFF1Aquad b -> c \u539F\u8FB9"),
      makeImportRow(3, c, d, "4\u6761\u95ED\u73AF\u6570\u636E\uFF1Aquad c -> d \u539F\u8FB9"),
      makeImportRow(4, d, a, "4\u6761\u95ED\u73AF\u6570\u636E\uFF1Aquad d -> a \u539F\u8FB9")
    ];
  }
  const rows = [];
  let id = 1;
  for (let pair = 1; pair <= 900; pair += 1) {
    const tag = String(pair).padStart(3, "0");
    const alpha = `/src/cycles/pair-${tag}/alpha.ts`;
    const beta = `/src/cycles/pair-${tag}/beta.ts`;
    rows.push(makeImportRow(id, alpha, beta, `1800\u6761\u6210\u5BF9\u73AF\u6570\u636E\uFF1A\u5206\u91CF ${tag} alpha -> beta \u539F\u8FB9`));
    id += 1;
    rows.push(makeImportRow(id, beta, alpha, `1800\u6761\u6210\u5BF9\u73AF\u6570\u636E\uFF1A\u5206\u91CF ${tag} beta -> alpha \u539F\u8FB9`));
    id += 1;
  }
  return rows;
}
var DATASET_META_KEY = "chunk-station:cycle-dataset";
function writeDatasetMeta(meta) {
  if (typeof window === "undefined" || !window.localStorage) return;
  window.localStorage.setItem(DATASET_META_KEY, JSON.stringify(meta));
}

// src/data/seed.ts
var SEED_ROWS = {
  "module": [
    {
      "id": 1,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u6A21\u5757\u8DEF\u5F84": "/src/views/Dashboard.vue",
      "\u5BFC\u51FA\u7B26\u53F7": "export default Dashboard; export type DashboardProps",
      "\u4F9D\u8D56\u6570\u91CF": 12,
      "\u767B\u8BB0\u7F16\u53F7": "MODU-0001",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u4E3B\u4EEA\u8868\u76D8\u6A21\u5757\uFF0C\u4F9D\u8D56\u56FE\u8868\u5E93"
    },
    {
      "id": 2,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u6A21\u5757\u8DEF\u5F84": "/src/components/DataTable.vue",
      "\u5BFC\u51FA\u7B26\u53F7": "export default DataTable; export type ColumnDef",
      "\u4F9D\u8D56\u6570\u91CF": 8,
      "\u767B\u8BB0\u7F16\u53F7": "MODU-0002",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u901A\u7528\u8868\u683C\u7EC4\u4EF6\uFF0C\u88AB\u591A\u4E2A\u9875\u9762\u5F15\u7528"
    },
    {
      "id": 3,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u6A21\u5757\u8DEF\u5F84": "/src/utils/request.ts",
      "\u5BFC\u51FA\u7B26\u53F7": "export function request; export type RequestConfig",
      "\u4F9D\u8D56\u6570\u91CF": 3,
      "\u767B\u8BB0\u7F16\u53F7": "MODU-0003",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.1",
      "\u9644\u6CE8": "HTTP\u8BF7\u6C42\u5C01\u88C5\uFF0C\u57FA\u4E8Eaxios"
    },
    {
      "id": 4,
      "status": "\u5DF2\u64A4\u56DE",
      "pending": false,
      "abnormal": true,
      "\u6A21\u5757\u8DEF\u5F84": "/src/composables/useAuth.ts",
      "\u5BFC\u51FA\u7B26\u53F7": "export function useAuth; export type AuthState",
      "\u4F9D\u8D56\u6570\u91CF": 156,
      "\u767B\u8BB0\u7F16\u53F7": "MODU-0004",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.1.0",
      "\u9644\u6CE8": "\u8BA4\u8BC1\u903B\u8F91overload\u4F9D\u8D56\u8FC7\u591A\uFF0C\u9700\u62C6\u5206"
    },
    {
      "id": 5,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u6A21\u5757\u8DEF\u5F84": "/src/stores/cart.ts",
      "\u5BFC\u51FA\u7B26\u53F7": "export function useCartStore",
      "\u4F9D\u8D56\u6570\u91CF": 42,
      "\u767B\u8BB0\u7F16\u53F7": "MODU-0005",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u6A21\u5757\u5165\u53E3\u72B6\u6001\u7BA1\u7406\uFF0C\u4F9D\u8D56\u91CF\u5927\u5F85\u4F18\u5316"
    }
  ],
  "split": [
    {
      "id": 1,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u7B56\u7565\u540D\u79F0": "\u8DEF\u7531\u7EA7\u5206\u5272",
      "\u5206\u5272\u4F9D\u636E": "\u6309\u8DEF\u7531\u61D2\u52A0\u8F7D\u62C6\u5206\u4E3B\u9875\u9762",
      "\u4EA7\u51FA\u6570\u91CF": 12,
      "\u767B\u8BB0\u7F16\u53F7": "SPLI-0001",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u521D\u59CB\u7B56\u7565\uFF0C\u4EA7\u51FA12\u4E2A\u5F02\u6B65chunk"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u7B56\u7565\u540D\u79F0": "\u516C\u5171\u5E93\u63D0\u53D6",
      "\u5206\u5272\u4F9D\u636E": "\u5C06react/react-dom/vue\u7B49\u6846\u67B6\u5E93\u63D0\u53D6\u4E3Avendor",
      "\u4EA7\u51FA\u6570\u91CF": 3,
      "\u767B\u8BB0\u7F16\u53F7": "SPLI-0002",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "vendor\u62C6\u5206\uFF0C\u9884\u8BA1\u8282\u7701CDN\u5E26\u5BBD"
    },
    {
      "id": 3,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u7B56\u7565\u540D\u79F0": "\u7EC4\u4EF6\u7EA7\u6309\u9700",
      "\u5206\u5272\u4F9D\u636E": "\u8D85\u8FC750KB\u7684\u7EC4\u4EF6\u6309\u9700\u52A0\u8F7D",
      "\u4EA7\u51FA\u6570\u91CF": 28,
      "\u767B\u8BB0\u7F16\u53F7": "SPLI-0003",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u7EC4\u4EF6\u7EA7\u62C6\u5305\u7B56\u7565\uFF0C\u5927\u9762\u79EF\u94FA\u5F00"
    },
    {
      "id": 4,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u7B56\u7565\u540D\u79F0": "CSS\u72EC\u7ACB\u62C6\u5206",
      "\u5206\u5272\u4F9D\u636E": "\u5C06\u5168\u5C40CSS\u4E0E\u7EC4\u4EF6CSS\u5206\u522B\u6253\u5305",
      "\u4EA7\u51FA\u6570\u91CF": 5,
      "\u767B\u8BB0\u7F16\u53F7": "SPLI-0004",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "CSS\u8D44\u6E90\u62C6\u5206\uFF0C\u51CF\u5C11\u9996\u6B21\u52A0\u8F7D"
    },
    {
      "id": 5,
      "status": "\u5DF2\u64A4\u56DE",
      "pending": false,
      "abnormal": true,
      "\u7B56\u7565\u540D\u79F0": "\u81EA\u52A8\u62C6\u5206\u5B9E\u9A8C",
      "\u5206\u5272\u4F9D\u636E": "AI\u81EA\u52A8\u5316\u62C6\u5206\u7B56\u7565\u6D4B\u8BD5",
      "\u4EA7\u51FA\u6570\u91CF": 210,
      "\u767B\u8BB0\u7F16\u53F7": "SPLI-0005",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.5.0-alpha",
      "\u9644\u6CE8": "\u4EA7\u51FA\u6570\u8D85200\u4E0A\u9650\uFF0C\u7B56\u7565\u65E0\u6548\u56DE\u6EDA"
    }
  ],
  "imports": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u6E90\u6A21\u5757": "/src/views/Dashboard.vue",
      "\u76EE\u6807\u6A21\u5757": "/src/components/DataTable.vue",
      "\u5BFC\u5165\u65B9\u5F0F": "\u9759\u6001\u5BFC\u5165",
      "\u767B\u8BB0\u7F16\u53F7": "IMPO-0001",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "Dashboard -> DataTable \u76F4\u63A5\u4F9D\u8D56"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u6E90\u6A21\u5757": "/src/views/Dashboard.vue",
      "\u76EE\u6807\u6A21\u5757": "/src/utils/request.ts",
      "\u5BFC\u5165\u65B9\u5F0F": "\u9759\u6001\u5BFC\u5165",
      "\u767B\u8BB0\u7F16\u53F7": "IMPO-0002",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "Dashboard\u4F7F\u7528HTTP\u8BF7\u6C42\u5DE5\u5177"
    },
    {
      "id": 3,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u6E90\u6A21\u5757": "/src/components/DataTable.vue",
      "\u76EE\u6807\u6A21\u5757": "/src/utils/request.ts",
      "\u5BFC\u5165\u65B9\u5F0F": "\u6761\u4EF6\u5BFC\u5165",
      "\u767B\u8BB0\u7F16\u53F7": "IMPO-0003",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "DataTable\u6761\u4EF6\u5BFC\u5165request(\u5206\u9875\u573A\u666F)"
    },
    {
      "id": 4,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u6E90\u6A21\u5757": "/src/stores/cart.ts",
      "\u76EE\u6807\u6A21\u5757": "/src/composables/useAuth.ts",
      "\u5BFC\u5165\u65B9\u5F0F": "\u52A8\u6001\u5BFC\u5165",
      "\u767B\u8BB0\u7F16\u53F7": "IMPO-0004",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u6A21\u5757\u5165\u53E3\u52A8\u6001\u5F15\u7528\u8BA4\u8BC1\u6A21\u5757"
    },
    {
      "id": 5,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u6E90\u6A21\u5757": "/src/views/Dashboard.vue",
      "\u76EE\u6807\u6A21\u5757": "/src/stores/cart.ts",
      "\u5BFC\u5165\u65B9\u5F0F": "\u61D2\u52A0\u8F7D",
      "\u767B\u8BB0\u7F16\u53F7": "IMPO-0005",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "Dashboard\u61D2\u52A0\u8F7D\u6A21\u5757\u5165\u53E3store"
    }
  ],
  "shared": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u62BD\u79BB\u6A21\u5757": "/src/utils/request.ts",
      "\u590D\u7528\u6B21\u6570": 8,
      "\u62BD\u79BB\u4F53\u79EF": "128KB",
      "\u767B\u8BB0\u7F16\u53F7": "SHAR-0001",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "HTTP\u5DE5\u5177\u6A21\u5757\u88AB8\u4E2A\u9875\u9762\u590D\u7528"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u62BD\u79BB\u6A21\u5757": "/src/components/DataTable.vue",
      "\u590D\u7528\u6B21\u6570": 15,
      "\u62BD\u79BB\u4F53\u79EF": "256KB",
      "\u767B\u8BB0\u7F16\u53F7": "SHAR-0002",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "DataTable\u572815\u4E2A\u9875\u9762\u4E2D\u88AB\u5F15\u7528"
    },
    {
      "id": 3,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u62BD\u79BB\u6A21\u5757": "/src/composables/useAuth.ts",
      "\u590D\u7528\u6B21\u6570": 45,
      "\u62BD\u79BB\u4F53\u79EF": "512KB",
      "\u767B\u8BB0\u7F16\u53F7": "SHAR-0003",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.1.0",
      "\u9644\u6CE8": "\u8BA4\u8BC1\u6A21\u5757\u8D85\u9AD8\u590D\u7528\u4F46\u6709\u5F85\u786E\u8BA4"
    },
    {
      "id": 4,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u62BD\u79BB\u6A21\u5757": "/src/composables/useTheme.ts",
      "\u590D\u7528\u6B21\u6570": 3,
      "\u62BD\u79BB\u4F53\u79EF": "32KB",
      "\u767B\u8BB0\u7F16\u53F7": "SHAR-0004",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u4E3B\u9898\u7BA1\u7406\u6A21\u5757\uFF0C\u590D\u7528\u8F83\u5C11"
    },
    {
      "id": 5,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u62BD\u79BB\u6A21\u5757": "/src/utils/format.ts",
      "\u590D\u7528\u6B21\u6570": 120,
      "\u62BD\u79BB\u4F53\u79EF": "64KB",
      "\u767B\u8BB0\u7F16\u53F7": "SHAR-0005",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "\u683C\u5F0F\u5316\u5DE5\u5177\u5E93\uFF0C\u6781\u9AD8\u590D\u7528\u7387"
    }
  ],
  "vendor": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5E93\u540D": "vue",
      "\u7248\u53F7": "3.5.13",
      "\u6309\u9700\u72B6\u6001": "\u5168\u91CF\u5F15\u5165",
      "\u767B\u8BB0\u7F16\u53F7": "VEND-0001",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "Vue3\u4E3B\u6846\u67B6\uFF0CCDN\u7ED1\u5B9A\u7248\u672C"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5E93\u540D": "axios",
      "\u7248\u53F7": "1.7.9",
      "\u6309\u9700\u72B6\u6001": "\u6309\u9700\u5F15\u5165",
      "\u767B\u8BB0\u7F16\u53F7": "VEND-0002",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "HTTP\u5BA2\u6237\u7AEF\uFF0C\u4EC5\u8BF7\u6C42\u6A21\u5757\u4F7F\u7528"
    },
    {
      "id": 3,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u5E93\u540D": "lodash-es",
      "\u7248\u53F7": "4.17.21",
      "\u6309\u9700\u72B6\u6001": "\u6309\u9700\u5F15\u5165",
      "\u767B\u8BB0\u7F16\u53F7": "VEND-0003",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u5DE5\u5177\u51FD\u6570\u5E93\uFF0CESModule\u7248\u672C"
    },
    {
      "id": 4,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5E93\u540D": "echarts",
      "\u7248\u53F7": "5.6.0",
      "\u6309\u9700\u72B6\u6001": "CDN\u5916\u94FE",
      "\u767B\u8BB0\u7F16\u53F7": "VEND-0004",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u56FE\u8868\u5E93\u901A\u8FC7CDN\u5F15\u5165\u907F\u514D\u6253\u5305"
    },
    {
      "id": 5,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u5E93\u540D": "pinia",
      "\u7248\u53F7": "2.3.1",
      "\u6309\u9700\u72B6\u6001": "\u5168\u91CF\u5F15\u5165",
      "\u767B\u8BB0\u7F16\u53F7": "VEND-0005",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u72B6\u6001\u7BA1\u7406\u5E93\u5347\u7EA7\u68C0\u67E5\u4E2D"
    }
  ],
  "entry": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5165\u53E3\u8DEF\u5F84": "/dashboard",
      "\u6302\u8F7D\u8DEF\u7531": "/dashboard",
      "\u9996\u6B21\u52A0\u8F7D": "\u9996\u6B21\u52A0\u8F7D",
      "\u767B\u8BB0\u7F16\u53F7": "ENTR-0001",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u4E3B\u5165\u53E3\uFF0C\u5168\u91CF\u9884\u52A0\u8F7D"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5165\u53E3\u8DEF\u5F84": "/settings",
      "\u6302\u8F7D\u8DEF\u7531": "/settings/:tab",
      "\u9996\u6B21\u52A0\u8F7D": "\u61D2\u52A0\u8F7D",
      "\u767B\u8BB0\u7F16\u53F7": "ENTR-0002",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "\u8BBE\u7F6E\u9875\u61D2\u52A0\u8F7D\uFF0C\u542B\u5B50\u8DEF\u7531"
    },
    {
      "id": 3,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u5165\u53E3\u8DEF\u5F84": "/cart",
      "\u6302\u8F7D\u8DEF\u7531": "/cart",
      "\u9996\u6B21\u52A0\u8F7D": "\u6309\u9700\u52A0\u8F7D",
      "\u767B\u8BB0\u7F16\u53F7": "ENTR-0003",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u6A21\u5757\u5165\u53E3\u5165\u53E3\uFF0C\u9700\u786E\u8BA4\u52A0\u8F7D\u7B56\u7565"
    },
    {
      "id": 4,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5165\u53E3\u8DEF\u5F84": "/login",
      "\u6302\u8F7D\u8DEF\u7531": "/login",
      "\u9996\u6B21\u52A0\u8F7D": "\u9884\u52A0\u8F7D",
      "\u767B\u8BB0\u7F16\u53F7": "ENTR-0004",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u767B\u5F55\u9875\u9884\u52A0\u8F7D\uFF0C\u786E\u4FDD\u5FEB\u901F\u54CD\u5E94"
    },
    {
      "id": 5,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u5165\u53E3\u8DEF\u5F84": "/reports/chunk",
      "\u6302\u8F7D\u8DEF\u7531": "/reports/chunk-analysis",
      "\u9996\u6B21\u52A0\u8F7D": "\u61D2\u52A0\u8F7D",
      "\u767B\u8BB0\u7F16\u53F7": "ENTR-0005",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.5.0-alpha",
      "\u9644\u6CE8": "\u62C6\u5305\u62A5\u544A\u5165\u53E3\uFF0C\u65B0\u6DFB\u9875\u9762"
    }
  ],
  "dynamic": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u76EE\u6807\u6A21\u5757": "/src/views/Settings.vue",
      "\u5BFC\u5165\u6761\u4EF6": "\u7528\u6237\u70B9\u51FB\u83DC\u5355-\u8BBE\u7F6E",
      "\u89E6\u53D1\u65B9\u5F0F": "\u8DEF\u7531\u5207\u6362",
      "\u767B\u8BB0\u7F16\u53F7": "DYNA-0001",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "\u70B9\u51FB\u8BBE\u7F6E\u83DC\u5355\u65F6\u52A8\u6001\u52A0\u8F7D"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u76EE\u6807\u6A21\u5757": "/src/views/ChartPanel.vue",
      "\u5BFC\u5165\u6761\u4EF6": "\u6EDA\u52A8\u5230\u56FE\u8868\u533A\u57DF\u53EF\u89C1",
      "\u89E6\u53D1\u65B9\u5F0F": "IntersectionObserver",
      "\u767B\u8BB0\u7F16\u53F7": "DYNA-0002",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u56FE\u8868\u9762\u677F\u6EDA\u52A8\u5230\u53EF\u89C1\u65F6\u52A0\u8F7D"
    },
    {
      "id": 3,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u76EE\u6807\u6A21\u5757": "/src/components/CartDrawer.vue",
      "\u5BFC\u5165\u6761\u4EF6": "\u9F20\u6807hover\u6A21\u5757\u5165\u53E3\u56FE\u6807\u8D85\u8FC7200ms",
      "\u89E6\u53D1\u65B9\u5F0F": "\u4E8B\u4EF6\u9A71\u52A8",
      "\u767B\u8BB0\u7F16\u53F7": "DYNA-0003",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u9F20\u6807\u60AC\u505C\u89E6\u53D1\u6A21\u5757\u5165\u53E3\u9884\u52A0\u8F7D"
    },
    {
      "id": 4,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u76EE\u6807\u6A21\u5757": "/src/views/ExportModal.vue",
      "\u5BFC\u5165\u6761\u4EF6": "\u7528\u6237\u70B9\u51FB\u5BFC\u51FA\u6309\u94AE",
      "\u89E6\u53D1\u65B9\u5F0F": "\u6309\u94AE\u70B9\u51FB",
      "\u767B\u8BB0\u7F16\u53F7": "DYNA-0004",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u5BFC\u51FA\u5F39\u7A97\u6309\u9700\u52A0\u8F7D"
    },
    {
      "id": 5,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u76EE\u6807\u6A21\u5757": "/src/components/FeedbackWidget.vue",
      "\u5BFC\u5165\u6761\u4EF6": "\u9875\u9762\u52A0\u8F7D\u5B8C\u6210\u540E\u5EF6\u8FDF3\u79D2",
      "\u89E6\u53D1\u65B9\u5F0F": "\u5EF6\u65F6\u52A0\u8F7D",
      "\u767B\u8BB0\u7F16\u53F7": "DYNA-0005",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u5EF6\u8FDF\u52A0\u8F7D\u53CD\u9988\u7EC4\u4EF6\uFF0C\u4E0D\u5F71\u54CD\u9996\u5C4F"
    }
  ],
  "size": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5206\u7247\u7F16\u53F7": "SIZE-0001",
      "\u538B\u7F29\u524D": "512KB",
      "\u538B\u7F29\u540E": "156KB",
      "\u767B\u8BB0\u7F16\u53F7": "SIZE-0001",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "Dashboard\u4E3Bchunk\u4F53\u79EF\u8BB0\u5F55"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5206\u7247\u7F16\u53F7": "SIZE-0002",
      "\u538B\u7F29\u524D": "320KB",
      "\u538B\u7F29\u540E": "89KB",
      "\u767B\u8BB0\u7F16\u53F7": "SIZE-0002",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "Settings\u9875\u9762\u4F53\u79EF\u504F\u5927"
    },
    {
      "id": 3,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u5206\u7247\u7F16\u53F7": "SIZE-0003",
      "\u538B\u7F29\u524D": "768KB",
      "\u538B\u7F29\u540E": "210KB",
      "\u767B\u8BB0\u7F16\u53F7": "SIZE-0003",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u6A21\u5757\u5165\u53E3\u4F53\u79EF800K\u9AD8\u9884\u8B66"
    },
    {
      "id": 4,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5206\u7247\u7F16\u53F7": "SIZE-0004",
      "\u538B\u7F29\u524D": "128KB",
      "\u538B\u7F29\u540E": "42KB",
      "\u767B\u8BB0\u7F16\u53F7": "SIZE-0004",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u767B\u5F55\u9875\u4F53\u79EF\u8F83\u5C0F\uFF0C\u52A0\u8F7D\u5FEB\u901F"
    },
    {
      "id": 5,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u5206\u7247\u7F16\u53F7": "SIZE-0005",
      "\u538B\u7F29\u524D": "2.5MB",
      "\u538B\u7F29\u540E": "1.8MB",
      "\u767B\u8BB0\u7F16\u53F7": "SIZE-0005",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.5.0-alpha",
      "\u9644\u6CE8": "\u65B0\u62C6\u5305\u62A5\u544A\u9875\u9762\u8D85\u5927\uFF0C\u9700\u7D27\u6025\u5904\u7406"
    }
  ],
  "dead": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u6587\u4EF6\u8DEF\u5F84": "/src/utils/legacy/oldParser.ts",
      "\u51FD\u6570\u540D": "parseV1Config",
      "\u5F15\u7528\u94FE": "\u65E0\u5F15\u7528",
      "\u767B\u8BB0\u7F16\u53F7": "DEAD-0001",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "V1\u914D\u7F6E\u89E3\u6790\u5668\u5DF2\u5E9F\u5F03"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u6587\u4EF6\u8DEF\u5F84": "/src/components/DeprecatedModal.vue",
      "\u51FD\u6570\u540D": "showOldConfirm",
      "\u5F15\u7528\u94FE": "App.vue -> onMount -> showOldConfirm",
      "\u767B\u8BB0\u7F16\u53F7": "DEAD-0002",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u5DF2\u5E9F\u5F03\u7684\u786E\u8BA4\u5F39\u7A97\u7EC4\u4EF6"
    },
    {
      "id": 3,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u6587\u4EF6\u8DEF\u5F84": "/src/views/ArchiveList.tsx",
      "\u51FD\u6570\u540D": "ArchiveTable",
      "\u5F15\u7528\u94FE": "router -> ArchiveList -> ArchiveTable",
      "\u767B\u8BB0\u7F16\u53F7": "DEAD-0003",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u5F52\u6863\u5217\u8868\u65E0\u4EBA\u4F7F\u7528\u9700\u786E\u8BA4"
    },
    {
      "id": 4,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u6587\u4EF6\u8DEF\u5F84": "/src/composables/useOldEventBus.ts",
      "\u51FD\u6570\u540D": "emitBusEvent",
      "\u5F15\u7528\u94FE": "\u591A\u4E2A\u7EC4\u4EF6\u5F15\u7528\u94FE\u8FC7\u957F",
      "\u767B\u8BB0\u7F16\u53F7": "DEAD-0004",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.1.0",
      "\u9644\u6CE8": "\u65E7\u7248\u4E8B\u4EF6\u603B\u7EBF\u5F85\u6E05\u7406"
    },
    {
      "id": 5,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u6587\u4EF6\u8DEF\u5F84": "/src/types/v1-migration.d.ts",
      "\u51FD\u6570\u540D": "MigrateV1ToV2",
      "\u5F15\u7528\u94FE": "\u65E0\u5F15\u7528\uFF08\u8FC1\u79FB\u5B8C\u6210\u540E\uFF09",
      "\u767B\u8BB0\u7F16\u53F7": "DEAD-0005",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "V1\u8FC1\u79FB\u7C7B\u578B\u5B9A\u4E49\u5DF2\u65E0\u7528"
    }
  ],
  "cycled": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u8D77\u59CB\u6A21\u5757": "/src/stores/cart.ts",
      "\u5FAA\u73AF\u8DEF\u5F84": "cart.ts -> useAuth.ts -> userStore.ts -> cart.ts",
      "\u4F9D\u8D56\u957F\u5EA6": 3,
      "\u767B\u8BB0\u7F16\u53F7": "CYCL-0001",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "Cart-Auth-UserStore\u4E09\u89D2\u5FAA\u73AF"
    },
    {
      "id": 2,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u8D77\u59CB\u6A21\u5757": "/src/utils/request.ts",
      "\u5FAA\u73AF\u8DEF\u5F84": "request.ts -> interceptor.ts -> token.ts -> request.ts",
      "\u4F9D\u8D56\u957F\u5EA6": 3,
      "\u767B\u8BB0\u7F16\u53F7": "CYCL-0002",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "\u8BF7\u6C42-\u62E6\u622A-\u4EE4\u724C\u73AF\u8DEF"
    },
    {
      "id": 3,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u8D77\u59CB\u6A21\u5757": "/src/views/Dashboard.vue",
      "\u5FAA\u73AF\u8DEF\u5F84": "Dashboard -> DataTable -> exportHelper -> Dashboard",
      "\u4F9D\u8D56\u957F\u5EA6": 3,
      "\u767B\u8BB0\u7F16\u53F7": "CYCL-0003",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u4EEA\u8868\u76D8-\u8868\u683C-\u5BFC\u51FA\u5DE5\u5177\u73AF\u8DEF"
    },
    {
      "id": 4,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u8D77\u59CB\u6A21\u5757": "/src/composables/useAuth.ts",
      "\u5FAA\u73AF\u8DEF\u5F84": "useAuth -> permissionGuard -> routeGuard -> useAuth",
      "\u4F9D\u8D56\u957F\u5EA6": 3,
      "\u767B\u8BB0\u7F16\u53F7": "CYCL-0004",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.1.0",
      "\u9644\u6CE8": "\u8BA4\u8BC1-\u6743\u9650-\u8DEF\u7531\u5B88\u536B\u5FAA\u73AF"
    },
    {
      "id": 5,
      "status": "\u5DF2\u64A4\u56DE",
      "pending": false,
      "abnormal": true,
      "\u8D77\u59CB\u6A21\u5757": "/src/utils/math.ts",
      "\u5FAA\u73AF\u8DEF\u5F84": "math -> stats -> analyzer -> math",
      "\u4F9D\u8D56\u957F\u5EA6": 12,
      "\u767B\u8BB0\u7F16\u53F7": "CYCL-0005",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.5.0-alpha",
      "\u9644\u6CE8": "\u73AF\u8DEF\u957F\u5EA612\u8FC7\u5927\uFF0C\u6000\u7591\u8BEF\u62A5\u64A4\u56DE"
    }
  ],
  "extract": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u6837\u5F0F\u6587\u4EF6": "/src/styles/global.scss",
      "\u63D0\u53D6\u89C4\u5219": "MiniCssExtractPlugin",
      "\u751F\u6210\u8DEF\u5F84": "/dist/css/global.abc123.css",
      "\u767B\u8BB0\u7F16\u53F7": "EXTR-0001",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u5168\u5C40\u6837\u5F0F\u63D0\u53D6"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u6837\u5F0F\u6587\u4EF6": "/src/styles/theme.scss",
      "\u63D0\u53D6\u89C4\u5219": "sass-loader",
      "\u751F\u6210\u8DEF\u5F84": "/dist/css/theme.def456.css",
      "\u767B\u8BB0\u7F16\u53F7": "EXTR-0002",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u4E3B\u9898\u6837\u5F0FSASS\u7F16\u8BD1\u63D0\u53D6"
    },
    {
      "id": 3,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u6837\u5F0F\u6587\u4EF6": "/src/views/Dashboard.module.css",
      "\u63D0\u53D6\u89C4\u5219": "css-loader",
      "\u751F\u6210\u8DEF\u5F84": "/dist/css/dashboard-ghi789.css",
      "\u767B\u8BB0\u7F16\u53F7": "EXTR-0003",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "Dashboard CSS\u6A21\u5757\u63D0\u53D6"
    },
    {
      "id": 4,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u6837\u5F0F\u6587\u4EF6": "/src/components/DataTable.module.less",
      "\u63D0\u53D6\u89C4\u5219": "less-loader",
      "\u751F\u6210\u8DEF\u5F84": "/dist/css/dataTable-jkl012.css",
      "\u767B\u8BB0\u7F16\u53F7": "EXTR-0004",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "DataTable Less\u6837\u5F0F\u63D0\u53D6"
    },
    {
      "id": 5,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u6837\u5F0F\u6587\u4EF6": "/src/styles/animations.styl",
      "\u63D0\u53D6\u89C4\u5219": "postcss",
      "\u751F\u6210\u8DEF\u5F84": "/dist/css/anims-mno345.css",
      "\u767B\u8BB0\u7F16\u53F7": "EXTR-0005",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.5.0-alpha",
      "\u9644\u6CE8": "\u52A8\u753B\u6837\u5F0FStylus\u8F6CCSS\u63D0\u53D6"
    }
  ],
  "hashes": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u539F\u59CB\u8DEF\u5F84": "/src/views/Dashboard.vue",
      "\u54C8\u5E0C\u7B97\u6CD5": "contenthash",
      "\u6307\u7EB9\u5B57\u7B26": "a3f2c8b1e9d4",
      "\u767B\u8BB0\u7F16\u53F7": "HASH-0001",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "Dashboard\u4EE5contenthash\u547D\u540D"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u539F\u59CB\u8DEF\u5F84": "/src/components/DataTable.vue",
      "\u54C8\u5E0C\u7B97\u6CD5": "chunkhash",
      "\u6307\u7EB9\u5B57\u7B26": "7e1d4fa2c8b3",
      "\u767B\u8BB0\u7F16\u53F7": "HASH-0002",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "DataTable\u4F7F\u7528chunkhash"
    },
    {
      "id": 3,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u539F\u59CB\u8DEF\u5F84": "/src/utils/request.ts",
      "\u54C8\u5E0C\u7B97\u6CD5": "contenthash",
      "\u6307\u7EB9\u5B57\u7B26": "b8e3a2f1c7d0",
      "\u767B\u8BB0\u7F16\u53F7": "HASH-0003",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "request\u6A21\u5757contenthash\u5F85\u786E\u8BA4"
    },
    {
      "id": 4,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u539F\u59CB\u8DEF\u5F84": "/src/stores/cart.ts",
      "\u54C8\u5E0C\u7B97\u6CD5": "hash",
      "\u6307\u7EB9\u5B57\u7B26": "d4c1a7f3e2b0",
      "\u767B\u8BB0\u7F16\u53F7": "HASH-0004",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "cart\u4EE5\u5B8C\u6574hash\u547D\u540D"
    },
    {
      "id": 5,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u539F\u59CB\u8DEF\u5F84": "/src/styles/global.scss",
      "\u54C8\u5E0C\u7B97\u6CD5": "md5",
      "\u6307\u7EB9\u5B57\u7B26": "e9f0d1c2a3b45678",
      "\u767B\u8BB0\u7F16\u53F7": "HASH-0005",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.5.0-alpha",
      "\u9644\u6CE8": "\u5168\u5C40CSS\u4F7F\u7528MD5\uFF08\u975E\u5B89\u5168\u573A\u666F\uFF09"
    }
  ],
  "runtime": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5757\u6807\u8BC6": "webpack-runtime",
      "\u5305\u542B\u6E05\u5355": "/src/utils/request.ts,/src/composables/useAuth.ts,/src/stores/cart.ts",
      "\u66F4\u65B0\u6807\u8BB0": "\u7A33\u5B9A",
      "\u767B\u8BB0\u7F16\u53F7": "RUNT-0001",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u6838\u5FC3\u8FD0\u884C\u65F6\u5757\uFF0C\u5305\u542B\u8BF7\u6C42\u8BA4\u8BC1\u5B58\u50A8"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5757\u6807\u8BC6": "manifest",
      "\u5305\u542B\u6E05\u5355": "vue,axios,lodash-es,echarts",
      "\u66F4\u65B0\u6807\u8BB0": "\u5076\u5C14\u66F4\u65B0",
      "\u767B\u8BB0\u7F16\u53F7": "RUNT-0002",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "\u6E05\u5355\u5757\uFF0Cvendor\u5347\u7EA7\u65F6\u4F1A\u53D8\u52A8"
    },
    {
      "id": 3,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u5757\u6807\u8BC6": "chunk-vendors",
      "\u5305\u542B\u6E05\u5355": "pinia,echarts,/src/utils/request.ts",
      "\u66F4\u65B0\u6807\u8BB0": "\u9891\u7E41\u66F4\u65B0",
      "\u767B\u8BB0\u7F16\u53F7": "RUNT-0003",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u4F9B\u5E94\u5546\u5757\u9891\u7E41\u66F4\u65B0\u9700\u5173\u6CE8"
    },
    {
      "id": 4,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5757\u6807\u8BC6": "chunk-common",
      "\u5305\u542B\u6E05\u5355": "/src/components/DataTable.vue,/src/utils/format.ts,/src/utils/legacy/oldParser.ts",
      "\u66F4\u65B0\u6807\u8BB0": "\u7A33\u5B9A",
      "\u767B\u8BB0\u7F16\u53F7": "RUNT-0004",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u516C\u5171\u5757\u5305\u542BDataTable\u548C\u5DE5\u5177\u5E93"
    },
    {
      "id": 5,
      "status": "\u5DF2\u64A4\u56DE",
      "pending": false,
      "abnormal": true,
      "\u5757\u6807\u8BC6": "chunk-expired",
      "\u5305\u542B\u6E05\u5355": "/src/types/v1-migration.d.ts,/src/composables/useOldEventBus.ts",
      "\u66F4\u65B0\u6807\u8BB0": "\u51BB\u7ED3",
      "\u767B\u8BB0\u7F16\u53F7": "RUNT-0005",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "\u5DF2\u51BB\u7ED3\u7684\u5757\uFF0C\u5173\u8054\u6B7B\u7801\u5DF2\u64A4\u56DE"
    }
  ],
  "async_chunk": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5206\u5757\u540D\u79F0": "settings-chunk",
      "\u89E6\u53D1\u8DEF\u7531": "/settings",
      "\u9884\u52A0\u8F7D\u6807\u8BB0": "preload",
      "\u767B\u8BB0\u7F16\u53F7": "ASYN-0001",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "\u8BBE\u7F6E\u9875preload\u9884\u52A0\u8F7D"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5206\u5757\u540D\u79F0": "dashboard-heavy",
      "\u89E6\u53D1\u8DEF\u7531": "/dashboard",
      "\u9884\u52A0\u8F7D\u6807\u8BB0": "prefetch",
      "\u767B\u8BB0\u7F16\u53F7": "ASYN-0002",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "Dashboard\u9884\u6293\u53D6"
    },
    {
      "id": 3,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u5206\u5757\u540D\u79F0": "cart-chunk",
      "\u89E6\u53D1\u8DEF\u7531": "/cart",
      "\u9884\u52A0\u8F7D\u6807\u8BB0": "preconnect",
      "\u767B\u8BB0\u7F16\u53F7": "ASYN-0003",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u6A21\u5757\u5165\u53E3\u9884\u8FDE\u63A5\u4F18\u5316"
    },
    {
      "id": 4,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u5206\u5757\u540D\u79F0": "report-chunk",
      "\u89E6\u53D1\u8DEF\u7531": "/reports/chunk-analysis",
      "\u9884\u52A0\u8F7D\u6807\u8BB0": "\u65E0",
      "\u767B\u8BB0\u7F16\u53F7": "ASYN-0004",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.5.0-alpha",
      "\u9644\u6CE8": "\u62A5\u544A\u9875\u65E0\u9884\u52A0\u8F7D\u7B56\u7565"
    },
    {
      "id": 5,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u5206\u5757\u540D\u79F0": "login-light",
      "\u89E6\u53D1\u8DEF\u7531": "/login",
      "\u9884\u52A0\u8F7D\u6807\u8BB0": "dns-prefetch",
      "\u767B\u8BB0\u7F16\u53F7": "ASYN-0005",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u767B\u5F55\u9875DNS\u9884\u89E3\u6790"
    }
  ],
  "sourcemap": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u6E90\u6620\u5C04\u6587\u4EF6": "/dist/js/Dashboard.abc123.js.map",
      "\u6620\u5C04\u7C7B\u578B": "external",
      "\u8986\u76D6\u6A21\u5757": "/src/views/Dashboard.vue,/src/components/DataTable.vue",
      "\u767B\u8BB0\u7F16\u53F7": "SOUR-0001",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "Dashboard\u53CADataTable\u5916\u90E8\u6620\u5C04"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u6E90\u6620\u5C04\u6587\u4EF6": "/dist/styles.css.map",
      "\u6620\u5C04\u7C7B\u578B": "external",
      "\u8986\u76D6\u6A21\u5757": "/src/styles/global.scss,/src/styles/theme.scss",
      "\u767B\u8BB0\u7F16\u53F7": "SOUR-0002",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "CSS\u6837\u5F0F\u5916\u90E8\u6620\u5C04"
    },
    {
      "id": 3,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u6E90\u6620\u5C04\u6587\u4EF6": "/dist/js/cart.development.map",
      "\u6620\u5C04\u7C7B\u578B": "eval-source-map",
      "\u8986\u76D6\u6A21\u5757": "/src/stores/cart.ts,/src/views/CartView.vue",
      "\u767B\u8BB0\u7F16\u53F7": "SOUR-0003",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u5F00\u53D1\u73AF\u5883eval\u6620\u5C04"
    },
    {
      "id": 4,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u6E90\u6620\u5C04\u6587\u4EF6": "/dist/js/vendor-production.map",
      "\u6620\u5C04\u7C7B\u578B": "hidden-source-map",
      "\u8986\u76D6\u6A21\u5757": "vue,axios,lodash-es",
      "\u767B\u8BB0\u7F16\u53F7": "SOUR-0004",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.2.0",
      "\u9644\u6CE8": "\u751F\u4EA7\u73AF\u5883\u9690\u85CF\u6620\u5C04"
    },
    {
      "id": 5,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u6E90\u6620\u5C04\u6587\u4EF6": "/dist/legacy-app.js.map",
      "\u6620\u5C04\u7C7B\u578B": "nosources-source-map",
      "\u8986\u76D6\u6A21\u5757": "/src/utils/legacy/oldParser.ts,/src/composables/useOldEventBus.ts",
      "\u767B\u8BB0\u7F16\u53F7": "SOUR-0005",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.5.0-alpha",
      "\u9644\u6CE8": "\u9057\u7559\u4EE3\u7801nosources\u6A21\u5F0F"
    }
  ],
  "report2": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u62A5\u544A\u6807\u9898": "V2.3.0\u62C6\u5305\u4F18\u5316\u5206\u6790\u62A5\u544A",
      "\u5206\u6790\u7248\u672C": "2.3.0",
      "\u6539\u5584\u5EFA\u8BAE": "\u5EFA\u8BAE\u5C06Dashboard\u7684DataTable\u5B50\u7EC4\u4EF6\u6309\u8DEF\u7531\u61D2\u52A0\u8F7D\u62C6\u5206\uFF0C\u51CF\u5C11\u9996\u5C4F\u52A0\u8F7D200KB",
      "\u767B\u8BB0\u7F16\u53F7": "REPO-0001",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u9996\u5C4F\u4F53\u79EF\u4F18\u5316\u62A5\u544A"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u62A5\u544A\u6807\u9898": "\u4F9B\u5E94\u5546\u5E93CDN\u5316\u6548\u679C\u8BC4\u4F30",
      "\u5206\u6790\u7248\u672C": "2.3.0",
      "\u6539\u5584\u5EFA\u8BAE": "\u5C06echarts\u548Clodash-es\u5B8C\u5168CDN\u5316\u540E\uFF0Cvendor\u4F53\u79EF\u51CF\u5C11450KB",
      "\u767B\u8BB0\u7F16\u53F7": "REPO-0002",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "CDN\u5916\u94FE\u6536\u76CA\u8BC4\u4F30"
    },
    {
      "id": 3,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u62A5\u544A\u6807\u9898": "V2.4.0\u6A21\u5757\u5165\u53E3\u6A21\u5757\u4F53\u79EF\u9884\u8B66",
      "\u5206\u6790\u7248\u672C": "2.4.0-beta1",
      "\u6539\u5584\u5EFA\u8BAE": "\u6A21\u5757\u5165\u53E3\u6A21\u5757\u4ECE800K\u964D\u81F3250K\u9700\u8981\u62C6\u5206cart store\u548Ccart UI\u7EC4\u4EF6",
      "\u767B\u8BB0\u7F16\u53F7": "REPO-0003",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u6A21\u5757\u5165\u53E3\u4F53\u79EF\u8D85\u9650\u9884\u8B66"
    },
    {
      "id": 4,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u62A5\u544A\u6807\u9898": "\u6B7B\u7801\u6E05\u7406\u5B63\u5EA6\u62A5\u544A",
      "\u5206\u6790\u7248\u672C": "2.3.0",
      "\u6539\u5584\u5EFA\u8BAE": "\u5DF2\u786E\u8BA45\u5904\u6B7B\u7801\uFF0C\u5408\u8BA1\u91CA\u653E128KB\u65E0\u7528\u4EE3\u7801",
      "\u767B\u8BB0\u7F16\u53F7": "REPO-0004",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "\u6B7B\u7801\u6E05\u7406\u6210\u679C\u62A5\u544A"
    },
    {
      "id": 5,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u62A5\u544A\u6807\u9898": "V2.5.0\u538B\u7F29\u7B97\u6CD5\u5BF9\u6BD4\u5B9E\u9A8C",
      "\u5206\u6790\u7248\u672C": "2.5.0-alpha",
      "\u6539\u5584\u5EFA\u8BAE": "brotli\u5BF9\u6BD4gzip\u53EF\u8282\u7701\u989D\u591612%\u4F53\u79EF",
      "\u767B\u8BB0\u7F16\u53F7": "REPO-0005",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.5.0-alpha",
      "\u9644\u6CE8": "\u538B\u7F29\u7B97\u6CD5\u5B9E\u9A8C\u521D\u671F\u62A5\u544A"
    }
  ],
  "compare2": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u57FA\u51C6\u7248\u672C": "2.2.0",
      "\u5BF9\u6BD4\u7248\u672C": "2.3.0",
      "\u4F53\u79EF\u5DEE\u5F02": "-156KB",
      "\u767B\u8BB0\u7F16\u53F7": "COMP-0001",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "2.2->2.3\u603B\u4F53\u79EF\u51CF\u5C11156K"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u57FA\u51C6\u7248\u672C": "2.2.0",
      "\u5BF9\u6BD4\u7248\u672C": "2.3.0",
      "\u4F53\u79EF\u5DEE\u5F02": "42KB",
      "\u767B\u8BB0\u7F16\u53F7": "COMP-0002",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "2.3\u65B0\u589E\u529F\u80FD\u5BFC\u81F4vendor\u5FAE\u589E"
    },
    {
      "id": 3,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u57FA\u51C6\u7248\u672C": "2.3.0",
      "\u5BF9\u6BD4\u7248\u672C": "2.4.0-beta1",
      "\u4F53\u79EF\u5DEE\u5F02": "1.8MB",
      "\u767B\u8BB0\u7F16\u53F7": "COMP-0003",
      "\u8D1F\u8D23\u4EBA": "\u674E\u56DB",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u6A21\u5757\u5165\u53E3\u6A21\u5757\u5927\u5E45\u589E\u52A0\u4F53\u79EF"
    },
    {
      "id": 4,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u57FA\u51C6\u7248\u672C": "2.3.0",
      "\u5BF9\u6BD4\u7248\u672C": "2.5.0-alpha",
      "\u4F53\u79EF\u5DEE\u5F02": "-320KB",
      "\u767B\u8BB0\u7F16\u53F7": "COMP-0004",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.5.0-alpha",
      "\u9644\u6CE8": "2.5\u6E05\u7406\u540E\u4F53\u79EF\u56DE\u843D"
    },
    {
      "id": 5,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u57FA\u51C6\u7248\u672C": "2.1.0",
      "\u5BF9\u6BD4\u7248\u672C": "2.4.0-beta1",
      "\u4F53\u79EF\u5DEE\u5F02": "2.3MB",
      "\u767B\u8BB0\u7F16\u53F7": "COMP-0005",
      "\u8D1F\u8D23\u4EBA": "\u5F20\u4E09",
      "\u751F\u6548\u7248\u672C": "2.4.0-beta1",
      "\u9644\u6CE8": "\u8DE8\u5927\u7248\u672C\u5BF9\u6BD4\uFF0C\u589E\u91CF\u8FC7\u5927"
    }
  ],
  "brotli": [
    {
      "id": 1,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u7B97\u6CD5\u540D\u79F0": "brotli",
      "\u539F\u4F53\u79EF": "512KB",
      "\u538B\u7F29\u4F53\u79EF": "120KB",
      "\u767B\u8BB0\u7F16\u53F7": "BROT-0001",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "brotli\u538B\u7F29\u738776%\u9886\u5148"
    },
    {
      "id": 2,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u7B97\u6CD5\u540D\u79F0": "gzip",
      "\u539F\u4F53\u79EF": "512KB",
      "\u538B\u7F29\u4F53\u79EF": "156KB",
      "\u767B\u8BB0\u7F16\u53F7": "BROT-0002",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "gzip\u538B\u7F29\u738769%\u53C2\u8003\u57FA\u51C6"
    },
    {
      "id": 3,
      "status": "\u5DF2\u786E\u8BA4",
      "pending": false,
      "abnormal": false,
      "\u7B97\u6CD5\u540D\u79F0": "zstd",
      "\u539F\u4F53\u79EF": "512KB",
      "\u538B\u7F29\u4F53\u79EF": "115KB",
      "\u767B\u8BB0\u7F16\u53F7": "BROT-0003",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "zstd\u538B\u7F29\u738777%\u6700\u4F73"
    },
    {
      "id": 4,
      "status": "\u5F85\u786E\u8BA4",
      "pending": true,
      "abnormal": false,
      "\u7B97\u6CD5\u540D\u79F0": "deflate",
      "\u539F\u4F53\u79EF": "768KB",
      "\u538B\u7F29\u4F53\u79EF": "280KB",
      "\u767B\u8BB0\u7F16\u53F7": "BROT-0004",
      "\u8D1F\u8D23\u4EBA": "\u738B\u4E94",
      "\u751F\u6548\u7248\u672C": "2.3.0",
      "\u9644\u6CE8": "deflate\u538B\u7F29\u7387\u504F\u4F4E"
    },
    {
      "id": 5,
      "status": "\u8349\u7A3F",
      "pending": true,
      "abnormal": false,
      "\u7B97\u6CD5\u540D\u79F0": "zopfli",
      "\u539F\u4F53\u79EF": "256KB",
      "\u538B\u7F29\u4F53\u79EF": "42KB",
      "\u767B\u8BB0\u7F16\u53F7": "BROT-0005",
      "\u8D1F\u8D23\u4EBA": "\u8D75\u516D",
      "\u751F\u6548\u7248\u672C": "2.5.0-alpha",
      "\u9644\u6CE8": "zopfli\u5C0F\u4F53\u79EF\u6781\u81F4\u538B\u7F29\u5B9E\u9A8C"
    }
  ]
};

// src/data/local-store.ts
var STORAGE_KEY = "chunk-station:entries";
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
var FALLBACK_ROWS = clone(SEED_ROWS);
function readStorage() {
  const fallback = clone(FALLBACK_ROWS);
  if (typeof window === "undefined" || !window.localStorage) {
    return fallback;
  }
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback));
    return fallback;
  }
  try {
    const parsed = JSON.parse(raw);
    return { ...fallback, ...parsed };
  } catch {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback));
    return fallback;
  }
}
function allRows() {
  return readStorage();
}
function listRows(key) {
  return allRows()[key] ?? [];
}
function saveRows(key, rows) {
  const current = readStorage();
  const next = { ...current, [key]: rows };
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
}

// src/data/cycle-verifications.ts
var STORE_KEY = "chunk-station:cycle-verifications:v1";
function readAll() {
  if (typeof window === "undefined" || !window.localStorage) return [];
  const raw = window.localStorage.getItem(STORE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function writeAll(records) {
  if (typeof window === "undefined" || !window.localStorage) return;
  window.localStorage.setItem(STORE_KEY, JSON.stringify(records));
}
function getVerification(id) {
  return readAll().find((record) => record.id === id) ?? null;
}
function nextVerificationId() {
  const max = readAll().reduce((maxId, record) => {
    const match = /^CHK-(\d+)$/.exec(record.id);
    return match ? Math.max(maxId, Number(match[1])) : maxId;
  }, 0);
  return `CHK-${String(max + 1).padStart(4, "0")}`;
}
function saveVerification(record) {
  const records = readAll();
  const index = records.findIndex((item) => item.id === record.id);
  if (index >= 0) records[index] = record;
  else records.push(record);
  writeAll(records);
}
function clearVerifications() {
  writeAll([]);
}

// src/data/bus.ts
var listeners = /* @__PURE__ */ new Set();
function notifyDataChange() {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
    }
  }
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === "chunk-station:entries" || event.key === "chunk-station:cycle-verifications:v1" || event.key === "chunk-station:cycle-dataset") {
      notifyDataChange();
    }
  });
}

// src/api/cycle-check.ts
function loadCycleDataset(size) {
  const rows = buildCycleDataset(size);
  saveRows("imports", rows);
  clearVerifications();
  const meta = {
    size,
    kind: size === 4 ? "cycle-4" : "pair-1800",
    loadedAt: (/* @__PURE__ */ new Date()).toISOString(),
    version: "2.3.0"
  };
  writeDatasetMeta(meta);
  notifyDataChange();
  return {
    ok: true,
    count: rows.length,
    size,
    message: size === 4 ? "\u5DF2\u8F7D\u5165 4 \u6761\u95ED\u73AF\u4F9D\u8D56\uFF1A\u5BFC\u5165\u56FE\u8C31\u751F\u6210 4 \u884C\uFF0C\u5FAA\u73AF\u4F9D\u8D56\u4ECD\u4E3A 5 \u6761\u539F\u6709\u767B\u8BB0" : "\u5DF2\u8F7D\u5165 1800 \u6761\u4E24\u4E24\u6210\u73AF\u4F9D\u8D56\uFF1A\u5BFC\u5165\u56FE\u8C31\u751F\u6210 1800 \u884C\uFF0C\u5FAA\u73AF\u4F9D\u8D56\u4ECD\u4E3A 5 \u6761\u539F\u6709\u767B\u8BB0"
  };
}
function getSplitStrategies() {
  return listRows("split");
}
function pickOriginalStrategy(cycleVersion, strategies) {
  const sameVersion = strategies.find((row) => String(row["\u751F\u6548\u7248\u672C"] ?? "").trim() === cycleVersion);
  return sameVersion ?? strategies[0] ?? null;
}
function sendCycleConfirmation(input) {
  const liveImportRows = listRows("imports");
  const snapshotEdges = edgesFromRows(liveImportRows, {
    confirmedOnly: true,
    version: input.cycle.version || void 0
  });
  const snapshot = snapshotEdges.length ? snapshotEdges : edgesFromRows(liveImportRows, { confirmedOnly: true });
  const strategies = getSplitStrategies();
  const chosen = strategies.find((row) => Number(row.id) === Number(input.strategyId)) ?? pickOriginalStrategy(input.cycle.version, strategies);
  const strategyId = chosen ? Number(chosen.id) : 0;
  const strategyCode = chosen ? String(chosen["\u767B\u8BB0\u7F16\u53F7"] ?? "") : "";
  const strategyName = chosen ? String(chosen["\u7B56\u7565\u540D\u79F0"] ?? "") : "";
  const strategyVersion = chosen ? String(chosen["\u751F\u6548\u7248\u672C"] ?? "") : input.cycle.version;
  const id = nextVerificationId();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const cycleLength = input.cycle.nodes.length - 1;
  const datasetKind = input.datasetKind ?? (cycleLength === 4 ? "cycle-4" : cycleLength === 2 ? "pair-1800" : "custom");
  const datasetSize = input.datasetSize ?? (datasetKind === "cycle-4" ? 4 : datasetKind === "pair-1800" ? 1800 : void 0);
  const record = {
    id,
    createdAt: now,
    sourceModule: input.sourceModule,
    datasetKind,
    datasetSize,
    version: input.cycle.version || "2.3.0",
    strategyId,
    strategyCode,
    strategyName,
    strategyVersion,
    cycle: input.cycle,
    snapshotEdges: snapshot,
    status: "\u5F85\u63D0\u4EA4",
    history: [
      {
        at: now,
        action: "\u53D1\u51FA\u786E\u8BA4\u8BF7\u6C42",
        message: `\u5DF2\u6309\u95ED\u73AF ${input.cycle.pathText} \u56FA\u5316\u65E7\u7248 ${input.cycle.version} \u7684 ${snapshot.length} \u6761\u5B8C\u6574\u5173\u7CFB\uFF0C\u9001\u8FBE\u62C6\u5206\u7B56\u7565\u300C${strategyName}\u300D\uFF08${strategyCode}\uFF09`
      }
    ]
  };
  saveVerification(record);
  notifyDataChange();
  return record;
}
function submitDisposition(id, strategyId) {
  const record = getVerification(id);
  if (!record) return { ok: false, message: `\u6CA1\u6709\u627E\u5230\u6838\u67E5\u5355 ${id}` };
  const strategies = getSplitStrategies();
  const chosen = strategyId ? strategies.find((row) => Number(row.id) === Number(strategyId)) : void 0;
  const strategyOverride = chosen ? {
    id: Number(chosen.id),
    code: String(chosen["\u767B\u8BB0\u7F16\u53F7"] ?? record.strategyCode),
    name: String(chosen["\u7B56\u7565\u540D\u79F0"] ?? record.strategyName),
    version: String(chosen["\u751F\u6548\u7248\u672C"] ?? record.strategyVersion)
  } : void 0;
  const liveImportRows = listRows("imports");
  const result = evaluateDisposition(record, liveImportRows, strategyOverride);
  const updated = {
    ...record,
    status: result.outcome === "closed" ? "\u5DF2\u529E\u7ED3" : "\u5F85\u590D\u67E5",
    result,
    strategyId: result.strategyId,
    strategyCode: result.strategyCode,
    strategyName: result.strategyName,
    strategyVersion: result.strategyVersion,
    history: [
      ...record.history,
      {
        at: result.checkedAt,
        action: "\u63D0\u4EA4\u5904\u7F6E\u6838\u67E5",
        message: result.title
      }
    ]
  };
  saveVerification(updated);
  notifyDataChange();
  return {
    ok: true,
    message: result.outcome === "closed" ? "\u5904\u7F6E\u6838\u67E5\u5DF2\u63D0\u4EA4\uFF1A\u65E7\u62A5\u544A\u6309\u5DF2\u9009\u62E9\u7684\u95ED\u73AF\u76F4\u63A5\u529E\u7ED3" : "\u5904\u7F6E\u6838\u67E5\u5DF2\u63D0\u4EA4\uFF1A\u56E0\u539F\u8FB9\u64A4\u56DE\uFF0C\u5DF2\u8F6C\u4E3A\u9700\u8981\u590D\u67E5\u7684\u5F85\u529E",
    record: updated
  };
}

// ../scripts/domain-check.ts
function makeRecord(overrides) {
  return {
    id: "CHK-0001",
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    sourceModule: "imports",
    datasetKind: "cycle-4",
    version: "2.3.0",
    strategyId: 1,
    strategyCode: "SPLI-0001",
    strategyName: "\u8DEF\u7531\u7EA7\u5206\u5272",
    strategyVersion: "2.3.0",
    cycle: { key: "", nodes: [], pathText: "", edgeKeys: [], edges: [], version: "2.3.0" },
    snapshotEdges: [],
    status: "\u5F85\u63D0\u4EA4",
    history: [],
    ...overrides
  };
}
import_strict.default.equal(compareVersion("2.5.0", "2.3.0") > 0, true);
import_strict.default.equal(compareVersion("2.4.0-beta1", "2.3.0") > 0, true);
import_strict.default.equal(compareVersion("\u4E0B\u4E00\u7248", "2.5.0") > 0, true);
import_strict.default.equal(compareVersion("2.3.0", "2.3.0"), 0);
console.log("OK \u7248\u672C\u6BD4\u8F83");
var ds4 = buildCycleDataset(4);
import_strict.default.equal(ds4.length, 4);
var edges4 = edgesFromRows(ds4);
var model4 = buildCycleModel(edges4);
import_strict.default.equal(model4.components.length, 1, "4\u6761\u6570\u636E\u5E94\u67091\u4E2A\u5916\u5C42\u5206\u91CF");
import_strict.default.equal(model4.cycles.length, 1, "4\u6761\u6570\u636E\u5E94\u679A\u4E3E\u52301\u4E2A\u95ED\u73AF");
var cyc4 = model4.cycles[0];
import_strict.default.equal(
  cyc4.pathText,
  "/src/cycles/quad/a.ts -> /src/cycles/quad/b.ts -> /src/cycles/quad/c.ts -> /src/cycles/quad/d.ts -> /src/cycles/quad/a.ts"
);
import_strict.default.equal(cyc4.edges.length, 4);
import_strict.default.deepEqual(cyc4.edges.map((e) => e.rowId), [1, 2, 3, 4]);
import_strict.default.equal(model4.components[0].label, "\u5916\u5C42\u5206\u91CF 01");
console.log("OK 4\u6761\u6570\u636E\u96C6\uFF1A1 \u5206\u91CF 1 \u56DB\u73AF");
var ds1800 = buildCycleDataset(1800);
import_strict.default.equal(ds1800.length, 1800);
var edges1800 = edgesFromRows(ds1800);
import_strict.default.equal(edges1800.length, 1800);
var model1800 = buildCycleModel(edges1800);
import_strict.default.equal(model1800.components.length, 900, "1800\u6761\u4E24\u4E24\u6210\u73AF -> 900 \u4E2A\u5916\u5C42\u5206\u91CF");
import_strict.default.equal(model1800.cycles.length, 900, "\u5E94\u679A\u4E3E 900 \u4E2A\u4E24\u4E24\u73AF");
var firstComp = model1800.components[0];
import_strict.default.equal(firstComp.nodes.length, 2);
import_strict.default.equal(firstComp.cycleKeys.length, 1);
var firstCycle = model1800.cycles.find((c) => c.key === firstComp.cycleKeys[0]);
import_strict.default.match(firstCycle.pathText, /pair-001\/alpha\.ts -> .*pair-001\/beta\.ts -> .*pair-001\/alpha\.ts/);
import_strict.default.equal(firstCycle.edges.length, 2);
import_strict.default.deepEqual(firstCycle.edges.map((e) => e.rowId), [1, 2]);
var lastCycle = model1800.cycles[model1800.cycles.length - 1];
import_strict.default.match(lastCycle.pathText, /pair-900/);
console.log("OK 1800\u6761\u6570\u636E\u96C6\uFF1A900 \u5206\u91CF / 900 \u6210\u5BF9\u73AF\uFF1B\u9996\u73AF", firstCycle.pathText);
var record4 = makeRecord({ datasetKind: "cycle-4", datasetSize: 4, cycle: cyc4, snapshotEdges: edges4 });
var result4 = evaluateDisposition(record4, ds4);
import_strict.default.equal(result4.outcome, "closed");
import_strict.default.match(result4.title, /旧报告按已选择的闭环直接办结/);
import_strict.default.equal(result4.adoptedVersion, "2.3.0");
import_strict.default.equal(result4.adoptedPath, cyc4.pathText);
import_strict.default.equal(result4.withdrawnEdges.length, 0);
console.log("OK 4\u6761\u5904\u7F6E -> \u76F4\u63A5\u529E\u7ED3\u56DE\u6267");
var mutated1800 = ds1800.map((row) => ({ ...row }));
var withdrawnRow = mutated1800[0];
import_strict.default.equal(withdrawnRow.id, 1);
withdrawnRow.status = "\u5DF2\u64A4\u56DE";
withdrawnRow.abnormal = true;
mutated1800.push({
  ...mutated1800[0],
  id: 1801,
  status: "\u8349\u7A3F",
  pending: true,
  abnormal: false,
  \u767B\u8BB0\u7F16\u53F7: "IMPO-1801",
  \u751F\u6548\u7248\u672C: "2.5.0",
  \u9644\u6CE8: "\u53EA\u5728\u4E0B\u4E00\u7248\u751F\u6548\u7684\u66FF\u4EE3\u8FB9"
});
var record1800 = makeRecord({ id: "CHK-0002", datasetKind: "pair-1800", datasetSize: 1800, cycle: firstCycle, snapshotEdges: edges1800 });
var result1800 = evaluateDisposition(record1800, mutated1800);
import_strict.default.equal(result1800.outcome, "review");
import_strict.default.match(result1800.title, /需要复查的待办/);
import_strict.default.equal(result1800.withdrawnEdges.length, 1);
import_strict.default.equal(result1800.withdrawnEdges[0].rowId, 1);
import_strict.default.equal(result1800.excludedNewEdges.length, 1);
import_strict.default.equal(result1800.excludedNewEdges[0].rowId, 1801);
import_strict.default.equal(result1800.adoptedVersion, "2.3.0");
import_strict.default.equal(result1800.adoptedPath, firstCycle.pathText);
import_strict.default.match(result1800.summary, /未使用新版边补环/);
console.log("OK 1800\u64A4\u56DE+\u65B0\u7248\u8FB9 -> \u5F85\u590D\u67E5\uFF1B\u65B0\u7248\u8FB9\u9694\u79BB\uFF1B\u91C7\u7528\u65E7\u7248\u8DEF\u5F84");
var loaded4 = loadCycleDataset(4);
import_strict.default.equal(loaded4.count, 4);
var stored4 = listRows("imports");
import_strict.default.equal(stored4.length, 4);
var sent4 = sendCycleConfirmation({ sourceModule: "cycled", cycle: cyc4 });
import_strict.default.equal(sent4.status, "\u5F85\u63D0\u4EA4");
import_strict.default.equal(sent4.strategyCode, "SPLI-0001");
import_strict.default.equal(sent4.snapshotEdges.length, 4);
var submitted4 = submitDisposition(sent4.id);
import_strict.default.ok(submitted4.ok);
import_strict.default.equal(submitted4.record.status, "\u5DF2\u529E\u7ED3");
import_strict.default.equal(submitted4.record.result.outcome, "closed");
console.log("OK \u670D\u52A1\u5C42 4 \u6761\u5168\u6D41\u7A0B\uFF1A", sent4.id, submitted4.message);
var loaded1800 = loadCycleDataset(1800);
import_strict.default.equal(loaded1800.count, 1800);
var modelAgain = buildCycleModel(edgesFromRows(listRows("imports")));
import_strict.default.equal(modelAgain.cycles.length, 900);
var sent1800 = sendCycleConfirmation({ sourceModule: "imports", cycle: modelAgain.cycles[0] });
import_strict.default.equal(sent1800.snapshotEdges.length, 1800);
var live = listRows("imports").map((row) => ({ ...row }));
live[0].status = "\u5DF2\u64A4\u56DE";
live[0].abnormal = true;
live.push({
  ...live[0],
  id: 1801,
  status: "\u8349\u7A3F",
  pending: true,
  abnormal: false,
  \u767B\u8BB0\u7F16\u53F7: "IMPO-1801",
  \u751F\u6548\u7248\u672C: "2.5.0",
  \u9644\u6CE8: "next only"
});
saveRows("imports", live);
var submitted1800 = submitDisposition(sent1800.id);
import_strict.default.ok(submitted1800.ok, submitted1800.message);
import_strict.default.equal(submitted1800.record.status, "\u5F85\u590D\u67E5");
import_strict.default.equal(submitted1800.record.result.outcome, "review");
import_strict.default.equal(submitted1800.record.result.withdrawnEdges[0].rowId, 1);
import_strict.default.equal(submitted1800.record.result.excludedNewEdges[0].rowId, 1801);
console.log("OK \u670D\u52A1\u5C42 1800 \u8DE8\u6807\u7B7E\u53D8\u5F02\u6D41\u7A0B -> \u5F85\u590D\u67E5\uFF1A", submitted1800.message);
import_strict.default.equal(listRows("cycled").length, 5);
console.log("OK cycled \u767B\u8BB0\u4FDD\u6301 5 \u6761");
console.log("\n\u5168\u90E8\u9886\u57DF\u6838\u67E5\u901A\u8FC7");
