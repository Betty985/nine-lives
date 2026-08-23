/**
 * effect.ts —— 依赖收集（track）与触发（trigger）的核心。
 *
 * 参考 @vue/reactivity 3.4.x 的 effect.ts，去掉了 effectScope 与 trackOpBit 标记优化。
 *
 * 三个角色：
 * - ReactiveEffect：一个可重跑的副作用（render 函数、watch 回调、computed 的求值函数都是它）；
 * - track：activeEffect 执行期间，读取响应式数据时把「当前 effect」登记进 dep；
 * - trigger：写入响应式数据时，找到对应 dep 并重跑其中的 effect。
 *
 * 全局结构（与官方同名）：
 *   targetMap: WeakMap<target, Map<key, Dep>>   —— 响应式对象 → 每个 key → 依赖集合
 *   activeEffect: 正在执行的 effect（一次只有一个，嵌套时用栈切换）
 *   shouldTrack: 是否允许收集（数组 push 系方法内部会临时关掉，见 baseHandlers.ts）
 */

import { isArray, isIntegerKey, isSymbol } from '@mini/shared';
import type { Dep } from './dep';
import { createDep } from './dep';

// —— 追踪操作类型（官方 constants.ts 的 TrackOpTypes / TriggerOpTypes）——
// 注意：用普通 enum 而非 const enum，const enum 跨文件引用在 esbuild（tsx）转译下有坑
export enum TrackOpTypes {
  GET = 'get',
  HAS = 'has',
  ITERATE = 'iterate',
}

export enum TriggerOpTypes {
  SET = 'set',
  ADD = 'add',
  DELETE = 'delete',
  CLEAR = 'clear',
}

// —— 运行时全局状态 ——
export let activeEffect: ReactiveEffect | undefined;
export let shouldTrack = true;
// pauseTracking / enableTracking 把旧值压栈，resetTracking 弹栈恢复
const trackStack: boolean[] = [];

export function pauseTracking() {
  trackStack.push(shouldTrack);
  shouldTrack = false;
}
export function enableTracking() {
  trackStack.push(shouldTrack);
  shouldTrack = true;
}
export function resetTracking() {
  const last = trackStack.pop();
  shouldTrack = last === undefined ? true : last;
}

// 响应式对象 → key → 依赖集合（key 也可以是 Symbol，比如下面的 ITERATE_KEY）
export const targetMap = new WeakMap<object, Map<string | symbol, Dep>>();

/**
 * 遍历专用虚拟 key：effect 里 `for...in` / `Object.keys` 会 track(target, ITERATE, ITERATE_KEY)，
 * 之后对象「新增 / 删除」属性时 trigger 会带上 ITERATE_KEY 这条依赖，遍历者因此重跑。
 * 普通属性读取无法表达「我要知道所有 key 的变化」，这就是需要虚拟 key 的原因。
 */
export const ITERATE_KEY = Symbol('iterate');

export interface ReactiveEffectRunner<T = any> {
  (): T;
  effect: ReactiveEffect<T>;
}

export interface ReactiveEffectOptions {
  /** 官方 effect(fn, options) 只有 scheduler / scope / onStop / allowRecurse，这里只取我们需要的 */
  lazy?: boolean;
  /** 官方签名是 (job: ReactiveEffectRunner) => void，实际无人用 job，这里简化为无参 */
  scheduler?: () => void;
  onStop?: () => void;
  allowRecurse?: boolean;
}

export class ReactiveEffect<T = any> {
  /** 本 effect 收集过的所有 dep —— run 前全量清空（cleanupEffect），重跑时重新收集 */
  deps: Dep[] = [];
  /** 是否可用：stop() 后 active 为 false，trigger 不再重跑它 */
  active = true;
  /** computed 实例会把自己挂上来（见 computed.ts），trigger 时 computed 需优先重算 */
  computed?: any;
  onStop?: () => void;
  /** 官方 3.4 支持「重入」标记：允许 effect 在自身执行期间再次被触发（watch 内部要用） */
  allowRecurse = false;
  /**
   * 调度器：trigger 时不直接 run，而是交给调用方决定怎么跑。
   * 第 2 步 runtime-core 的 queueJob（微任务批处理）就是通过它接进来的。
   * computed 的 scheduler 则是「只标脏，不重算」（惰性，见 computed.ts）。
   */
  scheduler?: () => void;

  constructor(
    public fn: () => T,
    scheduler?: () => void
  ) {
    this.scheduler = scheduler;
  }

  /** 官方核心：清空旧依赖 → 设为 activeEffect → 执行 fn（期间 get 会 track 到 this）→ 恢复现场 */
  run() {
    if (!this.active) {
      return this.fn();
    }
    // 依赖清理：上一次收集的依赖，这次没再读到就要删掉（否则「分支依赖」会误触发）
    cleanupEffect(this);

    const lastEffect = activeEffect;
    const lastShouldTrack = shouldTrack;
    activeEffect = this;
    shouldTrack = true;
    try {
      return this.fn();
    } finally {
      // 恢复现场：嵌套 effect 靠这里把 activeEffect 换回外层
      activeEffect = lastEffect;
      shouldTrack = lastShouldTrack;
    }
  }

  stop() {
    if (this.active) {
      cleanupEffect(this);
      this.onStop && this.onStop();
      this.active = false;
    }
  }
}

function cleanupEffect(effect: ReactiveEffect) {
  const { deps } = effect;
  for (let i = 0; i < deps.length; i++) {
    deps[i].delete(effect);
  }
  deps.length = 0;
}

/**
 * effect(fn, options)：创建 ReactiveEffect 并立即执行一次（首次收集依赖）。
 * 返回 runner：一个绑定了 run 的函数，runner.effect 可拿到实例（stop(runner) 用的就是这个）。
 */
export function effect<T = any>(fn: () => T, options?: ReactiveEffectOptions) {
  const _effect = new ReactiveEffect<T>(fn, options?.scheduler);
  if (options?.allowRecurse) _effect.allowRecurse = true;
  if (options?.onStop) _effect.onStop = options.onStop;
  // lazy: 官方默认创建即执行，lazy 用于 watch / computed 这类自己控制时机的场景
  if (!options || !options.lazy) {
    _effect.run();
  }
  const runner = _effect.run.bind(_effect) as ReactiveEffectRunner<T>;
  runner.effect = _effect;
  return runner;
}

export function stop(runner: ReactiveEffectRunner) {
  runner.effect.stop();
}

/** 把「当前 effect」登记进某个 dep（track 与 trackRefValue 共用） */
export function trackEffects(dep: Dep) {
  const effect = activeEffect!;
  if (!dep.has(effect)) {
    dep.add(effect);
    effect.deps.push(dep);
  }
}

/**
 * track(target, type, key)：读取响应式属性时收集依赖。
 * 只做三件事：找到 target → key 对应的 dep（没有就建），把 activeEffect 放进去。
 */
export function track(
  target: object,
  type: TrackOpTypes,
  key: string | symbol
) {
  if (!shouldTrack || !activeEffect) {
    return;
  }
  let depsMap = targetMap.get(target);
  if (!depsMap) {
    targetMap.set(target, (depsMap = new Map()));
  }
  let dep = depsMap.get(key);
  if (!dep) {
    depsMap.set(key, (dep = createDep()));
  }
  trackEffects(dep);
}

/**
 * trigger(target, type, key, ...)：写入响应式属性时触发依赖。
 * 关键：触发哪些 dep 由「写入的类型」决定，不是只触发写到的那个 key——
 * 新增属性会连累所有遍历者（ITERATE_KEY），数组新增索引会连累 length 依赖。
 */
export function trigger(
  target: object,
  type: TriggerOpTypes,
  key?: string | symbol,
  newValue?: unknown,
  oldValue?: unknown
) {
  const depsMap = targetMap.get(target);
  if (!depsMap) {
    return;
  }

  // 1. 收集受影响的 deps（官方 3.4 的 trigger 开头，去掉 Map/Set 分支）
  const deps: (Dep | undefined)[] = [];
  if (type === TriggerOpTypes.CLEAR) {
    deps.push(...depsMap.values());
  } else if (key === 'length' && isArray(target)) {
    // 直接改 length（如 arr.length = 2）会删掉末尾索引，那些索引的依赖也要触发
    const newLength = Number(newValue);
    depsMap.forEach((dep, k) => {
      if (k === 'length' || (!isSymbol(k) && k >= newLength)) {
        deps.push(dep);
      }
    });
  } else {
    if (key !== undefined) {
      deps.push(depsMap.get(key));
    }
    switch (type) {
      case TriggerOpTypes.ADD:
        if (!isArray(target)) {
          // 对象新增属性：所有遍历者都要重跑（遍历者订阅的是 ITERATE_KEY）
          deps.push(depsMap.get(ITERATE_KEY));
        } else if (isIntegerKey(key)) {
          // 数组新增索引：length 变了，依赖 length 的（如 v-for 的数量）要重跑
          deps.push(depsMap.get('length'));
        }
        break;
      case TriggerOpTypes.DELETE:
        if (!isArray(target)) {
          deps.push(depsMap.get(ITERATE_KEY));
        }
        break;
      case TriggerOpTypes.SET:
        break;
    }
  }

  // 2. 拍平去重（同一 effect 可能同时订阅多个受影响 dep）
  const effects: ReactiveEffect[] = [];
  for (const dep of deps) {
    if (dep) {
      effects.push(...dep);
    }
  }

  // 3. 执行：computed 优先重算（官方 3.4 用 dirtyLevel 实现同样的顺序保证），
  //    普通 effect 读到的一定是最新的 computed 值。
  for (const effect of effects) {
    if (effect.computed) {
      triggerEffect(effect);
    }
  }
  for (const effect of effects) {
    if (!effect.computed) {
      triggerEffect(effect);
    }
  }
}

function triggerEffect(effect: ReactiveEffect) {
  // 防止自触发导致的无限递归：effect 执行中又改了同一个数据
  //（官方：`effect !== activeEffect || effect.allowRecurse`）
  if (effect !== activeEffect || effect.allowRecurse) {
    if (effect.scheduler) {
      effect.scheduler();
    } else {
      effect.run();
    }
  }
}

/** 触发一个 dep 里的全部 effect（trigger 与 triggerRefValue 共用） */
export function triggerEffects(dep: Dep) {
  const effects = [...dep];
  for (const effect of effects) {
    triggerEffect(effect);
  }
}
