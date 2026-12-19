window.__ModuleLoader__.load({ id: "dsh-persistent-lab", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf, __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: !0 });
}, __copyProps = (to, from, except, desc) => {
  if (from && typeof from == "object" || typeof from == "function")
    for (let key of __getOwnPropNames(from))
      !__hasOwnProp.call(to, key) && key !== except && __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: !0 }) : target,
  mod
)), __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: !0 }), mod);

// src/client/index.jsx
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject,
  name: () => name
});
module.exports = __toCommonJS(index_exports);
var import_react = __toESM(require("react"), 1);

// src/shared.mjs
var ENDPOINT = "persistent-lab/control", CHECKS = Object.freeze({
  npmTest: "npm test",
  npmCheck: "npm run check",
  npmBuild: "npm run build",
  npmLint: "npm run lint",
  pnpmTest: "pnpm test",
  pnpmCheck: "pnpm run check",
  pnpmBuild: "pnpm run build",
  yarnTest: "yarn test",
  nodeTest: "node --test",
  nodeSingle: "node --test --test-isolation=none",
  pytest: "pytest",
  pythonTest: "python -m pytest",
  goTest: "go test ./...",
  cargoTest: "cargo test"
}), MODES = Object.freeze({ off: "单人执行", review: "独立审查", team: "团队协作" }), ROLES = Object.freeze({ analysis: "实现分析员", risk: "风险检查员", review: "独立审查员" }), MEMBERS = Object.freeze({ steps: 6, seconds: 90, reviews: 2 }), DEFAULTS = Object.freeze({ minutes: 30, rounds: 8, reportOnly: !1, teamMode: "off", checks: Object.freeze([]) }), MAX = Object.freeze({ minutes: 720, rounds: 256, objective: 12e3, checks: 3 });

// src/client/session.mjs
var label = "持续模式";
function nextId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}
function duration(ms) {
  let secs = Math.floor(Math.max(0, ms) / 1e3), p = (n) => String(n).padStart(2, "0");
  return (secs >= 3600 ? Math.floor(secs / 3600) + ":" : "") + p(Math.floor(secs / 60) % 60) + ":" + p(secs % 60);
}
function makeModel(ctx, binding) {
  let id = binding.sessionId, input = ctx.conversation.input.for(binding.ctx), value = { data: null, settings: { ...DEFAULTS }, expanded: !1, linking: !1, busy: !1, error: "", offline: !1, dismissed: null }, listeners = /* @__PURE__ */ new Set(), sequence = 0, inFlight = !1, again = !1, update = (change) => {
    value = { ...value, ...change };
    for (let fn of [...listeners]) fn();
  };
  async function rpc(action, payload) {
    if (ctx.sessions.binding(id) !== binding) throw new Error("会话已切换，请回到原会话操作。");
    let response;
    try {
      response = await ctx.connection.rpc.call("/api", ENDPOINT, { sessionId: id, action, input: payload });
    } catch {
      throw new Error("连接中断，请检查当前状态。未自动重试。");
    }
    if (!response?.ok) throw new Error(response?.error?.message || "当前连接无法使用持续模式。");
    return { ...response.value, received: performance.now() };
  }
  let settingsOf = ({ minutes, rounds, reportOnly, teamMode = "off", checks = [] }) => ({ minutes, rounds, reportOnly, teamMode, checks });
  async function refresh() {
    if (inFlight || value.busy) {
      again = !0;
      return;
    }
    let rev = ++sequence;
    inFlight = !0;
    try {
      let data = await rpc("status", {});
      if (rev === sequence) {
        let armedBefore = value.data?.armed, changes = { data, offline: !1 };
        !armedBefore && data.armed && (changes.settings = settingsOf(data.armed)), armedBefore && !data.armed && Object.assign(changes, { settings: { ...DEFAULTS }, expanded: !1 }), data.warning && (changes.error = data.warning), update(changes);
      }
    } catch {
      rev === sequence && update({ offline: !0 });
    } finally {
      inFlight = !1, again && !value.busy && (again = !1, refresh());
    }
  }
  async function mutate(action, payload) {
    if (value.busy) throw new Error("正在处理上一项操作。");
    sequence++, update({ busy: !0, error: "" });
    try {
      let data = await rpc(action, payload);
      update({
        data,
        offline: !1,
        linking: !1,
        expanded: action === "kill" || action === "wake",
        dismissed: null,
        settings: data.armed ? settingsOf(data.armed) : { ...DEFAULTS }
      });
    } catch (e) {
      throw update({ error: e.message }), again = !0, e;
    } finally {
      update({ busy: !1 }), again && !inFlight && (again = !1, refresh());
    }
  }
  async function arm(settings = DEFAULTS, focus = !0) {
    await mutate("arm", { ...settings, requestId: value.data?.armed?.requestId ?? nextId() }), focus && input.focus();
  }
  async function unarm(focus = !0) {
    value.data?.armed && (await mutate("unarm", { requestId: value.data.armed.requestId }), focus && input.focus());
  }
  function link(goal) {
    let { minutes, reportOnly, teamMode, checks } = value.settings;
    return mutate("link", { id: goal.id, revision: goal.revision, minutes, reportOnly, teamMode, checks, requestId: nextId() });
  }
  return {
    input,
    update,
    refresh,
    mutate,
    arm,
    unarm,
    link,
    subscribe(fn) {
      return listeners.add(fn), () => listeners.delete(fn);
    },
    snapshot: () => value
  };
}
var checkLabels = { missing: "待核验", running: "检验中", passed: "已通过", failed: "未通过", stale: "需复验", unknown: "待核验" };
function checkSummary(r) {
  let items = r?.checks ?? [];
  if (!items.length) return "";
  let count = items.filter((c) => c.state === "passed").length;
  return count === items.length ? "验收通过" : count + "/" + items.length + " 项通过";
}
function shouldRefresh(data) {
  let r = data?.run;
  return !!(data?.armed || r && (!r.end || data.running || r.jobs.some((j) => j.state === "running" || j.state === "stopping")));
}
function waitTitle(w, now) {
  let seconds = Math.max(0, Math.ceil((w.until - now) / 1e3)), suffix = seconds > 0 ? (seconds >= 60 ? Math.ceil(seconds / 60) + " 分钟" : seconds + " 秒") + "后复查" : "正在复查";
  return (w.type === "job" ? "等作业" : "等消息") + " · " + suffix;
}
function runTitle(data) {
  let { goal: g, run: r } = data;
  if (r.unsaved) return "记录未保存";
  let last = r.team?.members.at(-1);
  return r.end === "complete" && r.team ? last?.role === "review" && last.state === "pass" ? "已交付 · 审查通过" : "目标完成 · 审查未确认" : r.end === "complete" && r.checks?.length ? "已交付 · " + checkSummary(r) : r.end ? { complete: "目标已完成", ended: "已结束", replaced: "已更换目标", cleared: "目标已清除" }[r.end] : r.expired ? "时间已到" : r.pauseReason === "verification" ? "已暂停 · 验收未通过" : r.pauseReason === "review" ? "已暂停 · 审查未通过" : r.pauseReason === "repeat" ? "已暂停 · 重复失败" : g?.phase === "blocked" ? g.roundsStarted >= g.maxGoalRounds ? "轮次已用完" : "目标受阻" : g?.phase === "paused" ? "已暂停" : g?.activation !== "armed" ? "待手动恢复" : r.team?.members.some((m) => m.state === "running") ? last.role === "review" ? "独立审查中" : "并行分析中" : last?.role === "review" && last.state === "issues" && !r.reportOnly ? "待修正 · 审查发现问题" : r.waits?.length ? waitTitle(r.waits[0], data.now) : r.waiting ? "等待后台任务" : r.repeated ? "连续失败 · 请检查" : r.checks?.some((c) => c.state === "running") ? "正在验收" : ["pwsh", "bash"].includes(r.activity) ? "正在执行命令" : ["read", "read_image", "grep", "glob", "list"].includes(r.activity) ? "正在检查文件" : ["write", "edit", "apply_patch"].includes(r.activity) ? "正在修改文件" : r.checks?.some((c) => c.state === "stale") ? "等待复验" : r.checks?.some((c) => c.state === "failed") ? "验收未通过" : r.checks?.length ? r.checks.every((c) => c.state === "passed") ? "验收通过" : "进行中 · " + checkSummary(r) : r.team && !r.reportOnly ? last?.state === "pass" && last.role === "review" ? "独立审查通过" : r.team.mode === "team" ? "团队协作 · 主会话执行" : "执行中 · 待审查" : "持续模式";
}
function jobOutcome(job) {
  return job.state === "completed" ? job.exitCode == null ? "已完成 · 无退出码" : (job.exitCode === 0 ? "通过" : "未通过") + " · 退出码 " + job.exitCode : { unknown: "未确认", running: "运行中", failed: "未通过", stopping: "正在终止", killed: "已终止" }[job.state];
}

// src/client/effort.mjs
function effortState({ current, groups, retainedEffort }) {
  let reasoning = groups.find((g) => g.id === current?.provider)?.models.find((m) => m.id === current.model)?.reasoning;
  if (!reasoning) return { choices: [], index: -1, title: retainedEffort || "模型设置", hasEffort: !1 };
  let { defaultEffort } = reasoning, selected = current.reasoningEffort ?? defaultEffort, hideOff = ["deepseek-account", "deepseek-official"].includes(current.provider), choices = reasoning.efforts.filter((e) => !hideOff || e.id !== "off" || e.id === defaultEffort);
  defaultEffort === void 0 && choices.unshift({ id: void 0, name: "默认" });
  let index = choices.findIndex((e) => e.id === selected), title = (choices[index] ?? reasoning.efforts.find((e) => e.id === selected))?.name ?? selected ?? "默认";
  return { choices, index, title, hasEffort: !0, defaultEffort, selected };
}
function selectionFor({ provider, model }, effort) {
  return effort === void 0 ? { provider, model } : { provider, model, reasoningEffort: effort };
}

// src/client/styles.css
var styles_default = `.pl-picker,.pl-dock {
  --pl-main: var(--dsw-alias-label-primary,CanvasText);
  --pl-muted: var(--dsw-alias-label-secondary,#737881);
  --pl-accent: light-dark(#3056ce,var(--dsw-static-deepseek-400,#7aaaff));
  --pl-border: var(--dsw-alias-border-l1,color-mix(in srgb,currentColor 12%,transparent));
  --pl-hover: var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 6%,transparent));
  --pl-warn: var(--dsw-alias-state-error,#c0523f);
  --pl-soft: color-mix(in srgb,var(--pl-accent) 9%,transparent);
  color:var(--pl-main);
  font-family:inherit;
  line-height:20px;
  text-align:left;
  box-sizing:border-box;
}
.pl-head,.pl-line,.pl-timing,.pl-heading,.pl-confirm,.pl-field,.pl-check {display:flex;align-items:center;gap:7px}
.pl-reset:not(:disabled):hover,.pl-card button:hover {background:var(--pl-hover)}
.pl-card :is(input,button):focus-visible {outline:2px solid var(--pl-accent);outline-offset:1px}
.pl-budget {margin-inline-start:auto;color:var(--pl-muted);font-variant-numeric:tabular-nums}
.pl-dock {margin:0 auto;width:calc(100% - 2 * var(--dsh-composer-side-clearance,0px) - 4 * var(--dsh-composer-dock-inset,3px));font-size:12px}
.pl-card {box-sizing:border-box;max-width:calc(var(--dsh-composer-card-max-width,780px) - 4 * var(--dsh-composer-dock-inset,3px));margin:0 auto;border:1px solid var(--pl-border);border-radius:var(--dsw-radius-md,10px);background:var(--dsw-specific-menu,Canvas);backdrop-filter:var(--dsw-menu-backdrop-filter,none);container-type:inline-size}
.pl-card * {box-sizing:border-box}
.pl-card button {font:inherit;cursor:pointer;color:inherit;background:transparent;border:1px solid var(--pl-border);border-radius:7px;padding:3px 9px;white-space:nowrap}
.pl-card button:disabled {opacity:.56;cursor:default}
.pl-note,.pl-timing,.pl-heading,.pl-log {color:var(--pl-muted)}
 .pl-tag {font-size:11px;line-height:17px;color:var(--pl-accent);background:var(--pl-soft);border-radius:5px;padding:0 5px}
.pl-card .pl-link,.pl-card .pl-x {color:var(--pl-accent);border:0;padding:3px 6px}
.pl-card .pl-x {color:var(--pl-muted);font-size:18px;line-height:20px;min-width:24px}
.pl-body {padding:10px 12px 12px;display:flex;flex-direction:column;gap:9px;border-top:1px solid var(--pl-border);max-height:min(320px,36vh);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.pl-body:has(.pl-member[open]) {max-height:min(430px,46vh)}
.pl-line,.pl-confirm,.pl-settings {flex-wrap:wrap}
.pl-settings {gap:10px 20px}
.pl-field,.pl-check {white-space:nowrap;gap:6px}
.pl-field input {max-width:66px;font:inherit;color:inherit;padding:3px 5px;border:1px solid var(--pl-border);border-radius:6px;background:transparent}
.pl-check input {accent-color:var(--pl-accent);margin:0}
.pl-checks {display:grid;gap:6px;padding:9px 10px;border-radius:9px;background:color-mix(in srgb,var(--pl-accent) 5%,transparent)}
.pl-checks select {font:inherit;color:inherit;max-width:185px;padding:4px 6px;border-radius:6px;border:1px solid var(--pl-border);background:var(--dsw-specific-menu,Canvas)}
.pl-checks select:focus-visible {outline:2px solid var(--pl-accent);outline-offset:1px}
.pl-checks .pl-chip {background:var(--pl-soft);color:var(--pl-accent);border:0}
.pl-member {min-width:0;overflow-wrap:anywhere}
.pl-member summary {display:flex;align-items:center;gap:6px;cursor:pointer;padding:2px 0;font-variant-numeric:tabular-nums}
.pl-member summary::before {content:"";width:6px;height:6px;flex:none;border:solid var(--pl-muted);border-width:0 1.4px 1.4px 0;transform:rotate(-45deg);margin:0 4px 0 1px}
.pl-member[open] summary::before {transform:rotate(45deg) translateY(-2px)}
.pl-member[open]>.pl-note {margin-left:14px}
.pl-member summary b {margin-inline-start:auto;font-weight:550;color:var(--pl-warn)}
.pl-member[data-outcome=pass] b {color:light-dark(#1c7955,#7ddab1)}
.pl-member[data-outcome=running] b,.pl-finding code {color:var(--pl-accent)}
.pl-finding {margin:4px 0 5px 13px;border-inline-start:2px solid #4d6bfe;padding-inline-start:10px}
.pl-finding div+div {margin-top:3px;color:var(--pl-muted)}
.pl-comparisons {display:flex;gap:4px 8px;flex-wrap:wrap;font-variant-numeric:tabular-nums}
.pl-comparisons span {padding:1px 5px;background:var(--pl-soft);border-radius:4px;max-width:100%}
.pl-result {display:grid;grid-template-columns:minmax(85px,1fr) auto auto;gap:4px 12px;align-items:center;font-variant-numeric:tabular-nums}
.pl-result code {overflow-wrap:anywhere;font-size:12px}
.pl-result b {font-weight:550;color:var(--pl-muted)}
.pl-result[data-check=passed] b {color:light-dark(#1c7955,#7ddab1)}
.pl-result:is([data-check=failed],[data-check=stale]) b {color:var(--pl-warn)}
.pl-wait {justify-content:space-between;border-radius:8px;padding:6px 10px;background:var(--pl-soft)}
.pl-wait button {color:var(--pl-accent)}
@container (max-width:480px) {
  .pl-result {grid-template-columns:minmax(0,1fr) auto}
  .pl-result .pl-note {grid-column:1/-1;grid-row:2}
  .pl-result .pl-note:empty {display:none}
  .pl-checks .pl-field {flex-wrap:wrap}
}
.pl-note {line-height:1.6;overflow-wrap:anywhere}
.pl-goal {flex:none}
.pl-goal summary {cursor:pointer;font-weight:550;width:fit-content}
.pl-objective {white-space:pre-wrap;overflow-wrap:anywhere;color:var(--pl-muted);padding-block:4px}
.pl-track {height:4px;border-radius:3px;flex:1;overflow:hidden;background:var(--pl-hover)}
.pl-track i {display:block;background:var(--pl-accent);height:100%;border-radius:3px}
.pl-heading,.pl-confirm {justify-content:space-between}
.pl-heading b,.pl-log li span:nth-child(2) {color:var(--pl-main)}
.pl-job,.pl-confirm {padding:6px 9px;border-radius:7px;background:var(--pl-soft)}
.pl-job span:nth-child(2) {margin-inline-start:auto}
.pl-log {list-style:none;margin:0;padding:0;max-height:82px;overflow:auto;flex-shrink:0;scrollbar-width:thin}
.pl-log li {display:grid;grid-template-columns:60px minmax(60px,1fr) 52px 52px;gap:4px;padding:2px 0}
.pl-log li span:last-child {text-align:right;font-variant-numeric:tabular-nums}
.pl-mono {font-family:ui-monospace,Consolas,monospace;text-overflow:ellipsis;overflow:hidden;white-space:nowrap}
.pl-card .pl-danger,.pl-card .pl-warn {color:var(--pl-warn)}
.pl-card .pl-primary:hover {background:#2348bf}
.pl-card .pl-primary {background:#3159d9;color:white;border-color:transparent}
.pl-banner {padding:4px 12px}
.pl-banner button {margin-left:auto}
.pl-actions {justify-content:flex-end}
.pl-footer {padding:7px 12px;border-top:1px solid var(--pl-border)}
.pl-confirm.pl-footer {border-radius:0 0 9px 9px}
@container (max-width:430px) {
  .pl-budget {font-size:11px}
  .pl-card .pl-link {padding-inline:3px}
  .pl-body {padding:8px}
}

/* The picker controls the mode. The dock only carries the centered clock.
   Keep DSH's edit/pause/clear row available on expand and for all other goals. */
[data-composer-seat]:has(.pl-dock[data-managed="true"][data-expanded="false"]) [data-goal-bar]:not(:has(input,textarea,[role=alert])) {display:none}
/* Only the root pane of the native DSH model selector. The name remains
   DSH's own button and opens the full provider/model list. */
[data-model-menu]:has(.pl-picker) {
  width:min(264px,calc(100vw - 24px));padding:7px 6px 5px;border-radius:18px;
  max-height:calc(100dvh - 84px);overflow-y:auto;scrollbar-width:thin
}
[data-model-menu]:has(.pl-picker)>[data-pl-effort] {display:none}
[data-model-menu]:has(.pl-picker)>button:first-of-type:has([data-model-id]) {
  height:25px;justify-content:center;gap:3px;font-size:12px;padding:1px 10px 4px;
}
[data-model-menu]:has(.pl-picker)>button:first-of-type:has([data-model-id])>span:first-child {
  clip-path:inset(50%);width:1px;height:1px;overflow:hidden;position:absolute
}
[data-model-menu]:has(.pl-picker)>button:first-of-type>span:has([data-model-id]) {
  flex:0 1 auto;text-align:center;color:var(--dsw-alias-label-secondary,#777);font-size:12px
}
.pl-picker {display:contents;--pl-track:color-mix(in srgb,currentColor 10%,transparent)}
.pl-picker button {border:0;display:grid;place-items:center;cursor:pointer;padding:0;background:none;color:inherit;border-radius:100%;font:inherit}
.pl-picker button:disabled,.pl-picker button[aria-disabled=true] {opacity:.45;cursor:default}
.pl-picker :is(button,input):focus-visible {outline:2px solid var(--pl-accent);outline-offset:2px}
.pl-caption {order:-1;display:grid;align-items:center;grid-template-columns:26px minmax(0,1fr) 26px;justify-items:center;padding:0 3px;min-height:26px}
.pl-caption strong {font-size:14px;font-weight:600;letter-spacing:.015em;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:100%}
.pl-picker[data-on=true] strong {color:var(--pl-accent)}
.pl-caption .pl-reset {width:24px;height:24px;color:var(--pl-muted)}
.pl-rail {display:flex;position:relative;align-items:center;justify-content:space-between;gap:9px;margin:6px 9px 14px;min-height:28px;isolation:isolate}
.pl-rail::after {content:"";position:absolute;bottom:-10px;left:-4px;right:-4px;border-bottom:1px solid var(--pl-border)}
.pl-hint {font-size:13px}
.pl-rail .pl-infinity {
  width:30px;height:28px;flex:none;background:var(--pl-track);color:var(--pl-main);border-radius:15px;
  transition:background .12s ease,color .12s ease
}
.pl-rail .pl-infinity:hover {color:var(--pl-accent);background:color-mix(in srgb,var(--pl-accent) 14%,transparent)}
.pl-picker[data-on=true] .pl-infinity {
  background:#fff;color:#3159d9;width:28px;box-shadow:0 1px 4px #0e306744,0 0 0 1px #204dc21c;
}
.pl-picker[data-on=true] .pl-infinity:hover {background:#eef3ff}
.pl-range {flex:1;position:relative;height:24px;border-radius:15px;background:var(--pl-track)}
.pl-range::before {content:"";position:absolute;inset:0;border-radius:inherit;background:currentColor;opacity:.16;right:calc((100% - var(--pl-fill)) * .87)}
.pl-stops {display:flex;align-items:center;justify-content:space-between;position:absolute;inset:0 11px;pointer-events:none}
.pl-stops i {width:3px;height:3px;position:relative;border-radius:50%;background:var(--pl-muted)}
.pl-stops i[data-selected=true]::before {
  content:"";position:absolute;inset:-11px;border-radius:50%;background:#fff;box-shadow:0 1px 4px #0002,0 0 0 1px #0001
}
.pl-range input {position:absolute;inset:-2px 0;width:100%;height:28px;opacity:0;cursor:pointer;touch-action:pan-y;margin:0}
.pl-range:has(:focus-visible) {outline:2px solid var(--pl-accent);outline-offset:3px}
.pl-stars {height:24px;border-radius:999px;background:linear-gradient(104deg,#12388c,#3159d9 55%,#4d6bfe);flex:1;margin-right:-36px;position:relative;overflow:hidden;z-index:-1}
.pl-stars::before,.pl-stars::after {content:"";position:absolute;inset:0;
  background-image:radial-gradient(circle at 7px 11px,#fff 0 .8px,transparent 1.3px),radial-gradient(circle at 25px 18px,#fffe 0 .8px,transparent 1.2px),radial-gradient(circle at 38px 5px,#fff9 .9px,transparent 1.4px),radial-gradient(circle at 56px 12px,#fffb .65px,transparent 1.15px);
  background-size:67px 23px,83px 24px,59px 20px,51px 22px
}
.pl-stars::after {transform:rotate(180deg) translate(3px,1px);opacity:.55}
[data-composer-seat]:has(.pl-dock:is([data-state=ready],[data-managed=true])) button[aria-haspopup=menu]:has([data-model-id])>span:has(>[data-model-id])+span {display:none}
[data-composer-seat]:has(.pl-dock:is([data-state=ready],[data-managed=true])) button[aria-haspopup=menu]:has([data-model-id])::before {
  content:"";display:var(--dsh-composer-model-text-display,block);flex:none;width:10px;height:14px;
  background:var(--dsw-alias-label-primary,CanvasText);clip-path:polygon(60% 0,73% 0,61% 39%,100% 39%,40% 100%,27% 100%,39% 58%,0 58%)
}
[data-composer-seat]:has(.pl-dock:is([data-state=ready],[data-managed=true])) button[aria-haspopup=menu]:has([data-model-id])>span:has(>[data-model-id])::after {content:"持续模式";color:light-dark(#3056ce,var(--dsw-static-deepseek-400,#7aaaff));margin-left:6px;font-weight:500}
.pl-dock {display:flex;flex-flow:column nowrap;align-items:center;gap:6px;min-width:0}
.pl-card {width:100%}
.pl-head {padding:6px 8px 6px 13px}
.pl-head b,.pl-heading b {font-size:13px;font-weight:550}
.pl-pill {box-sizing:border-box;display:inline-flex;align-items:center;align-self:center;gap:0;min-width:0;max-width:100%;background:var(--dsw-specific-menu,Canvas);border:1px solid var(--pl-border);border-radius:999px;box-shadow:0 1px 5px rgb(0 0 0 / 5%);padding:2px;backdrop-filter:var(--dsw-menu-backdrop-filter,none)}
.pl-pill button {display:inline-flex;align-items:center;justify-content:center;gap:7px;font:inherit;color:inherit;border:0;border-radius:999px;line-height:18px;background:transparent;cursor:pointer;box-sizing:border-box;white-space:nowrap}
.pl-pill .pl-open {padding:2px 8px;height:25px;min-width:0}
.pl-pill .pl-dismiss {height:23px;width:23px;color:var(--pl-muted);font-size:16px;padding:0 0 2px}
.pl-pill .pl-open>svg:first-child {color:var(--pl-accent);width:16px;height:16px}
.pl-pill .pl-chevron {color:var(--pl-muted);transform:rotate(0deg)}
.pl-pill .pl-open[aria-expanded=true] .pl-chevron {transform:rotate(180deg)}
.pl-pill button:hover {background:var(--pl-hover)}
.pl-pill button:focus-visible {outline:2px solid var(--pl-accent);outline-offset:1px}
.pl-pill strong {font-size:12px;font-weight:510;letter-spacing:.01em;overflow:hidden;text-overflow:ellipsis}
.pl-pill time {font-size:12px;font-variant-numeric:tabular-nums;color:var(--pl-muted)}
.pl-pill .pl-warn {color:var(--pl-warn)}
.pl-pill .pl-tag {font-size:11px;flex:none}
.pl-pill,.pl-pill button,.pl-infinity,.pl-range,.pl-range::before,.pl-stops i::before,.pl-stars {corner-shape:round}
.pl-dock:is([data-state=live],[data-state=ready]) .pl-pill {border-color:color-mix(in srgb,var(--pl-accent) 22%,var(--pl-border))}
@media (max-width:430px) {
  .pl-pill .pl-open {gap:4px;padding-inline:6px}
  .pl-head {flex-wrap:wrap}
}
`;

// src/client/index.jsx
var name = "persistent-lab-client", inject = ["slots", "connection", "sessions", "conversation", "modelDirectories"], active = (run) => !!(run && !run.end), openJob = (j) => ["running", "stopping"].includes(j.state), failedJob = (j) => j.state === "failed" || j.state === "completed" && j.exitCode != null && j.exitCode !== 0, ignore = () => {
}, time = (ms) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), preciseTime = (ms) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }), elapsed = (ms) => ms < 6e4 ? Math.max(0, Math.ceil(ms / 1e3)) + " 秒" : Math.ceil(ms / 6e4) + " 分钟", statusKey = (g, r) => ({ id: g.id, revision: g.revision, runId: r.runId }), phaseLabel = { active: "进行中", paused: "已暂停", blocked: "受阻" };
function InfinityMark() {
  return /* @__PURE__ */ import_react.default.createElement("svg", { "aria-hidden": "true", viewBox: "0 0 24 24", width: "18", height: "18", fill: "none", stroke: "currentColor", strokeWidth: "2.05", strokeLinecap: "round" }, /* @__PURE__ */ import_react.default.createElement("path", { d: "M12 12C9.55 8.7 8.03 6.9 5.83 6.9a5.1 5.1 0 0 0 0 10.2C10.45 17.1 13.55 6.9 18.17 6.9a5.1 5.1 0 0 1 0 10.2c-2.2 0-3.72-1.8-6.17-5.1Z" }));
}
function Clock({ data, setup, offline }) {
  let [value, set] = (0, import_react.useState)("00:00");
  return (0, import_react.useLayoutEffect)(() => {
    if (setup) {
      set("00:00");
      return;
    }
    let { run, now, received } = data, timer, tick = () => {
      let delta = offline ? 0 : Math.max(0, performance.now() - received), at = run.stoppedAt ?? Math.min(run.deadline, now + delta), total = Math.max(0, at - run.start);
      set(duration(total)), !run.stoppedAt && !offline && at < run.deadline && (timer = setTimeout(tick, Math.ceil(1e3 - total % 1e3)));
    };
    return tick(), () => clearTimeout(timer);
  }, [data, setup, offline]), /* @__PURE__ */ import_react.default.createElement("time", { role: "timer", "aria-label": "持续时间" }, value);
}
function NumberField({ kind = "minutes", value, set }) {
  let unit = kind === "minutes" ? "分钟" : "轮";
  return /* @__PURE__ */ import_react.default.createElement("label", { className: "pl-field" }, /* @__PURE__ */ import_react.default.createElement("span", null, kind === "minutes" ? "时间上限" : "自动轮次"), /* @__PURE__ */ import_react.default.createElement(
    "input",
    {
      type: "number",
      min: "1",
      max: MAX[kind],
      step: "1",
      inputMode: "numeric",
      value: value || "",
      onChange: (e) => set(e.target.valueAsNumber || 0)
    }
  ), /* @__PURE__ */ import_react.default.createElement("span", null, unit));
}
function Setup({ model, view, goal, linking }) {
  let { settings, busy } = view, change = (patch) => model.update({ settings: { ...settings, ...patch }, error: "" });
  return /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-body" }, linking && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-copy" }, "关联现有目标后，保留已用轮次和当前状态，计时从关联时开始。请在原目标栏手动恢复。"), /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-line pl-settings" }, /* @__PURE__ */ import_react.default.createElement(NumberField, { value: settings.minutes, set: (minutes) => change({ minutes }) }), !linking && /* @__PURE__ */ import_react.default.createElement(NumberField, { kind: "rounds", value: settings.rounds, set: (rounds) => change({ rounds }) }), /* @__PURE__ */ import_react.default.createElement("label", { className: "pl-check" }, /* @__PURE__ */ import_react.default.createElement("input", { type: "checkbox", checked: settings.reportOnly, onChange: (e) => change({ reportOnly: e.target.checked, checks: [], teamMode: "off" }) }), "只读")), /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, "先到上限即停止自动推进，等待和暂停也计时。一个轮次可能调用模型多次。"), !settings.reportOnly && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-checks" }, /* @__PURE__ */ import_react.default.createElement("label", { className: "pl-field" }, "协作方式", /* @__PURE__ */ import_react.default.createElement("select", { "aria-label": "协作方式", value: settings.teamMode, disabled: busy, onChange: (e) => change({ teamMode: e.target.value }) }, Object.entries(MODES).map(([key, title]) => /* @__PURE__ */ import_react.default.createElement("option", { key, value: key }, title)))), /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, settings.teamMode === "off" ? "持续模式默认不加派成员。开启审查或协作会额外调用模型。" : /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, settings.teamMode === "team" ? "两名只读成员先并行分析，主会话执行，最后交给独立审查员。" : "交付前由新的只读审查员独立核对本地文件。", "最多 ", MEMBERS.reviews, " 次审查，每名成员最多 ", MEMBERS.steps, " 步、", MEMBERS.seconds, " 秒。额外消耗模型额度，未通过会拦截完成。"))), !settings.reportOnly && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-checks" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-line" }, /* @__PURE__ */ import_react.default.createElement("label", { className: "pl-field" }, "严格验收", /* @__PURE__ */ import_react.default.createElement(
    "select",
    {
      value: "",
      "aria-label": "添加验收命令",
      disabled: busy || settings.checks.length >= MAX.checks,
      onChange: (e) => {
        let id = e.target.value;
        id && change({ checks: [...settings.checks, id] });
      }
    },
    /* @__PURE__ */ import_react.default.createElement("option", { value: "" }, settings.checks.length === MAX.checks ? "已选满 3 项" : settings.checks.length ? "再选一项" : "仅记录结果（默认）"),
    Object.entries(CHECKS).filter(([id]) => !settings.checks.includes(id)).map(([id, cmd]) => /* @__PURE__ */ import_react.default.createElement("option", { key: id, value: id }, cmd))
  )), settings.checks.map((id) => /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      key: id,
      className: "pl-chip",
      "aria-label": "移除 " + CHECKS[id],
      onClick: () => change({ checks: settings.checks.filter((x) => x !== id) })
    },
    CHECKS[id],
    " ×"
  ))), /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, settings.checks.length ? "只选你信任的项目命令。由 DSH 依照原有权限执行，全部通过后模型才能提交完成。运行期间观察本地项目变更，修改后需复验。" : "可选 1 至 3 条命令作为完成条件。不选时仅展示已有结果。")), settings.reportOnly && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, "仅允许查询目标、读取、搜索、查看已有任务和汇报完成或受阻。不会撤销已发出的操作。")), !linking && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-line pl-actions pl-footer" }, /* @__PURE__ */ import_react.default.createElement("button", { className: "pl-primary", type: "button", disabled: busy, onClick: () => model.arm(settings).catch(ignore) }, "保存设置")), linking && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-line pl-footer" }, /* @__PURE__ */ import_react.default.createElement("button", { className: "pl-primary", type: "button", disabled: busy, onClick: () => model.link(goal).catch(ignore) }, "确认关联"), /* @__PURE__ */ import_react.default.createElement("button", { className: "pl-link", type: "button", onClick: () => model.update({ linking: !1, expanded: !1, error: "" }) }, "取消")));
}
var reviewProblems = {
  unavailable: "无法启动只读成员。请核对 DSH 的委派权限、深度和独立子智能体配置。",
  capacity: "DSH 空闲成员名额不足。请等待已有任务结束。",
  workspace: "无法监控原项目目录。请结束持续模式并重新选择本地项目。",
  changed: "输入或文件有变化，旧结论已失效。",
  interrupted: "成员已中止，未采纳中止后的结论。",
  limit: "本次审查次数已用完。请手动核对，或结束后重新关联目标。",
  unverified: "无法取得有效证据。请查看成员状态或在 DSH 中检查原始记录。",
  issues: "审查发现问题，请核对下方建议并修正。",
  readonly: "已停止委派。只读期间不能补做审查或自动提交完成。"
}, memberStates = {
  running: "工作中",
  pass: "通过",
  issues: "发现问题",
  uncertain: "证据不足",
  failed: "调用失败",
  denied: "越权已拦截",
  limit: "达到步数上限",
  timeout: "超时",
  stopped: "已中止",
  stale: "已失效"
};
function Team({ run }) {
  let { mode, members, problem } = run.team, reviews = members.filter((m) => m.role === "review").length, tokens = members.reduce((n, m) => n + m.tokens, 0);
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-checks pl-team" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-heading" }, /* @__PURE__ */ import_react.default.createElement("b", null, MODES[mode]), /* @__PURE__ */ import_react.default.createElement("span", null, "审查 ", reviews, " / ", MEMBERS.reviews, " 次")), problem && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-warn" }, reviewProblems[problem]), members.map(({ role, state, reads, steps, note, tokens: tokens2 }, i) => /* @__PURE__ */ import_react.default.createElement("details", { key: i, className: "pl-member", "data-outcome": state }, /* @__PURE__ */ import_react.default.createElement("summary", null, /* @__PURE__ */ import_react.default.createElement("span", null, ROLES[role], role === "review" && i > 0 && members[i - 1].role === "review" ? " · 复审" : ""), /* @__PURE__ */ import_react.default.createElement("span", { className: "pl-note" }, steps, " 步 · 读取 ", reads, " 次"), /* @__PURE__ */ import_react.default.createElement("b", null, state === "pass" && role !== "review" ? "已分析" : memberStates[state])), note ? /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-finding" }, /* @__PURE__ */ import_react.default.createElement("div", null, note.summary), note.comparisons && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-comparisons" }, note.comparisons.map(
    (c, j) => /* @__PURE__ */ import_react.default.createElement("span", { key: j, className: c.matches ? "" : "pl-warn" }, c.name, " · ", c.matches ? c.actual : "预期 " + c.expected + "，实际 " + c.actual)
  )), note.citation && /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("code", null, note.citation), " · ", note.evidence), note.suggestion && /* @__PURE__ */ import_react.default.createElement("div", null, "建议 · ", note.suggestion)) : /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, state === "running" ? "正在核对本地文件。" : "无可展示的依据。详细内容可在 DSH 子会话中查看。"), /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, role === "review" ? "独立复核" : "分析建议", " · ", tokens2.toLocaleString(), " tokens"))), /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, members.length ? "成员只读 · 成员用量 " + tokens.toLocaleString() + " tokens · 含主会话共 " + (run.tokens + tokens).toLocaleString() + " tokens" : "交付前将由独立审查员核对本地文件。"), run.pauseReason === "review" && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, reviews >= MEMBERS.reviews || run.reportOnly || run.workspaceChanged ? "不再自动重试。可结束持续模式，手动处理原目标。" : "核对后可从原生目标栏手动恢复。"));
}
function Details({ model, view, goal }) {
  let { run: r, now } = view.data, [confirm, setConfirm] = (0, import_react.useState)(null), [extension, setExtension] = (0, import_react.useState)(30), managed = active(r), current = r.goalId === goal?.id && r.revision === goal?.revision, canAct = !view.busy && !view.offline && current, left = r.deadline - (r.stoppedAt ?? now), fraction = Math.min(100, Math.max(0, 100 - 100 * left / (r.deadline - r.start))), action = (name2, extra = {}) => {
    canAct && (setConfirm(null), model.mutate(name2, { ...statusKey(goal, r), ...extra }).catch(ignore));
  }, done = r.jobs.filter((j) => j.state === "completed" && j.exitCode === 0).length, failures = r.jobs.filter(failedJob).length;
  return /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-body" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-timing" }, /* @__PURE__ */ import_react.default.createElement("span", null, time(r.start), " 开始"), /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-track" }, /* @__PURE__ */ import_react.default.createElement("i", { style: { width: fraction + "%" } })), /* @__PURE__ */ import_react.default.createElement("span", null, time(r.stoppedAt ?? r.deadline), " ", r.stoppedAt ? "结束" : "截止")), current && goal.objective && /* @__PURE__ */ import_react.default.createElement("details", { className: "pl-goal" }, /* @__PURE__ */ import_react.default.createElement("summary", null, "原生目标"), /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-objective" }, goal.objective)), r.reportOnly && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, "本任务后续只读。新命令、写入和委派已受限，先前发出的操作和已有后台任务可能继续。"), r.adjusted > 0 && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, "本任务已收到 ", r.adjusted, " 条用户调整。"), r.team && /* @__PURE__ */ import_react.default.createElement(Team, { run: r }), r.repeated && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-warn" }, r.failedTool, " 已连续 ", r.failures, " 轮出现同样的失败。", r.pauseReason === "repeat" ? "已停止自动尝试，请补充条件后在原生目标栏恢复。" : "再有一轮相同失败将暂停。"), r.waits?.map((w) => /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-line pl-wait", key: w.id }, /* @__PURE__ */ import_react.default.createElement("span", null, w.type === "job" ? "后台作业 " + w.jobId.slice(-6) : "等待外部状态或新消息", " · 预计 ", preciseTime(w.until), " 复查"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", disabled: !canAct, onClick: () => action("wake", { waitId: w.id }), title: "仅打断本次等待，继续检查可能调用模型" }, "立即检查"))), r.checks?.length > 0 && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-checks" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-heading" }, /* @__PURE__ */ import_react.default.createElement("b", null, "严格验收"), /* @__PURE__ */ import_react.default.createElement("span", null, checkSummary(r))), r.checks.map((c) => /* @__PURE__ */ import_react.default.createElement("div", { key: c.id, className: "pl-result", "data-check": c.state }, /* @__PURE__ */ import_react.default.createElement("code", null, CHECKS[c.id]), /* @__PURE__ */ import_react.default.createElement("span", { className: "pl-note" }, c.jobId ? "作业 " + c.jobId.slice(-6) + " · #" + c.seq : "", c.exitCode != null ? " · 退出码 " + c.exitCode : ""), /* @__PURE__ */ import_react.default.createElement("b", null, checkLabels[c.state]))), r.pauseReason === "verification" ? /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-warn" }, "缺少通过证据，已暂停。请核对命令和项目目录，再从原生目标栏手动恢复，或结束持续模式。") : r.denied > 0 && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, "已拦截 ", r.denied, " 次未达标的完成请求。", managed ? "再次未达标就提交完成会暂停。" : ""), r.checks.some((c) => c.state === "unknown") && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, "无法确认本地作业、退出码或变更监控状态，请核对后复验。"), r.workspaceChanged && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-warn" }, "工作目录已换，请结束本次持续模式并在新目录重新关联目标。"), r.checks.some((c) => c.state === "stale") && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, "工作区、目标或会话状态有变化，旧结果需重新验证。")), r.unsaved && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-warn" }, "记录未保存，已请求停止。请核对原生目标，避免重复提交。"), r.expired && !r.unsaved && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-line" }, /* @__PURE__ */ import_react.default.createElement(NumberField, { value: extension, set: setExtension }), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", disabled: !canAct, onClick: () => action("extend", { minutes: extension }) }, "增加时间"), /* @__PURE__ */ import_react.default.createElement("span", { className: "pl-note" }, "增加后需手动恢复")), managed && r.round >= r.cap && goal?.phase === "blocked" && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-warn" }, "轮次已用完。请先在 DSH 中调整目标上限，或结束本次任务。"), /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-heading" }, /* @__PURE__ */ import_react.default.createElement("b", null, "执行记录"), /* @__PURE__ */ import_react.default.createElement("span", { className: failures ? "pl-warn" : "" }, failures ? "历史作业未通过 " + failures : done ? "作业通过 " + done : "暂无作业结果")), r.jobs.map((j) => /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-line pl-job", key: j.id }, /* @__PURE__ */ import_react.default.createElement("span", { className: "pl-mono", title: j.id }, j.kind, " · ", j.id.slice(-6)), /* @__PURE__ */ import_react.default.createElement("span", null, jobOutcome(j)), j.state === "running" && current && /* @__PURE__ */ import_react.default.createElement("button", { type: "button", disabled: !canAct, onClick: () => setConfirm({ kind: "kill", jobId: j.id }) }, "终止后台任务"))), r.evidence.length > 0 && /* @__PURE__ */ import_react.default.createElement("ol", { className: "pl-log", "aria-label": "最近的工具结果" }, r.evidence.slice().reverse().map((e) => /* @__PURE__ */ import_react.default.createElement("li", { key: e.seq }, /* @__PURE__ */ import_react.default.createElement("span", null, e.round ? "自动 " + e.round : "首轮"), /* @__PURE__ */ import_react.default.createElement("span", { className: "pl-mono" }, e.name), /* @__PURE__ */ import_react.default.createElement("span", { className: e.ok || e.manualWake ? "" : "pl-warn" }, e.manualWake ? "已唤醒" : e.ok ? "已返回" : "失败"), /* @__PURE__ */ import_react.default.createElement("span", null, "#", e.seq)))), r.steps > 0 && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, r.team ? "主会话 · " : "", "模型回复 ", r.steps, " 次", r.tokens ? " · " + r.tokens.toLocaleString() + " tokens" : "", r.cacheRead ? " · 缓存读取 " + r.cacheRead.toLocaleString() : ""), /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-note" }, "退出码只证明对应命令的结果。工具返回或目标完成不代表全部验收通过。")), managed && !confirm && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-line pl-actions pl-footer" }, !r.reportOnly && /* @__PURE__ */ import_react.default.createElement("button", { type: "button", disabled: !canAct, onClick: () => setConfirm({ kind: "restrict" }) }, "切换为只读"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "pl-danger", disabled: !canAct, onClick: () => setConfirm({ kind: "end" }) }, "结束持续模式")), confirm && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-confirm pl-footer", role: "group", "aria-label": "确认操作" }, /* @__PURE__ */ import_react.default.createElement("span", null, confirm.kind === "kill" ? "请求终止后台任务 " + confirm.jobId.slice(-6) + "，不结束目标。" : confirm.kind === "restrict" ? "本次任务后续只读，不能切回写入。" + (r.team ? "将中止成员，无法再自动通过审查。" : "") + "已发出的操作可能继续。" : "停止自动推进并保留原目标。已有后台任务会继续运行。"), /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-line" }, /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => setConfirm(null) }, "取消"), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "pl-primary", disabled: !canAct, onClick: () => action(confirm.kind, confirm.jobId ? { jobId: confirm.jobId } : {}) }, confirm.kind === "kill" ? "确认终止" : confirm.kind === "restrict" ? "确认只读" : "确认结束"))));
}
function apply(ctx) {
  let models = /* @__PURE__ */ new WeakMap();
  function modelFor(id) {
    let binding = ctx.sessions.binding(id);
    if (!binding) throw new Error("原会话已关闭。");
    return models.has(binding) || models.set(binding, makeModel(ctx, binding)), models.get(binding);
  }
  function useModel({ sessionId, useProjection }) {
    let model = modelFor(sessionId), view = (0, import_react.useSyncExternalStore)(model.subscribe, model.snapshot), goal = useProjection("goal")?.goal, r = view.data?.run, owned = active(r) && r.goalId === goal?.id, armed = !!view.data?.armed;
    return { model, view, goal, r, owned, armed };
  }
  function Option(props) {
    let { model, view, goal, r, owned, armed } = useModel(props), directory = ctx.modelDirectories.directoryFor(props.sessionId), state = (0, import_react.useSyncExternalStore)(directory.store.subscribe, directory.store.getSnapshot), { choices, index, title, hasEffort, defaultEffort, selected } = effortState(state), [preview, setPreview] = (0, import_react.useState)(null), rail = (0, import_react.useRef)(null), link = !!(goal && goal.phase !== "complete" && !owned && !armed), on = owned || armed, locked = props.locked || view.busy, current = preview ?? index, adjustable = !on && choices.length > 1;
    (0, import_react.useLayoutEffect)(() => {
      if (!hasEffort) return;
      let native = rail.current?.closest("[data-model-menu]")?.querySelector(":scope > button:first-of-type:has([data-model-id]) + button[role=menuitem]:not([data-model-menu-pane])");
      if (!native) return;
      let disabled = native.disabled;
      return native.disabled = !0, native.dataset.plEffort = "", () => {
        delete native.dataset.plEffort, native.disabled = disabled;
      };
    }, [hasEffort]);
    let change = async (effort) => {
      if (!(locked || on || !hasEffort || selected === effort || !state.current))
        try {
          let result = await directory.select(selectionFor(state.current, effort));
          result.ok || props.reportFailure(result.error?.message || "无法切换推理等级。");
        } catch {
          props.reportFailure("切换推理等级失败，请核对模型设置。");
        }
    }, click = async () => {
      if (!locked)
        try {
          armed ? await model.unarm(!1) : link ? (props.dismiss(), model.update({ linking: !0, expanded: !0, error: "", dismissed: null }), await model.refresh()) : owned ? await model.mutate("end", statusKey(goal, r)) : await model.arm(void 0, !1);
        } catch (e) {
          props.reportFailure(e.message);
        }
    }, hint = owned ? "关闭持续模式并暂停目标，已有后台任务会继续运行" : armed ? "关闭持续模式" : link ? "关联当前目标" : "持续模式 · 开启后可能消耗更多用量", step = (event) => {
      if (!adjustable || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      let next = event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1 : Math.min(choices.length - 1, Math.max(0, index + (event.key === "ArrowLeft" ? -1 : 1)));
      change(choices[next].id);
    };
    return /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-picker", "data-on": on }, /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-caption" }, /* @__PURE__ */ import_react.default.createElement("svg", { "aria-hidden": "true", viewBox: "0 0 20 20", width: "16", height: "16", fill: "currentColor" }, /* @__PURE__ */ import_react.default.createElement("path", { d: "M11.1 1.1a.85.85 0 0 1 1.5.7L11.4 8h4.2a.85.85 0 0 1 .65 1.4l-8 9.4a.85.85 0 0 1-1.48-.72L8.1 12H4a.85.85 0 0 1-.68-1.37z" })), /* @__PURE__ */ import_react.default.createElement("strong", { "aria-live": "polite" }, on ? label : choices[preview]?.name ?? title), /* @__PURE__ */ import_react.default.createElement(
      "button",
      {
        type: "button",
        className: "pl-reset",
        role: "menuitem",
        "aria-label": on ? "关闭持续模式" : "恢复默认推理等级",
        disabled: locked || !on && (!hasEffort || defaultEffort === selected),
        title: on ? hint : "恢复默认推理等级",
        onClick: on ? click : () => change(defaultEffort)
      },
      /* @__PURE__ */ import_react.default.createElement("svg", { "aria-hidden": "true", viewBox: "0 0 20 20", width: "16", height: "16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ import_react.default.createElement("path", { d: "M3.6 3.2v4.6h4.6M3.8 7.5a6.6 6.6 0 1 1 .1 5.4" }))
    )), /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-rail", ref: rail }, on ? /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-stars", "aria-hidden": "true" }) : adjustable ? /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-range", style: { "--pl-fill": Math.max(current, 0) * 100 / (choices.length - 1) + "%" } }, /* @__PURE__ */ import_react.default.createElement("div", { "aria-hidden": "true", className: "pl-stops" }, choices.map((choice, i) => /* @__PURE__ */ import_react.default.createElement("i", { key: i, "data-selected": current === i }))), /* @__PURE__ */ import_react.default.createElement(
      "input",
      {
        type: "range",
        "aria-label": "推理等级",
        min: "0",
        max: choices.length - 1,
        step: "1",
        "aria-disabled": locked,
        value: Math.max(0, current),
        "aria-valuetext": choices[current]?.name ?? title,
        onKeyDown: step,
        onChange: (e) => {
          if (locked) return;
          let i = e.target.valueAsNumber;
          e.target.matches(":active") ? setPreview(i) : change(choices[i].id);
        },
        onPointerCancel: () => setPreview(null),
        onBlur: () => setPreview(null),
        onPointerUp: (e) => {
          setPreview(null), change(choices[e.currentTarget.valueAsNumber].id);
        }
      }
    )) : /* @__PURE__ */ import_react.default.createElement("span", { className: "pl-hint" }, link ? "关联当前目标" : "持续模式"), /* @__PURE__ */ import_react.default.createElement(
      "button",
      {
        type: "button",
        className: "pl-infinity",
        role: link ? "menuitem" : "switch",
        onKeyDown: step,
        "aria-label": label,
        "aria-checked": link ? void 0 : on,
        "aria-disabled": locked,
        title: hint,
        onClick: click
      },
      /* @__PURE__ */ import_react.default.createElement(InfinityMark, null)
    )));
  }
  function Dock(props) {
    let { model, view, goal, r, owned, armed } = useModel(props), { busy, data, offline, expanded } = view, track = shouldRefresh(data);
    (0, import_react.useEffect)(() => {
      model.refresh();
    }, [model, goal?.id, goal?.revision, r?.runId]), (0, import_react.useEffect)(() => {
      if (!track) return;
      let timer = setInterval(() => {
        document.hidden || model.refresh();
      }, 1e3);
      return () => clearInterval(timer);
    }, [track, model]), (0, import_react.useEffect)(() => {
      let refresh = () => {
        document.hidden || model.refresh();
      };
      document.addEventListener("visibilitychange", refresh);
      let off = ctx.on("connection/reset", refresh);
      return () => {
        off(), document.removeEventListener("visibilitychange", refresh);
      };
    }, [model]);
    let linking = view.linking && goal && goal.phase !== "complete" && !owned && !armed, setup = armed || linking, visible = r && r.runId !== view.dismissed && (r.goalId === goal?.id || r.jobs.some(openJob) || r.end === "cleared");
    if (!setup && !visible)
      return view.error ? /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-dock" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-card" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-warn pl-banner pl-line", role: "alert" }, /* @__PURE__ */ import_react.default.createElement("span", null, view.error), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "pl-x", onClick: () => model.update({ error: "" }), "aria-label": "关闭提示" }, "×")))) : null;
    let status = armed ? label : linking ? "关联现有目标" : runTitle(data), extra = armed ? data.armed.reportOnly : !linking && r.reportOnly, close = () => {
      armed ? model.unarm().catch(ignore) : model.update({ linking: !1, expanded: !1, dismissed: r?.runId, error: "" });
    }, toggle = () => {
      let change = { expanded: !expanded };
      if (armed && expanded) {
        let { minutes, rounds, reportOnly, checks = [], teamMode = "off" } = data.armed;
        change.settings = { minutes, rounds, reportOnly, checks, teamMode };
      }
      model.update(change);
    }, detail = expanded || view.error || offline;
    return /* @__PURE__ */ import_react.default.createElement(
      "section",
      {
        className: "pl-dock",
        "aria-label": "持续模式控制",
        "data-managed": owned ? "true" : "false",
        "data-expanded": !!detail,
        "data-state": armed ? "ready" : linking ? "link" : r.end || "live",
        onKeyDown: (e) => {
          e.key === "Escape" && expanded && (e.stopPropagation(), toggle());
        }
      },
      detail && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-card" }, offline && /* @__PURE__ */ import_react.default.createElement("div", { role: "status", className: "pl-warn pl-banner" }, "状态可能已过期。", /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: () => model.refresh() }, "重新连接")), view.error && /* @__PURE__ */ import_react.default.createElement("div", { role: "alert", className: "pl-warn pl-banner" }, view.error), expanded && /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-head" }, /* @__PURE__ */ import_react.default.createElement("b", null, setup ? linking ? "关联持续模式" : "持续模式设置" : "持续模式详情"), /* @__PURE__ */ import_react.default.createElement("span", { className: "pl-budget" }, linking ? phaseLabel[goal.phase] : armed ? "发送后开始计时" : "自动轮次 " + r.round + " / " + r.cap + (r.end || r.expired ? "" : " · 剩余 " + elapsed(r.deadline - data.now))), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "pl-x", "aria-label": "收起", onClick: toggle }, "×")), expanded && (setup ? /* @__PURE__ */ import_react.default.createElement(Setup, { model, view, goal, linking }) : /* @__PURE__ */ import_react.default.createElement(Details, { key: r.runId, model, view, goal }))),
      /* @__PURE__ */ import_react.default.createElement("div", { className: "pl-pill" }, /* @__PURE__ */ import_react.default.createElement(
        "button",
        {
          type: "button",
          "aria-expanded": expanded,
          className: "pl-open",
          onClick: toggle,
          "aria-label": setup ? "持续模式设置" : "持续模式详情",
          title: setup ? "持续模式设置" : "持续模式详情与原生目标控制"
        },
        /* @__PURE__ */ import_react.default.createElement(InfinityMark, null),
        /* @__PURE__ */ import_react.default.createElement("strong", { "aria-live": "polite" }, status),
        !linking && /* @__PURE__ */ import_react.default.createElement(Clock, { data, setup, offline }),
        extra && /* @__PURE__ */ import_react.default.createElement("span", { className: "pl-tag" }, "只读"),
        armed && data.armed.teamMode && data.armed.teamMode !== "off" && /* @__PURE__ */ import_react.default.createElement("span", { className: "pl-tag" }, MODES[data.armed.teamMode]),
        armed && data.armed.checks?.length > 0 && /* @__PURE__ */ import_react.default.createElement("span", { className: "pl-tag" }, "严格验收 · ", data.armed.checks.length),
        !setup && !r.checks?.length && r.jobs.some(failedJob) && /* @__PURE__ */ import_react.default.createElement("span", { className: "pl-warn" }, "有未通过项"),
        /* @__PURE__ */ import_react.default.createElement("svg", { "aria-hidden": "true", className: "pl-chevron", width: "12", height: "12", viewBox: "0 0 12 12", fill: "none" }, /* @__PURE__ */ import_react.default.createElement("path", { stroke: "currentColor", strokeWidth: "1.4", strokeLinecap: "round", strokeLinejoin: "round", d: "m3 7.5 3-3 3 3" }))
      ), (setup || r?.end) && /* @__PURE__ */ import_react.default.createElement(
        "button",
        {
          type: "button",
          className: "pl-dismiss",
          disabled: busy,
          "aria-label": armed ? "关闭持续模式" : "收起持续模式记录",
          onClick: close
        },
        "×"
      ))
    );
  }
  ctx.effect(() => {
    let style = document.createElement("style");
    return style.textContent = styles_default, document.head.append(style), () => style.remove();
  }, "persistent-lab.theme");
  for (let [name2, Component, order] of [["conversation.input.model.options", Option, -20], ["conversation.input.dock", Dock, 15]])
    ctx.effect(() => ctx.slots.inject(name2, () => ctx.slots.register({ name: name2, id: "persistent-lab", order }, Component)), name2);
}

return module.exports;
} });
