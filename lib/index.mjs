// node_modules/zod/v4/core/util.js
function getEnumValues(entries) {
  let numericValues = Object.values(entries).filter((v) => typeof v == "number");
  return Object.entries(entries).filter(([k, _]) => numericValues.indexOf(+k) === -1).map(([_, v]) => v);
}
function jsonStringifyReplacer(_, value) {
  return typeof value == "bigint" ? value.toString() : value;
}
var Cached = class {
  constructor(getter) {
    this._getter = getter, this._value = void 0;
  }
  get value() {
    let getter = this._getter;
    return getter !== void 0 && (this._value = getter(), this._getter = void 0), this._value;
  }
};
function cached(getter) {
  return new Cached(getter);
}
function cleanRegex(source) {
  let start = source.startsWith("^") ? 1 : 0, end = source.endsWith("$") ? source.length - 1 : source.length;
  return source.slice(start, end);
}
function assignProp(target, prop, value) {
  Object.defineProperty(target, prop, {
    value,
    writable: !0,
    enumerable: !0,
    configurable: !0
  });
}
var captureStackTrace = "captureStackTrace" in Error ? Error.captureStackTrace : (..._args) => {
};
function isObject(data) {
  return typeof data == "object" && data !== null && !Array.isArray(data);
}
var propertyKeyTypes = /* @__PURE__ */ new Set(["string", "number", "symbol"]);
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function clone(inst, def, params) {
  let cl = new inst._zod.constr(def ?? inst._zod.def);
  return (!def || params?.parent) && (cl._zod.parent = inst), cl;
}
function normalizeParams(_params) {
  let params = _params;
  if (!params)
    return {};
  if (typeof params == "string")
    return { error: () => params };
  if (params?.message !== void 0) {
    if (params?.error !== void 0)
      throw new Error("Cannot specify both `message` and `error` params");
    params.error = params.message;
  }
  return delete params.message, typeof params.error == "string" ? { ...params, error: () => params.error } : params;
}
function optionalKeys(shape) {
  return Object.keys(shape).filter((k) => shape[k]._zod.optin !== void 0 && shape[k]._zod.optout === "optional");
}
var NUMBER_FORMAT_RANGES = {
  safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  int32: [-2147483648, 2147483647],
  uint32: [0, 4294967295],
  float32: [-34028234663852886e22, 34028234663852886e22],
  float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
};
function aborted(x, startIndex = 0) {
  if (x.aborted === !0)
    return !0;
  for (let i = startIndex; i < x.issues.length; i++)
    if (x.issues[i]?.continue !== !0)
      return !0;
  return !1;
}
function explicitlyAborted(x, startIndex = 0) {
  if (x.aborted === !0)
    return !0;
  for (let i = startIndex; i < x.issues.length; i++)
    if (x.issues[i]?.continue === !1)
      return !0;
  return !1;
}
function prefixIssues(path, issues) {
  return issues.map((iss) => {
    var _a2;
    return (_a2 = iss).path ?? (_a2.path = []), iss.path.unshift(path), iss;
  });
}
function unwrapMessage(message) {
  return typeof message == "string" ? message : message?.message;
}
function sizeCaps(defChecks) {
  let caps = [];
  for (let ch of defChecks ?? []) {
    let d = ch._zod.def;
    if (!/_(length|size)$|_equals$/.test(d.check))
      break;
    let max = d.maximum ?? d.length ?? d.size;
    max >= 0 && caps.push([max, ch]);
  }
  return caps;
}
function attachSchema(issues, start, inst) {
  var _a2;
  for (let i = start; i < issues.length; i++)
    (_a2 = issues[i]).schema ?? (_a2.schema = inst);
}
function finalizeIssue(iss, ctx, config2) {
  var _a2;
  let traits = iss.inst?._zod?.traits;
  traits?.has("$ZodType") && (traits.has("$ZodCheck") ? (_a2 = iss).schema ?? (_a2.schema = iss.inst) : iss.schema = iss.inst);
  let schemaError = iss.schema !== iss.inst ? iss.schema?._zod.def?.error : void 0, message = iss.message ? iss.message : unwrapMessage(iss.inst?._zod.def?.error?.(iss)) ?? unwrapMessage(schemaError?.(iss)) ?? unwrapMessage(ctx?.error?.(iss)) ?? unwrapMessage(config2.customError?.(iss)) ?? unwrapMessage(config2.localeError?.(iss)) ?? "Invalid input", full = {};
  for (let k of Object.keys(iss))
    k === "inst" || k === "schema" || k === "continue" || k === "input" || k === "__proto__" || (full[k] = iss[k]);
  return full.path ?? (full.path = []), full.message = message, ctx?.reportInput && (full.input = iss.input), full;
}
function members(proto, table) {
  for (let key in table) {
    let desc = Object.getOwnPropertyDescriptor(table, key);
    desc.get ? Object.defineProperty(proto, key, { ...desc, enumerable: !1 }) : defineBound(proto, key, desc.value);
  }
}
function own(inst, key, value, enumerable = !0) {
  return Object.defineProperty(inst, key, { configurable: !0, writable: !0, enumerable, value }), value;
}
function hide(inst, key, value) {
  return own(inst, key, value, !1);
}
function defineBound(proto, key, fn) {
  Object.defineProperty(proto, key, {
    configurable: !0,
    get() {
      return this == null ? fn : own(this, key, fn.bind(this));
    },
    set(value) {
      own(this, key, value);
    }
  });
}
function claim(inst, sentinel) {
  let proto = Object.getPrototypeOf(inst);
  return sentinel in proto ? void 0 : proto;
}
var installing, broke = !1, breaker = {
  configurable: !0,
  get() {
    broke = !0;
  }
};
function defineLazyInternal(inst, key, compute) {
  let proto = Object.getPrototypeOf(inst._zod);
  if (key in proto && installing !== inst._zod) {
    installing = void 0;
    return;
  }
  installing = inst._zod, Object.defineProperty(proto, key, {
    configurable: !0,
    get() {
      Object.defineProperty(this, key, breaker);
      let outer = broke;
      broke = !1;
      try {
        let value = compute(this);
        return broke ? delete this[key] : Object.defineProperty(this, key, { configurable: !0, writable: !0, value }), broke = broke || outer, value;
      } catch (err) {
        throw delete this[key], broke = broke || outer, err;
      }
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: !0, writable: !0, value });
    }
  });
}
function installLazyProp(inst, key, make, enumerable) {
  let proto = claim(inst, key);
  proto && Object.defineProperty(proto, key, {
    configurable: !0,
    get() {
      let desc = { configurable: !0, writable: !0, enumerable, value: void 0 };
      return Object.defineProperty(this, key, desc), desc.value = make(this), Object.defineProperty(this, key, desc), desc.value;
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: !0, writable: !0, enumerable, value });
    }
  });
}

// node_modules/zod/v4/core/core.js
var _a;
var _zodDesc = { value: void 0, enumerable: !1 }, _E = "captureStackTrace" in Error ? Error : null;
function newError(Definition) {
  let E = _E;
  if (E) {
    let saved = E.stackTraceLimit;
    if (typeof saved == "number") {
      try {
        E.stackTraceLimit = 0;
      } catch {
        return _E = null, new Definition();
      }
      try {
        return new Definition();
      } finally {
        E.stackTraceLimit = saved;
      }
    }
  }
  return new Definition();
}
// @__NO_SIDE_EFFECTS__
function $constructor(name2, initializer2, proto, params) {
  let zodProto = {};
  function Internals(def) {
    this.def = def, this.constr = _, this.traits = /* @__PURE__ */ new Set();
  }
  Internals.prototype = zodProto;
  let protoMembers = proto, initialized = protoMembers && /* @__PURE__ */ new WeakSet();
  function init(inst, def) {
    if (inst._zod) {
      if (inst._zod.traits.has(name2))
        return;
    } else {
      _zodDesc.value = new Internals(def);
      try {
        Object.defineProperty(inst, "_zod", _zodDesc);
      } finally {
        _zodDesc.value = void 0;
      }
    }
    if (inst._zod.traits.add(name2), initializer2(inst, def), initialized) {
      let own2 = Object.getPrototypeOf(inst), ctorProto = inst._zod.constr.prototype, up = own2;
      for (; up && up !== ctorProto; )
        up = Object.getPrototypeOf(up);
      let target = up ?? own2;
      initialized.has(target) || (initialized.add(target), members(target, protoMembers));
    }
    let proto2 = _.prototype;
    for (let k in proto2)
      Object.prototype.hasOwnProperty.call(proto2, k) && (k in inst || (inst[k] = proto2[k].bind(inst)));
  }
  let Parent = params?.Parent ?? Object;
  class Definition extends Parent {
  }
  Object.defineProperty(Definition, "name", { value: name2 });
  function _(def) {
    let inst = params?.Parent ? newError(Definition) : this;
    init(inst, def);
    let deferred = inst._zod.deferred;
    if (deferred) {
      for (let fn of deferred)
        fn();
      inst._zod.deferred = void 0;
    }
    let pp = globalThis.__zod_globalConfig?.postProcessor;
    return pp && pp(inst), inst;
  }
  return Object.defineProperty(_, "init", { value: init }), Object.defineProperty(_, Symbol.hasInstance, {
    value: (inst) => params?.Parent && inst instanceof params.Parent ? !0 : inst?._zod?.traits?.has(name2)
  }), Object.defineProperty(_, "name", { value: name2 }), _;
}
var $ZodAsyncError = class extends Error {
  constructor() {
    super("Encountered Promise during synchronous parse. Use .parseAsync() instead.");
  }
};
(_a = globalThis).__zod_globalConfig ?? (_a.__zod_globalConfig = {});
var globalConfig = globalThis.__zod_globalConfig;
function config(newConfig) {
  return newConfig && Object.assign(globalConfig, newConfig), globalConfig;
}

// node_modules/zod/v4/core/errors.js
function _getMessage() {
  let internals = this._zod;
  return internals.message ?? (internals.message = JSON.stringify(internals.def, jsonStringifyReplacer, 2)), internals.message;
}
function _setMessage(value) {
  this._zod.message = value;
}
var _messageDesc = {
  get: _getMessage,
  set: _setMessage,
  enumerable: !0,
  configurable: !0
}, _issuesDesc = { value: void 0, enumerable: !1 }, _installedToString = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]), initializer = (inst, def) => {
  inst.name = "$ZodError", _issuesDesc.value = def, Object.defineProperty(inst, "issues", _issuesDesc), _issuesDesc.value = void 0, Object.defineProperty(inst, "message", _messageDesc);
  let proto = Object.getPrototypeOf(inst);
  _installedToString.has(proto) || (_installedToString.add(proto), Object.defineProperty(proto, "toString", {
    configurable: !0,
    enumerable: !1,
    get() {
      let value = () => this.message;
      return Object.defineProperty(this, "toString", { value, configurable: !0, writable: !0 }), value;
    },
    set(value) {
      Object.defineProperty(this, "toString", { value, configurable: !0, writable: !0 });
    }
  }));
}, $ZodError = $constructor("$ZodError", initializer), $ZodRealError = $constructor("$ZodError", initializer, void 0, {
  Parent: Error
});

// node_modules/zod/v4/core/parse.js
var _parse = (_Err) => {
  let fn = (schema, value, _ctx, _params) => {
    let ctx = _ctx ? { ..._ctx, async: !1 } : { async: !1 }, result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise)
      throw new $ZodAsyncError();
    if (result.issues.length) {
      let e = new (_params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      throw captureStackTrace(e, _params?.callee ?? fn), e;
    }
    return result.value;
  };
  return fn;
}, parse = /* @__PURE__ */ _parse($ZodRealError), _parseAsync = (_Err) => {
  let fn = async (schema, value, _ctx, params) => {
    let ctx = _ctx ? { ..._ctx, async: !0 } : { async: !0 }, result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise && (result = await result), result.issues.length) {
      let e = new (params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      throw captureStackTrace(e, params?.callee ?? fn), e;
    }
    return result.value;
  };
  return fn;
}, parseAsync = /* @__PURE__ */ _parseAsync($ZodRealError), _safeParse = (_Err) => (schema, value, _ctx) => {
  let ctx = _ctx ? { ..._ctx, async: !1 } : { async: !1 }, result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    throw new $ZodAsyncError();
  return result.issues.length ? failure(_Err, result.issues, ctx) : { success: !0, data: result.value };
}, safeParse = /* @__PURE__ */ _safeParse($ZodRealError);
function failure(Err, issues, ctx) {
  let error;
  return {
    success: !1,
    get error() {
      return error || (error = new Err(issues.map((iss) => finalizeIssue(iss, ctx, config()))), issues = void 0, ctx = void 0), error;
    },
    set error(e) {
      error = e, issues = void 0, ctx = void 0;
    }
  };
}
var _safeParseAsync = (_Err) => async (schema, value, _ctx) => {
  let ctx = _ctx ? { ..._ctx, async: !0 } : { async: !0 }, result = schema._zod.run({ value, issues: [] }, ctx);
  return result instanceof Promise && (result = await result), result.issues.length ? failure(_Err, result.issues, ctx) : { success: !0, data: result.value };
}, safeParseAsync = /* @__PURE__ */ _safeParseAsync($ZodRealError);

// node_modules/zod/v4/core/regexes.js
var anyString = /^[\s\S]{0,}$/;
var number = /^-?\d+(?:\.\d+)?$/, boolean = /^(?:true|false)$/i;

// node_modules/zod/v4/core/checks.js
var $ZodCheck = /* @__PURE__ */ $constructor("$ZodCheck", (inst, def) => {
  var _a2;
  inst._zod ?? (inst._zod = {}), inst._zod.def = def, (_a2 = inst._zod).onattach ?? (_a2.onattach = []);
});
var $ZodCheckNumberFormat = /* @__PURE__ */ $constructor("$ZodCheckNumberFormat", (inst, def) => {
  $ZodCheck.init(inst, def), def.format = def.format || "float64";
  let isInt = def.format?.includes("int"), origin = isInt ? "int" : "number", [minimum, maximum] = NUMBER_FORMAT_RANGES[def.format];
  inst._zod.check = (payload) => {
    let input = payload.value;
    if (isInt) {
      if (!Number.isInteger(input)) {
        payload.issues.push({
          expected: origin,
          format: def.format,
          code: "invalid_type",
          continue: !1,
          input,
          inst
        });
        return;
      }
      if (!Number.isSafeInteger(input)) {
        input > 0 ? payload.issues.push({
          input,
          code: "too_big",
          maximum: Number.MAX_SAFE_INTEGER,
          note: "Integers must be within the safe integer range.",
          inst,
          origin,
          inclusive: !0,
          continue: !def.abort
        }) : payload.issues.push({
          input,
          code: "too_small",
          minimum: Number.MIN_SAFE_INTEGER,
          note: "Integers must be within the safe integer range.",
          inst,
          origin,
          inclusive: !0,
          continue: !def.abort
        });
        return;
      }
    }
    input < minimum && payload.issues.push({
      origin: "number",
      input,
      code: "too_small",
      minimum,
      inclusive: !0,
      inst,
      continue: !def.abort
    }), input > maximum && payload.issues.push({
      origin: "number",
      input,
      code: "too_big",
      maximum,
      inclusive: !0,
      inst,
      continue: !def.abort
    });
  };
});

// node_modules/zod/v4/core/versions.js
var version = {
  major: 4,
  minor: 6,
  patch: 6
};

// node_modules/zod/v4/core/schemas.js
var $ZodType = /* @__PURE__ */ $constructor("$ZodType", (inst, def) => {
  var _a2;
  inst ?? (inst = {}), inst._zod.def = def, inst._zod.bag = inst._zod.bag || {}, inst._zod.version = version;
  let defChecks = inst._zod.def.checks, checks2 = inst._zod.traits.has("$ZodCheck") ? [inst, ...defChecks ?? []] : defChecks?.length ? [...defChecks] : [];
  for (let ch of checks2)
    for (let fn of ch._zod.onattach)
      fn(inst);
  if (checks2.length === 0)
    (_a2 = inst._zod).deferred ?? (_a2.deferred = []), inst._zod.deferred?.push(() => {
      inst._zod.run = inst._zod.parse;
    });
  else {
    let runChecks = (payload, checks3, ctx) => {
      if (payload.memo)
        return payload;
      let isAborted = aborted(payload), asyncResult;
      for (let ch of checks3) {
        if (ch._zod.def.when) {
          if (explicitlyAborted(payload) || !ch._zod.def.when(payload))
            continue;
        } else if (isAborted)
          continue;
        let currLen = payload.issues.length, _ = ch._zod.check(payload);
        if (_ instanceof Promise && ctx?.async === !1)
          throw new $ZodAsyncError();
        if (asyncResult || _ instanceof Promise)
          asyncResult = (asyncResult ?? Promise.resolve()).then(async () => {
            await _, payload.issues.length !== currLen && (attachSchema(payload.issues, currLen, inst), isAborted || (isAborted = aborted(payload, currLen)));
          });
        else {
          if (payload.issues.length === currLen)
            continue;
          attachSchema(payload.issues, currLen, inst), isAborted || (isAborted = aborted(payload, currLen));
        }
      }
      return asyncResult ? asyncResult.then(() => payload) : payload;
    }, handleCanaryResult = (canary, payload, ctx) => {
      if (aborted(canary))
        return canary.aborted = !0, canary;
      let checkResult2 = runChecks(payload, checks2, ctx);
      if (checkResult2 instanceof Promise) {
        if (ctx.async === !1)
          throw new $ZodAsyncError();
        return checkResult2.then((checkResult3) => inst._zod.parse(checkResult3, ctx));
      }
      return inst._zod.parse(checkResult2, ctx);
    };
    inst._zod.run = (payload, ctx) => {
      if (ctx.skipChecks)
        return inst._zod.parse(payload, ctx);
      if (ctx.direction === "backward") {
        let canary = inst._zod.parse({ value: payload.value, issues: [] }, { ...ctx, skipChecks: !0 });
        return canary instanceof Promise ? canary.then((canary2) => handleCanaryResult(canary2, payload, ctx)) : handleCanaryResult(canary, payload, ctx);
      }
      let result = inst._zod.parse(payload, ctx);
      if (result instanceof Promise) {
        if (ctx.async === !1)
          throw new $ZodAsyncError();
        return result.then((result2) => runChecks(result2, checks2, ctx));
      }
      return runChecks(result, checks2, ctx);
    };
  }
}, {
  // Wrappers extend this by installing a richer factory over it; reading it eagerly would defeat the laziness.
  get "~standard"() {
    return hide(this, "~standard", standardProps(this));
  },
  set "~standard"(value) {
    own(this, "~standard", value);
  }
}), toStandardResult = (r, ctx) => r.issues.length ? { issues: r.issues.map((iss) => finalizeIssue(iss, ctx, config())) } : { value: r.value };
async function validateAsync(inst, value) {
  let ctx = { async: !0 };
  return toStandardResult(await inst._zod.run({ value, issues: [] }, ctx), ctx);
}
function standardProps(inst) {
  return {
    validate: (value) => {
      let ctx = { async: !1 };
      try {
        let r = inst._zod.run({ value, issues: [] }, ctx);
        if (!(r instanceof Promise))
          return toStandardResult(r, ctx);
      } catch {
      }
      return validateAsync(inst, value);
    },
    vendor: "zod",
    version: 1
  };
}
var $ZodString = /* @__PURE__ */ $constructor("$ZodString", (inst, def) => {
  $ZodType.init(inst, def), inst._zod.pattern = def.pattern ?? anyString, inst._zod.parse = (payload, _) => {
    if (def.coerce)
      try {
        payload.value = String(payload.value);
      } catch {
      }
    return typeof payload.value == "string" || payload.issues.push({
      expected: "string",
      code: "invalid_type",
      input: payload.value,
      inst
    }), payload;
  };
});
var $ZodNumber = /* @__PURE__ */ $constructor("$ZodNumber", (inst, def) => {
  $ZodType.init(inst, def), inst._zod.pattern = number, inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Number(payload.value);
      } catch {
      }
    let input = payload.value;
    if (typeof input == "number" && !Number.isNaN(input) && Number.isFinite(input))
      return payload;
    let received = typeof input == "number" ? Number.isNaN(input) ? "NaN" : Number.isFinite(input) ? void 0 : String(input) : void 0;
    return payload.issues.push({
      expected: "number",
      code: "invalid_type",
      input,
      inst,
      ...received ? { received } : {}
    }), payload;
  };
}), $ZodNumberFormat = /* @__PURE__ */ $constructor("$ZodNumberFormat", (inst, def) => {
  $ZodCheckNumberFormat.init(inst, def), $ZodNumber.init(inst, def);
}), $ZodBoolean = /* @__PURE__ */ $constructor("$ZodBoolean", (inst, def) => {
  $ZodType.init(inst, def), inst._zod.pattern = boolean, inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = !!payload.value;
      } catch {
      }
    let input = payload.value;
    return typeof input == "boolean" || payload.issues.push({
      expected: "boolean",
      code: "invalid_type",
      input,
      inst
    }), payload;
  };
});
function capSize(inst, size) {
  let caps = sizeCaps(inst._zod.def.checks);
  if (!caps.length)
    return;
  let cap = Math.min(...caps.map((c) => c[0])), parse3 = inst._zod.parse;
  inst._zod.parse = (payload, ctx) => {
    let n = size(payload.value);
    if (n > cap && !ctx?.skipChecks && ctx?.direction !== "backward") {
      for (let [max, ch] of sizeCaps(inst._zod.def.checks))
        if (n > max && ch._zod.def.when(payload)) {
          let start = payload.issues.length;
          return ch._zod.check(payload), payload.issues[start].continue = !1, attachSchema(payload.issues, start, inst), payload;
        }
    }
    return parse3(payload, ctx);
  };
}
var arraySize = (input) => Array.isArray(input) ? input.length : -1;
function handleArrayResult(result, final, index) {
  result.issues.length && final.issues.push(...prefixIssues(index, result.issues)), final.value[index] = result.value;
}
var $ZodArray = /* @__PURE__ */ $constructor("$ZodArray", (inst, def) => {
  $ZodType.init(inst, def);
  let memo = globalConfig.memoizer;
  memo?.attach(inst), inst._zod.parse = (payload, ctx) => {
    let input = payload.value;
    if (!Array.isArray(input))
      return payload.issues.push({
        expected: "array",
        code: "invalid_type",
        input,
        inst
      }), payload;
    payload.value = memo ? memo.alloc(inst, payload, Array(input.length), ctx) : Array(input.length);
    let proms = [], abortEarly = ctx?.abortEarly;
    for (let i = 0; i < input.length; i++) {
      let item2 = input[i], result = def.element._zod.run({
        value: item2,
        issues: []
      }, ctx);
      if (result instanceof Promise)
        proms.push(result.then((result2) => handleArrayResult(result2, payload, i)));
      else if (handleArrayResult(result, payload, i), abortEarly && result.issues.length !== 0 && aborted(result))
        break;
    }
    return proms.length ? Promise.all(proms).then(() => payload) : payload;
  }, capSize(inst, arraySize);
});
function handlePropertyResult(result, final, key, input, optin, optout) {
  let isPresent = key in input, isOptionalOut = optout === "optional";
  if (!(!isPresent && isOptionalOut && optin === "optional")) {
    if (result.issues.length) {
      if (optin !== void 0 && isOptionalOut && !isPresent)
        return;
      final.issues.push(...prefixIssues(key, result.issues));
    }
    if (!isPresent && optin === void 0) {
      result.issues.length || final.issues.push({
        code: "invalid_type",
        expected: "nonoptional",
        input: void 0,
        path: [key]
      });
      return;
    }
    result.value === void 0 ? (isPresent || optin === "defaulted" && !isOptionalOut) && (final.value[key] = void 0) : final.value[key] = result.value;
  }
}
var NO_SYMBOL_KEYS = [];
function normalizeDef(def) {
  let keys = Object.keys(def.shape), ownSymbols = Object.getOwnPropertySymbols(def.shape), symbolKeys = ownSymbols.length ? ownSymbols : NO_SYMBOL_KEYS, allKeys = symbolKeys.length ? [...keys, ...symbolKeys] : keys;
  for (let k of allKeys)
    if (!def.shape?.[k]?._zod?.traits?.has("$ZodType"))
      throw new Error(`Invalid element at key "${String(k)}": expected a Zod schema`);
  let okeys = optionalKeys(def.shape);
  return {
    ...def,
    allKeys,
    symbolKeys,
    // string-only: handleCatchall matches it against `for...in`, which never yields a symbol
    keySet: new Set(keys),
    numKeys: keys.length,
    optionalKeys: new Set(okeys)
  };
}
function handleCatchall(proms, input, payload, ctx, def, inst, abortEarly) {
  let unrecognized = [], keySet = def.keySet, _catchall = def.catchall._zod, t = _catchall.def.type, optin = _catchall.optin, optout = _catchall.optout, seen = 0;
  for (let key in input) {
    if (abortEarly && payload.issues.length !== seen) {
      if (aborted(payload, seen))
        break;
      seen = payload.issues.length;
    }
    if (keySet.has(key))
      continue;
    if (key === "__proto__") {
      t === "never" && unrecognized.push(key);
      continue;
    }
    if (t === "never") {
      unrecognized.push(key);
      continue;
    }
    let r = _catchall.run({ value: input[key], issues: [] }, ctx);
    r instanceof Promise ? proms.push(r.then((r2) => handlePropertyResult(r2, payload, key, input, optin, optout))) : handlePropertyResult(r, payload, key, input, optin, optout);
  }
  return unrecognized.length && payload.issues.push({
    code: "unrecognized_keys",
    keys: unrecognized,
    input,
    inst,
    // Describes the shape of the input, not the validity of the parsed value, so it never aborts. The parse still fails; the schema's own checks just get to run first, and an enclosing intersection can reconcile the key against a sibling operand.
    continue: !0
  }), proms.length ? Promise.all(proms).then(() => payload) : payload;
}
var $ZodObject = /* @__PURE__ */ $constructor("$ZodObject", (inst, def) => {
  $ZodType.init(inst, def);
  let desc = Object.getOwnPropertyDescriptor(def, "shape"), sh = desc?.get ? desc.get.raw : def.shape ?? {};
  if (sh) {
    let get = () => {
      let newSh = { ...sh };
      return Object.defineProperty(def, "shape", { value: newSh }), get.raw = newSh, newSh;
    };
    get.raw = sh, Object.defineProperty(def, "shape", { get });
  }
  let _normalized = cached(() => normalizeDef(def));
  defineLazyInternal(inst, "propValues", (zod) => {
    let shape = zod.def.shape, propValues = {};
    for (let key in shape) {
      let field = shape[key]._zod;
      if (field.values) {
        Object.prototype.hasOwnProperty.call(propValues, key) || assignProp(propValues, key, /* @__PURE__ */ new Set());
        for (let v of field.values)
          propValues[key].add(v);
        field.optin !== void 0 && propValues[key].add(void 0);
      }
    }
    return propValues;
  });
  let isObject3 = isObject, catchall = def.catchall, value, memo = globalConfig.memoizer;
  memo?.attach(inst), inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    let input = payload.value;
    if (!isObject3(input))
      return payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      }), payload;
    payload.value = memo ? memo.alloc(inst, payload, {}, ctx) : {};
    let proms = [], shape = value.shape, abortEarly = ctx?.abortEarly, seen = payload.issues.length;
    for (let key of value.allKeys) {
      if (abortEarly && payload.issues.length !== seen) {
        if (aborted(payload, seen))
          break;
        seen = payload.issues.length;
      }
      if (key === "__proto__")
        continue;
      let el = shape[key], optin = el._zod.optin, optout = el._zod.optout, r = el._zod.run({ value: input[key], issues: [] }, ctx);
      r instanceof Promise ? proms.push(r.then((r2) => handlePropertyResult(r2, payload, key, input, optin, optout))) : handlePropertyResult(r, payload, key, input, optin, optout);
    }
    return catchall ? handleCatchall(proms, input, payload, ctx, _normalized.value, inst, abortEarly === !0) : proms.length ? Promise.all(proms).then(() => payload) : payload;
  };
});
var $ZodEnum = /* @__PURE__ */ $constructor("$ZodEnum", (inst, def) => {
  $ZodType.init(inst, def);
  let values = getEnumValues(def.entries), valuesSet = new Set(values);
  inst._zod.values = valuesSet, defineLazyInternal(inst, "pattern", (zod) => {
    let patternValues = getEnumValues(zod.def.entries).filter((k) => propertyKeyTypes.has(typeof k));
    return new RegExp(patternValues.length ? `^(${patternValues.map((o) => escapeRegex(o.toString())).join("|")})$` : "^[^\\s\\S]$");
  }), inst._zod.parse = (payload, _ctx) => {
    let input = payload.value;
    return valuesSet.has(input) || payload.issues.push({
      code: "invalid_value",
      values,
      input,
      inst
    }), payload;
  };
});
function handleOptionalResult(payload, result) {
  return payload.value = result.issues.length ? void 0 : result.value, payload;
}
var $ZodOptional = /* @__PURE__ */ $constructor("$ZodOptional", (inst, def) => {
  $ZodType.init(inst, def), defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional"), inst._zod.optout = "optional", defineLazyInternal(inst, "values", (zod) => {
    let values = zod.def.innerType._zod.values;
    return values ? /* @__PURE__ */ new Set([...values, void 0]) : void 0;
  }), defineLazyInternal(inst, "pattern", (zod) => {
    let pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)})?$`) : void 0;
  }), inst._zod.parse = (payload, ctx) => {
    if (payload.value === void 0) {
      if (def.innerType._zod.optin !== "defaulted")
        return payload;
      let result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
      return result instanceof Promise ? result.then((result2) => handleOptionalResult(payload, result2)) : handleOptionalResult(payload, result);
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNullable = /* @__PURE__ */ $constructor("$ZodNullable", (inst, def) => {
  $ZodType.init(inst, def), defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin), defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout), defineLazyInternal(inst, "pattern", (zod) => {
    let pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)}|null)$`) : void 0;
  }), defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values ? /* @__PURE__ */ new Set([...zod.def.innerType._zod.values, null]) : void 0), inst._zod.parse = (payload, ctx) => payload.value === null ? payload : def.innerType._zod.run(payload, ctx);
});

// node_modules/zod/v4/core/api.js
function snapshotChecks(def) {
  return def.checks && (def.checks = [...def.checks]), def;
}
// @__NO_SIDE_EFFECTS__
function _string(Class, params) {
  return new Class(snapshotChecks({ type: "string", ...normalizeParams(params) }));
}
// @__NO_SIDE_EFFECTS__
function _int(Class, params) {
  return new Class({
    type: "number",
    check: "number_format",
    abort: !1,
    format: "safeint",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _boolean(Class, params) {
  return new Class({
    type: "boolean",
    ...normalizeParams(params)
  });
}

// node_modules/zod/v4/mini/schemas.js
var ZodMiniType = /* @__PURE__ */ $constructor("ZodMiniType", (inst, def) => {
  if (!inst._zod)
    throw new Error("Uninitialized schema in ZodMiniType.");
  $ZodType.init(inst, def), inst.def = def, inst.type = def.type;
}, {
  // `with` is an alias for `check`: the same function object, not a wrapper.
  get with() {
    return this.check;
  },
  set with(value) {
    own(this, "with", value);
  },
  parse(data, params) {
    return parse(this, data, params, { callee: this.parse });
  },
  parseAsync(data, params) {
    return parseAsync(this, data, params, { callee: this.parseAsync });
  },
  safeParse(data, params) {
    return safeParse(this, data, params);
  },
  safeParseAsync(data, params) {
    return safeParseAsync(this, data, params);
  },
  check(...checks2) {
    let def = this.def;
    return this.clone({
      ...def,
      checks: [
        ...def.checks ?? [],
        ...checks2.map((ch) => typeof ch == "function" ? { _zod: { check: ch, def: { check: "custom" }, onattach: [] } } : ch)
      ]
    }, { parent: !0 });
  },
  clone(_def, params) {
    return clone(this, _def, params);
  },
  brand() {
    return this;
  },
  register(reg, meta2) {
    return reg.add(this, meta2), this;
  },
  apply(fn, ...args) {
    return args.length === 0 ? fn(this) : fn(this, ...args);
  }
}), ZodMiniString = /* @__PURE__ */ $constructor("ZodMiniString", (inst, def) => {
  $ZodString.init(inst, def), ZodMiniType.init(inst, def);
});
// @__NO_SIDE_EFFECTS__
function string2(params) {
  return _string(ZodMiniString, params);
}
var ZodMiniNumber = /* @__PURE__ */ $constructor("ZodMiniNumber", (inst, def) => {
  $ZodNumber.init(inst, def), ZodMiniType.init(inst, def);
});
var ZodMiniNumberFormat = /* @__PURE__ */ $constructor("ZodMiniNumberFormat", (inst, def) => {
  $ZodNumberFormat.init(inst, def), ZodMiniNumber.init(inst, def);
});
function int(params) {
  return _int(ZodMiniNumberFormat, params);
}
var ZodMiniBoolean = /* @__PURE__ */ $constructor("ZodMiniBoolean", (inst, def) => {
  $ZodBoolean.init(inst, def), ZodMiniType.init(inst, def);
});
// @__NO_SIDE_EFFECTS__
function boolean2(params) {
  return _boolean(ZodMiniBoolean, params);
}
var ZodMiniArray = /* @__PURE__ */ $constructor("ZodMiniArray", (inst, def) => {
  $ZodArray.init(inst, def), ZodMiniType.init(inst, def);
});
// @__NO_SIDE_EFFECTS__
function array(element, params) {
  return new ZodMiniArray({
    type: "array",
    element,
    ...normalizeParams(params)
  });
}
var ZodMiniObject = /* @__PURE__ */ $constructor("ZodMiniObject", (inst, def) => {
  $ZodObject.init(inst, def), ZodMiniType.init(inst, def), installLazyProp(inst, "shape", (self) => self._zod.def.shape, !1);
});
// @__NO_SIDE_EFFECTS__
function object(shape, params) {
  let def = {
    type: "object",
    shape: shape ?? {},
    ...normalizeParams(params)
  };
  return new ZodMiniObject(def);
}
var ZodMiniEnum = /* @__PURE__ */ $constructor("ZodMiniEnum", (inst, def) => {
  $ZodEnum.init(inst, def), ZodMiniType.init(inst, def), inst.options = [...inst._zod.values];
});
// @__NO_SIDE_EFFECTS__
function _enum(values, params) {
  let entries = Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values;
  return new ZodMiniEnum({
    type: "enum",
    entries,
    ...normalizeParams(params)
  });
}
var ZodMiniOptional = /* @__PURE__ */ $constructor("ZodMiniOptional", (inst, def) => {
  $ZodOptional.init(inst, def), ZodMiniType.init(inst, def);
});
// @__NO_SIDE_EFFECTS__
function optional(innerType) {
  return new ZodMiniOptional({
    type: "optional",
    innerType
  });
}
var ZodMiniNullable = /* @__PURE__ */ $constructor("ZodMiniNullable", (inst, def) => {
  $ZodNullable.init(inst, def), ZodMiniType.init(inst, def);
});
// @__NO_SIDE_EFFECTS__
function nullable(innerType) {
  return new ZodMiniNullable({
    type: "nullable",
    innerType
  });
}

// src/host/domain.mjs
var job = object({
  id: string2(),
  kind: string2(),
  startedAt: int(),
  state: _enum(["running", "stopping", "completed", "failed", "killed", "unknown"]),
  exitCode: nullable(int()),
  seq: int()
}), item = object({
  seq: int(),
  name: string2(),
  round: int(),
  ok: boolean2(),
  manualWake: optional(boolean2())
}), check = object({
  id: string2(),
  state: _enum(["missing", "running", "passed", "failed", "stale", "unknown"]),
  seq: nullable(int()),
  jobId: nullable(string2()),
  exitCode: nullable(int()),
  round: int(),
  revision: int(),
  attempts: int()
}), recordSchema = object({
  requestId: string2(),
  runId: string2(),
  goalId: string2(),
  start: int(),
  deadline: int(),
  reportOnly: boolean2(),
  end: nullable(_enum(["ended", "complete", "replaced", "cleared"])),
  stoppedAt: nullable(int()),
  evidence: array(item),
  jobs: array(job),
  repeated: boolean2(),
  adjusted: int(),
  round: int(),
  revision: int(),
  cap: int(),
  // Additive fields let an existing 0.1 store open without a destructive migration.
  checks: optional(array(check)),
  denied: optional(int()),
  pauseReason: optional(nullable(_enum(["repeat", "verification"]))),
  failures: optional(int()),
  failedTool: optional(nullable(string2())),
  steps: optional(int()),
  tokens: optional(int()),
  cacheRead: optional(int())
}), spec = {
  name: "persistent_lab",
  version: 1,
  layout: "per-record",
  tables: { runs: { valueSchema: recordSchema } }
};

// src/host/control.mjs
import { randomUUID as randomUUID2 } from "node:crypto";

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
}), DEFAULTS = Object.freeze({ minutes: 30, rounds: 8, reportOnly: !1, checks: Object.freeze([]) }), MAX = Object.freeze({ minutes: 720, rounds: 256, objective: 12e3, checks: 3 });
function requestsReportOnly(text) {
  let normalized = text.trim().replace(/[。！!.]+$/u, "").replace(/\s+/gu, "");
  return /^(?:请|现在|改为|先|请先)?(?:只报告|仅报告|只读模式|只读)(?:[，,、。]?(?:不要|不能|禁止|别|不再|不)(?:改|写|修改|更改|写入)(?:任何文件|文件)?)?$/u.test(normalized);
}
var validLimit = (value, max) => Number.isSafeInteger(value) && value >= 1 && value <= max, isObject2 = (v) => v !== null && typeof v == "object" && !Array.isArray(v), isIdentifier = (v) => typeof v == "string" && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,190}$/.test(v), ControlError = class extends Error {
};
function ensure(condition, explanation) {
  if (!condition) throw new ControlError(explanation);
}
function validate2(action, input) {
  ensure(isObject2(input), "参数格式不正确。");
  let fields = {
    status: [],
    arm: ["minutes", "rounds", "reportOnly", "requestId"],
    unarm: ["requestId"],
    link: ["id", "revision", "minutes", "reportOnly", "requestId"],
    end: ["id", "revision", "runId"],
    extend: ["id", "revision", "runId", "minutes"],
    restrict: ["id", "revision", "runId"],
    kill: ["id", "revision", "runId", "jobId"],
    wake: ["id", "revision", "runId", "waitId"]
  };
  ensure(Object.hasOwn(fields, action), "不支持这个操作。");
  let keys = fields[action];
  (action === "arm" || action === "link") && Object.hasOwn(input, "checks") && keys.push("checks"), ensure(keys.length === Object.keys(input).length && keys.every((k) => Object.hasOwn(input, k)), "操作参数不匹配，请刷新后重试。");
  for (let key of keys) {
    let v = input[key];
    key === "checks" ? (ensure(Array.isArray(v) && v.length <= MAX.checks && v.every((id) => typeof id == "string" && Object.hasOwn(CHECKS, id)) && new Set(v).size === v.length, "请选择最多三项不同的验收命令。"), ensure(!input.reportOnly || !v.length, "只报告时不能要求执行验收命令。")) : key === "reportOnly" ? ensure(typeof v == "boolean", "请选择工具权限。") : key === "minutes" || key === "rounds" ? ensure(validLimit(v, MAX[key]), "时间或轮次超出范围。") : key === "revision" ? ensure(validLimit(v, Number.MAX_SAFE_INTEGER), "目标版本不正确。") : ensure(isIdentifier(v), "任务标识不正确。");
  }
}

// src/host/events.mjs
import { createHash } from "node:crypto";

// src/host/acceptance.mjs
import { watch } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, parse as parse2, resolve } from "node:path";
var shell = /* @__PURE__ */ new Set(["pwsh", "bash"]), nonWriting = /* @__PURE__ */ new Set([
  "read",
  "read_image",
  "glob",
  "grep",
  "list",
  "get_goal",
  "update_goal",
  "job_list",
  "job_output",
  "ask_user_question",
  "wait_agent",
  "list_agents",
  "todo_write",
  "update_plan"
]);
function newChecks(ids = []) {
  return ids.map((id) => ({ id, state: "missing", jobId: null, seq: null, exitCode: null, round: 0, revision: 0, attempts: 0 }));
}
function directory(ctx, agent) {
  try {
    let wd = ctx.workingDirectory;
    if (!wd || wd.host(agent.session)) return null;
    let path = wd.get(agent.session);
    if (!isAbsolute(path)) return null;
    let root = resolve(path);
    return root === parse2(root).root || root === resolve(homedir()) ? null : root;
  } catch {
    return null;
  }
}
function watchProject(root, dirty) {
  let watcher = watch(root, { recursive: !0, persistent: !1 }, (_event, file) => {
    file && /^(?:\.git[\\/]index\.lock$|(?:\.pytest_cache|\.cache|coverage|dist|target|build|\.next)[\\/]|(?:\.pytest_cache|\.cache|coverage|dist|target|build|\.next)$)/.test(file) || dirty(!1);
  });
  return watcher.on("error", () => dirty(!0)), () => watcher.close();
}
function initChecks(s, ctx, watchFn, onDirty) {
  s.checkCalls = /* @__PURE__ */ new Map(), s.checkJobs = /* @__PURE__ */ new Map(), s.workspace = directory(ctx, s.agent), s.ensureWatch = () => {
    if (s.unwatch) return !0;
    if (!s.workspace || s.workspace !== directory(ctx, s.agent)) return !1;
    try {
      let token = Symbol();
      return s.watchToken = token, s.unwatch = watchFn(s.workspace, (failed) => {
        s.watchToken !== token || s.record.end || (failed && closeWatch(s), invalidate(s) && onDirty());
      }), typeof s.unwatch == "function";
    } catch {
      return closeWatch(s), !1;
    }
  };
}
function closeWatch(s) {
  s.watchToken = null;
  try {
    s.unwatch?.();
  } catch {
  }
  s.unwatch = null;
}
function invalidate(s) {
  let changed2 = !1;
  for (let c of s.record.checks)
    (c.state === "passed" || c.state === "running") && (c.state = "stale", changed2 = !0);
  return s.checkCalls.clear(), s.checkJobs.clear(), changed2;
}
function pendingChecks(r) {
  return r.checks.filter((c) => c.state !== "passed" || c.revision !== r.revision);
}
var names = (checks2) => checks2.map((c) => CHECKS[c.id] ?? "未知检查").join("、");
function available(s, x) {
  let { check: c, revision, runId } = x;
  return !s.record.end && s.record.runId === runId && s.record.revision === revision && c.state === "running" && c.attempts === x.attempt && !!s.unwatch;
}
function settle(s, x) {
  let c = x.check;
  if (!(!available(s, x) || !x.returned)) {
    if (x.invalid || !x.job || x.returned === "foreground" && !x.finished)
      c.state = "unknown";
    else if (x.finished) !x.validExit || x.returned === "foreground" && x.code !== x.exitCode ? c.state = "unknown" : (c.exitCode = x.exitCode, c.state = x.exitCode === 0 ? "passed" : "failed");
    else return;
    x.job && s.checkJobs.delete(x.job), s.checkCalls.delete(x.callId);
  }
}
function startCheck(ctx, s, exec) {
  if (!s.record.checks.length || nonWriting.has(exec.name)) return !1;
  let a = exec.arguments, c = shell.has(exec.name) && s.record.checks.find((c2) => CHECKS[c2.id] === a?.command?.trim?.());
  return !c || exec.host || !s.workspace || directory(ctx, s.agent) !== s.workspace || a.workdir != null && (typeof a.workdir != "string" || resolve(s.workspace, a.workdir) !== s.workspace) ? invalidate(s) : c.state === "running" ? (invalidate(s), !0) : (Object.assign(c, {
    state: "running",
    attempts: c.attempts + 1,
    revision: s.record.revision,
    round: s.record.round,
    jobId: null,
    exitCode: null,
    seq: null
  }), !s.ensureWatch() || !exec.callId || !exec.rootCallId ? (c.state = "unknown", !0) : (s.checkCalls.set(exec.callId, {
    check: c,
    callId: exec.callId,
    root: exec.rootCallId,
    token: exec.token,
    attempt: c.attempts,
    revision: c.revision,
    tool: exec.name,
    runId: s.record.runId
  }), !0));
}
function checkJob(ctx, s, event) {
  let { type, data: d, seq } = event;
  if (d.owner !== s.agent.id || !s.record.checks.length || s.record.end) return !1;
  if (type === "job/registered") {
    let x2 = s.checkCalls.get(d.toolCall?.callId);
    return !x2 || !available(s, x2) || d.toolCall.rootCallId !== x2.root || d.kind !== x2.tool || typeof d.label != "string" || d.label.trim() !== CHECKS[x2.check.id] || d.startedAt < s.record.start || !Number.isSafeInteger(d.startedAt) || !s.record.jobs.some((j) => j.id === d.jobId && j.startedAt === d.startedAt) ? !1 : x2.job ? (x2.invalid = !0, !0) : (x2.job = d.jobId, x2.startedAt = d.startedAt, Object.assign(x2.check, { jobId: d.jobId, seq }), s.checkJobs.set(x2.job, x2), !0);
  }
  let x = s.checkJobs.get(d.jobId);
  if (!x || !available(s, x) || x.finished || d.startedAt !== x.startedAt || d.toolCall?.callId !== x.callId || d.toolCall.rootCallId !== x.root || d.kind !== x.tool) return !1;
  x.finished = !0, x.check.seq = seq;
  let live;
  try {
    live = ctx.jobs.get(x.job, d.owner);
  } catch {
  }
  return x.validExit = d.producerReported === !0 && d.cause === "producer" && d.status === "completed" && live?.id === x.job && live.owner === d.owner && live.startedAt === d.startedAt && live.status === "completed" && live.kind === x.tool && Number.isSafeInteger(live.exitCode), x.exitCode = x.validExit ? live.exitCode : null, settle(s, x), !0;
}
function checkResult(ctx, s, exec, result) {
  let x = s.checkCalls.get(exec.callId);
  if (!x || x.token !== exec.token || !available(s, x)) return !1;
  let v = result.value;
  return x.returned = v?.kind ?? "absent", x.invalid ||= result.isError !== !1 || typeof v?.cwd != "string" || !isAbsolute(v.cwd) || resolve(v.cwd) !== s.workspace || directory(ctx, s.agent) !== s.workspace || (v.kind === "foreground" ? v.aborted !== !1 || v.timedOut !== !1 || v.signal != null || v.sandbox?.denied === !0 || v.sandbox?.runnerFailed === !0 || !Number.isSafeInteger(v.exitCode) : !["background", "promoted"].includes(v.kind) || !x.job || v.jobId !== x.job), x.code = v?.exitCode, settle(s, x), !0;
}

// src/host/events.mjs
var goalTools = /* @__PURE__ */ new Set(["get_goal", "update_goal", "create_goal"]), checks = /* @__PURE__ */ new Set(["read", "glob", "grep", "list", "get_goal", "job_list", "job_output", "ask_user_question"]), safeTool = (name2) => isIdentifier(name2) ? name2.slice(0, 60) : "tool", waitTools = /* @__PURE__ */ new Set(["job_output", "wait_agent"]), digest = (value) => createHash("sha256").update(value).digest("hex");
function resetFailures(s) {
  s.failure = null, Object.assign(s.record, { repeated: !1, failures: 0, failedTool: null });
}
function trackFailure(s, call, msg, ok) {
  let r = s.record;
  if (r.pauseReason || waitTools.has(call.name) || call.cancelled || r.end) return;
  if (ok) {
    resetFailures(s);
    return;
  }
  if (!r.round) return;
  let signature = digest(call.signature + " " + (call.reason ?? JSON.stringify(msg.content ?? null))), same = signature === s.failure?.signature;
  same && s.failure.round === r.round || (r.failures = same && s.failure.round + 1 === r.round ? r.failures + 1 : 1, r.failedTool = call.name, r.repeated = r.failures >= 2, s.failure = { signature, round: r.round });
}
function toolOutcome(s, exec, result) {
  let call = s.calls.get(exec.callId);
  if (!call) return;
  let v = result.value, code = result.error?.info?.code;
  call.cancelled = v?.aborted === !0 || code === "ABORTED" || code === "ABORTED_BEFORE_DISPATCH" || exec.signal?.aborted, result.isError && (call.reason = digest(String(code ?? "") + " " + String(result.error?.message ?? ""))), (exec.name === "pwsh" || exec.name === "bash") && v?.kind === "foreground" && (call.failed = v.timedOut || v.signal != null || v.exitCode !== 0, call.failed && (call.reason = digest(JSON.stringify([v.exitCode, v.signal, v.timedOut, v.stderr?.text, v.stdout?.text]))));
}
function reportGuard(name2, args, goalId) {
  if (!checks.has(name2) && !(name2 === "update_goal" && goalId && args?.goal_id === goalId && ["blocked", "complete"].includes(args.action)))
    return "本次持续任务已切换到只报告。禁止写入、命令、新任务及其他有副作用的工具。请基于已有证据汇报，说明未验证项。";
}
function isHuman(msg) {
  return msg?.source?.kind === "user" && !msg.source.principal;
}
function wantsReport(msg) {
  return isHuman(msg) && Array.isArray(msg.content) && requestsReportOnly(msg.content.map((b) => b.type === "text" ? b.text : "").join(""));
}
var openJob = (state) => state === "running" || state === "stopping";
function noticeJobId(message) {
  if (message.source?.kind !== "tool-jobs" || message.source.form !== "notice") return;
  let first = message.content?.[0];
  if (first?.type === "text")
    return /^background job ([A-Za-z0-9_.:-]+)(?=\s|$)/.exec(first.text)?.[1];
}
function getJob(ctx, sessionId, job2) {
  try {
    let live = ctx.jobs.get(job2.id, sessionId);
    if (live.owner === sessionId && live.startedAt === job2.startedAt) return live;
  } catch {
  }
}
function readJob(ctx, sessionId, job2) {
  let live = getJob(ctx, sessionId, job2);
  return live ? { ...job2, state: live.status, exitCode: Number.isSafeInteger(live.exitCode) ? live.exitCode : job2.exitCode } : openJob(job2.state) ? { ...job2, state: "unknown" } : job2;
}
function rememberJob(state, data, seq) {
  let jobs = state.record.jobs;
  if (!isIdentifier(data.jobId) || !Number.isSafeInteger(data.startedAt)) return;
  let job2 = jobs.find((j) => j.id === data.jobId);
  if (job2) return job2.startedAt === data.startedAt ? job2 : void 0;
  if (jobs.length >= 24) {
    let i = jobs.findIndex((j) => !openJob(j.state));
    if (i < 0) return;
    jobs.splice(i, 1);
  }
  return job2 = { id: data.jobId, kind: safeTool(data.kind), startedAt: data.startedAt, state: "running", exitCode: null, seq }, jobs.push(job2), job2;
}
function observe(ctx, state, event) {
  let { record: r, agent, calls } = state, { data: d, type, seq } = event;
  if (type === "job/settled" && d.owner === agent.id) {
    let job2 = r.jobs.find((j) => j.id === d.jobId && j.startedAt === d.startedAt);
    if (!job2 || !["completed", "failed", "killed"].includes(d.status)) return !1;
    let live = getJob(ctx, agent.id, job2);
    return job2.state = d.status, job2.seq = seq, Number.isSafeInteger(live?.exitCode) && (job2.exitCode = live.exitCode), !0;
  }
  if (type === "turn/end")
    return state.inRound = !1, state.waiting = null, calls.clear(), state.manualWakes.clear(), !1;
  if (r.end && !state.inRound) return !1;
  if (type === "user/message")
    return d.source?.kind === "goal" && d.source.goalId === r.goalId && d.source.round > 0 ? (state.inRound = !0, r.round = d.source.round, !0) : isHuman(d) && !r.end && !r.pauseReason && d.id !== state.initialId ? !state.inRound && !r.failures ? !1 : (wantsReport(d) && (r.reportOnly = !0), resetFailures(state), state.inRound && r.adjusted++, !0) : !1;
  if (!state.inRound || r.end === "ended") return !1;
  if (type === "assistant/message") {
    r.steps++;
    let count = (n) => Number.isSafeInteger(n) && n > 0 ? n : 0;
    return r.tokens += count(d.usage?.totalTokens), r.cacheRead += count(d.usage?.cacheReadTokens), !0;
  }
  if (type === "job/registered" && d.owner === agent.id)
    return !!rememberJob(state, d, seq);
  if (type === "tool/call") {
    if (goalTools.has(d.name)) return !1;
    let raw = d.arguments;
    if (d.name === "pwsh" || d.name === "bash")
      try {
        let a = JSON.parse(raw);
        typeof a.command == "string" && (raw = JSON.stringify([a.command, a.workdir, a.sandbox_permissions, a.run_in_background]));
      } catch {
      }
    let signature = digest(d.name + " " + raw);
    if (calls.set(d.callId, { name: safeTool(d.name), signature }), d.name === "job_output")
      try {
        let args = JSON.parse(d.arguments);
        if (isIdentifier(args.job_id)) {
          let job2 = ctx.jobs.get(args.job_id, agent.id);
          if (job2.owner === agent.id && job2.startedAt >= r.start) {
            let tracked = rememberJob(state, { ...job2, jobId: args.job_id }, seq);
            tracked && Object.assign(tracked, readJob(ctx, agent.id, tracked));
          }
          args.wait === !0 && job2.owner === agent.id && openJob(job2.status) && (state.waiting = { callId: d.callId, kind: safeTool(job2.kind) });
        }
      } catch {
      }
    return d.name === "job_output";
  }
  if (type !== "tool/result") return !1;
  let msg = d.message, call = calls.get(msg.toolCallId);
  if (!call) return !1;
  calls.delete(msg.toolCallId), state.waiting?.callId === msg.toolCallId && (state.waiting = null);
  let manualWake = state.manualWakes.delete(msg.toolCallId), ok = msg.isError === !1 && !call.failed;
  return trackFailure(state, call, msg, ok), r.evidence.push({ seq, name: call.name, ok, round: r.round, ...manualWake ? { manualWake: !0 } : {} }), r.evidence.length > 12 && r.evidence.shift(), !0;
}
function guidance(record) {
  let pending = pendingChecks(record);
  return [
    "∞ 持续任务。按当前目标推进，尊重用户最新调整和现有权限。不要扩大任务。截止时间 " + new Date(record.deadline).toISOString() + "。",
    "已有后台任务用 job_output(wait=true) 等待。经用户授权跟踪外部状态时可用 wait_agent(timeout_ms) 等待 10 秒到 1 小时，到时复查，勿超过剩余时间。即时插话优先。用户点击立即检查仅打断等待，不要重复启动作业或轮询模型。",
    "已用自动轮次 " + record.round + " / " + record.cap + "。请基于最新证据推进具体下一步。",
    record.checks.length && !record.reportOnly ? "用户要求严格验收。" + (pending.length ? "必须在当前本地项目根目录用原生 pwsh 或 bash 分别执行以下精确命令，不拼接其他命令，不改变工作目录。尚未通过的检查为 " + names(pending) + "。" + (record.denied ? "本次仅剩一次修正机会。" : "") : "指定检查均已通过。") + "修改会使旧结果失效。只有确认所有检查通过后再提交完成。无法执行时说明缺口，请求用户接手。" : "",
    '按验收项复查，并区分已通过、未通过、未验证。交付前使用 get_goal 获取当前修订，达成目标后用 update_goal(action="complete") 收尾，再向用户给出结论、证据和缺口。遇到持续的具体阻碍请说明，符合原生条件时用 blocked。不可自行提权、延长预算或绕过审批。',
    record.reportOnly ? "用户已要求只报告。禁止修改文件、执行命令、新建任务或委派。可读取已有证据和已有任务输出，按只报告的范围交付。" : "",
    record.jobs.length ? "本次已登记的后台任务 ID 为 " + record.jobs.map((j) => j.id).join("、") + "。恢复时先核对 job_list，按需用 job_output 收取尚未读取的结果。" : "",
    record.repeated ? "已出现跨轮重复失败，请基于新证据调整方案，避免重复相同操作。" : ""
  ].filter(Boolean).join(`
`);
}

// src/host/wait.mjs
import { randomUUID } from "node:crypto";
async function withWait(ctx, s, exec, next, now) {
  if (!s.inRound || s.record.end || s.record.pauseReason || !exec.signal) return next();
  let external = exec.name === "wait_agent", args = exec.arguments;
  if (!external && !(exec.name === "job_output" && args?.wait === !0 && isIdentifier(args.job_id))) return next();
  let job2;
  if (!external) {
    try {
      job2 = ctx.jobs.get(args.job_id, s.agent.id);
    } catch {
      return next();
    }
    if (job2?.owner !== s.agent.id || !openJob(job2.status)) return next();
  }
  let ms = args?.timeout_ms ?? 3e4;
  if (!Number.isSafeInteger(ms) || ms < 1 || external && (ms < 1e4 || ms > 36e5)) return next();
  let start = now(), view = {
    id: randomUUID(),
    type: external ? "external" : "job",
    jobId: external ? null : args.job_id,
    start,
    until: Math.min(s.record.deadline, start + Math.min(ms, external ? 36e5 : 6e5))
  }, local = new AbortController(), prior = exec.signal, entry = { view, local, callId: exec.callId };
  s.waits.set(view.id, entry);
  try {
    return exec.signal = AbortSignal.any([prior, local.signal]), await next();
  } finally {
    exec.signal = prior, s.waits.delete(view.id), s.waiting?.callId === exec.callId && (s.waiting = null);
  }
}
function wake(s, id) {
  let entry = s.waits.get(id);
  return !entry || entry.local.signal.aborted ? !1 : (s.manualWakes.add(entry.callId), entry.local.abort(new DOMException("用户点击了立即检查。只结束本次等待，请核对最新状态，勿重启作业。", "AbortError")), !0);
}
function cancelWaits(s) {
  for (let { local } of s.waits.values()) local.abort(new DOMException("本次等待已停止。", "AbortError"));
  s.waits.clear(), s.waiting = null;
}

// src/host/control.mjs
var ref = (g) => ({ id: g.id, revision: g.revision }), active = (g) => g?.phase === "active" && g.activation === "armed", stopped = "保存未获确认，已请求停止自动推进。请核对原生目标，勿重复提交。", changed = "任务已变化，请刷新状态后重试。", timeout = { code: "time-limit", message: "持续模式已到截止时间。可在详情中延时，然后手动恢复目标。" };
function controller(ctx, table, clock = { now: Date.now, set: setTimeout, clear: clearTimeout }) {
  let states = /* @__PURE__ */ new Map(), armed = /* @__PURE__ */ new WeakMap(), warnings = /* @__PURE__ */ new WeakMap(), reportFallback = /* @__PURE__ */ new WeakSet(), busy = /* @__PURE__ */ new Set(), writes = /* @__PURE__ */ new Map(), disposed = !1, current = (agent) => {
    let s = states.get(agent?.id);
    return s?.agent === agent ? s : void 0;
  }, live = (s) => !disposed && current(s.agent) === s && ctx.agents.get(s.agent.id) === s.agent, owned = (s, g) => s && !s.record.end && s.record.goalId === g?.id, expired = (s) => s.record.deadline <= clock.now();
  function unschedule(s) {
    s.timer != null && clock.clear(s.timer), s.timer = null;
  }
  function stop(s, why) {
    let g = ctx.goals.get(s.agent);
    !owned(s, g) || !active(g) || (cancelWaits(s), s.agent.status === "running" && !s.inRound ? ctx.goals.disarm(s.agent) : why === "time" && s.agent.status === "idle" ? ctx.goals.block(s.agent, ref(g), timeout) : ctx.goals.pause(s.agent, ref(g)));
  }
  function unsafe(s) {
    if (s.unsaved = !0, cancelWaits(s), closeWatch(s), s.record.end || invalidate(s), unschedule(s), live(s))
      try {
        stop(s, "storage");
      } catch {
        try {
          owned(s, ctx.goals.get(s.agent)) && ctx.goals.disarm(s.agent);
        } catch {
        }
      }
  }
  function persist(s) {
    if (disposed || !live(s)) return Promise.resolve(!1);
    let key = s.agent.id, snapshot2 = structuredClone(s.record), pending = (writes.get(key) ?? Promise.resolve()).then(() => table.put(key, snapshot2)).then(() => !0, () => (unsafe(s), !1));
    return writes.set(key, pending), pending.finally(() => {
      writes.get(key) === pending && writes.delete(key);
    }), pending;
  }
  async function checkpoint(s) {
    try {
      (await Promise.all([persist(s), ctx.sessions.flush(s.agent.session)])).every(Boolean) || unsafe(s);
    } catch {
      unsafe(s);
    }
    return !s.unsaved;
  }
  function schedule(s) {
    if (unschedule(s), s.record.end || !live(s)) return;
    let wait = s.record.deadline - clock.now(), check2 = () => {
      if (s.timer = null, !(!live(s) || s.record.end)) {
        if (!s.unsaved && !expired(s)) return schedule(s);
        try {
          stop(s, s.unsaved ? "storage" : "time");
        } catch {
          unsafe(s);
        }
      }
    };
    s.timer = clock.set(check2, s.unsaved ? 0 : Math.max(0, wait)), s.timer?.unref?.();
  }
  function bind(agent, record) {
    let prev = states.get(agent.id);
    prev && (unschedule(prev), cancelWaits(prev), closeWatch(prev));
    let retired = prev?.agent === agent ? prev.retired : /* @__PURE__ */ new Map();
    if (prev?.agent === agent) {
      for (let j of prev.record.jobs) openJob(j.state) && retired.set(j.id, j);
      for (; retired.size > 48; ) retired.delete(retired.keys().next().value);
    }
    record = { checks: [], pauseReason: null, denied: 0, failedTool: null, failures: 0, steps: 0, tokens: 0, cacheRead: 0, ...record };
    let s = {
      agent,
      record,
      retired,
      waiting: null,
      inRound: !1,
      calls: /* @__PURE__ */ new Map(),
      timer: null,
      unsaved: !1,
      waits: /* @__PURE__ */ new Map(),
      manualWakes: /* @__PURE__ */ new Set()
    };
    return initChecks(s, ctx, clock.watch ?? watchProject, () => {
      persist(s);
    }), states.set(agent.id, s), s;
  }
  function finish(s, reason) {
    if (!s.record.end) {
      for (let c of s.record.checks) c.state === "running" && (c.state = "unknown");
      s.checkCalls.clear(), s.checkJobs.clear(), s.record.end = reason, s.record.stoppedAt = clock.now(), cancelWaits(s), closeWatch(s), unschedule(s);
    }
  }
  function reconcile(s, g) {
    if (s.record.end) return;
    let r = s.record;
    g?.id !== r.goalId ? finish(s, g ? "replaced" : "cleared") : (g.revision !== r.revision && g.phase !== "complete" && (invalidate(s), cancelWaits(s), active(g) && (r.pauseReason = null, r.denied = 0, s.lastDenial = null, resetFailures(s))), r.revision = g.revision, r.cap = g.maxGoalRounds, r.round = g.roundsStarted, g.phase === "complete" && finish(s, "complete"), active(g) || (cancelWaits(s), closeWatch(s)));
  }
  function restore(agent) {
    if (disposed || current(agent)) return current(agent);
    let r = table.get(agent.id);
    if (!r) return;
    let s = bind(agent, structuredClone(r));
    s.record.end || (invalidate(s), s.record.pauseReason !== "repeat" && resetFailures(s));
    let g = ctx.goals.get(agent);
    return reconcile(s, g), schedule(s), s;
  }
  function snapshot(agent) {
    let s = current(agent), g = ctx.goals.get(agent), goal = g ? {
      ...ref(g),
      phase: g.phase,
      activation: g.activation,
      roundsStarted: g.roundsStarted,
      maxGoalRounds: g.maxGoalRounds,
      reason: g.blockedReason?.code ?? null
    } : null, r = s?.record, run = r ? {
      ...r,
      jobs: r.jobs.map((j) => readJob(ctx, agent.id, j)),
      unsaved: s.unsaved,
      waiting: s.waiting?.kind ?? null,
      waits: Array.from(s.waits.values(), (w) => w.view),
      activity: s.calls.values().next().value?.name ?? null,
      workspaceChanged: r.checks.length > 0 && !r.end && !s.workspace,
      expired: !r.end && expired(s)
    } : null;
    return structuredClone({ goal, run, armed: armed.get(agent) ?? null, warning: warnings.get(agent) ?? null, now: clock.now(), running: agent.status === "running" });
  }
  function begin(agent, goal, input, initialId) {
    let start = clock.now(), bound = bind(agent, {
      requestId: input.requestId,
      runId: randomUUID2(),
      goalId: goal.id,
      revision: goal.revision,
      start,
      deadline: start + input.minutes * 6e4,
      reportOnly: input.reportOnly || requestsReportOnly(goal.objective),
      round: goal.roundsStarted,
      cap: goal.maxGoalRounds,
      end: null,
      stoppedAt: null,
      evidence: [],
      jobs: [],
      repeated: !1,
      adjusted: 0,
      checks: newChecks(input.checks)
    });
    return bound.inRound = !!initialId, bound.initialId = initialId, schedule(bound), bound.ready = checkpoint(bound), bound.ready;
  }
  function claimed({ agent, message }) {
    let input = armed.get(agent);
    if (!input || disposed || ctx.agents.get(agent.id) !== agent || message.source?.kind !== "user" || message.source.principal || !message.source.rpcId) return;
    let objective = message.content.filter((p) => p.type === "text").map((p) => p.text).join(`
`).trim();
    if (/^\/[a-z][\w-]*(?=\s|$)/i.test(objective)) return;
    armed.delete(agent);
    let fail = (why) => {
      input.reportOnly && reportFallback.add(agent), warnings.set(agent, why + (input.reportOnly ? " 本轮保留只报告限制。" : " 本轮按普通对话处理。"));
    }, g = ctx.goals.get(agent);
    if (!objective || objective.length > MAX.objective || g && g.phase !== "complete") {
      fail(objective ? objective.length > MAX.objective ? "未启动持续模式，目标最多 " + MAX.objective + " 个字符。" : "未启动持续模式，已有目标不能覆盖。" : "未启动持续模式，请为附件补充文字目标。");
      return;
    }
    let goal;
    try {
      return goal = ctx.goals.create(agent, { objective, maxGoalRounds: input.rounds }), begin(agent, goal, input, message.id);
    } catch {
      goal && ctx.goals.get(agent)?.id === goal.id && ctx.goals.disarm(agent), fail("原生目标无法启动，请检查目标状态。");
    }
  }
  async function execute(sessionId, action, input) {
    validate2(action, input), ensure(!disposed, "插件已停止。");
    let write = action !== "status";
    write && (ensure(!busy.has(sessionId), "本会话正在处理另一项操作，请稍后检查状态。"), busy.add(sessionId));
    try {
      let { agent } = await ctx.sessionController.resolveAgent(sessionId);
      ensure(!disposed && agent && agent.id === sessionId && agent.session.id === sessionId && ctx.agents.get(agent.id) === agent && agent.session.header?.origin !== "subagent", "请在当前标准会话中使用持续模式。");
      let s = restore(agent);
      if (!write) return snapshot(agent);
      let g = ctx.goals.get(agent);
      if (action === "unarm")
        return ensure(armed.get(agent)?.requestId === input.requestId, changed), armed.delete(agent), snapshot(agent);
      if (action === "arm" || action === "link")
        return s?.record.requestId === input.requestId || (ensure(!owned(s, g), "本会话已有持续任务，请先查看它的进度。"), ensure(ctx.tools.get("get_goal", agent) && ctx.tools.get("update_goal", agent) && ctx.tools.get("job_output", agent), "当前会话缺少原生目标或后台任务工具。"), input.checks?.length && ensure(
          directory(ctx, agent) && (ctx.tools.get("pwsh", agent) || ctx.tools.get("bash", agent)),
          "严格验收需要本地项目目录和 DSH 原生 PowerShell 或 Bash。"
        ), warnings.delete(agent), action === "arm" ? (ensure(!armed.has(agent) || armed.get(agent).requestId === input.requestId, changed), ensure(!g || g.phase === "complete", "当前已有目标。请关联原目标，或先从原生目标栏清除它。"), ensure(
          agent.status === "idle" && !agent.inbox.nextTurn.length && !agent.inbox.nextStep.length,
          "请等本轮及排队消息处理完再开始。"
        ), armed.set(agent, structuredClone(input))) : (ensure(g && g.id === input.id && g.revision === input.revision && g.phase !== "complete", changed), ensure(agent.status === "idle", "请先暂停原目标，等当前轮次结束后再关联。"), armed.delete(agent), ensure(await begin(agent, g, input), stopped))), snapshot(agent);
      ensure(s && s.record.runId === input.runId && g?.id === input.id && g.revision === input.revision && s.record.goalId === g.id, changed);
      let r = s.record;
      if (action === "kill") {
        let job2 = r.jobs.find((j) => j.id === input.jobId);
        return ensure(job2 && getJob(ctx, sessionId, job2)?.status === "running", "后台任务已结束、不可见或归属已变化。"), ctx.jobs.kill(job2.id, sessionId, "用户在持续模式中请求终止此后台任务"), snapshot(agent);
      }
      return ensure(owned(s, g), changed), action === "wake" ? (ensure(active(g) && !expired(s) && !s.unsaved && wake(s, input.waitId), "等待已结束，请查看最新进度。"), snapshot(agent)) : (action === "end" ? (stop(s, "end"), finish(s, "ended")) : action === "restrict" ? (r.reportOnly = !0, cancelWaits(s)) : action === "extend" && (ensure(expired(s) && !active(g) && !s.unsaved, "仅可给已到时且停止推进的任务增加时间。"), r.deadline = clock.now() + input.minutes * 6e4, r.runId = randomUUID2(), invalidate(s), schedule(s)), ensure(await checkpoint(s), stopped), snapshot(agent));
    } finally {
      write && busy.delete(sessionId);
    }
  }
  function changedGoal({ agent }) {
    armed.has(agent) && ctx.goals.get(agent)?.phase !== "complete" && armed.delete(agent);
    let s = current(agent);
    !s || s.record.end || (reconcile(s, ctx.goals.get(agent)), schedule(s), persist(s));
  }
  function activation({ sessionId, goal }) {
    let s = states.get(sessionId);
    !s || goal?.activation !== "disarmed" || !owned(s, goal) || queueMicrotask(() => {
      if (!live(s)) return;
      let g = ctx.goals.get(s.agent);
      !owned(s, g) || g.phase !== "active" || active(g) || g.revision !== goal.revision || (cancelWaits(s), closeWatch(s), invalidate(s) && persist(s));
    });
  }
  function sessionEvent(session, event) {
    if (event.type === "turn/end") {
      let agent = ctx.agents.get(session.id);
      agent?.session === session && reportFallback.delete(agent);
    }
    let s = states.get(session.id);
    if (!s || s.agent.session !== session) return;
    let changed2 = observe(ctx, s, event);
    (event.type === "job/registered" || event.type === "job/settled") && (changed2 = checkJob(ctx, s, event) || changed2), !s.record.end && event.type === "workspace-root/change" && directory(ctx, s.agent) !== s.workspace && (closeWatch(s), s.workspace = null, changed2 = invalidate(s) || changed2), changed2 && (s.record.failures >= 3 && !s.record.pauseReason && s.inRound && pauseFor(s, "repeat"), persist(s));
  }
  function steer({ agent, message }) {
    let s = current(agent);
    s && !s.record.end && !s.record.reportOnly && wantsReport(message) && agent.inbox.nextStep.some((m) => m.id === message.id) && (s.record.reportOnly = !0, cancelWaits(s), persist(s));
  }
  async function beforeStep({ agent, messages, step }, next) {
    let s = restore(agent);
    if (!s) return next();
    if (step === 1 && messages.length && messages.every((message) => {
      let id = noticeJobId(message);
      if (!id) return !1;
      let retired = s.retired.get(id), job2 = retired ?? s.record.jobs.find((j) => j.id === id);
      return !job2 || !getJob(ctx, agent.id, job2) ? !1 : retired || s.record.end || expired(s) || s.unsaved || !active(ctx.goals.get(agent));
    })) return { kind: "enter", messages: [] };
    if (s.record.end) return next();
    if (s.record.pauseReason && s.inRound && !messages.some((m) => m.source?.kind === "user")) return { kind: "reject" };
    if (s.initialId && messages.some((m) => m.id === s.initialId) && (!await s.ready || !live(s)))
      return { kind: "reject" };
    if (s.inRound && (expired(s) || s.unsaved))
      return stop(s, s.unsaved ? "storage" : "time"), { kind: "reject" };
    let msg = messages.find((m) => m.source.kind === "goal" && m.source.goalId === s.record.goalId && m.source.round > 0);
    if (msg) {
      if (s.ready && await s.ready, !live(s)) return { kind: "reject" };
      let goal = ctx.goals.get(agent);
      if (!owned(s, goal) || !active(goal) || goal.revision !== msg.source.revision) return next();
      if (expired(s) || s.unsaved) {
        stop(s, s.unsaved ? "storage" : "time");
        for (let m of [...messages].reverse())
          m.source.kind !== "goal" && ![...agent.inbox.nextTurn, ...agent.inbox.nextStep].some((x) => x.id === m.id) && agent.inbox.prepend("next-step", m);
        return { kind: "reject" };
      }
    }
    return messages.some(wantsReport) && !s.record.reportOnly && (s.record.reportOnly = !0, await persist(s)), next();
  }
  function pauseFor(s, reason) {
    let g = ctx.goals.get(s.agent);
    if (!live(s) || !owned(s, g) || !active(g) || s.record.pauseReason) return;
    s.record.pauseReason = reason, cancelWaits(s);
    let key = s.record.runId;
    queueMicrotask(() => {
      if (!live(s) || key !== s.record.runId || s.record.pauseReason !== reason) return;
      let current2 = ctx.goals.get(s.agent);
      if (!(!owned(s, current2) || !active(current2) || current2.revision !== g.revision))
        try {
          ctx.goals.pause(s.agent, ref(g));
        } catch {
          unsafe(s);
        }
    });
  }
  function completion(s, g, exec) {
    if (!s.record.checks.length || exec.name !== "update_goal" || exec.arguments?.action !== "complete" || exec.arguments.goal_id !== g.id || exec.arguments.revision !== g.revision) return;
    (s.workspace !== directory(ctx, s.agent) || !s.unwatch) && invalidate(s);
    let missing = pendingChecks(s.record);
    if (!missing.length) return;
    let id = exec.token ?? exec.callId ?? exec;
    return s.lastDenial !== id && active(g) && !s.record.pauseReason && (s.lastDenial = id, s.record.denied++, (s.record.denied >= 2 || s.record.reportOnly) && pauseFor(s, "verification"), persist(s)), "严格验收尚未通过 " + names(missing) + "。" + (s.record.pauseReason ? "持续任务已暂停，请等待用户处理。" : "请在预算内修正并核对指定检查。再次未达标就提交完成会暂停任务。");
  }
  function guard(exec) {
    if (reportFallback.has(exec.agent)) return reportGuard(exec.name, exec.arguments, null);
    let s = current(exec.agent);
    if (!s || s.record.end && !s.inRound) return;
    let g = ctx.goals.get(exec.agent);
    if (g?.id === s.record.goalId) {
      if (!s.record.end && exec.name === "update_goal" && exec.arguments?.action === "complete") {
        let reason = completion(s, g, exec);
        if (reason) return reason;
      }
      if (!(!s.inRound && !active(g))) {
        if (s.unsaved || expired(s) || s.record.end === "ended") return "本次持续任务已停止，不能发起新的操作。";
        if (s.record.end === "complete" && s.record.checks.length && s.inRound && !["get_goal", "read", "grep", "glob", "list", "job_list", "job_output"].includes(exec.name))
          return "本次严格验收已经结束，不能继续修改验收结果。请汇报结论。";
        if (s.record.pauseReason && s.inRound) return "持续任务已暂停，请等待用户处理。";
        if (s.record.reportOnly) return reportGuard(exec.name, exec.arguments, g.id);
      }
    }
  }
  async function aroundTool(exec, next) {
    let s = current(exec.agent);
    if (!s || s.record.end) return next();
    let g = ctx.goals.get(exec.agent);
    if (!owned(s, g)) return next();
    let denial = guard(exec);
    return denial ? { isError: !0, error: { message: denial }, content: [{ type: "text", text: denial }] } : active(g) ? (startCheck(ctx, s, exec) && persist(s), withWait(ctx, s, exec, next, clock.now)) : next();
  }
  function onResult(exec, result) {
    let s = current(exec.agent);
    !s || s.record.end || (toolOutcome(s, exec, result), checkResult(ctx, s, exec, result) && persist(s));
  }
  function prompt({ session }) {
    let s = states.get(session?.id);
    if (!s || s.agent.session !== session || s.record.end || s.unsaved || expired(s)) return "";
    let g = ctx.goals.get(s.agent);
    return owned(s, g) && active(g) ? guidance(s.record) : "";
  }
  function release({ agent }) {
    armed.delete(agent), reportFallback.delete(agent), warnings.delete(agent);
    let s = current(agent);
    s && (unschedule(s), cancelWaits(s), closeWatch(s), states.delete(agent.id));
  }
  async function close() {
    disposed = !0;
    for (let s of states.values()) {
      unschedule(s), cancelWaits(s), closeWatch(s);
      try {
        ctx.agents.get(s.agent.id) === s.agent && owned(s, ctx.goals.get(s.agent)) && ctx.goals.disarm(s.agent);
      } catch {
      }
    }
    states.clear(), await Promise.all(writes.values());
  }
  return { execute, restore, claimed, changedGoal, activation, sessionEvent, steer, beforeStep, guard, aroundTool, onResult, prompt, release, close };
}

// src/host/rpc.mjs
var MAX_BYTES = 64 * 1024, bad = (status) => new Response(null, { status });
async function handle(request, execute) {
  if (request.method !== "POST") return bad(405);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return bad(415);
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return bad(413);
  let msg;
  try {
    if (!request.body) return bad(400);
    let decoder = new TextDecoder("utf-8", { fatal: !0 }), n = 0, raw = "";
    for await (let chunk of request.body.values({ preventCancel: !0 })) {
      if (n += chunk.byteLength, n > MAX_BYTES) return bad(413);
      raw += decoder.decode(chunk, { stream: !0 });
    }
    msg = JSON.parse(raw + decoder.decode());
  } catch {
    return bad(400);
  }
  if (msg?.type !== "client-request" || msg.method !== ENDPOINT || typeof msg.rpcId != "string" || !msg.rpcId || msg.rpcId.length > 128) return bad(400);
  let result;
  try {
    request.signal.throwIfAborted(), ensure(isObject2(msg.payload), "请求无效。");
    let { sessionId, action, input } = msg.payload;
    ensure(isIdentifier(sessionId) && typeof action == "string", "无法识别当前会话。"), validate2(action, input), result = { ok: !0, value: await execute(sessionId, action, input) };
  } catch (e) {
    result = { ok: !1, error: { message: e instanceof ControlError ? e.message : "未确认操作结果，请检查原生目标和会话连接。" } };
  }
  return Response.json({ type: "server-response", rpcId: msg.rpcId, result }, {
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" }
  });
}
function registerApi(ctx, execute) {
  ctx.effect(() => ctx.connection.fetch.register({
    path: "/api/" + ENDPOINT,
    methods: ["POST"],
    requestBody: "streaming",
    fetch: (request) => handle(request, execute)
  }), "persistent-lab.owner-api");
}

// src/host/index.mjs
var name = "persistent-lab", inject = ["agents", "goals", "jobs", "connection", "sessionController", "sessions", "tools", "systemPrompt", "storageDomain", "workingDirectory"];
async function apply(ctx) {
  let domain = await ctx.storageDomain.open(spec), host = controller(ctx, domain.table("runs"));
  ctx.effect(() => async () => {
    await host.close(), await domain.close();
  }, "persistent-lab.lifecycle"), ctx.on("agent/created", ({ agent }) => {
    host.restore(agent);
  }), ctx.on("agent/disposed", host.release), ctx.on("goal/changed", host.changedGoal), ctx.on("goal/activation-changed", host.activation), ctx.on("session/event", host.sessionEvent), ctx.on("agent/inbox/inserted", host.steer), ctx.on("agent/inbox/claimed", (event) => {
    host.claimed(event);
  }), ctx.on("agent/pre-step", host.beforeStep), ctx.tools.guard(host.guard), ctx.on("tools/execute", host.aroundTool), ctx.on("tools/result", host.onResult), ctx.systemPrompt.context({ name: "persistent-lab", order: 750, required: !0, interpolate: !1, text: host.prompt }), registerApi(ctx, host.execute);
}
export {
  apply,
  inject,
  name
};
