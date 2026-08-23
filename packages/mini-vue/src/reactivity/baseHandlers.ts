/**
 * baseHandlers.ts —— reactive 的 Proxy 处理器（官方同名文件）。
 *
 * 参考 @vue/reactivity 3.4.x 的 baseHandlers.ts，去掉 readonly / shallow 分支。
 *
 * 核心是 get / set 两个 trap：
 * - get：读取时 track 收集依赖；返回嵌套对象时惰性包成 reactive（lazy proxy，见下）；
 *       返回 ref 时自动解包成 .value（模板里 state.count 直接拿值，靠的就是它）；
 * - set：写入后按「新增 or 修改」触发 trigger（ADD 会连带触发遍历者与 length）。
 *
 * 惰性深层代理（lazy proxy）：官方只在 get 到嵌套对象时才 proxy 它，而不是创建时递归全包——
 * 只读到的部分才付代理成本，这也是 Proxy 方案相比 Vue 2 递归 Object.defineProperty 的优势之一。
 */

import {
  hasChanged,
  hasOwn,
  isArray,
  isIntegerKey,
  isObject,
  isSymbol,
  makeMap,
} from '@mini/shared';
import {
  ITERATE_KEY,
  TrackOpTypes,
  TriggerOpTypes,
  pauseTracking,
  resetTracking,
  track,
  trigger,
} from './effect';
import { ReactiveFlags, reactive, reactiveMap, toRaw } from './reactive';
import { isRef } from './ref';

/** 读取这些 key 不追踪（内部元信息） */
const isNonTrackableKeys = makeMap('__proto__,__v_isRef,__isVue');

/**
 * 内置 Symbol 白名单：这些属性（Symbol.iterator、Symbol.toPrimitive 等）的读取不收集依赖——
 * 语言层面的协议调用不该让 effect 挂上依赖，否则 `for...of`、隐式类型转换都会产生假依赖。
 */
const builtInSymbols = new Set<symbol>(
  Object.getOwnPropertyNames(Symbol)
    .filter((key) => key !== 'arguments' && key !== 'caller')
    .map((key) => (Symbol as any)[key])
    .filter(isSymbol)
);

/** 数组方法插桩（官方 arrayInstrumentations）：修正数组方法在 proxy 上的两个坑 */
const arrayInstrumentations = createArrayInstrumentations();

function createArrayInstrumentations() {
  const instrumentations: Record<string, Function> = {};

  // 坑 1：includes('a') 用原始值查不到代理后的元素（proxy 每次 get 都返回新包装的对象）。
  // 解决：先把所有索引 track 一遍（数组内容变化时调用者要重跑），再用原始数组查；
  // 查不到（res === -1 / false）时把参数也还原成原始值再查一次（参数可能是 reactive 的）。
  (['includes', 'indexOf', 'lastIndexOf'] as const).forEach((key) => {
    instrumentations[key] = function (this: unknown, ...args: unknown[]) {
      const arr = toRaw(this) as any[];
      for (let i = 0, l = this.length; i < l; i++) {
        track(arr, TrackOpTypes.GET, i + '');
      }
      const res = arr[key](...args);
      if (res === -1 || res === false) {
        return arr[key](...args.map(toRaw));
      } else {
        return res;
      }
    };
  });

  // 坑 2：push/pop 等会「读取 length + 写入索引」，会让自己执行期间收集一堆依赖（自触发）。
  // 解决：执行期间暂停追踪（pauseTracking），完事再恢复。
  (['push', 'pop', 'shift', 'unshift', 'splice'] as const).forEach((key) => {
    instrumentations[key] = function (this: unknown, ...args: unknown[]) {
      pauseTracking();
      const res = (toRaw(this) as any)[key].apply(this, args);
      resetTracking();
      return res;
    };
  });

  return instrumentations;
}

/** hasOwnProperty 修正：让 `obj.hasOwnProperty(k)` 也建立依赖（官方同款） */
function hasOwnProperty(this: object, key: string) {
  const obj = toRaw(this);
  track(obj, TrackOpTypes.HAS, key);
  return hasOwn(obj, key);
}

const get = (target: any, key: string | symbol, receiver: object) => {
  // —— 内部标志位：优先返回，不参与依赖收集 ——
  if (key === ReactiveFlags.IS_REACTIVE) return true;
  else if (key === ReactiveFlags.IS_READONLY) return false;
  else if (key === ReactiveFlags.IS_SHALLOW) return false;
  else if (key === ReactiveFlags.RAW) {
    // 只有「通过代理本身（或同原型对象）」读取才暴露原始对象，防止误把 raw 泄露
    if (
      receiver === reactiveMap.get(target) ||
      Object.getPrototypeOf(target) === Object.getPrototypeOf(receiver)
    ) {
      return target;
    }
    return;
  }

  const targetIsArray = isArray(target);
  if (targetIsArray && hasOwn(arrayInstrumentations, key)) {
    return Reflect.get(arrayInstrumentations, key, receiver);
  }
  if (key === 'hasOwnProperty') {
    return hasOwnProperty;
  }

  const res = Reflect.get(target, key, receiver);

  // 语言内建协议 / 元信息 key：不追踪
  if (isSymbol(key) ? builtInSymbols.has(key) : isNonTrackableKeys(key)) {
    return res;
  }

  track(target, TrackOpTypes.GET, key);

  if (isRef(res)) {
    // ref 自动解包：读代理的 ref 属性直接拿到值（数组里不解包，见 ref.ts 的说明）
    return targetIsArray && isIntegerKey(key) ? res : res.value;
  }
  if (isObject(res)) {
    // 惰性深层代理：嵌套对象首次被读取才包一层 reactive
    return reactive(res);
  }
  return res;
};

const set = (
  target: any,
  key: string | symbol,
  value: unknown,
  receiver: object
) => {
  const oldValue = target[key];
  // 还原成原始值再比较 / 存储（避免代理对象被塞进 raw target）
  value = toRaw(value);

  // ref 快捷通道：给 ref 属性直接赋值（state.count = 1），等价于改 ref.value——
  // 直接走 RefImpl 的 setter，让 ref 自己的依赖被触发
  if (!isArray(target) && isRef(oldValue) && !isRef(value)) {
    oldValue.value = value;
    return true;
  }

  // 区分「新增属性」还是「修改已有」：决定触发 ADD（连带遍历者）还是 SET
  const hadKey =
    isArray(target) && isIntegerKey(key)
      ? Number(key) < target.length
      : hasOwn(target, key);
  const result = Reflect.set(target, key, value, receiver);
  // 只有真正写进原始对象才触发（receiver 可能是别的对象的代理，如原型链写入）
  if (target === toRaw(receiver)) {
    if (!hadKey) {
      trigger(target, TriggerOpTypes.ADD, key, value);
    } else if (hasChanged(value, oldValue)) {
      trigger(target, TriggerOpTypes.SET, key, value, oldValue);
    }
  }
  return result;
};

const deleteProperty = (target: any, key: string | symbol) => {
  const hadKey = hasOwn(target, key);
  const oldValue = target[key];
  const result = Reflect.deleteProperty(target, key);
  if (result && hadKey) {
    trigger(target, TriggerOpTypes.DELETE, key, undefined, oldValue);
  }
  return result;
};

const has = (target: object, key: string | symbol) => {
  const result = Reflect.has(target, key);
  if (!isSymbol(key) || !builtInSymbols.has(key)) {
    track(target, TrackOpTypes.HAS, key);
  }
  return result;
};

// for...in / Object.keys：订阅 ITERATE_KEY，对象增删 key 时遍历者重跑
const ownKeys = (target: object) => {
  track(target, TrackOpTypes.ITERATE, isArray(target) ? 'length' : ITERATE_KEY);
  return Reflect.ownKeys(target);
};

export type MutableReactiveHandler = ProxyHandler<object>;

export const mutableHandlers: MutableReactiveHandler = {
  get,
  set,
  deleteProperty,
  has,
  ownKeys,
};
