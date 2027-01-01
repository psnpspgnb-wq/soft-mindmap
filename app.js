"use strict";
/* Soft Mind v0.7.0 — no dependencies, works offline. Data stays on this device. */
const VERSION = "0.7.0";
/* v0.7.0 palette: soft UI material (warm-white ceramic ground #f4f0e9) is the
   non-negotiable theme; orange only on the active thing. Branch colours are
   desaturated so the canvas stays calm; they only carry distinction.
   See docs/DESIGN.md for tokens. */
/* hues spread apart (9/42/82/174/220/319) so neighbouring branches read apart */
const BRANCH_COLORS = ["#9c4636", "#7f6526", "#5c7236", "#35706a", "#50648c", "#7c526f"];
const BRANCH_COLORS_DARK = ["#e8a17c", "#d9b45c", "#a9bc72", "#7fb3ab", "#9db1c7", "#c29db2"];
const LEGACY_BRANCH_COLORS = {
  "#3d8b8b": 0, "#5b74b8": 1, "#6d9a5f": 2, "#b07d4f": 3, "#8a739e": 4, "#a85d6e": 5,
  "#2f7a7a": 0, "#4663a8": 1, "#527f45": 2, "#96683c": 3, "#735a8c": 4, "#96485c": 5,
  "#b6542f": 0, "#9c6a14": 1, "#687a35": 2, "#2f766e": 3, "#4d6885": 4, "#7c4a63": 5,
  "#a85b3f": 0, "#8f6b1f": 1, "#67783e": 2,
  "#9e5438": 0, "#85631c": 1, "#5f7038": 2, "#47756e": 3, "#546b85": 4, "#7e5a72": 5 };
const EDGE_WIDTH = 2.6, EDGE_HALO_WIDTH = 5.2;
const STATUS_LABEL = { todo: "未着手", doing: "進行中", done: "完了", hold: "保留" };
const PRIORITY_LABEL = { high: "優先度 高", mid: "優先度 中", low: "優先度 低" };
const AI_TEMPLATES = {
  analyze: "このマインドマップの内容を分析してください。全体の構造、重要な論点、次に考えるべきことを整理してください。",
  gaps: "このマインドマップについて、抜け漏れ・前提の甘さ・リスクを洗い出し、追加すべき枝を提案してください。",
  next: "このマインドマップを次工程に進めるため、具体的なタスクに分解してください。各タスクに担当候補と期日の目安、依存関係を付けてください。",
  report: "このマインドマップの内容を、関係者へ共有できる議事録・報告文の形に整えてください。決まったことと未決事項を分けてください。",
  none: ""
};
const TEMPLATES = [
  { key: "empty", name: "空のマップ", desc: "中心テーマだけから始める", root: "新しいテーマ", branches: [] },
  { key: "meeting", name: "会議", desc: "目的・論点・決定・宿題", root: "会議のテーマ",
    branches: [["目的", ["今日決めること"]], ["論点", ["論点1", "論点2"]], ["決定事項", []], ["宿題・次回まで", []]] },
  { key: "project", name: "プロジェクト分解", desc: "成果物から作業へ落とす", root: "プロジェクト名",
    branches: [["ゴール", ["完了の定義"]], ["成果物", []], ["作業", ["調査", "設計", "実行", "確認"]], ["体制・役割", []], ["リスク", []]] },
  { key: "issue", name: "課題整理", desc: "現状・原因・対策", root: "課題",
    branches: [["現状", ["起きていること", "影響"]], ["原因", []], ["対策案", []], ["判断材料", []]] },
  { key: "present", name: "プレゼン構成", desc: "聞き手から逆算する", root: "プレゼンの題目",
    branches: [["聞き手と目的", []], ["結論", []], ["根拠・事例", []], ["進め方・次の一手", []]] }
];

let uidSeq = 0;
function uid() { return "n" + Date.now().toString(36) + (uidSeq++).toString(36) + Math.random().toString(36).slice(2, 6); }
function emptyTask() { return { enabled: false, status: "todo", assignee: "", due: "", priority: "mid", progress: 0 }; }
function makeNode(text, parentId) {
  return { id: uid(), text: text || "", parentId: parentId || null, children: [], collapsed: false,
    color: "", note: "", link: "", tags: [], task: emptyTask() };
}
function buildFromTemplate(tpl) {
  const nodes = {};
  const root = makeNode(tpl.root, null); nodes[root.id] = root;
  tpl.branches.forEach(([name, kids], i) => {
    const b = makeNode(name, root.id); b.color = BRANCH_COLORS[i % BRANCH_COLORS.length];
    nodes[b.id] = b; root.children.push(b.id);
    (kids || []).forEach(k => { const c = makeNode(k, b.id); nodes[c.id] = c; b.children.push(c.id); });
  });
  return { rootId: root.id, nodes };
}
function makeMap(title, tpl) {
  const built = buildFromTemplate(tpl || TEMPLATES[0]);
  const now = new Date().toISOString();
  return { id: uid(), title: title || tpl.root, createdAt: now, updatedAt: now, mode: "simple",
    rootId: built.rootId, nodes: built.nodes };
}
function walk(map, fn, id, depth, path) {
  id = id || map.rootId; depth = depth || 0; path = path || [];
  const node = map.nodes[id]; if (!node) return;
  fn(node, depth, path);
  node.children.forEach(cid => walk(map, fn, cid, depth + 1, path.concat(node.text)));
}
function descendants(map, id) {
  const out = [];
  (function rec(nid) { const n = map.nodes[nid]; if (!n) return; n.children.forEach(c => { out.push(c); rec(c); }); })(id);
  return out;
}
function branchColorIndex(map, node) {
  let n = node;
  while (n && n.parentId && n.parentId !== map.rootId) n = map.nodes[n.parentId];
  const stored = (n && n.id !== map.rootId && n.color) || node.color;
  if (stored) {
    if (stored in LEGACY_BRANCH_COLORS) return LEGACY_BRANCH_COLORS[stored];
    const i = BRANCH_COLORS.indexOf(stored);
    if (i >= 0) return i;
  }
  const root = map.nodes[map.rootId];
  const idx = root ? root.children.indexOf(n ? n.id : node.id) : 0;
  return Math.max(0, idx) % BRANCH_COLORS.length;
}
function branchColor(map, node, dark) {
  return (dark ? BRANCH_COLORS_DARK : BRANCH_COLORS)[branchColorIndex(map, node)];
}
/* Pure node-addition used by the tap handles, action bar, keyboard and
   blank double-tap. kind: "child" | "sibling" | "branch" (root child). */
function addNodeToMap(map, kind, selectedId) {
  const sel = map.nodes[selectedId] || map.nodes[map.rootId];
  const parent = kind === "branch" ? map.nodes[map.rootId]
    : kind === "child" ? sel : (map.nodes[sel.parentId] || sel);
  const node = makeNode("新しい項目", parent.id);
  if (parent.id === map.rootId) node.color = BRANCH_COLORS[parent.children.length % BRANCH_COLORS.length];
  map.nodes[node.id] = node;
  if (kind === "sibling" && sel.parentId) parent.children.splice(parent.children.indexOf(sel.id) + 1, 0, node.id);
  else parent.children.push(node.id);
  parent.collapsed = false;
  return node;
}
/* Centres of the tap-to-add handles for a laid-out node: child to the right
   (where children grow), sibling below (where siblings stack). Root: child only. */
function addHandlePositions(p, isRoot, hasFold) {
  return {
    // clear of the fold button, which straddles the node's right edge
    child: { x: p.x + p.w + (hasFold ? 54 : 40), y: p.cy },
    sibling: isRoot ? null : { x: p.cx, y: p.y + p.h + 28 }
  };
}
function isDoubleTap(prev, cur) {
  return !!prev && cur.time - prev.time < 380 && Math.hypot(cur.x - prev.x, cur.y - prev.y) < 48;
}
function taskProgress(map, node) {
  const kids = descendants(map, node.id).map(id => map.nodes[id]).filter(n => n.task && n.task.enabled);
  if (kids.length) return Math.round(kids.reduce((s, n) => s + (n.task.status === "done" ? 100 : n.task.progress || 0), 0) / kids.length);
  if (node.task && node.task.enabled) return node.task.status === "done" ? 100 : node.task.progress || 0;
  return null;
}
function todayStr(d) { d = d || new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function dueState(task, today) {
  if (!task || !task.enabled || !task.due || task.status === "done") return "";
  today = today || todayStr();
  if (task.due < today) return "overdue";
  const limit = new Date(today + "T00:00:00"); limit.setDate(limit.getDate() + 7);
  return task.due <= todayStr(limit) ? "soon" : "";
}
function collectTasks(maps) {
  const out = [];
  maps.forEach(map => walk(map, (node, depth, path) => {
    if (node.task && node.task.enabled) out.push({ mapId: map.id, mapTitle: map.title, nodeId: node.id,
      text: node.text, path: path.slice(1).join(" / "), task: node.task });
  }));
  return out;
}
function dashboardStats(maps, today) {
  today = today || todayStr();
  const tasks = collectTasks(maps);
  const done = tasks.filter(t => t.task.status === "done").length;
  const overdue = tasks.filter(t => dueState(t.task, today) === "overdue");
  const soon = tasks.filter(t => dueState(t.task, today) === "soon");
  const byStatus = { todo: 0, doing: 0, done: 0, hold: 0 };
  tasks.forEach(t => { byStatus[t.task.status] = (byStatus[t.task.status] || 0) + 1; });
  const byPerson = {};
  tasks.forEach(t => {
    const name = t.task.assignee || "担当未定";
    byPerson[name] = byPerson[name] || { name, total: 0, done: 0, overdue: 0 };
    byPerson[name].total++; if (t.task.status === "done") byPerson[name].done++;
    if (dueState(t.task, today) === "overdue") byPerson[name].overdue++;
  });
  const upcoming = tasks.filter(t => t.task.due && t.task.status !== "done")
    .sort((a, b) => a.task.due.localeCompare(b.task.due)).slice(0, 8);
  return { total: tasks.length, done, pct: tasks.length ? Math.round(done / tasks.length * 100) : 0,
    overdue, soon, byStatus, byPerson: Object.values(byPerson).sort((a, b) => b.total - a.total), upcoming };
}
function branchStats(map) {
  const root = map.nodes[map.rootId]; if (!root) return [];
  return root.children.map(cid => {
    const node = map.nodes[cid];
    const tasks = [node].concat(descendants(map, cid).map(id => map.nodes[id])).filter(n => n.task && n.task.enabled);
    const done = tasks.filter(n => n.task.status === "done").length;
    return { id: cid, text: node.text, color: branchColor(map, node), total: tasks.length, done,
      pct: tasks.length ? Math.round(done / tasks.length * 100) : 0 };
  });
}

/* ---------- Markdown / JSON conversion ---------- */
function taskSuffix(node) {
  if (!node.task || !node.task.enabled) return "";
  const t = node.task, parts = [];
  parts.push("状態:" + (STATUS_LABEL[t.status] || t.status));
  if (t.assignee) parts.push("担当:" + t.assignee);
  if (t.due) parts.push("期日:" + t.due);
  if (t.priority && t.priority !== "mid") parts.push(PRIORITY_LABEL[t.priority]);
  if (t.progress) parts.push("進捗:" + t.progress + "%");
  return " [" + parts.join(" / ") + "]";
}
function mapToMarkdown(map, opts) {
  opts = opts || {};
  const lines = ["# " + map.title, ""];
  walk(map, (node, depth) => {
    if (depth === 0) return;
    const indent = "  ".repeat(depth - 1);
    lines.push(indent + "- " + node.text + (opts.withTasks ? taskSuffix(node) : ""));
    if (opts.withTasks && node.note) lines.push(indent + "  - メモ: " + node.note.replace(/\n/g, " "));
    if (opts.withTasks && node.link) lines.push(indent + "  - リンク: " + node.link);
    if (opts.withTasks && node.tags && node.tags.length) lines.push(indent + "  - タグ: " + node.tags.join(" "));
  });
  return lines.join("\n") + "\n";
}
function aiMarkdown(map, templateKey) {
  let out = "# " + map.title + "\n\nこれは仕事のマインドマップです。中心テーマから枝分かれし、[ ]内はタスク情報です。\n\n";
  out += mapToMarkdown(map, { withTasks: true }).split("\n").slice(2).join("\n");
  const tpl = AI_TEMPLATES[templateKey];
  if (tpl) out += "\n---\n\n" + tpl + "\n";
  return out;
}
function parseMarkdown(text) {
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  let title = "";
  let headingDepth = 0;
  const items = [];
  lines.forEach(line => {
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      if (h[1].length === 1 && !title) { title = h[2].trim(); headingDepth = 0; return; }
      headingDepth = h[1].length - 1;
      items.push({ depth: headingDepth, text: h[2].trim() }); return;
    }
    const li = line.match(/^(\s*)[-*+]\s+(.*)$/);
    if (li) {
      const indent = li[1].replace(/\t/g, "  ").length;
      items.push({ depth: headingDepth + Math.floor(indent / 2) + 1, text: li[2].trim() });
    }
  });
  const nodes = {};
  const root = makeNode(title || "新しいテーマ", null); nodes[root.id] = root;
  const stack = [{ depth: 0, node: root }];
  let branchIdx = 0;
  items.forEach(it => {
    if (!it.text) return;
    const depth = Math.max(1, it.depth);
    while (stack.length > 1 && stack[stack.length - 1].depth >= depth) stack.pop();
    const parent = stack[stack.length - 1].node;
    const node = makeNode(it.text.replace(/\s*\[[^\]]*\]\s*$/, ""), parent.id);
    if (parent.id === root.id) node.color = BRANCH_COLORS[branchIdx++ % BRANCH_COLORS.length];
    nodes[node.id] = node; parent.children.push(node.id);
    stack.push({ depth, node });
  });
  return { title: title || root.text, rootId: root.id, nodes };
}
function mapToJSON(map) {
  const people = new Set();
  const nodes = [];
  walk(map, (node, depth, path) => {
    if (node.task && node.task.assignee) people.add(node.task.assignee);
    nodes.push({ id: node.id, text: node.text, parentId: node.parentId, children: node.children.slice(),
      collapsed: !!node.collapsed, color: node.color || "", note: node.note || "", link: node.link || "",
      tags: node.tags || [], depth, path, task: node.task && node.task.enabled ? Object.assign({}, node.task) : null });
  });
  return { schema: "soft-mind/1", version: VERSION, exportedAt: new Date().toISOString(),
    map: { id: map.id, title: map.title, mode: map.mode, rootId: map.rootId }, people: Array.from(people), nodes };
}
function validateAndBuildMap(data) {
  if (!data || typeof data !== "object") throw new Error("JSONの形が正しくありません。");
  let rawNodes = null, title = "取り込んだマップ", rootId = null;
  if (Array.isArray(data.nodes)) { rawNodes = data.nodes; title = (data.map && data.map.title) || title; rootId = data.map && data.map.rootId; }
  else if (data.text && Array.isArray(data.children)) { // nested tree from an AI
    rawNodes = [];
    (function rec(n, parentId) {
      const id = n.id || uid();
      const kids = (n.children || []).map(c => rec(c, id));
      rawNodes.push({ id, text: n.text || n.topic || "", parentId, children: kids,
        note: n.note || "", link: n.link || "", tags: n.tags || [], task: n.task || null });
      return id;
    })(data, null);
    title = data.text || data.topic || title;
  }
  if (!rawNodes || !rawNodes.length) throw new Error("nodes が見つかりません。Soft Mind形式のJSONか、text/children の木構造で渡してください。");
  const nodes = {};
  rawNodes.forEach(rn => {
    if (!rn.id || typeof rn.text !== "string") throw new Error("id と text を持つノードが必要です。");
    const node = makeNode(rn.text, rn.parentId || null);
    node.id = String(rn.id); node.children = (rn.children || []).map(String);
    node.collapsed = !!rn.collapsed; node.color = rn.color || ""; node.note = rn.note || "";
    node.link = rn.link || ""; node.tags = Array.isArray(rn.tags) ? rn.tags.map(String) : [];
    if (rn.task && typeof rn.task === "object") {
      node.task = Object.assign(emptyTask(), rn.task, { enabled: rn.task.enabled !== false });
      if (!STATUS_LABEL[node.task.status]) node.task.status = "todo";
      if (!PRIORITY_LABEL[node.task.priority]) node.task.priority = "mid";
      node.task.progress = Math.min(100, Math.max(0, Number(node.task.progress) || 0));
    }
    nodes[node.id] = node;
  });
  // repair links
  Object.values(nodes).forEach(n => { n.children = n.children.filter(cid => nodes[cid]); });
  Object.values(nodes).forEach(n => n.children.forEach(cid => { nodes[cid].parentId = n.id; }));
  let root = rootId && nodes[rootId] ? nodes[rootId] : Object.values(nodes).find(n => !n.parentId || !nodes[n.parentId]);
  if (!root) throw new Error("中心ノード（親のないノード）が見つかりません。");
  root.parentId = null;
  const now = new Date().toISOString();
  return { id: uid(), title, createdAt: now, updatedAt: now, mode: "detail", rootId: root.id, nodes };
}
function tasksToCSV(maps) {
  const esc = v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  const rows = [["マップ", "タスク", "場所", "状態", "担当者", "期日", "優先度", "進捗%"].join(",")];
  collectTasks(maps).forEach(t => rows.push([t.mapTitle, t.text, t.path, STATUS_LABEL[t.task.status],
    t.task.assignee, t.task.due, PRIORITY_LABEL[t.task.priority] || "", t.task.progress || 0].map(esc).join(",")));
  return "﻿" + rows.join("\r\n") + "\r\n";
}
function tasksToMarkdownTable(maps) {
  const rows = ["| タスク | 担当 | 期日 | 状態 |", "|---|---|---|---|"];
  collectTasks(maps).forEach(t => rows.push("| " + t.text.replace(/\|/g, "／") + " | " + (t.task.assignee || "-") +
    " | " + (t.task.due || "-") + " | " + STATUS_LABEL[t.task.status] + " |"));
  return rows.join("\n") + "\n";
}

/* ---------- organize ---------- */
function sortSiblings(map, mode) {
  const pri = { high: 0, mid: 1, low: 2 };
  walk(map, node => {
    node.children.sort((a, b) => {
      const na = map.nodes[a], nb = map.nodes[b];
      if (mode === "due") return ((na.task.due || "9999") < (nb.task.due || "9999")) ? -1 : 1;
      if (mode === "priority") return (pri[na.task.priority] ?? 1) - (pri[nb.task.priority] ?? 1);
      return 0;
    });
  });
}
function findCleanup(map) {
  const empty = [], dup = [];
  walk(map, node => {
    if (node.id !== map.rootId && !node.text.trim() && !node.children.length) empty.push(node.id);
    const seen = {};
    node.children.forEach(cid => {
      const t = map.nodes[cid].text.trim();
      if (t && seen[t] && !map.nodes[cid].children.length) dup.push(cid);
      seen[t] = true;
    });
  });
  return { empty, dup };
}
function removeNodes(map, ids) {
  ids.forEach(id => {
    const n = map.nodes[id]; if (!n || id === map.rootId) return;
    const p = map.nodes[n.parentId];
    if (p) p.children = p.children.filter(c => c !== id);
    descendants(map, id).concat(id).forEach(d => delete map.nodes[d]);
  });
}
function recolorBranches(map) {
  const root = map.nodes[map.rootId];
  root.children.forEach((cid, i) => { map.nodes[cid].color = BRANCH_COLORS[i % BRANCH_COLORS.length]; });
}
function foldToDepth(map, maxDepth) {
  walk(map, (node, depth) => { node.collapsed = depth >= maxDepth && node.children.length > 0; });
}

/* ---------- layout (rightward tree) ---------- */
/* Badge labels must mirror nodeBadges() so layout height matches what is drawn. */
function badgeLabels(map, node, detail) {
  if (!detail) return [];
  const out = [];
  const prog = map ? taskProgress(map, node) : null;
  if (node.task && node.task.enabled) {
    const t = node.task, ds = dueState(t);
    if (t.assignee) out.push({ text: t.assignee, extra: 20 }); // avatar
    if (t.due) out.push({ text: t.due.slice(5).replace("-", "/"), extra: 16 }); // calendar icon; overdue/soon shown by colour
    out.push({ text: STATUS_LABEL[t.status] || t.status, extra: 0 });
    if (t.priority === "high") out.push({ text: "", extra: 14 }); // flag icon only
  } else if (prog !== null && node.children.length) {
    out.push({ text: prog + "%", extra: 0 });
  }
  (node.tags || []).forEach(tag => out.push({ text: tag, extra: 0 }));
  return out;
}
function estimateNodeSize(node, detail, map) {
  const text = node.text || " ";
  const isRoot = map && node.id === map.rootId;
  // Width follows the text (full-width glyphs ~1em, ASCII ~0.55em) so a
  // short title like 「プロジェクト名」 never wraps mid-word; cap keeps long
  // text wrapping inside a readable card.
  const fontPx = isRoot ? 17 : 15;
  const textW = Math.max(...text.split("\n").map(line =>
    [...line].reduce((sum, ch) => sum + (ch.codePointAt(0) < 128 ? fontPx * 0.55 : fontPx), 0)));
  const padW = isRoot ? 53 : 37; // left border + horizontal padding
  let w = Math.min(270, Math.max(118, Math.ceil(textW) + padW + 4));
  // Detail nodes carrying badges get a wider card so pills wrap into fewer rows.
  if (detail && ((node.task && node.task.enabled) || (node.tags && node.tags.length))) w = Math.max(w, 200);
  const innerW = w - padW;
  const lines = text.split("\n").reduce((n, line) => {
    const lw = [...line].reduce((sum, ch) => sum + (ch.codePointAt(0) < 128 ? fontPx * 0.55 : fontPx), 0);
    return n + Math.max(1, Math.ceil(lw / innerW));
  }, 0);
  let h = (isRoot ? 34 : 22) + lines * (isRoot ? 28 : 24);
  if (detail) {
    const badges = badgeLabels(map, node, detail);
    if (badges.length) {
      // greedy wrap of badge pills inside the node, 26px per row (pill + gap)
      let rows = 1, rowW = 0;
      badges.forEach(b => {
        let bw = 18 + (b.extra || 0);
        for (const ch of b.text) bw += ch.codePointAt(0) < 128 ? 7 : 12;
        bw = Math.min(bw, innerW);
        if (rowW > 0 && rowW + 8 + bw > innerW) { rows++; rowW = bw; }
        else rowW += (rowW > 0 ? 8 : 0) + bw;
      });
      h += rows * 31; // pill height + 8px gap, incl. top margin
    }
    const prog = map ? taskProgress(map, node) : null;
    if (prog !== null && node.children.length) h += 18; // progress track + margin
  }
  return { w, h };
}
/* Fit bounds into a viewport, honouring reserved insets (toolbars / bottom bar).
   Pure so it can be unit-tested; never clamps scale so hard that nodes are cut off. */
function computeFit(bounds, viewport, insets) {
  insets = insets || {};
  const pad = insets.pad != null ? insets.pad : 18;
  const left = (insets.left || 0) + pad, right = (insets.right || 0) + pad;
  const top = (insets.top || 0) + pad, bottom = (insets.bottom || 0) + pad;
  const availW = Math.max(40, viewport.width - left - right);
  const availH = Math.max(40, viewport.height - top - bottom);
  const w = Math.max(1, bounds.maxX - bounds.minX), h = Math.max(1, bounds.maxY - bounds.minY);
  // Wide screens may scale up further so the map uses the canvas (PC);
  // phones keep the calmer cap.
  const maxK = viewport.width >= 1200 ? 1.6 : viewport.width >= 900 ? 1.35 : 1.15;
  const k = Math.min(maxK, availW / w, availH / h);
  return { k,
    x: left + (availW - w * k) / 2 - bounds.minX * k,
    y: top + (availH - h * k) / 2 - bounds.minY * k };
}
function layoutMap(map, detail) {
  const pos = {}; const GAP_X = 80, GAP_Y = 24;
  function subtreeHeight(id) {
    const node = map.nodes[id]; const size = estimateNodeSize(node, detail, map);
    if (node.collapsed || !node.children.length) return size.h;
    const kids = node.children.reduce((s, cid) => s + subtreeHeight(cid), 0) + GAP_Y * (node.children.length - 1);
    return Math.max(size.h, kids);
  }
  function place(id, x, cy) {
    const node = map.nodes[id]; const size = estimateNodeSize(node, detail, map);
    pos[id] = { x, y: cy - size.h / 2, w: size.w, h: size.h, cx: x + size.w / 2, cy };
    if (node.collapsed || !node.children.length) return;
    const total = node.children.reduce((s, cid) => s + subtreeHeight(cid), 0) + GAP_Y * (node.children.length - 1);
    let top = cy - total / 2;
    node.children.forEach(cid => {
      const h = subtreeHeight(cid);
      place(cid, x + size.w + GAP_X, top + h / 2);
      top += h + GAP_Y;
    });
  }
  place(map.rootId, 0, 0);
  const all = Object.entries(pos);
  const bounds = { minX: Math.min(...all.map(([, p]) => p.x)), minY: Math.min(...all.map(([, p]) => p.y)),
    maxX: Math.max(...all.map(([id, p]) => p.x + p.w + (map.nodes[id].children.length ? 14 : 0))),
    maxY: Math.max(...all.map(([, p]) => p.y + p.h)) };
  return { pos, bounds };
}
function buildExportSVG(map, detail, dark) {
  const { pos, bounds } = layoutMap(map, detail);
  const pad = 40, W = bounds.maxX - bounds.minX + pad * 2, H = bounds.maxY - bounds.minY + pad * 2;
  const ox = -bounds.minX + pad, oy = -bounds.minY + pad;
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const bg = dark ? "#241c16" : "#f4f0e9", surface = dark ? "#2e251d" : "#fbf8f2", ink = dark ? "#f3ece3" : "#2b2620", border = dark ? "#4a3b2e" : "#e2d7c6";
  let edges = "", boxes = "";
  walk(map, node => {
    const p = pos[node.id]; if (!p) return;
    if (!node.collapsed) node.children.forEach(cid => {
      const c = pos[cid]; if (!c) return;
      const x1 = p.x + p.w + ox, y1 = p.cy + oy, x2 = c.x + ox, y2 = c.cy + oy, mx = (x1 + x2) / 2;
      const d = `M${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
      edges += `<path d="${d}" fill="none" stroke="${bg}" stroke-width="${EDGE_HALO_WIDTH}" stroke-linecap="round" opacity="0.9"/>` +
        `<path d="${d}" fill="none" stroke="${branchColor(map, map.nodes[cid], dark)}" stroke-width="${EDGE_WIDTH}" stroke-linecap="round" opacity="1"/>`;
    });
    const sub = detail && node.task && node.task.enabled
      ? [node.task.assignee, node.task.due, STATUS_LABEL[node.task.status]].filter(Boolean).join(" ・ ") : "";
    boxes += `<g><rect x="${p.x + ox}" y="${p.y + oy}" width="${p.w}" height="${p.h}" rx="16" fill="${surface}" stroke="${border}"/>` +
      `<rect x="${p.x + ox}" y="${p.y + oy}" width="5" height="${p.h}" rx="2.5" fill="${branchColor(map, node, dark)}"/>` +
      `<text x="${p.x + ox + 16}" y="${p.y + oy + 30}" font-family="sans-serif" font-size="15" font-weight="600" fill="${ink}">${esc(node.text)}</text>` +
      (sub ? `<text x="${p.x + ox + 16}" y="${p.y + oy + p.h - 12}" font-family="sans-serif" font-size="11.5" fill="${dark ? "#b8a894" : "#6f6357"}">${esc(sub)}</text>` : "") + `</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(W)}" height="${Math.round(H)}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="${bg}"/>${edges}${boxes}</svg>`;
}
const AVATAR_COLORS = ["#9c4636", "#7f6526", "#5c7236", "#35706a", "#50648c", "#7c526f", "#b84a0d"];
function avatarColor(name) {
  let h = 0; for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) % 997;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

/* The node action bar shows only for a live selection in the editor.
   A stale selectedId (node deleted / map switched) must never leave it up. */
function shouldShowNodeActions(map, selectedId, view) {
  return view === "editor" && !!selectedId && !!(map && map.nodes[selectedId]);
}

/* ---------- accessibility helpers (Issue #19) ---------- */
/* Spoken label for a canvas node: text plus the state a sighted user reads
   from badges, so selection announcements carry the same information. */
function nodeAriaLabel(map, node, selected) {
  const parts = [node.text || "（空）"];
  if (node.id === map.rootId) parts.push("中心テーマ");
  if (selected) parts.push("選択中");
  if (node.task && node.task.enabled) {
    const t = node.task;
    parts.push("タスク、状態は" + (STATUS_LABEL[t.status] || t.status));
    if (t.assignee) parts.push("担当は" + t.assignee);
    if (t.due) parts.push("期日は" + t.due.replace(/-/g, "/"));
    if (t.priority === "high") parts.push(PRIORITY_LABEL.high);
    if (typeof t.progress === "number" && t.progress > 0 && t.status !== "done")
      parts.push("進捗" + t.progress + "%");
  } else {
    const prog = taskProgress(map, node);
    if (prog !== null && node.children.length) parts.push("配下の進捗" + prog + "%");
  }
  if (node.children.length)
    parts.push(node.collapsed ? "折りたたみ中、配下" + descendants(map, node.id).length + "件"
      : "子ノード" + node.children.length + "件");
  return parts.join("、");
}
/* Focus trap: given the focusable count inside a dialog, the index that
   currently holds focus (-1 when focus is outside) and the Tab direction,
   return the index focus must wrap to, or null to let Tab move naturally. */
function nextTrapIndex(count, current, shift) {
  if (!count) return -1;
  if (current < 0 || current >= count) return shift ? count - 1 : 0;
  if (shift && current === 0) return count - 1;
  if (!shift && current === count - 1) return 0;
  return null;
}
/* Canvas keyboard model. `keyboardFocus` is true when the canvas was reached
   by keyboard (:focus-visible): then Enter edits (F2 also edits) and
   Shift+Enter adds a sibling. With mouse focus the long-standing Enter =
   sibling shortcut is kept, so neither habit breaks. Tab adds a child only
   while a node is selected; Escape deselects and Tab then leaves the canvas,
   Shift+Tab always leaves. Returns an action name or null (natural key). */
function canvasKeyAction(key, opts) {
  const o = opts || {};
  if (key === "Tab") return (!o.shift && o.hasSelection) ? "child" : null;
  if (key === "Enter") {
    if (!o.hasSelection) return null;
    if (o.shift) return "sibling";
    return o.keyboardFocus ? "edit" : "sibling";
  }
  if (key === "F2") return o.hasSelection ? "edit" : null;
  if (key === "Escape") return o.hasSelection ? "deselect" : null;
  if (key === "Delete" || key === "Backspace") return o.hasSelection ? "delete" : null;
  if (key && key.startsWith("Arrow")) return "move-" + key.slice(5).toLowerCase();
  return null;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { VERSION, TEMPLATES, makeMap, makeNode, walk, descendants, branchColor, taskProgress,
    dueState, collectTasks, dashboardStats, branchStats, mapToMarkdown, aiMarkdown, parseMarkdown,
    mapToJSON, validateAndBuildMap, tasksToCSV, tasksToMarkdownTable, sortSiblings, findCleanup,
    removeNodes, recolorBranches, foldToDepth, layoutMap, buildExportSVG, todayStr,
    estimateNodeSize, badgeLabels, computeFit, BRANCH_COLORS, BRANCH_COLORS_DARK, EDGE_WIDTH,
    addNodeToMap, addHandlePositions, isDoubleTap, LEGACY_BRANCH_COLORS, shouldShowNodeActions,
    nodeAriaLabel, nextTrapIndex, canvasKeyAction };
}

/* ================= UI ================= */
if (typeof document !== "undefined") {
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;

let state = { maps: [], currentId: null, theme: "auto" };
let view = "editor";
let selectedId = null;
let taskSort = "due";
let filterIds = null; // Set of node ids to emphasize
const cam = { x: 60, y: 0, k: 1 };
let undoStack = [], redoStack = [];
let saveTimer = null;

/* storage: IndexedDB, fallback localStorage */
const store = {
  db: null,
  open() {
    return new Promise(resolve => {
      if (!window.indexedDB) return resolve(false);
      const req = indexedDB.open("soft-mind", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => { store.db = req.result; resolve(true); };
      req.onerror = () => resolve(false);
    });
  },
  async load() {
    if (store.db) {
      const v = await new Promise(res => {
        const r = store.db.transaction("kv").objectStore("kv").get("state");
        r.onsuccess = () => res(r.result); r.onerror = () => res(null);
      });
      if (v) return v;
    }
    try { return JSON.parse(localStorage.getItem("soft-mind-state") || "null"); } catch (e) { return null; }
  },
  async save(data) {
    let ok = false;
    if (store.db) ok = await new Promise(res => {
      const tx = store.db.transaction("kv", "readwrite");
      tx.objectStore("kv").put(data, "state");
      tx.oncomplete = () => res(true); tx.onerror = () => res(false);
    });
    if (!ok) { try { localStorage.setItem("soft-mind-state", JSON.stringify(data)); ok = true; } catch (e) { ok = false; } }
    return ok;
  }
};

function currentMap() { return state.maps.find(m => m.id === state.currentId) || state.maps[0] || null; }
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(t._timer); t._timer = setTimeout(() => { t.hidden = true; }, 2600);
}
function markDirty() {
  const map = currentMap(); if (map) map.updatedAt = new Date().toISOString();
  const ss = $("#save-state");
  ss.className = "saving";
  ss.innerHTML = '<span class="save-dot" aria-hidden="true"></span>保存中';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const ok = await store.save(state);
    ss.className = ok ? "saved" : "save-error";
    ss.innerHTML = icon(ok ? "check" : "alert") + (ok ? "保存済み" : "保存できませんでした");
    if (!ok) toast("保存できませんでした。JSONでバックアップしてください。");
  }, 350);
}
function snapshot() {
  const map = currentMap(); if (!map) return;
  undoStack.push(JSON.stringify(map)); if (undoStack.length > 60) undoStack.shift();
  redoStack = []; updateUndoButtons();
}
function restore(json) {
  const map = JSON.parse(json);
  const i = state.maps.findIndex(m => m.id === map.id);
  if (i >= 0) state.maps[i] = map; else state.maps.unshift(map);
  state.currentId = map.id;
  if (!map.nodes[selectedId]) selectedId = map.rootId;
  renderAll(); markDirty();
}
function undo() { if (!undoStack.length) return; redoStack.push(JSON.stringify(currentMap())); restore(undoStack.pop()); updateUndoButtons(); }
function redo() { if (!redoStack.length) return; undoStack.push(JSON.stringify(currentMap())); restore(redoStack.pop()); updateUndoButtons(); }
function updateUndoButtons() { $("#btn-undo").disabled = !undoStack.length; $("#btn-redo").disabled = !redoStack.length; }

/* theme */
function applyTheme() {
  const dark = state.theme === "dark" || (state.theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  $("#btn-theme").innerHTML = icon(dark ? "sun" : "moon");
  document.querySelector('meta[name="theme-color"]').content = dark ? "#241c16" : "#f4f0e9";
}

/* ---------- rendering ---------- */
function renderAll() {
  const map = currentMap();
  $("#map-title").value = map ? map.title : "";
  const detail = map && map.mode === "detail";
  $("#mode-simple").setAttribute("aria-pressed", String(!detail));
  $("#mode-detail").setAttribute("aria-pressed", String(!!detail));
  renderHome(); renderEditor(); renderDashboard(); renderTasks();
  if (view === "outline" && map) $("#outline-text").value = mapToMarkdown(map);
}
let pendingReturnFit = false;
function setView(v) {
  const returning = v === "editor" && view !== "editor";
  view = v;
  $$(".view").forEach(el => el.classList.toggle("active", el.id === "view-" + v));
  const railBtns = $$("#rail button");
  railBtns.forEach(b => b.classList.toggle("active", b.dataset.view === v));
  const map = currentMap();
  if (v === "outline" && map) $("#outline-text").value = mapToMarkdown(map);
  if (v === "editor") {
    renderEditor();
    // Returning from tasks/dashboard/etc: show the whole map once, so a
    // stale pan position never hides nodes. A jump-to-node right after
    // (selectNode with center) cancels this.
    if (returning) {
      pendingReturnFit = true;
      requestAnimationFrame(() => { if (pendingReturnFit) { pendingReturnFit = false; fitView(); } });
    }
  }
  renderHome(); renderDashboard(); renderTasks();
}

function renderHome() {
  const q = ($("#home-search").value || "").trim();
  const maps = state.maps.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .filter(m => !q || m.title.includes(q));
  $("#home-empty").hidden = state.maps.length > 0;
  $("#map-grid").innerHTML = maps.map(map => {
    const stats = dashboardStats([map]);
    const root = map.nodes[map.rootId];
    const bars = root.children.slice(0, 6).map(cid =>
      `<i style="background:${branchColor(map, map.nodes[cid])}"></i>`).join("") || `<i style="background:#d8d8d4"></i>`;
    const count = Object.keys(map.nodes).length;
    const date = new Date(map.updatedAt).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" });
    return `<div class="map-card-wrap">
      <button type="button" class="map-card" data-open="${map.id}" aria-label="${esc(map.title)}を開く">
        <span class="branches" aria-hidden="true">${bars}</span>
        <span class="card-title">${esc(map.title)}</span>
        <span class="meta"><span>ノード ${count}</span><span>タスク ${stats.total}</span><span>${date} 更新</span></span>
        <span class="card-foot">
          <span class="progress-track" aria-hidden="true"><i style="width:${stats.pct}%"></i></span>
          <span class="pct">${stats.total ? stats.pct + "%" : "—"}</span>
        </span>
      </button>
      <button type="button" class="icon-btn card-menu" data-menu="${map.id}" aria-label="「${esc(map.title)}」の操作">${icon("dots")}</button>
    </div>`;
  }).join("");
}

function nodeBadges(map, node) {
  if (map.mode !== "detail") return "";
  const out = [];
  const prog = taskProgress(map, node);
  if (node.task && node.task.enabled) {
    const t = node.task, ds = dueState(t);
    if (t.assignee) out.push(`<span class="badge"><span class="avatar" style="background:${avatarColor(t.assignee)}">${esc(t.assignee.slice(0, 1))}</span>${esc(t.assignee)}</span>`);
    if (t.due) out.push(`<span class="badge ${ds}" title="${ds === "overdue" ? "期限切れ" : ds === "soon" ? "今週が期日" : "期日"}">${icon("cal")}${esc(t.due.slice(5).replace("-", "/"))}</span>`);
    out.push(`<span class="badge">${STATUS_LABEL[t.status]}</span>`);
    if (t.priority === "high") out.push(`<span class="badge pri-high" title="優先度 高" aria-label="優先度 高">${icon("flag")}</span>`);
  } else if (prog !== null && node.children.length) {
    out.push(`<span class="badge" title="進捗">${prog}%</span>`);
  }
  (node.tags || []).forEach(tag => out.push(`<span class="badge">${esc(tag)}</span>`));
  let html = out.length ? `<div class="badges">${out.join("")}</div>` : "";
  if (prog !== null && node.children.length) html += `<div class="progress-track node-progress"><i style="width:${prog}%"></i></div>`;
  return html;
}

let layoutCache = null;
let handleShownFor = null; // animate handles only when the selection changes
function addHandlesHtml(map, pos) {
  const node = map.nodes[selectedId];
  const p = node && pos[selectedId];
  if (!node || !p || view !== "editor" || document.querySelector(".node-editor")) { handleShownFor = null; return ""; }
  const animate = handleShownFor !== selectedId;
  handleShownFor = selectedId;
  const spots = addHandlePositions(p, selectedId === map.rootId, node.children.length > 0);
  const hit = Math.min(64, Math.max(46, 46 / cam.k));
  const btn = (kind, spot, label) => spot ? `<button type="button" tabindex="-1" class="add-handle${animate ? " pop" : ""}" data-add="${kind}"
    aria-label="${label}" title="${label}"
    style="left:${spot.x - hit / 2}px;top:${spot.y - hit / 2}px;width:${hit}px;height:${hit}px;--hit:${hit}px">${icon("plus")}</button>` : "";
  return btn("child", spots.child, "子ノードを追加") + btn("sibling", spots.sibling, "兄弟ノードを追加");
}
function renderEditor() {
  const map = currentMap(); if (!map) return;
  const detail = map.mode === "detail";
  const { pos, bounds } = layoutMap(map, detail);
  layoutCache = { pos, bounds };
  const world = $("#world"), nodesEl = $("#nodes"), edgesEl = $("#edges");
  world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.k})`;
  $("#zoom-label").textContent = Math.round(cam.k * 100) + "%";
  let edges = "", html = "";
  walk(map, (node, depth) => {
    const p = pos[node.id]; if (!p) return;
    if (!node.collapsed) node.children.forEach(cid => {
      const c = pos[cid]; if (!c) return;
      const x1 = p.x + p.w, y1 = p.cy, x2 = c.x, y2 = c.cy, mx = (x1 + x2) / 2;
      const d = `M${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
      const col = branchColor(map, map.nodes[cid]);
      edges += `<path class="edge-halo" d="${d}"/><path class="edge" d="${d}" style="--branch:${col}"/>`;
    });
    const hiddenKids = node.collapsed ? descendants(map, node.id).length : 0;
    const cls = ["node", node.id === map.rootId ? "root" : "", node.id === selectedId ? "selected" : "",
      node.collapsed ? "collapsed" : "", node.task && node.task.enabled && node.task.status === "done" ? "done" : "",
      filterIds && !filterIds.has(node.id) ? "dim" : ""].join(" ");
    html += `<div class="${cls}" data-node="${node.id}" role="treeitem" tabindex="-1"
      aria-level="${depth + 1}" aria-selected="${node.id === selectedId}"${node.children.length ? ` aria-expanded="${!node.collapsed}"` : ""}
      aria-label="${esc(nodeAriaLabel(map, node, node.id === selectedId))}"
      style="left:${p.x}px;top:${p.y}px;width:${p.w}px;min-height:${p.h}px;--branch:${branchColor(map, node)}">
      <div class="node-text">${esc(node.text) || "（空）"}</div>${nodeBadges(map, node)}
      ${node.children.length ? `<span class="fold-btn" data-fold="${node.id}" aria-hidden="true" title="${node.collapsed ? "展開" : "折りたたむ"}">${node.collapsed ? "+" + hiddenKids : icon("fold")}</span>` : ""}
    </div>`;
  });
  edgesEl.innerHTML = edges;
  edgesEl.setAttribute("width", Math.max(1, bounds.maxX + 80)); edgesEl.style.width = Math.max(1, bounds.maxX + 80) + "px";
  edgesEl.setAttribute("height", Math.max(1, bounds.maxY - bounds.minY + 80)); edgesEl.style.height = Math.max(1, bounds.maxY - bounds.minY + 80) + "px";
  edgesEl.style.transform = `translate(0px,${bounds.minY - 40}px)`;
  edgesEl.setAttribute("viewBox", `0 ${bounds.minY - 40} ${Math.max(1, bounds.maxX + 80)} ${Math.max(1, bounds.maxY - bounds.minY + 80)}`);
  nodesEl.innerHTML = html + addHandlesHtml(map, pos);
  if (selectedId && !map.nodes[selectedId]) selectedId = null;
  $("#node-actions").hidden = !shouldShowNodeActions(map, selectedId, view);
  updateUndoButtons();
}
function fitView() {
  const wrap = $("#canvas-wrap");
  renderEditor(); // refresh layout for the current mode before measuring
  if (!layoutCache || !wrap.clientWidth || !wrap.clientHeight) return;
  // Measure the real drawn nodes (badges may wrap taller than the estimate).
  let { bounds } = layoutCache;
  const nodeEls = $$("#nodes .node");
  if (nodeEls.length) {
    bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    nodeEls.forEach(el => {
      const fold = el.querySelector(".fold-btn") ? 14 : 0;
      bounds.minX = Math.min(bounds.minX, el.offsetLeft);
      bounds.minY = Math.min(bounds.minY, el.offsetTop);
      bounds.maxX = Math.max(bounds.maxX, el.offsetLeft + el.offsetWidth + fold);
      bounds.maxY = Math.max(bounds.maxY, el.offsetTop + el.offsetHeight);
    });
  }
  // Reserve the bands actually occupied by floating UI over the canvas.
  const wrapRect = wrap.getBoundingClientRect();
  const insets = { pad: 24 };
  const tools = $("#canvas-tools");
  if (tools) insets.top = Math.max(0, tools.getBoundingClientRect().bottom - wrapRect.top);
  let bottom = 0;
  const actions = $("#node-actions");
  if (actions && !actions.hidden) bottom = Math.max(bottom, wrapRect.bottom - actions.getBoundingClientRect().top);
  const rail = $("#rail");
  if (rail && getComputedStyle(rail).position === "fixed") {
    const r = rail.getBoundingClientRect();
    if (r.top < wrapRect.bottom) bottom = Math.max(bottom, wrapRect.bottom - r.top);
  }
  insets.bottom = bottom;
  const fit = computeFit(bounds, { width: wrap.clientWidth, height: wrap.clientHeight }, insets);
  cam.k = fit.k; cam.x = fit.x; cam.y = fit.y;
  renderEditor();
}
function centerNode(id) {
  const wrap = $("#canvas-wrap"); const p = layoutCache && layoutCache.pos[id]; if (!p) return;
  cam.x = wrap.clientWidth / 2 - p.cx * cam.k;
  cam.y = wrap.clientHeight / 2 - p.cy * cam.k;
  renderEditor();
}

let lastDialPct = 0;
function animateDial(pct, C) {
  const ring = document.querySelector(".dial .ring-fg");
  const num = document.querySelector(".dial-center b");
  if (!ring || !num) { lastDialPct = pct; return; }
  const from = lastDialPct;
  if (view !== "dashboard") return; // animate when the dashboard is actually shown
  lastDialPct = pct;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  ring.style.strokeDashoffset = String(C * (1 - pct / 100));
  if (reduced || from === pct) { num.textContent = pct + "%"; return; }
  const start = performance.now(), dur = 250;
  const tick = now => {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    num.textContent = Math.round(from + (pct - from) * eased) + "%";
    if (t < 1) requestAnimationFrame(tick);
  };
  num.textContent = from + "%";
  requestAnimationFrame(tick);
}
function renderDashboard() {
  const map = currentMap(); if (!map) return;
  const stats = dashboardStats([map]);
  const branches = branchStats(map);
  $("#dash-scope").textContent = "「" + map.title + "」のタスクの進み具合です。";
  const C = 2 * Math.PI * 72;
  const personRows = stats.byPerson.map(p => {
    const pct = p.total ? Math.round(p.done / p.total * 100) : 0;
    return `<div class="bar-row"><div class="who"><span class="avatar" style="background:${avatarColor(p.name)}">${esc(p.name.slice(0, 1))}</span><span>${esc(p.name)}</span></div>
      <div class="progress-track"><i style="width:${pct}%"></i></div><div class="num">${p.done}/${p.total}</div></div>`;
  }).join("") || `<p class="empty-msg">担当の付いたタスクはまだありません。詳細モードでノードをタスクにすると、ここに集まります。</p>`;
  const statusRows = ["doing", "todo", "hold", "done"].map(s => {
    const n = stats.byStatus[s] || 0, pct = stats.total ? Math.round(n / stats.total * 100) : 0;
    return `<div class="bar-row"><div class="who"><span>${STATUS_LABEL[s]}</span></div>
      <div class="progress-track"><i style="width:${pct}%"></i></div><div class="num">${n}</div></div>`;
  }).join("");
  const branchRows = branches.map(b =>
    `<div class="bar-row"><div class="who"><span class="avatar" style="background:${b.color}"></span><span>${esc(b.text)}</span></div>
     <div class="progress-track"><i style="width:${b.pct}%"></i></div><div class="num">${b.total ? b.done + "/" + b.total : "—"}</div></div>`).join("");
  const dueRows = stats.upcoming.map(t => {
    const ds = dueState(t.task);
    return `<button class="due-row" data-jump="${t.nodeId}"><time class="${ds}">${esc(t.task.due.slice(5).replace("-", "/"))}</time>
      <span class="t">${esc(t.text)}</span><span class="who">${esc(t.task.assignee || "")}</span></button>`;
  }).join("") || `<p class="empty-msg">期日のあるタスクはありません。少し深呼吸できます。</p>`;
  $("#dash-body").innerHTML = `
    <div class="dash-top">
      <div class="dial" role="img" aria-label="完了率 ${stats.pct}%">
        <svg viewBox="0 0 168 168"><circle class="ring-bg" cx="84" cy="84" r="72"/>
        <circle class="ring-fg" cx="84" cy="84" r="72" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - lastDialPct / 100)}"/></svg>
        <div class="dial-center"><b>${lastDialPct}%</b><span>${stats.done} / ${stats.total}</span></div>
      </div>
      <div class="dash-alerts">
        <button class="alert-row overdue" data-filter="overdue"><b>${stats.overdue.length}</b><span><span class="lbl">期限切れ</span><br><span class="sub">押すとマップで絞り込みます</span></span></button>
        <button class="alert-row" data-filter="soon"><b>${stats.soon.length}</b><span><span class="lbl">今週が期日</span><br><span class="sub">押すとマップで絞り込みます</span></span></button>
        <button class="alert-row" data-filter="all"><b>${stats.total}</b><span><span class="lbl">タスク総数</span><br><span class="sub">押すと絞り込みを外します</span></span></button>
      </div>
    </div>
    <div class="dash-cols">
      <div class="dash-panel"><h2>担当者別</h2>${personRows}</div>
      <div class="dash-panel"><h2>状態別</h2>${statusRows}<h2 style="margin-top:var(--s6)">枝別</h2>${branchRows}</div>
      <div class="dash-panel"><h2>直近の期日</h2>${dueRows}</div>
    </div>`;
  animateDial(stats.pct, C);
}

function renderTasks() {
  const map = currentMap(); if (!map) return;
  let tasks = collectTasks([map]);
  const groups = new Map();
  const keyOf = t => taskSort === "assignee" ? (t.task.assignee || "担当未定")
    : taskSort === "status" ? STATUS_LABEL[t.task.status] : (t.task.due || "期日なし");
  tasks.sort((a, b) => taskSort === "due"
    ? (a.task.due || "9999").localeCompare(b.task.due || "9999")
    : keyOf(a).localeCompare(keyOf(b), "ja") || (a.task.due || "9999").localeCompare(b.task.due || "9999"));
  tasks.forEach(t => { const k = keyOf(t); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
  $("#task-list").innerHTML = tasks.length ? Array.from(groups.entries()).map(([k, list]) => `
    <div class="task-group"><h2>${esc(taskSort === "due" && k !== "期日なし" ? k.replace(/-/g, "/") : k)}</h2>
    ${list.map(t => {
      const ds = dueState(t.task);
      return `<div class="task-row ${t.task.status === "done" ? "done" : ""}">
        <button class="task-check" data-check="${t.nodeId}" aria-label="「${esc(t.text)}」の完了を切り替える">${icon("check")}</button>
        <button class="body" data-jump="${t.nodeId}" style="text-align:left">
          <span class="title">${esc(t.text)}</span>
          <span class="sub"><span>${esc(t.path || map.title)}</span>
          ${t.task.assignee ? `<span>${esc(t.task.assignee)}</span>` : ""}
          ${t.task.due ? `<span class="${ds}" title="${ds === "overdue" ? "期限切れ" : "期日"}">${esc(t.task.due.replace(/-/g, "/"))}</span>` : ""}
          <span>${STATUS_LABEL[t.task.status]}</span></span>
        </button></div>`;
    }).join("")}</div>`).join("")
    : `<p class="empty-msg">タスクはまだありません。詳細モードでノードを選んで「タスク」を押すと、ここに並びます。</p>`;
}

/* ---------- sheets ---------- */
let sheetReturnFocus = null;
function openSheet(id) {
  const sheet = document.getElementById(id);
  if (!sheet) return;
  if ($("#sheet-backdrop").hidden) sheetReturnFocus = document.activeElement;
  $("#sheet-backdrop").hidden = false;
  $$(".sheet").forEach(s => { s.hidden = s.id !== id; s.style.setProperty("--drag-y", "0px"); });
  const first = sheet.querySelector("input, select, textarea, button:not(.sheet-close)") || sheet.querySelector(".sheet-close");
  if (first) setTimeout(() => first.focus(), 30);
}
function closeSheets() {
  if ($("#sheet-backdrop").hidden) return;
  $("#sheet-backdrop").hidden = true;
  $$(".sheet").forEach(s => { s.hidden = true; });
  if (sheetReturnFocus && sheetReturnFocus.focus && document.contains(sheetReturnFocus))
    sheetReturnFocus.focus();
  sheetReturnFocus = null;
}
function trapSheetTab(e) {
  const sheet = $$(".sheet").find(s => !s.hidden);
  if (!sheet) return;
  const focusables = Array.from(sheet.querySelectorAll(
    "button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])"))
    .filter(el => el.getClientRects().length > 0);
  const idx = nextTrapIndex(focusables.length, focusables.indexOf(document.activeElement), e.shiftKey);
  if (idx === -1) { e.preventDefault(); sheet.focus && sheet.focus(); return; }
  if (idx !== null) { e.preventDefault(); focusables[idx].focus(); }
}

/* ---------- node operations ---------- */
function addNode(kind) {
  const map = currentMap();
  snapshot();
  const node = addNodeToMap(map, kind, selectedId);
  selectedId = node.id;
  renderAll(); markDirty();
  ensureNodeVisible(node.id);
  startEdit(node.id, true);
}
/* Shift the camera the minimum amount so a freshly added node (and its
   editor) is inside the visible canvas, clear of the floating bars. */
function ensureNodeVisible(id) {
  const wrap = $("#canvas-wrap"); const p = layoutCache && layoutCache.pos[id];
  if (!p || !wrap.clientWidth) return;
  const margin = 24, topBand = 80;
  let bottomBand = 24;
  const actions = $("#node-actions");
  if (actions && !actions.hidden) bottomBand = Math.max(bottomBand, wrap.clientHeight - (actions.offsetTop || wrap.clientHeight) + 12);
  const rail = $("#rail");
  if (rail && getComputedStyle(rail).position === "fixed") {
    const r = rail.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
    if (r.top < wr.bottom) bottomBand = Math.max(bottomBand, wr.bottom - r.top + 12);
  }
  const right = (p.x + p.w + 56) * cam.k + cam.x;
  const top = p.y * cam.k + cam.y, bottom = (p.y + p.h) * cam.k + cam.y;
  if (right > wrap.clientWidth - margin) cam.x -= right - (wrap.clientWidth - margin);
  if (p.x * cam.k + cam.x < margin) cam.x += margin - (p.x * cam.k + cam.x);
  if (bottom > wrap.clientHeight - bottomBand) cam.y -= bottom - (wrap.clientHeight - bottomBand);
  if (p.y * cam.k + cam.y < topBand) cam.y += topBand - (p.y * cam.k + cam.y);
  renderEditor();
}
function deleteNode(id) {
  const map = currentMap(); const node = map.nodes[id];
  if (!node || id === map.rootId) { toast("中心テーマは削除できません。"); return; }
  const count = descendants(map, id).length;
  if (!confirm(count ? `「${node.text}」と、その下の${count}件を削除しますか？` : `「${node.text}」を削除しますか？`)) return;
  snapshot();
  const parent = map.nodes[node.parentId];
  const idx = parent.children.indexOf(id);
  removeNodes(map, [id]);
  selectedId = parent.children[Math.min(idx, parent.children.length - 1)] || parent.id;
  renderAll(); markDirty();
}
function startEdit(id, selectAll) {
  const map = currentMap(); const node = map.nodes[id]; const p = layoutCache.pos[id];
  if (!node || !p) return;
  document.querySelectorAll(".node-editor").forEach(e => e.remove());
  document.querySelectorAll(".add-handle").forEach(e => e.remove()); handleShownFor = null;
  const ta = document.createElement("textarea");
  ta.className = "node-editor"; ta.value = node.text; ta.rows = 2;
  ta.style.left = p.x + "px"; ta.style.top = p.y + "px"; ta.style.width = Math.max(p.w, 180) + "px";
  $("#nodes").appendChild(ta);
  ta.focus(); if (selectAll) ta.select(); else ta.setSelectionRange(ta.value.length, ta.value.length);
  let done = false;
  const commit = save => {
    if (done) return; done = true;
    const text = ta.value.trim();
    ta.remove();
    if (save && text && text !== node.text) {
      snapshot(); node.text = text;
      if (id === map.rootId) map.title = text;
      renderAll(); markDirty();
    } else renderEditor();
    $("#canvas-wrap").focus && $("#canvas-wrap").focus();
  };
  ta.addEventListener("keydown", e => {
    e.stopPropagation();
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commit(true); }
    if (e.key === "Escape") commit(false);
    if (e.key === "Tab") { e.preventDefault(); commit(true); addNode("child"); }
  });
  ta.addEventListener("blur", () => commit(true));
  ta.addEventListener("pointerdown", e => e.stopPropagation());
}
function announceSelection() {
  const live = $("#canvas-live"); const map = currentMap();
  if (!live || !map) return;
  const node = map.nodes[selectedId];
  live.textContent = node ? nodeAriaLabel(map, node, true) : "選択を解除しました";
}
function selectNode(id, center) {
  if (center) pendingReturnFit = false;
  selectedId = id; renderEditor();
  if (center) centerNode(id);
  announceSelection();
}
function deselectNode() {
  if (!selectedId) return;
  selectedId = null; renderEditor(); announceSelection();
}
function moveSelection(dir) {
  const map = currentMap(); const node = map.nodes[selectedId]; if (!node) return;
  let target = null;
  if (dir === "left") target = node.parentId;
  else if (dir === "right") { if (node.collapsed) { node.collapsed = false; renderAll(); markDirty(); announceSelection(); return; } target = node.children[0]; }
  else {
    const parent = map.nodes[node.parentId];
    if (parent) {
      const i = parent.children.indexOf(node.id);
      target = parent.children[i + (dir === "down" ? 1 : -1)];
    }
  }
  if (target) selectNode(target, true);
  else { const live = $("#canvas-live"); if (live) live.textContent = "これ以上その方向へは移動できません"; }
}

/* task panel */
function openTaskPanel() {
  const map = currentMap(); const node = map.nodes[selectedId]; if (!node) return;
  $("#task-panel-title").textContent = node.text || "タスク";
  const t = node.task;
  $("#task-enabled").setAttribute("aria-checked", String(!!t.enabled));
  const fields = $("#task-fields");
  fields.classList.toggle("disabled", !t.enabled);
  fields.querySelectorAll("button, input").forEach(el => { el.disabled = !t.enabled; });
  $$("#task-status button").forEach(b => b.classList.toggle("active", b.dataset.v === t.status));
  $$("#task-priority button").forEach(b => b.classList.toggle("active", b.dataset.v === t.priority));
  $("#task-assignee").value = t.assignee || "";
  $("#task-due").value = t.due || "";
  $("#task-progress").value = t.progress || 0;
  $("#task-progress").style.setProperty("--fill", (t.progress || 0) + "%");
  $("#task-progress-out").textContent = (t.progress || 0) + "%";
  $("#node-note").value = node.note || "";
  $("#node-link").value = node.link || "";
  $("#node-tags").value = (node.tags || []).join(" ");
  const people = new Set();
  state.maps.forEach(m => walk(m, n => { if (n.task && n.task.assignee) people.add(n.task.assignee); }));
  $("#people-list").innerHTML = Array.from(people).map(p => `<option value="${esc(p)}">`).join("");
  openSheet("panel-task");
}
function updateTask(mutator) {
  const map = currentMap(); const node = map.nodes[selectedId]; if (!node) return;
  snapshot(); mutator(node); renderAll(); markDirty();
}

/* ---------- export / import ---------- */
function download(name, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: type || "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); toast(msg); } catch (e2) { toast("コピーできませんでした。ファイル出力を使ってください。"); }
    ta.remove();
  }
}
function exportPNG(map) {
  const dark = document.documentElement.dataset.theme === "dark";
  const svg = buildExportSVG(map, map.mode === "detail", dark);
  const img = new Image();
  img.onload = () => {
    const scale = 2, canvas = document.createElement("canvas");
    canvas.width = img.width * scale; canvas.height = img.height * scale;
    const ctx = canvas.getContext("2d"); ctx.scale(scale, scale); ctx.drawImage(img, 0, 0);
    canvas.toBlob(blob => { if (blob) { download(map.title + ".png", blob); toast("PNGを保存しました。"); } }, "image/png");
  };
  img.onerror = () => toast("PNGを作れませんでした。SVGをお試しください。");
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
function importJSONText(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { toast("JSONとして読めませんでした。貼り付け内容を確認してください。"); return; }
  try {
    const map = validateAndBuildMap(data);
    snapshot();
    const cur = currentMap();
    map.id = cur.id; map.createdAt = cur.createdAt;
    state.maps[state.maps.findIndex(m => m.id === cur.id)] = map;
    selectedId = map.rootId; filterIds = null;
    closeSheets(); setView("editor"); renderAll(); markDirty();
    requestAnimationFrame(fitView);
    toast("取り込みました。元に戻すで前の状態へ戻れます。");
  } catch (e) { toast(e.message); }
}

/* ---------- events ---------- */
function bindEvents() {
  $$("#rail button").forEach(b => b.addEventListener("click", () => setView(b.dataset.view)));
  $("#brand").addEventListener("click", () => setView("home"));
  $("#map-title").addEventListener("change", e => {
    const map = currentMap(); const v = e.target.value.trim(); if (!map || !v) { renderAll(); return; }
    snapshot(); map.title = v; map.nodes[map.rootId].text = v; renderAll(); markDirty();
  });
  const setMode = mode => { const map = currentMap(); if (!map) return; map.mode = mode; renderAll(); markDirty(); };
  $("#mode-simple").addEventListener("click", () => setMode("simple"));
  $("#mode-detail").addEventListener("click", () => setMode("detail"));
  $("#btn-theme").addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme === "dark";
    state.theme = dark ? "light" : "dark"; applyTheme(); markDirty();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);

  $("#home-search").addEventListener("input", renderHome);
  $("#btn-new").addEventListener("click", () => openSheet("sheet-template"));
  $("#template-list").innerHTML = TEMPLATES.map(t => `
    <button class="template-btn" data-template="${t.key}">
      <span class="branches">${(t.branches.length ? t.branches : [[""]]).slice(0, 4).map((b, i) =>
        `<i style="background:${BRANCH_COLORS[i % BRANCH_COLORS.length]};width:${26 + i * 5}px"></i>`).join("")}</span>
      <span><b>${t.name}</b><span class="tpl-desc">${t.desc}</span></span>
    </button>`).join("");
  $("#template-list").addEventListener("click", e => {
    const btn = e.target.closest("[data-template]"); if (!btn) return;
    const tpl = TEMPLATES.find(t => t.key === btn.dataset.template);
    const map = makeMap(tpl.root, tpl);
    state.maps.unshift(map); state.currentId = map.id; selectedId = map.rootId;
    undoStack = []; redoStack = []; filterIds = null;
    closeSheets(); setView("editor"); renderAll(); markDirty();
    requestAnimationFrame(fitView);
  });
  $("#map-grid").addEventListener("click", e => {
    const menu = e.target.closest("[data-menu]");
    if (menu) {
      e.stopPropagation();
      const map = state.maps.find(m => m.id === menu.dataset.menu);
      const act = prompt(`「${map.title}」\n1: 複製\n2: 名前を変更\n3: 削除\n番号を入力してください`, "1");
      if (act === "1") {
        const copy = JSON.parse(JSON.stringify(map));
        copy.id = uid(); copy.title = map.title + " のコピー";
        copy.createdAt = copy.updatedAt = new Date().toISOString();
        state.maps.unshift(copy); renderAll(); markDirty(); toast("複製しました。");
      } else if (act === "2") {
        const name = prompt("新しい名前", map.title);
        if (name && name.trim()) { map.title = name.trim(); map.nodes[map.rootId].text = map.title; renderAll(); markDirty(); }
      } else if (act === "3") {
        if (state.maps.length === 1) { toast("最後の1件は削除できません。"); return; }
        if (confirm(`「${map.title}」を削除しますか？`)) {
          state.maps = state.maps.filter(m => m.id !== map.id);
          if (state.currentId === map.id) { state.currentId = state.maps[0].id; selectedId = state.maps[0].rootId; }
          renderAll(); markDirty();
        }
      }
      return;
    }
    const card = e.target.closest("[data-open]");
    if (card) {
      state.currentId = card.dataset.open;
      selectedId = currentMap().rootId; undoStack = []; redoStack = []; filterIds = null;
      setView("editor"); renderAll(); requestAnimationFrame(fitView);
    }
  });

  /* canvas pointer: pan / pinch / node drag */
  const wrap = $("#canvas-wrap");
  const setMoving = on => document.body.classList.toggle("canvas-moving", on);
  const pointers = new Map();
  let panStart = null, pinchStart = null, dragNode = null, lastTap = { id: null, time: 0 };
  let blankTap = null, lastBlankTap = null; // blank single tap deselects, double tap adds a branch
  wrap.addEventListener("pointerdown", e => {
    if (e.target.closest("#canvas-tools") || e.target.closest("#node-actions") || e.target.closest(".node-editor") || e.target.closest(".add-handle")) return;
    if (document.activeElement !== wrap) wrap.focus({ preventScroll: true });
    wrap.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const nodeEl = e.target.closest("[data-node]");
    if (pointers.size === 2) {
      const [a, b] = Array.from(pointers.values());
      pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), k: cam.k,
        mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, camX: cam.x, camY: cam.y };
      dragNode = null; panStart = null; blankTap = null; lastBlankTap = null; setMoving(true); return;
    }
    if (nodeEl && !e.target.closest("[data-fold]")) {
      const id = nodeEl.dataset.node;
      const now = Date.now();
      if (lastTap.id === id && now - lastTap.time < 380) { selectNode(id); startEdit(id); lastTap = { id: null, time: 0 }; return; }
      lastTap = { id, time: now };
      selectNode(id);
      dragNode = { id, startX: e.clientX, startY: e.clientY, moved: false, el: nodeEl };
    } else if (!e.target.closest("[data-fold]")) {
      panStart = { x: e.clientX, y: e.clientY, camX: cam.x, camY: cam.y };
      blankTap = { x: e.clientX, y: e.clientY, time: Date.now(), moved: false };
    }
  });
  wrap.addEventListener("pointermove", e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinchStart && pointers.size === 2) {
      const [a, b] = Array.from(pointers.values());
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const rect = wrap.getBoundingClientRect();
      const mx = pinchStart.mx - rect.left, my = pinchStart.my - rect.top;
      cam.k = Math.min(2.2, Math.max(0.15, pinchStart.k * dist / pinchStart.dist));
      cam.x = mx - (mx - pinchStart.camX) * cam.k / pinchStart.k;
      cam.y = my - (my - pinchStart.camY) * cam.k / pinchStart.k;
      renderEditor(); return;
    }
    if (dragNode) {
      const dx = e.clientX - dragNode.startX, dy = e.clientY - dragNode.startY;
      if (!dragNode.moved && Math.hypot(dx, dy) > 14) dragNode.moved = true;
      if (dragNode.moved) {
        dragNode.el.style.transition = "none";
        dragNode.el.style.transform = `translate(${dx / cam.k}px,${dy / cam.k}px)`;
        dragNode.el.style.zIndex = 6;
        const under = document.elementFromPoint(e.clientX, e.clientY);
        const target = under && under.closest ? under.closest("[data-node]") : null;
        $$(".node.drop-target").forEach(n => n.classList.remove("drop-target"));
        if (target && target.dataset.node !== dragNode.id) target.classList.add("drop-target");
        dragNode.targetId = target ? target.dataset.node : null;
      }
      return;
    }
    if (panStart) {
      if (blankTap && Math.hypot(e.clientX - blankTap.x, e.clientY - blankTap.y) > 10) blankTap.moved = true;
      if (Math.hypot(e.clientX - panStart.x, e.clientY - panStart.y) > 10) setMoving(true);
      cam.x = panStart.camX + (e.clientX - panStart.x);
      cam.y = panStart.camY + (e.clientY - panStart.y);
      renderEditor();
    }
  });
  const endPointer = e => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchStart = null;
    if (pointers.size === 0) setMoving(false);
    if (blankTap && e.type === "pointerup") {
      const tap = { x: e.clientX, y: e.clientY, time: Date.now() };
      if (!blankTap.moved && tap.time - blankTap.time < 700 && pointers.size === 0) {
        if (isDoubleTap(lastBlankTap, tap)) { lastBlankTap = null; blankTap = null; dragNode = null; panStart = null; addNode("branch"); return; }
        lastBlankTap = tap;
        deselectNode();
      } else lastBlankTap = null;
      blankTap = null;
    }
    if (dragNode && dragNode.moved) {
      const map = currentMap();
      const node = map.nodes[dragNode.id], target = map.nodes[dragNode.targetId];
      if (node && target && target.id !== node.id && node.id !== map.rootId &&
          !descendants(map, node.id).includes(target.id) && node.parentId !== target.id) {
        snapshot();
        const oldParent = map.nodes[node.parentId];
        oldParent.children = oldParent.children.filter(c => c !== node.id);
        node.parentId = target.id; target.children.push(node.id); target.collapsed = false;
        toast(`「${node.text}」を「${target.text}」の下へ移しました。`);
        renderAll(); markDirty();
      } else renderEditor();
    }
    dragNode = null; panStart = null;
  };
  wrap.addEventListener("pointerup", endPointer);
  wrap.addEventListener("pointercancel", endPointer);
  wrap.addEventListener("wheel", e => {
    e.preventDefault();
    const rect = wrap.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const k2 = Math.min(2.2, Math.max(0.15, cam.k * (e.deltaY < 0 ? 1.1 : 0.9)));
    cam.x = mx - (mx - cam.x) * k2 / cam.k;
    cam.y = my - (my - cam.y) * k2 / cam.k;
    cam.k = k2; renderEditor();
  }, { passive: false });
  wrap.addEventListener("click", e => {
    const handle = e.target.closest("[data-add]");
    if (handle) { addNode(handle.dataset.add); return; }
    const fold = e.target.closest("[data-fold]");
    if (fold) {
      const map = currentMap(); const node = map.nodes[fold.dataset.fold];
      snapshot(); node.collapsed = !node.collapsed; renderAll(); markDirty();
    }
  });
  wrap.addEventListener("contextmenu", e => {
    const nodeEl = e.target.closest("[data-node]");
    if (nodeEl) { e.preventDefault(); selectNode(nodeEl.dataset.node); openTaskPanel(); }
  });

  $("#node-actions").addEventListener("click", e => {
    const btn = e.target.closest("[data-act]"); if (!btn) return;
    const map = currentMap(); const node = map.nodes[selectedId]; if (!node) return;
    if (btn.dataset.act === "child") addNode("child");
    else if (btn.dataset.act === "sibling") addNode("sibling");
    else if (btn.dataset.act === "edit") startEdit(selectedId);
    else if (btn.dataset.act === "task") { if (map.mode !== "detail") { map.mode = "detail"; renderAll(); } openTaskPanel(); }
    else if (btn.dataset.act === "more") {
      $("#more-fold-label").textContent = node.collapsed ? "展開する" : "折りたたむ";
      $("#more-delete").disabled = selectedId === map.rootId;
      openSheet("sheet-node-more");
    }
  });
  $("#sheet-node-more").addEventListener("click", e => {
    const btn = e.target.closest("[data-more-act]"); if (!btn || btn.disabled) return;
    const map = currentMap(); const node = map.nodes[selectedId]; if (!node) { closeSheets(); return; }
    const act = btn.dataset.moreAct;
    closeSheets();
    if (act === "sibling") addNode("sibling");
    else if (act === "fold") { snapshot(); node.collapsed = !node.collapsed; renderAll(); markDirty(); }
    else if (act === "delete") deleteNode(selectedId);
  });
  /* grab-handle drag closes bottom sheets (narrow screens) */
  $$(".sheet-grab").forEach(handle => {
    let drag = null;
    handle.addEventListener("pointerdown", e => {
      if (!matchMedia("(max-width:760px)").matches) return;
      drag = { y: e.clientY, sheet: handle.closest(".sheet") };
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener("pointermove", e => {
      if (!drag) return;
      const dy = Math.max(0, e.clientY - drag.y);
      drag.sheet.style.setProperty("--drag-y", dy + "px");
    });
    const endDrag = e => {
      if (!drag) return;
      const dy = e.clientY - drag.y;
      drag.sheet.style.setProperty("--drag-y", "0px");
      drag = null;
      if (dy > 80) closeSheets();
    };
    handle.addEventListener("pointerup", endDrag);
    handle.addEventListener("pointercancel", endDrag);
  });
  $("#btn-undo").addEventListener("click", undo);
  $("#btn-redo").addEventListener("click", redo);
  $("#btn-fit").addEventListener("click", fitView);
  $("#btn-organize").addEventListener("click", () => { $("#organize-result").textContent = ""; openSheet("sheet-organize"); });
  $("#btn-export").addEventListener("click", () => openSheet("sheet-export"));
  $("#btn-search").addEventListener("click", () => { openSheet("sheet-search"); $("#node-search").value = ""; $("#search-results").innerHTML = ""; setTimeout(() => $("#node-search").focus(), 60); });
  $("#sheet-backdrop").addEventListener("click", closeSheets);
  $$(".sheet-close").forEach(b => b.addEventListener("click", closeSheets));

  document.addEventListener("keydown", e => {
    const sheetOpen = !$("#sheet-backdrop").hidden;
    if (e.key === "Escape" && sheetOpen) { e.preventDefault(); closeSheets(); return; }
    if (e.key === "Tab" && sheetOpen) { trapSheetTab(e); return; }
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select" || e.target.isContentEditable) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); markDirty(); toast("保存しました。"); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); $("#btn-search").click(); return; }
    if (view !== "editor") return;
    /* Editor shortcuts apply on the canvas itself (or bare body after a mouse
       click). Focus on a real button keeps native Enter/Space/Tab behaviour. */
    const onCanvas = e.target === wrap;
    const bareBody = e.target === document.body;
    if (!onCanvas && !bareBody) return;
    const map = currentMap();
    const hasSelection = !!(map && map.nodes[selectedId]);
    if (e.key.startsWith("Arrow") && !hasSelection) {
      e.preventDefault(); selectNode(map.rootId, true); return;
    }
    const action = canvasKeyAction(e.key, {
      shift: e.shiftKey, hasSelection,
      keyboardFocus: onCanvas && wrap.matches(":focus-visible") });
    if (!action) return; // natural key: Tab leaves the canvas, etc.
    e.preventDefault();
    if (action === "child") addNode("child");
    else if (action === "sibling") addNode("sibling");
    else if (action === "edit") startEdit(selectedId);
    else if (action === "delete") deleteNode(selectedId);
    else if (action === "deselect") deselectNode();
    else if (action.startsWith("move-")) moveSelection(action.slice(5));
  });

  /* task panel */
  $("#task-enabled").addEventListener("click", () => {
    const on = $("#task-enabled").getAttribute("aria-checked") !== "true";
    updateTask(node => { node.task.enabled = on; });
    openTaskPanel();
  });
  $("#task-status").addEventListener("click", e => {
    const b = e.target.closest("[data-v]"); if (!b) return;
    updateTask(node => { node.task.enabled = true; node.task.status = b.dataset.v;
      if (b.dataset.v === "done") node.task.progress = 100; });
    openTaskPanel();
  });
  $("#task-priority").addEventListener("click", e => {
    const b = e.target.closest("[data-v]"); if (!b) return;
    updateTask(node => { node.task.enabled = true; node.task.priority = b.dataset.v; });
    openTaskPanel();
  });
  $("#task-assignee").addEventListener("change", e => updateTask(node => { node.task.enabled = true; node.task.assignee = e.target.value.trim(); }));
  $("#task-due").addEventListener("change", e => updateTask(node => { node.task.enabled = true; node.task.due = e.target.value; }));
  $("#task-progress").addEventListener("input", e => {
    e.target.style.setProperty("--fill", e.target.value + "%");
    $("#task-progress-out").textContent = e.target.value + "%";
  });
  $("#task-progress").addEventListener("change", e => updateTask(node => {
    node.task.enabled = true; node.task.progress = Number(e.target.value);
    if (node.task.progress === 100) node.task.status = "done";
    else if (node.task.status === "done") node.task.status = "doing";
  }));
  $("#node-note").addEventListener("change", e => updateTask(node => { node.note = e.target.value; }));
  $("#node-link").addEventListener("change", e => updateTask(node => { node.link = e.target.value.trim(); }));
  $("#node-tags").addEventListener("change", e => updateTask(node => { node.tags = e.target.value.split(/\s+/).filter(Boolean); }));

  /* dashboard / tasks */
  $("#dash-body").addEventListener("click", e => {
    const jump = e.target.closest("[data-jump]");
    if (jump) { setView("editor"); selectNode(jump.dataset.jump, true); return; }
    const f = e.target.closest("[data-filter]"); if (!f) return;
    const map = currentMap();
    if (f.dataset.filter === "all") filterIds = null;
    else {
      filterIds = new Set(collectTasks([map]).filter(t => dueState(t.task) === f.dataset.filter).map(t => t.nodeId));
      if (!filterIds.size) { toast("該当するタスクはありません。"); filterIds = null; return; }
    }
    setView("editor"); renderEditor();
  });
  $$("[data-task-sort]").forEach(b => b.addEventListener("click", () => {
    taskSort = b.dataset.taskSort;
    $$("[data-task-sort]").forEach(x => x.classList.toggle("active", x === b));
    renderTasks();
  }));
  $("#task-list").addEventListener("click", e => {
    const check = e.target.closest("[data-check]");
    const map = currentMap();
    if (check) {
      const node = map.nodes[check.dataset.check];
      snapshot();
      node.task.status = node.task.status === "done" ? "todo" : "done";
      node.task.progress = node.task.status === "done" ? 100 : 0;
      renderAll(); markDirty();
      const all = collectTasks([map]);
      if (node.task.status === "done" && all.length && all.every(t => t.task.status === "done"))
        toast("全部片づきました。いい流れです。");
      return;
    }
    const jump = e.target.closest("[data-jump]");
    if (jump) { setView("editor"); selectNode(jump.dataset.jump, true); }
  });

  /* outline */
  $("#btn-outline-apply").addEventListener("click", () => {
    const parsed = parseMarkdown($("#outline-text").value);
    if (!Object.keys(parsed.nodes).length) { toast("読み取れる行がありませんでした。"); return; }
    if (!confirm("今のマップを箇条書きの内容で置き換えますか？（タスク情報は引き継がれません。元に戻すで復帰できます）")) return;
    snapshot();
    const map = currentMap();
    map.title = parsed.title; map.rootId = parsed.rootId; map.nodes = parsed.nodes;
    selectedId = map.rootId; filterIds = null;
    setView("editor"); renderAll(); markDirty(); requestAnimationFrame(fitView);
  });
  $("#btn-outline-copy").addEventListener("click", () => copyText($("#outline-text").value, "箇条書きをコピーしました。"));

  /* export */
  $("#btn-ai-md").addEventListener("click", () =>
    copyText(aiMarkdown(currentMap(), $("#ai-template").value), "AI用Markdownをコピーしました。AIの会話へ貼り付けてください。"));
  $("#btn-ai-json").addEventListener("click", () =>
    copyText(JSON.stringify(mapToJSON(currentMap()), null, 2), "AI用JSONをコピーしました。"));
  $$("[data-export]").forEach(b => b.addEventListener("click", () => {
    const map = currentMap(); const kind = b.dataset.export;
    if (kind === "md") download(map.title + ".md", mapToMarkdown(map, { withTasks: true }), "text/markdown;charset=utf-8");
    else if (kind === "json") download(map.title + ".json", JSON.stringify(mapToJSON(map), null, 2), "application/json");
    else if (kind === "svg") download(map.title + ".svg", buildExportSVG(map, map.mode === "detail", document.documentElement.dataset.theme === "dark"), "image/svg+xml");
    else if (kind === "png") exportPNG(map);
    else if (kind === "csv") download(map.title + "-タスク.csv", tasksToCSV([map]), "text/csv;charset=utf-8");
    else if (kind === "taskmd") download(map.title + "-タスク.md", tasksToMarkdownTable([map]), "text/markdown;charset=utf-8");
    if (kind !== "png") toast("保存しました。");
  }));
  $("#btn-import-paste").addEventListener("click", () => importJSONText($("#import-text").value));
  $("#import-file").addEventListener("change", async e => {
    const file = e.target.files[0]; if (!file) return;
    importJSONText(await file.text()); e.target.value = "";
  });

  /* organize */
  $$("[data-organize]").forEach(b => b.addEventListener("click", () => {
    const map = currentMap(); const kind = b.dataset.organize;
    const result = $("#organize-result");
    if (kind === "fit") { closeSheets(); fitView(); return; }
    if (kind === "cleanup") {
      const { empty, dup } = findCleanup(map);
      const ids = empty.concat(dup);
      if (!ids.length) { result.textContent = "空のノードも重複も見つかりませんでした。"; return; }
      if (confirm(`空のノード ${empty.length}件、重複 ${dup.length}件を削除しますか？`)) {
        snapshot(); removeNodes(map, ids); renderAll(); markDirty();
        result.textContent = ids.length + "件を削除しました。元に戻すで復帰できます。";
      }
      return;
    }
    snapshot();
    if (kind === "sort-due") sortSiblings(map, "due");
    else if (kind === "sort-priority") sortSiblings(map, "priority");
    else if (kind === "color") recolorBranches(map);
    else if (kind === "fold2") foldToDepth(map, 2);
    else if (kind === "expand") walk(map, n => { n.collapsed = false; });
    renderAll(); markDirty();
    result.textContent = "適用しました。元に戻す（Ctrl+Z）で戻せます。";
  }));

  /* search */
  $("#node-search").addEventListener("input", e => {
    const q = e.target.value.trim(); const map = currentMap();
    if (!q) { $("#search-results").innerHTML = ""; return; }
    const hits = [];
    walk(map, (node, depth, path) => { if (node.text.includes(q)) hits.push({ node, path }); });
    $("#search-results").innerHTML = hits.slice(0, 30).map(h =>
      `<button data-hit="${h.node.id}">${esc(h.node.text)}<div class="path">${esc(h.path.join(" / "))}</div></button>`).join("")
      || `<p class="empty-msg">見つかりませんでした。別の言葉で探してみてください。</p>`;
  });
  $("#search-results").addEventListener("click", e => {
    const b = e.target.closest("[data-hit]"); if (!b) return;
    const map = currentMap();
    let n = map.nodes[b.dataset.hit];
    while (n && n.parentId) { n = map.nodes[n.parentId]; if (n) n.collapsed = false; }
    closeSheets(); setView("editor"); renderAll(); selectNode(b.dataset.hit, true);
  });

  window.addEventListener("resize", () => { if (view === "editor") renderEditor(); });
}

/* ---------- init ---------- */
(async function init() {
  $("#version").textContent = "v" + VERSION;
  await store.open();
  const saved = await store.load();
  if (saved && Array.isArray(saved.maps) && saved.maps.length) state = saved;
  else {
    const map = makeMap("仕事のテーマ", TEMPLATES[2]);
    map.mode = "detail";
    // first-run sample tasks so the dashboard shows its shape
    const root = map.nodes[map.rootId];
    const work = root.children.map(id => map.nodes[id]).find(n => n.text === "作業");
    if (work) work.children.forEach((cid, i) => {
      const n = map.nodes[cid];
      n.task = Object.assign(emptyTask(), { enabled: true, status: i === 0 ? "done" : i === 1 ? "doing" : "todo",
        assignee: ["佐藤", "鈴木", "自分", ""][i] || "", progress: i === 0 ? 100 : i === 1 ? 50 : 0,
        due: todayStr(new Date(Date.now() + (i - 1) * 86400000 * 3)) });
    });
    state = { maps: [map], currentId: map.id, theme: "auto" };
  }
  if (!state.maps.find(m => m.id === state.currentId)) state.currentId = state.maps[0].id;
  selectedId = currentMap().rootId;
  applyTheme();
  bindEvents();
  renderAll();
  requestAnimationFrame(fitView);
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
}
