import React, {useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore} from 'react'
import {CHECKS, MAX, MEMBERS, MODES, ROLES} from '../shared.mjs'
import {makeModel,duration,label,runTitle,jobOutcome,checkLabels,checkSummary,shouldRefresh} from './session.mjs'
import {effortState,selectionFor} from './effort.mjs'
import css from './styles.css'

export const name = 'persistent-lab-client'
export const inject = ['slots','connection','sessions','conversation','modelDirectories']

const active = run=>Boolean(run && !run.end)
const openJob = j=>['running','stopping'].includes(j.state)
const failedJob = j=>j.state==='failed' || (j.state==='completed' && j.exitCode!=null && j.exitCode!==0)
const ignore = ()=>{}
const time = ms=>new Date(ms).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})
const preciseTime = ms=>new Date(ms).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})
const elapsed = ms => ms<60000 ? Math.max(0,Math.ceil(ms/1000))+' 秒' : Math.ceil(ms/60000)+' 分钟'
const statusKey = (g,r) => ({id:g.id,revision:g.revision,runId:r.runId})
const phaseLabel = {active:'进行中',paused:'已暂停',blocked:'受阻'}

function InfinityMark() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.05" strokeLinecap="round">
    <path d="M12 12C9.55 8.7 8.03 6.9 5.83 6.9a5.1 5.1 0 0 0 0 10.2C10.45 17.1 13.55 6.9 18.17 6.9a5.1 5.1 0 0 1 0 10.2c-2.2 0-3.72-1.8-6.17-5.1Z"/>
  </svg>
}
function Clock({data,setup,offline}) {
  const [value,set]=useState('00:00')
  useLayoutEffect(()=>{
    if (setup) {set('00:00');return}
    const {run,now,received}=data
    let timer
    const tick=()=>{
      const delta=offline?0:Math.max(0,performance.now()-received)
      const at=run.stoppedAt??Math.min(run.deadline,now+delta)
      const total=Math.max(0,at-run.start)
      set(duration(total))
      if (!run.stoppedAt && !offline && at<run.deadline)
        timer=setTimeout(tick,Math.ceil(1000-total%1000))
    }
    tick()
    return ()=>clearTimeout(timer)
  },[data,setup,offline])
  return <time role="timer" aria-label="持续时间">{value}</time>
}

function NumberField({kind='minutes',value,set}) {
  const unit=kind==='minutes'?'分钟':'轮'
  return <label className="pl-field">
    <span>{kind==='minutes'?'时间上限':'自动轮次'}</span>
    <input type="number" min="1" max={MAX[kind]} step="1" inputMode="numeric"
      value={value || ''} onChange={e=>set(e.target.valueAsNumber || 0)}/>
    <span>{unit}</span>
  </label>
}

function Setup({model,view,goal,linking}) {
  const {settings,busy}=view
  const change = patch=>model.update({settings:{...settings,...patch},error:''})
  return <><div className="pl-body">
    {linking && <div className="pl-copy">关联现有目标后，保留已用轮次和当前状态，计时从关联时开始。请在原目标栏手动恢复。</div>}
    <div className="pl-line pl-settings">
      <NumberField value={settings.minutes} set={minutes=>change({minutes})}/>
      {!linking && <NumberField kind="rounds" value={settings.rounds} set={rounds=>change({rounds})}/>}
      <label className="pl-check"><input type="checkbox" checked={settings.reportOnly} onChange={e=>change({reportOnly:e.target.checked,checks:[],teamMode:'off'})}/>只读</label>
    </div>
    <div className="pl-note">先到上限即停止自动推进，等待和暂停也计时。一个轮次可能调用模型多次。</div>
    {!settings.reportOnly && <div className="pl-checks">
      <label className="pl-field">协作方式
        <select aria-label="协作方式" value={settings.teamMode} disabled={busy} onChange={e=>change({teamMode:e.target.value})}>
          {Object.entries(MODES).map(([key,title])=><option key={key} value={key}>{title}</option>)}
        </select>
      </label>
      <div className="pl-note">{settings.teamMode==='off'?'持续模式默认不加派成员。开启审查或协作会额外调用模型。':
        <>{settings.teamMode==='team'?'两名只读成员先并行分析，主会话执行，最后交给独立审查员。':'交付前由新的只读审查员独立核对本地文件。'}
        最多 {MEMBERS.reviews} 次审查，每名成员最多 {MEMBERS.steps} 步、{MEMBERS.seconds} 秒。额外消耗模型额度，未通过会拦截完成。</>}</div>
    </div>}
    {!settings.reportOnly && <div className="pl-checks">
      <div className="pl-line">
        <label className="pl-field">严格验收
          <select value="" aria-label="添加验收命令" disabled={busy||settings.checks.length>=MAX.checks}
            onChange={e=>{const id=e.target.value;if(id)change({checks:[...settings.checks,id]})}}>
            <option value="">{settings.checks.length===MAX.checks?'已选满 3 项':settings.checks.length?'再选一项':'仅记录结果（默认）'}</option>
            {Object.entries(CHECKS).filter(([id])=>!settings.checks.includes(id)).map(([id,cmd])=><option key={id} value={id}>{cmd}</option>)}
          </select>
        </label>
        {settings.checks.map(id=><button type="button" key={id} className="pl-chip" aria-label={'移除 '+CHECKS[id]}
          onClick={()=>change({checks:settings.checks.filter(x=>x!==id)})}>{CHECKS[id]} ×</button>)}
      </div>
      <div className="pl-note">{settings.checks.length?
        '只选你信任的项目命令。由 DSH 依照原有权限执行，全部通过后模型才能提交完成。运行期间观察本地项目变更，修改后需复验。':
        '可选 1 至 3 条命令作为完成条件。不选时仅展示已有结果。'}</div>
    </div>}
    {settings.reportOnly && <div className="pl-note">仅允许查询目标、读取、搜索、查看已有任务和汇报完成或受阻。不会撤销已发出的操作。</div>}
  </div>
    {!linking && <div className="pl-line pl-actions pl-footer">
      <button className="pl-primary" type="button" disabled={busy} onClick={()=>model.arm(settings).catch(ignore)}>保存设置</button>
    </div>}
    {linking && <div className="pl-line pl-footer">
      <button className="pl-primary" type="button" disabled={busy} onClick={()=>model.link(goal).catch(ignore)}>确认关联</button>
      <button className="pl-link" type="button" onClick={()=>model.update({linking:false,expanded:false,error:''})}>取消</button>
    </div>}
  </>
}

const reviewProblems={
  unavailable:'无法启动只读成员。请核对 DSH 的委派权限、深度和独立子智能体配置。',
  capacity:'DSH 空闲成员名额不足。请等待已有任务结束。',
  workspace:'无法监控原项目目录。请结束持续模式并重新选择本地项目。',
  changed:'输入或文件有变化，旧结论已失效。',
  interrupted:'成员已中止，未采纳中止后的结论。',
  limit:'本次审查次数已用完。请手动核对，或结束后重新关联目标。',
  unverified:'无法取得有效证据。请查看成员状态或在 DSH 中检查原始记录。',
  issues:'审查发现问题，请核对下方建议并修正。',
  readonly:'已停止委派。只读期间不能补做审查或自动提交完成。',
}
const memberStates={running:'工作中',pass:'通过',issues:'发现问题',uncertain:'证据不足',failed:'调用失败',
  denied:'越权已拦截',limit:'达到步数上限',timeout:'超时',stopped:'已中止',stale:'已失效'}
function Team({run}) {
  const {mode,members,problem}=run.team
  const reviews=members.filter(m=>m.role==='review').length
  const tokens=members.reduce((n,m)=>n+m.tokens,0)
  return <div className="pl-checks pl-team">
    <div className="pl-heading"><b>{MODES[mode]}</b><span>审查 {reviews} / {MEMBERS.reviews} 次</span></div>
    {problem && <div className="pl-warn">{reviewProblems[problem]}</div>}
    {members.map(({role,state,reads,steps,note,tokens},i)=><details key={i} className="pl-member" data-outcome={state}>
      <summary><span>{ROLES[role]}{role==='review' && i>0 && members[i-1].role==='review'?' · 复审':''}</span>
        <span className="pl-note">{steps} 步 · 读取 {reads} 次</span>
        <b>{state==='pass'&&role!=='review'?'已分析':memberStates[state]}</b>
      </summary>
      {note?<div className="pl-finding">
        <div>{note.summary}</div>
        {note.comparisons && <div className="pl-comparisons">{note.comparisons.map((c,j)=>
          <span key={j} className={c.matches?'':'pl-warn'}>{c.name} · {c.matches?c.actual:'预期 '+c.expected+'，实际 '+c.actual}</span>
        )}</div>}
        {note.citation && <div><code>{note.citation}</code> · {note.evidence}</div>}
        {note.suggestion && <div>建议 · {note.suggestion}</div>}
      </div>:<div className="pl-note">{state==='running'?'正在核对本地文件。':'无可展示的依据。详细内容可在 DSH 子会话中查看。'}</div>}
      <div className="pl-note">{role==='review'?'独立复核':'分析建议'} · {tokens.toLocaleString()} tokens</div>
    </details>)}
    <div className="pl-note">{members.length?'成员只读 · 成员用量 '+tokens.toLocaleString()+' tokens · 含主会话共 '+(run.tokens+tokens).toLocaleString()+' tokens':
      '交付前将由独立审查员核对本地文件。'}</div>
    {run.pauseReason==='review' && <div className="pl-note">{reviews>=MEMBERS.reviews || run.reportOnly || run.workspaceChanged?'不再自动重试。可结束持续模式，手动处理原目标。':'核对后可从原生目标栏手动恢复。'}</div>}
  </div>
}

function Details({model,view,goal}) {
  const {run:r,now}=view.data
  const [confirm,setConfirm]=useState(null)
  const [extension,setExtension]=useState(30)
  const managed = active(r)
  const current = r.goalId===goal?.id && r.revision===goal?.revision
  const canAct = !view.busy && !view.offline && current
  const left = r.deadline - (r.stoppedAt??now)
  const fraction = Math.min(100,Math.max(0,100-100*left/(r.deadline-r.start)))
  const action = (name,extra={})=>{
    if (!canAct) return
    setConfirm(null)
    model.mutate(name,{...statusKey(goal,r),...extra}).catch(ignore)
  }
  const done = r.jobs.filter(j=>j.state==='completed' && j.exitCode===0).length
  const failures = r.jobs.filter(failedJob).length
  return <><div className="pl-body">
    <div className="pl-timing">
      <span>{time(r.start)} 开始</span>
      <div className="pl-track"><i style={{width:fraction+'%'}}/></div>
      <span>{time(r.stoppedAt??r.deadline)} {r.stoppedAt?'结束':'截止'}</span>
    </div>
    {current && goal.objective && <details className="pl-goal"><summary>原生目标</summary><div className="pl-objective">{goal.objective}</div></details>}
    {r.reportOnly && <div className="pl-note">本任务后续只读。新命令、写入和委派已受限，先前发出的操作和已有后台任务可能继续。</div>}
    {r.adjusted>0 && <div className="pl-note">本任务已收到 {r.adjusted} 条用户调整。</div>}
    {r.team && <Team run={r}/>}
    {r.repeated && <div className="pl-warn">{r.failedTool} 已连续 {r.failures} 轮出现同样的失败。{r.pauseReason==='repeat'?'已停止自动尝试，请补充条件后在原生目标栏恢复。':'再有一轮相同失败将暂停。'}</div>}
    {r.waits?.map(w=><div className="pl-line pl-wait" key={w.id}>
      <span>{w.type==='job'?'后台作业 '+w.jobId.slice(-6):'等待外部状态或新消息'} · 预计 {preciseTime(w.until)} 复查</span>
      <button type="button" disabled={!canAct} onClick={()=>action('wake',{waitId:w.id})} title="仅打断本次等待，继续检查可能调用模型">立即检查</button>
    </div>)}
    {r.checks?.length>0 && <div className="pl-checks">
      <div className="pl-heading"><b>严格验收</b><span>{checkSummary(r)}</span></div>
      {r.checks.map(c=><div key={c.id} className="pl-result" data-check={c.state}>
        <code>{CHECKS[c.id]}</code>
        <span className="pl-note">{c.jobId?'作业 '+c.jobId.slice(-6)+' · #'+c.seq:''}{c.exitCode!=null?' · 退出码 '+c.exitCode:''}</span>
        <b>{checkLabels[c.state]}</b>
      </div>)}
      {r.pauseReason==='verification'?<div className="pl-warn">缺少通过证据，已暂停。请核对命令和项目目录，再从原生目标栏手动恢复，或结束持续模式。</div>:
        r.denied>0 && <div className="pl-note">已拦截 {r.denied} 次未达标的完成请求。{managed?'再次未达标就提交完成会暂停。':''}</div>}
      {r.checks.some(c=>c.state==='unknown') && <div className="pl-note">无法确认本地作业、退出码或变更监控状态，请核对后复验。</div>}
      {r.workspaceChanged && <div className="pl-warn">工作目录已换，请结束本次持续模式并在新目录重新关联目标。</div>}
      {r.checks.some(c=>c.state==='stale') && <div className="pl-note">工作区、目标或会话状态有变化，旧结果需重新验证。</div>}
    </div>}
    {r.unsaved && <div className="pl-warn">记录未保存，已请求停止。请核对原生目标，避免重复提交。</div>}
    {r.expired && !r.unsaved && <div className="pl-line">
      <NumberField value={extension} set={setExtension}/>
      <button type="button" disabled={!canAct} onClick={()=>action('extend',{minutes:extension})}>增加时间</button>
      <span className="pl-note">增加后需手动恢复</span>
    </div>}
    {managed && r.round>=r.cap && goal?.phase==='blocked' && <div className="pl-warn">轮次已用完。请先在 DSH 中调整目标上限，或结束本次任务。</div>}
    <div className="pl-heading"><b>执行记录</b><span className={failures?'pl-warn':''}>{failures?'历史作业未通过 '+failures:done?'作业通过 '+done:'暂无作业结果'}</span></div>
    {r.jobs.map(j=><div className="pl-line pl-job" key={j.id}>
      <span className="pl-mono" title={j.id}>{j.kind} · {j.id.slice(-6)}</span>
      <span>{jobOutcome(j)}</span>
      {j.state==='running' && current && <button type="button" disabled={!canAct} onClick={()=>setConfirm({kind:'kill',jobId:j.id})}>终止后台任务</button>}
    </div>)}
    {r.evidence.length>0 && <ol className="pl-log" aria-label="最近的工具结果">
      {r.evidence.slice().reverse().map(e=><li key={e.seq}>
        <span>{e.round?`自动 `+e.round:`首轮`}</span><span className="pl-mono">{e.name}</span>
        <span className={e.ok||e.manualWake?'':'pl-warn'}>{e.manualWake?'已唤醒':e.ok?'已返回':'失败'}</span><span>#{e.seq}</span>
      </li>)}
    </ol>}
    {r.steps>0 && <div className="pl-note">{r.team?'主会话 · ':''}模型回复 {r.steps} 次{r.tokens?' · '+r.tokens.toLocaleString()+' tokens':''}{r.cacheRead?' · 缓存读取 '+r.cacheRead.toLocaleString():''}</div>}
    <div className="pl-note">退出码只证明对应命令的结果。工具返回或目标完成不代表全部验收通过。</div>
  </div>
    {managed && !confirm && <div className="pl-line pl-actions pl-footer">
      {!r.reportOnly && <button type="button" disabled={!canAct} onClick={()=>setConfirm({kind:'restrict'})}>切换为只读</button>}
      <button type="button" className="pl-danger" disabled={!canAct} onClick={()=>setConfirm({kind:'end'})}>结束持续模式</button>
    </div>}
    {confirm && <div className="pl-confirm pl-footer" role="group" aria-label="确认操作">
      <span>{confirm.kind==='kill'?'请求终止后台任务 '+confirm.jobId.slice(-6)+'，不结束目标。':
        confirm.kind==='restrict'?'本次任务后续只读，不能切回写入。'+(r.team?'将中止成员，无法再自动通过审查。':'')+'已发出的操作可能继续。':
        '停止自动推进并保留原目标。已有后台任务会继续运行。'}</span>
      <div className="pl-line">
        <button type="button" onClick={()=>setConfirm(null)}>取消</button>
        <button type="button" className="pl-primary" disabled={!canAct} onClick={()=>action(confirm.kind,confirm.jobId?{jobId:confirm.jobId}:{})}>
          {confirm.kind==='kill'?'确认终止':confirm.kind==='restrict'?'确认只读':'确认结束'}</button>
      </div>
    </div>}
  </>
}

export function apply(ctx) {
  const models = new WeakMap()
  function modelFor(id) {
    const binding=ctx.sessions.binding(id)
    if (!binding) throw new Error('原会话已关闭。')
    if (!models.has(binding)) models.set(binding,makeModel(ctx,binding))
    return models.get(binding)
  }
  function useModel({sessionId,useProjection}) {
    const model=modelFor(sessionId)
    const view=useSyncExternalStore(model.subscribe,model.snapshot)
    const goal=useProjection('goal')?.goal
    const r=view.data?.run
    const owned=active(r) && r.goalId===goal?.id
    const armed=Boolean(view.data?.armed)
    return {model,view,goal,r,owned,armed}
  }
  function Option(props) {
    const {model,view,goal,r,owned,armed}=useModel(props)
    const directory=ctx.modelDirectories.directoryFor(props.sessionId)
    const state=useSyncExternalStore(directory.store.subscribe,directory.store.getSnapshot)
    const {choices,index,title,hasEffort,defaultEffort,selected}=effortState(state)
    const [preview,setPreview]=useState(null)
    const rail=useRef(null)
    const link=Boolean(goal && goal.phase!=='complete' && !owned && !armed)
    const on=owned||armed
    const locked=props.locked||view.busy
    const current=preview??index
    const adjustable=!on && choices.length>1
    // Only replace the matching rc.3/4 effort row. Disabled rows stay out of
    // DSH's arrow-key traversal. Restore the original when leaving the root pane.
    useLayoutEffect(()=>{
      if (!hasEffort) return
      const surface=rail.current?.closest('[data-model-menu]')
      const native=surface?.querySelector(':scope > button:first-of-type:has([data-model-id]) + button[role=menuitem]:not([data-model-menu-pane])')
      if (!native) return
      const disabled=native.disabled
      native.disabled=true
      native.dataset.plEffort=''
      return ()=>{delete native.dataset.plEffort;native.disabled=disabled}
    },[hasEffort])
    const change=async effort=>{
      if (locked||on||!hasEffort||selected===effort||!state.current) return
      try {
        const result=await directory.select(selectionFor(state.current,effort))
        if (!result.ok) props.reportFailure(result.error?.message||'无法切换推理等级。')
      } catch {props.reportFailure('切换推理等级失败，请核对模型设置。')}
    }
    const click=async()=>{
      if (locked) return
      try {
        if (armed) await model.unarm(false)
        else if (link) {
          props.dismiss()
          model.update({linking:true,expanded:true,error:'',dismissed:null})
          await model.refresh()
        } else if (owned) {
          await model.mutate('end',statusKey(goal,r))
        } else await model.arm(undefined,false)
      } catch(e) {props.reportFailure(e.message)}
    }
    const hint=owned?'关闭持续模式并暂停目标，已有后台任务会继续运行':armed?'关闭持续模式':
      link?'关联当前目标':'持续模式 · 开启后可能消耗更多用量'
    const step=event=>{
      if (!adjustable || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return
      event.preventDefault()
      const next=event.key==='Home'?0:event.key==='End'?choices.length-1:
        Math.min(choices.length-1,Math.max(0,index+(event.key==='ArrowLeft'?-1:1)))
      void change(choices[next].id)
    }
    return <div className="pl-picker" data-on={on}>
      <div className="pl-caption">
        <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="currentColor"><path d="M11.1 1.1a.85.85 0 0 1 1.5.7L11.4 8h4.2a.85.85 0 0 1 .65 1.4l-8 9.4a.85.85 0 0 1-1.48-.72L8.1 12H4a.85.85 0 0 1-.68-1.37z"/></svg>
        <strong aria-live="polite">{on?label:choices[preview]?.name??title}</strong>
        <button type="button" className="pl-reset" role="menuitem" aria-label={on?'关闭持续模式':'恢复默认推理等级'}
            disabled={locked||(!on&&(!hasEffort||defaultEffort===selected))}
            title={on?hint:'恢复默认推理等级'} onClick={on?click:()=>change(defaultEffort)}>
          <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3.6 3.2v4.6h4.6M3.8 7.5a6.6 6.6 0 1 1 .1 5.4"/>
          </svg>
        </button>
      </div>
      <div className="pl-rail" ref={rail}>
        {on?<div className="pl-stars" aria-hidden="true"/>:adjustable?
          <div className="pl-range" style={{'--pl-fill':(Math.max(current,0)*100/(choices.length-1))+'%'}}>
            <div aria-hidden="true" className="pl-stops">{choices.map((choice,i)=><i key={i} data-selected={current===i}/>)}</div>
            <input type="range" aria-label="推理等级" min="0" max={choices.length-1} step="1"
              aria-disabled={locked} value={Math.max(0,current)} aria-valuetext={choices[current]?.name??title}
              onKeyDown={step}
              onChange={e=>{if(locked)return;const i=e.target.valueAsNumber;if (e.target.matches(':active')) setPreview(i);else void change(choices[i].id)}}
              onPointerCancel={()=>setPreview(null)} onBlur={()=>setPreview(null)}
              onPointerUp={e=>{setPreview(null);void change(choices[e.currentTarget.valueAsNumber].id)}}/>
          </div>:<span className="pl-hint">{link?'关联当前目标':'持续模式'}</span>}
        <button type="button" className="pl-infinity" role={link?'menuitem':'switch'} onKeyDown={step}
          aria-label={label} aria-checked={link?undefined:on} aria-disabled={locked} title={hint}
          onClick={click}><InfinityMark/></button>
      </div>
    </div>
  }
  function Dock(props) {
    const {model,view,goal,r,owned,armed}=useModel(props)
    const {busy,data,offline,expanded}=view
    const track=shouldRefresh(data)
    useEffect(()=>{void model.refresh()},[model,goal?.id,goal?.revision,r?.runId])
    useEffect(()=>{
      if (!track) return
      const timer=setInterval(()=>{if (!document.hidden) void model.refresh()},1000)
      return ()=>clearInterval(timer)
    },[track,model])
    useEffect(()=>{
      const refresh=()=>{if(!document.hidden) void model.refresh()}
      document.addEventListener('visibilitychange',refresh)
      const off=ctx.on('connection/reset',refresh)
      return ()=>{off();document.removeEventListener('visibilitychange',refresh)}
    },[model])
    const linking=view.linking && goal && goal.phase!=='complete' && !owned && !armed
    const setup=armed || linking
    const visible=r && r.runId!==view.dismissed && (r.goalId===goal?.id || r.jobs.some(openJob) || r.end==='cleared')
    if (!setup && !visible) {
      if (!view.error) return null
      return <div className="pl-dock"><div className="pl-card"><div className="pl-warn pl-banner pl-line" role="alert">
        <span>{view.error}</span>
        <button type="button" className="pl-x" onClick={()=>model.update({error:''})} aria-label="关闭提示">×</button>
      </div></div></div>
    }
    const status=armed?label:linking?'关联现有目标':runTitle(data)
    const extra=armed?data.armed.reportOnly:!linking && r.reportOnly
    const close=()=>{
      if (armed) model.unarm().catch(ignore)
      else model.update({linking:false,expanded:false,dismissed:r?.runId,error:''})
    }
    const toggle=()=>{
      const change={expanded:!expanded}
      if (armed && expanded) {
        const {minutes,rounds,reportOnly,checks=[],teamMode='off'}=data.armed
        change.settings={minutes,rounds,reportOnly,checks,teamMode}
      }
      model.update(change)
    }
    const detail=expanded||view.error||offline
    return <section className="pl-dock" aria-label="持续模式控制" data-managed={owned?'true':'false'}
        data-expanded={Boolean(detail)} data-state={armed?'ready':linking?'link':r.end||'live'}
        onKeyDown={e=>{if(e.key==='Escape' && expanded){e.stopPropagation();toggle()}}}>
      {detail && <div className="pl-card">
        {offline && <div role="status" className="pl-warn pl-banner">状态可能已过期。<button type="button" onClick={()=>model.refresh()}>重新连接</button></div>}
        {view.error && <div role="alert" className="pl-warn pl-banner">{view.error}</div>}
        {expanded && <div className="pl-head"><b>{setup?(linking?'关联持续模式':'持续模式设置'):'持续模式详情'}</b>
          <span className="pl-budget">{linking?phaseLabel[goal.phase]:armed?'发送后开始计时':
            '自动轮次 '+r.round+' / '+r.cap+(r.end||r.expired?'':' · 剩余 '+elapsed(r.deadline-data.now))}</span>
          <button type="button" className="pl-x" aria-label="收起" onClick={toggle}>×</button>
        </div>}
        {expanded && (setup?<Setup {...{model,view,goal,linking}}/>:<Details key={r.runId} {...{model,view,goal}}/>)}
      </div>}
      <div className="pl-pill">
        <button type="button" aria-expanded={expanded} className="pl-open" onClick={toggle}
            aria-label={setup?'持续模式设置':'持续模式详情'} title={setup?'持续模式设置':'持续模式详情与原生目标控制'}>
          <InfinityMark/><strong aria-live="polite">{status}</strong>
          {!linking && <Clock {...{data,setup,offline}}/>}
          {extra && <span className="pl-tag">只读</span>}
          {armed && data.armed.teamMode && data.armed.teamMode!=='off' && <span className="pl-tag">{MODES[data.armed.teamMode]}</span>}
          {armed && data.armed.checks?.length>0 && <span className="pl-tag">严格验收 · {data.armed.checks.length}</span>}
          {!setup && !r.checks?.length && r.jobs.some(failedJob) && <span className="pl-warn">有未通过项</span>}
          <svg aria-hidden="true" className="pl-chevron" width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" d="m3 7.5 3-3 3 3"/>
          </svg>
        </button>
        {(setup||r?.end) && <button type="button" className="pl-dismiss" disabled={busy}
            aria-label={armed?'关闭持续模式':'收起持续模式记录'} onClick={close}>×</button>}
      </div>
    </section>
  }

  ctx.effect(()=>{
    const style=document.createElement('style')
    style.textContent=css
    document.head.append(style)
    return ()=>style.remove()
  },'persistent-lab.theme')
  for (const [name,Component,order] of [['conversation.input.model.options',Option,-20],['conversation.input.dock',Dock,15]]) {
    ctx.effect(()=>ctx.slots.inject(name,()=>ctx.slots.register({name,id:'persistent-lab',order},Component)),name)
  }
}
