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

check("detail layout reserves badge height (no node overlap)", () => {
  const map = M.makeMap("P", M.TEMPLATES[2]);
  const root = map.nodes[map.rootId];
  const work = root.children.map(id => map.nodes[id]).find(n => n.text === "作業");
  work.children.forEach((cid, i) => {
    map.nodes[cid].task = { enabled: true, status: "doing", assignee: "担当者" + i,
      due: "2020-01-01", priority: "high", progress: 50 };
    map.nodes[cid].tags = ["承認待ち", "外部確認"];
  });
  const leaf = map.nodes[work.children[0]];
  const simpleH = M.estimateNodeSize(leaf, false, map).h;
  const detailH = M.estimateNodeSize(leaf, true, map).h;
  assert(detailH >= simpleH + 52, `badge rows reserved: ${simpleH} -> ${detailH}`);
  assert(M.badgeLabels(map, leaf, true).length >= 5);
  assert.strictEqual(M.badgeLabels(map, leaf, false).length, 0);
  // every pair of laid-out nodes must be vertically disjoint or horizontally disjoint
  const { pos } = M.layoutMap(map, true);
  const rects = Object.values(pos);
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    assert(!overlap, `nodes overlap: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
  }
});

check("fit keeps whole map inside narrow viewports", () => {
  const map = M.makeMap("P", M.TEMPLATES[2]);
  const { bounds } = M.layoutMap(map, true);
  [360, 390, 540].forEach(width => {
    const height = 700;
    const fit = M.computeFit(bounds, { width, height }, { pad: 16, top: 58, bottom: 150 });
    const left = bounds.minX * fit.k + fit.x, right = bounds.maxX * fit.k + fit.x;
    const top = bounds.minY * fit.k + fit.y, bottom = bounds.maxY * fit.k + fit.y;
    assert(left >= 15 && right <= width - 15, `${width}px horizontal: ${left}..${right}`);
    assert(top >= 73 && bottom <= height - 165, `${width}px vertical: ${top}..${bottom}`);
    assert(fit.k > 0 && fit.k <= 1.15);
  });
  // a very wide map still fits (no minimum-scale clamp cutting it off)
  const wide = { minX: 0, minY: -200, maxX: 4000, maxY: 200 };
  const fit = M.computeFit(wide, { width: 360, height: 640 }, { pad: 16, top: 58, bottom: 150 });
  assert(wide.maxX * fit.k + fit.x <= 360 - 15);
});

check("version is 0.7.0", () => assert.strictEqual(M.VERSION, "0.7.0"));
check("branch lines are strong in export", () => {
  const map = M.makeMap("x", M.TEMPLATES[2]);
  const svg = M.buildExportSVG(map, true, false);
  assert.ok(svg.includes('stroke-width="2.6"'), "edge width");
  assert.ok(svg.includes('opacity="1"'), "edge opacity");
  assert.ok(!svg.includes('opacity="0.75"'), "no faint edges");
  assert.strictEqual(M.EDGE_WIDTH, 2.6);
});
check("legacy branch colours migrate to white/orange palette", () => {
  const map = M.makeMap("x", M.TEMPLATES[2]);
  const root = map.nodes[map.rootId];
  const branch = map.nodes[root.children[0]];
  branch.color = "#3d8b8b"; // v0.1 stored colour
  assert.strictEqual(M.branchColor(map, branch), M.BRANCH_COLORS[0]);
  assert.strictEqual(M.branchColor(map, branch, true), M.BRANCH_COLORS_DARK[0]);
  branch.color = "#4663a8"; // v0.2 stored colour
  assert.strictEqual(M.branchColor(map, branch), M.BRANCH_COLORS[1]);
  branch.color = "#96485c";
  assert.strictEqual(M.branchColor(map, branch), M.BRANCH_COLORS[5]);
  branch.color = "#2f766e"; // v0.3 stored colour
  assert.strictEqual(M.branchColor(map, branch), M.BRANCH_COLORS[3]);
  branch.color = "#a85b3f"; // v0.4 stored colour
  assert.strictEqual(M.branchColor(map, branch), M.BRANCH_COLORS[0]);
  branch.color = "#9e5438"; // v0.5 stored colour
  assert.strictEqual(M.branchColor(map, branch), M.BRANCH_COLORS[0]);
  branch.color = "#47756e"; // v0.5 teal
  assert.strictEqual(M.branchColor(map, branch), M.BRANCH_COLORS[3]);
  branch.color = "#7e5a72"; // v0.5 plum
  assert.strictEqual(M.branchColor(map, branch), M.BRANCH_COLORS[5]);
  // every legacy colour maps somewhere in the new palette
  Object.values(M.LEGACY_BRANCH_COLORS).forEach(i => assert(M.BRANCH_COLORS[i] && M.BRANCH_COLORS_DARK[i]));
});
check("palette contrast on soft UI ceramic / warm dark grounds (v0.7.0 tokens)", () => {
  const lum = hex => {
    const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(c => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // ground #f4f0e9 / surface #fbf8f2: same warm-white ceramic material
  assert(cr("#2b2620", "#f4f0e9") >= 4.5, "text on ground");
  assert(cr("#2b2620", "#fbf8f2") >= 4.5, "text on surface");
  assert(cr("#6f6357", "#f4f0e9") >= 4.5, "muted on ground");
  assert(cr("#6f6357", "#fbf8f2") >= 4.5, "muted on surface");
  // #f47732 alone is too light for text, so text/CTA/focus use the strong orange
  assert(cr("#b84a0d", "#f4f0e9") >= 4.5, "accent-strong text on ground");
  assert(cr("#b84a0d", "#fbeedd") >= 4.5, "accent-strong text on selected ground");
  assert(cr("#ffffff", "#b84a0d") >= 4.5, "white CTA label on accent-strong");
  M.BRANCH_COLORS.forEach(c => assert(cr(c, "#f4f0e9") >= 4.5, "branch line " + c));
  assert(cr("#f3ece3", "#241c16") >= 4.5, "dark text");
  assert(cr("#b8a894", "#241c16") >= 4.5, "dark muted");
  assert(cr("#ff9a5c", "#241c16") >= 4.5, "dark accent text");
  assert(cr("#331d0a", "#f47732") >= 4.5, "dark CTA label on orange");
  M.BRANCH_COLORS_DARK.forEach(c => assert(cr(c, "#241c16") >= 4.5, "dark branch " + c));
  const svg = M.buildExportSVG(M.makeMap("x", M.TEMPLATES[2]), true, false);
  assert(svg.includes("#f4f0e9") && svg.includes("#2b2620"), "export uses ceramic palette");
  const svgDark = M.buildExportSVG(M.makeMap("x", M.TEMPLATES[2]), true, true);
  assert(svgDark.includes("#241c16"), "dark export uses warm dark ground");
});
check("tap-to-add logic: child right, sibling below, branch from root", () => {
  const map = M.makeMap("x", M.TEMPLATES[2]);
  const root = map.nodes[map.rootId];
  const work = root.children.map(id => map.nodes[id]).find(n => n.text === "作業");
  const child = M.addNodeToMap(map, "child", work.id);
  assert.strictEqual(child.parentId, work.id);
  assert.strictEqual(work.children[work.children.length - 1], child.id);
  const sib = M.addNodeToMap(map, "sibling", work.id);
  assert.strictEqual(sib.parentId, root.id);
  assert.strictEqual(root.children[root.children.indexOf(work.id) + 1], sib.id);
  assert(sib.color, "new branch gets a palette colour");
  const branch = M.addNodeToMap(map, "branch", child.id);
  assert.strictEqual(branch.parentId, root.id);
  assert.strictEqual(root.children[root.children.length - 1], branch.id);
  // collapsed parent opens so the new node is visible
  work.collapsed = true;
  M.addNodeToMap(map, "child", work.id);
  assert.strictEqual(work.collapsed, false);
});
check("add handle positions and double-tap detection", () => {
  const p = { x: 100, y: 50, w: 160, h: 48, cx: 180, cy: 74 };
  const spots = M.addHandlePositions(p, false);
  assert(spots.child.x > p.x + p.w && spots.child.y === p.cy, "child handle right");
  assert(spots.sibling.y > p.y + p.h && spots.sibling.x === p.cx, "sibling handle below");
  assert.strictEqual(M.addHandlePositions(p, true).sibling, null, "root has no sibling handle");
  // child handle clears the fold button straddling the right edge
  assert(M.addHandlePositions(p, false, true).child.x >= p.x + p.w + 54, "fold clearance");
  assert.strictEqual(M.addHandlePositions(p, false, false).child.x, p.x + p.w + 40);
  assert(M.isDoubleTap({ x: 10, y: 10, time: 1000 }, { x: 20, y: 14, time: 1300 }));
  assert(!M.isDoubleTap({ x: 10, y: 10, time: 1000 }, { x: 20, y: 14, time: 1600 }), "too slow");
  assert(!M.isDoubleTap({ x: 10, y: 10, time: 1000 }, { x: 200, y: 14, time: 1200 }), "too far");
  assert(!M.isDoubleTap(null, { x: 0, y: 0, time: 0 }));
});

check("node width follows text (root title does not wrap mid-word)", () => {
  const map = M.makeMap("プロジェクト名", M.TEMPLATES[2]);
  const root = map.nodes[map.rootId];
  const size = M.estimateNodeSize(root, false, map);
  assert(size.w >= 7 * 17 + 53, "root wide enough for one line: " + size.w);
  assert.strictEqual(size.h, 34 + 28, "root one line tall");
  const long = { ...root, text: "あ".repeat(40) };
  const longSize = M.estimateNodeSize(long, false, map);
  assert.strictEqual(longSize.w, 270, "long text capped");
  assert(longSize.h > size.h, "long text wraps taller");
  const ascii = { ...root, text: "Project" };
  assert(M.estimateNodeSize(ascii, false, map).w < size.w, "ASCII narrower than full-width");
});
check("wide screens fit larger, phones keep calm cap", () => {
  const bounds = { minX: 0, minY: -250, maxX: 720, maxY: 250 };
  const pc = M.computeFit(bounds, { width: 1920, height: 900 }, { pad: 24, top: 58, bottom: 80 });
  assert(pc.k > 1.15 && pc.k <= 1.6, "PC scale up: " + pc.k);
  assert(bounds.maxX * pc.k + pc.x <= 1920 - 23, "PC still inside");
  const phone = M.computeFit(bounds, { width: 390, height: 700 }, { pad: 16, top: 58, bottom: 150 });
  assert(phone.k <= 1.15, "phone cap");
});
check("node action bar only for a live selection in the editor", () => {
  const map = M.makeMap("x", M.TEMPLATES[2]);
  assert(M.shouldShowNodeActions(map, map.rootId, "editor"));
  assert(!M.shouldShowNodeActions(map, null, "editor"), "deselected hides bar");
  assert(!M.shouldShowNodeActions(map, "gone", "editor"), "stale id hides bar");
  assert(!M.shouldShowNodeActions(map, map.rootId, "tasks"), "other view hides bar");
});

check("node aria label carries task state for announcements", () => {
  const map = M.makeMap("P", M.TEMPLATES[2]);
  const root = map.nodes[map.rootId];
  const work = root.children.map(id => map.nodes[id]).find(n => n.text === "作業");
  const leaf = map.nodes[work.children[0]];
  leaf.task = { enabled: true, status: "doing", assignee: "佐藤", due: "2027-01-10", priority: "high", progress: 50 };
  const label = M.nodeAriaLabel(map, leaf, true);
  ["選択中", "進行中", "担当は佐藤", "期日は2027/01/10", "優先度 高", "進捗50%"]
    .forEach(t => assert(label.includes(t), t + " in: " + label));
  assert(M.nodeAriaLabel(map, root, false).includes("中心テーマ"));
  work.collapsed = true;
  assert(M.nodeAriaLabel(map, work, false).includes("折りたたみ中"));
});
check("dialog focus trap wraps both ways and pulls focus in", () => {
  assert.strictEqual(M.nextTrapIndex(4, 3, false), 0, "Tab at last wraps to first");
  assert.strictEqual(M.nextTrapIndex(4, 0, true), 3, "Shift+Tab at first wraps to last");
  assert.strictEqual(M.nextTrapIndex(4, 1, false), null, "middle moves naturally");
  assert.strictEqual(M.nextTrapIndex(4, 2, true), null, "middle shift moves naturally");
  assert.strictEqual(M.nextTrapIndex(4, -1, false), 0, "focus outside pulled to first");
  assert.strictEqual(M.nextTrapIndex(4, -1, true), 3, "focus outside shift pulled to last");
  assert.strictEqual(M.nextTrapIndex(0, -1, false), -1, "no focusables");
  assert.strictEqual(M.nextTrapIndex(1, 0, false), 0, "single element traps to itself");
});
check("canvas keyboard model: edit vs sibling, Tab escape hatch", () => {
  const kb = { shift: false, hasSelection: true, keyboardFocus: true };
  const mouse = { shift: false, hasSelection: true, keyboardFocus: false };
  assert.strictEqual(M.canvasKeyAction("Enter", kb), "edit", "keyboard Enter edits");
  assert.strictEqual(M.canvasKeyAction("Enter", { ...kb, shift: true }), "sibling", "Shift+Enter sibling");
  assert.strictEqual(M.canvasKeyAction("Enter", mouse), "sibling", "mouse-focus Enter keeps sibling habit");
  assert.strictEqual(M.canvasKeyAction("F2", mouse), "edit");
  assert.strictEqual(M.canvasKeyAction("Tab", kb), "child", "Tab adds child while selected");
  assert.strictEqual(M.canvasKeyAction("Tab", { ...kb, shift: true }), null, "Shift+Tab leaves canvas");
  assert.strictEqual(M.canvasKeyAction("Tab", { ...kb, hasSelection: false }), null, "deselected Tab leaves canvas");
  assert.strictEqual(M.canvasKeyAction("Escape", kb), "deselect");
  assert.strictEqual(M.canvasKeyAction("Escape", { ...kb, hasSelection: false }), null);
  assert.strictEqual(M.canvasKeyAction("Delete", kb), "delete");
  assert.strictEqual(M.canvasKeyAction("ArrowRight", kb), "move-right");
  assert.strictEqual(M.canvasKeyAction("Enter", { ...kb, hasSelection: false }), null);
});

console.log(`\n${passed} tests passed`);
