// The model directory owns effort IDs, labels and defaults. Match the native
// visibility rule, including a retained 'off' that is no longer selectable.
export function effortState({current,groups,retainedEffort}) {
  const group=groups.find(g=>g.id===current?.provider)
  const model=group?.models.find(m=>m.id===current.model)
  const reasoning=model?.reasoning
  if (!reasoning) return {choices:[],index:-1,title:retainedEffort||'模型设置',hasEffort:false}
  const {defaultEffort}=reasoning
  const selected=current.reasoningEffort??defaultEffort
  const hideOff=['deepseek-account','deepseek-official'].includes(current.provider)
  const choices=reasoning.efforts.filter(e=>!hideOff || e.id!=='off' || e.id===defaultEffort)
  if (defaultEffort===undefined) choices.unshift({id:undefined,name:'默认'})
  const index=choices.findIndex(e=>e.id===selected)
  const title=(choices[index]??reasoning.efforts.find(e=>e.id===selected))?.name??selected??'默认'
  return {choices,index,title,hasEffort:true,defaultEffort,selected}
}
export function selectionFor({provider,model},effort) {
  return effort===undefined?{provider,model}:{provider,model,reasoningEffort:effort}
}
