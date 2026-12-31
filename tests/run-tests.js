"use strict";
const assert = require("assert");
const M = require("../app.js");
let passed = 0;
function check(name, fn) { fn(); passed++; console.log("ok - " + name); }

check("templates build maps", () => {
  M.TEMPLATES.forEach(t => {
    const map = M.makeMap(t.root, t);
    assert(map.nodes[map.rootId]);
    assert.strictEqual(map.nodes[map.rootId].children.length, t.branches.length);
  });
});

check("markdown round trip", () => {
  const map = M.makeMap("会議", M.TEMPLATES[1]);
  const md = M.mapToMarkdown(map);
  const parsed = M.parseMarkdown(md);
  assert.strictEqual(parsed.title, "会議");
  const texts = Object.values(parsed.nodes).map(n => n.text);
  ["目的", "論点", "決定事項", "今日決めること"].forEach(t => assert(texts.includes(t), t));
});

check("markdown paste with headings", () => {
  const parsed = M.parseMarkdown("# 計画\n## 調査\n- 競合\n- 顧客\n## 実行\n- 試作\n");
  const root = parsed.nodes[parsed.rootId];
  assert.strictEqual(root.children.length, 2);
  assert.strictEqual(parsed.nodes[root.children[0]].children.length, 2);
});

check("task stats and dashboard", () => {
  const map = M.makeMap("P", M.TEMPLATES[2]);
  const root = map.nodes[map.rootId];
  const work = root.children.map(id => map.nodes[id]).find(n => n.text === "作業");
  work.children.forEach((cid, i) => {
    const n = map.nodes[cid];
    n.task = { enabled: true, status: i === 0 ? "done" : "todo", assignee: i % 2 ? "鈴木" : "佐藤",
      due: i === 1 ? "2020-01-01" : "2999-01-01", priority: "mid", progress: i === 0 ? 100 : 0 };
  });
  const stats = M.dashboardStats([map], "2026-12-31");
  assert.strictEqual(stats.total, 4);
  assert.strictEqual(stats.done, 1);
  assert.strictEqual(stats.pct, 25);
  assert.strictEqual(stats.overdue.length, 1);
  assert.strictEqual(stats.byPerson.length, 2);
  assert.strictEqual(M.taskProgress(map, work), 25);
  const branches = M.branchStats(map);
  assert(branches.some(b => b.text === "作業" && b.pct === 25));
});

check("due state", () => {
  const t = { enabled: true, status: "todo", due: "2026-12-30" };
  assert.strictEqual(M.dueState(t, "2026-12-31"), "overdue");
  assert.strictEqual(M.dueState({ ...t, due: "2027-01-05" }, "2026-12-31"), "soon");
  assert.strictEqual(M.dueState({ ...t, due: "2027-02-01" }, "2026-12-31"), "");
  assert.strictEqual(M.dueState({ ...t, status: "done" }, "2026-12-31"), "");
});

check("AI markdown includes tasks and instruction", () => {
  const map = M.makeMap("P", M.TEMPLATES[2]);
  const root = map.nodes[map.rootId];
  const first = map.nodes[root.children[0]];
  first.task = { enabled: true, status: "doing", assignee: "佐藤", due: "2027-01-10", priority: "high", progress: 50 };
  const md = M.aiMarkdown(map, "gaps");
  assert(md.includes("担当:佐藤") && md.includes("期日:2027-01-10") && md.includes("抜け漏れ"));
});

check("JSON export/import round trip", () => {
  const map = M.makeMap("P", M.TEMPLATES[2]);
  const json = M.mapToJSON(map);
  assert.strictEqual(json.schema, "soft-mind/1");
  const rebuilt = M.validateAndBuildMap(JSON.parse(JSON.stringify(json)));
  assert.strictEqual(Object.keys(rebuilt.nodes).length, Object.keys(map.nodes).length);
  assert.strictEqual(rebuilt.title, "P");
});

check("AI nested JSON import", () => {
  const map = M.validateAndBuildMap({ text: "中心", children: [
    { text: "枝A", children: [{ text: "葉", task: { status: "doing", assignee: "鈴木", due: "2027-01-01" } }] },
    { text: "枝B", children: [] }] });
  assert.strictEqual(map.title, "中心");
  assert.strictEqual(M.collectTasks([map]).length, 1);
  assert.throws(() => M.validateAndBuildMap({ foo: 1 }), /nodes/);
  assert.throws(() => M.validateAndBuildMap(null), /JSON/);
});

check("CSV and task table", () => {
  const map = M.makeMap("P", M.TEMPLATES[2]);
  const root = map.nodes[map.rootId];
  map.nodes[root.children[0]].task = { enabled: true, status: "todo", assignee: "佐藤", due: "2027-01-01", priority: "mid", progress: 0 };
  assert(M.tasksToCSV([map]).includes("佐藤"));
  assert(M.tasksToMarkdownTable([map]).includes("| ゴール | 佐藤 |"));
});

check("organize: sort, cleanup, fold, recolor", () => {
  const parsed = M.parseMarkdown("# T\n- B\n- A\n- A\n- \n");
  const map = { id: "x", title: "T", mode: "detail", rootId: parsed.rootId, nodes: parsed.nodes };
  const root = map.nodes[map.rootId];
  root.children.forEach((cid, i) => { map.nodes[cid].task.due = i === 0 ? "2027-02-01" : "2027-01-01"; });
  M.sortSiblings(map, "due");
  assert.strictEqual(map.nodes[root.children[0]].task.due, "2027-01-01");
  const { dup } = M.findCleanup(map);
  assert.strictEqual(dup.length, 1);
  M.removeNodes(map, dup);
  M.recolorBranches(map);
  assert(root.children.every(cid => map.nodes[cid].color));
  M.foldToDepth(map, 0);
  assert.strictEqual(root.collapsed, true);
});

check("layout has no overlap among siblings and respects collapse", () => {
  const map = M.makeMap("P", M.TEMPLATES[2]);
  const { pos, bounds } = M.layoutMap(map, true);
  assert(bounds.maxX > bounds.minX && bounds.maxY > bounds.minY);
  const root = map.nodes[map.rootId];
  const ys = root.children.map(cid => pos[cid].y).sort((a, b) => a - b);
  for (let i = 1; i < ys.length; i++) assert(ys[i] > ys[i - 1]);
  root.collapsed = true;
  const collapsed = M.layoutMap(map, true);
  assert.strictEqual(Object.keys(collapsed.pos).length, 1);
});

check("SVG export", () => {
  const map = M.makeMap("P<>&", M.TEMPLATES[1]);
  const svg = M.buildExportSVG(map, true, false);
  assert(svg.startsWith("<svg") && svg.includes("目的") && !svg.includes("P<>&"));
});

console.log(`\n${passed} tests passed`);
