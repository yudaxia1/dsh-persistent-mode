export const ENDPOINT = 'persistent-lab/control'
// Stable keys only. Never accept a command, path, or shell fragment from RPC.
export const CHECKS = Object.freeze({
  npmTest:'npm test', npmCheck:'npm run check', npmBuild:'npm run build', npmLint:'npm run lint',
  pnpmTest:'pnpm test', pnpmCheck:'pnpm run check', pnpmBuild:'pnpm run build',
  yarnTest:'yarn test', nodeTest:'node --test', nodeSingle:'node --test --test-isolation=none',
  pytest:'pytest', pythonTest:'python -m pytest',
  goTest:'go test ./...', cargoTest:'cargo test',
})
export const DEFAULTS = Object.freeze({ minutes: 30, rounds: 8, reportOnly: false, checks:Object.freeze([]) })
export const MAX = Object.freeze({ minutes: 720, rounds: 256, objective: 12000, checks:3 })

// Accept only an unambiguous, short steering instruction. Quoted examples, tool
// output, automatic goal messages and other modes do not change this setting.
export function requestsReportOnly(text) {
  const normalized = text.trim().replace(/[。！!.]+$/u, '').replace(/\s+/gu, '')
  return /^(?:请|现在|改为|先|请先)?(?:只报告|仅报告|只读模式|只读)(?:[，,、。]?(?:不要|不能|禁止|别|不再|不)(?:改|写|修改|更改|写入)(?:任何文件|文件)?)?$/u.test(normalized)
}

export const validLimit = (value, max) => Number.isSafeInteger(value) && value >= 1 && value <= max
export const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v)
export const isIdentifier = v => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,190}$/.test(v)

export class ControlError extends Error {}
export function ensure(condition, explanation) {
  if (!condition) throw new ControlError(explanation)
}

export function validate(action, input) {
  ensure(isObject(input), '参数格式不正确。')
  const fields = {
    status: [],
    arm: ['minutes','rounds','reportOnly','requestId'],
    unarm: ['requestId'],
    link: ['id','revision','minutes','reportOnly','requestId'],
    end: ['id','revision','runId'],
    extend: ['id','revision','runId','minutes'],
    restrict: ['id','revision','runId'],
    kill: ['id','revision','runId','jobId'],
    wake: ['id','revision','runId','waitId'],
  }
  ensure(Object.hasOwn(fields, action), '不支持这个操作。')
  const keys = fields[action]
  // Keep already-open 0.1 clients and existing links compatible.
  if ((action==='arm'||action==='link') && Object.hasOwn(input,'checks')) keys.push('checks')
  ensure(keys.length === Object.keys(input).length && keys.every(k=>Object.hasOwn(input,k)), '操作参数不匹配，请刷新后重试。')
  for (const key of keys) {
    const v = input[key]
    if (key === 'checks') {
      ensure(Array.isArray(v) && v.length<=MAX.checks && v.every(id=>typeof id==='string' && Object.hasOwn(CHECKS,id)) &&
        new Set(v).size===v.length,'请选择最多三项不同的验收命令。')
      ensure(!input.reportOnly || !v.length,'只报告时不能要求执行验收命令。')
    } else if (key === 'reportOnly') ensure(typeof v === 'boolean', '请选择工具权限。')
    else if (key === 'minutes' || key === 'rounds') ensure(validLimit(v,MAX[key]), '时间或轮次超出范围。')
    else if (key === 'revision') ensure(validLimit(v,Number.MAX_SAFE_INTEGER),'目标版本不正确。')
    else ensure(isIdentifier(v), '任务标识不正确。')
  }
}
