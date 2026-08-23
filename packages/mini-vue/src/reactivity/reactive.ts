/**
 * reactive.ts —— 响应式对象的入口：reactive() + createReactiveObject() + 标志位判断。
 *
 * 参考 @vue/reactivity 3.4.x 的 reactive.ts。
 * 官方 3.4 支持 readonly / shallow / markRaw / Map·Set（collectionHandlers），
 * 我们只做 mutable 的普通对象与数组，其余 API 在注释里标注为「可选扩展」。
 */

import { isObject, toRawType } from '@mini/shared';
import { mutableHandlers, type MutableReactiveHandler } from './baseHandlers';

// 官方把标志位定义在 ReactiveFlags 枚举里（值是字符串），我们直接写成字符串常量
export enum ReactiveFlags {
  SKIP = '__v_skip',
  IS_REACTIVE = '__v_isReactive',
  IS_READONLY = '__v_isReadonly',
  IS_SHALLOW = '__v_isShallow',
  RAW = '__v_raw',
}

// target 分类（官方 targetTypeMap）：COLLECTION 需要专门的 collectionHandlers，
// 我们没实现，Map/Set 一律按 INVALID 处理（原样返回，不代理）。
export enum TargetType {
  INVALID = 0,
  COMMON = 1,
  COLLECTION = 2,
}

function targetTypeMap(rawType: string) {
  switch (rawType) {
    case 'Object':
    case 'Array':
      return TargetType.COMMON;
    case 'Map':
    case 'Set':
    case 'WeakMap':
    case 'WeakSet':
      return TargetType.COLLECTION;
    default:
      return TargetType.INVALID;
  }
}

/** target → 它的代理，保证同一个对象只代理一次（reactive(reactive(x)) === reactive(x)） */
export const reactiveMap = new WeakMap<object, any>();

export function reactive<T extends object>(target: T): T {
  // 官方：已经是 readonly 的代理直接返回（我们不支持 readonly，保留此检查以对齐语义）
  if (isReadonly(target)) {
    return target;
  }
  return createReactiveObject(target, mutableHandlers, reactiveMap);
}

/**
 * createReactiveObject：代理工厂，官方 3.4 的完整防御链：
 * 非对象 → 已代理 → 已有代理 → 不可扩展 / 未知类型，逐个挡掉后 new Proxy。
 */
function createReactiveObject(
  target: object,
  baseHandlers: MutableReactiveHandler,
  proxyMap: WeakMap<object, any>
) {
  if (!isObject(target)) {
    console.warn(`value cannot be made reactive: ${String(target)}`);
    return target;
  }
  // 已经是代理（读过 __v_raw 的说明它是我们创建的 proxy）
  if ((target as any)[ReactiveFlags.RAW]) {
    return target;
  }
  const existingProxy = proxyMap.get(target);
  if (existingProxy) {
    return existingProxy;
  }
  // 官方 getTargetType：__v_skip 或不可扩展的对象不代理
  if (
    (target as any)[ReactiveFlags.SKIP] ||
    !Object.isExtensible(target) ||
    targetTypeMap(toRawType(target)) !== TargetType.COMMON
  ) {
    return target;
  }
  const proxy = new Proxy(target, baseHandlers);
  proxyMap.set(target, proxy);
  return proxy;
}

export function isReactive(value: unknown): boolean {
  // 官方：readonly(reactive(x)) 也要算 reactive（读到底层代理的标记）
  if (isReadonly(value)) {
    return isReactive((value as any)[ReactiveFlags.RAW]);
  }
  return !!(value && (value as any)[ReactiveFlags.IS_REACTIVE]);
}

export function isReadonly(value: unknown): boolean {
  return !!(value && (value as any)[ReactiveFlags.IS_READONLY]);
}

export function isShallow(value: unknown): boolean {
  return !!(value && (value as any)[ReactiveFlags.IS_SHALLOW]);
}

export function isProxy(value: unknown): boolean {
  return isReactive(value) || isReadonly(value);
}

/** 剥掉代理，拿到原始对象（ref / 数组 instrument 里反复用到） */
export function toRaw<T>(observed: T): T {
  const raw = observed && (observed as any)[ReactiveFlags.RAW];
  return raw ? toRaw(raw) : observed;
}

/** 对象 → reactive 包装；非对象原样返回。ref 存对象值时、代理 get 到嵌套对象时都走它 */
export const toReactive = <T extends unknown>(value: T): T =>
  isObject(value) ? reactive(value as object) : value;

// —— 未实现的可选扩展（官方 API 均存在，本仓库最小实现跳过）——
// readonly / shallowReactive / shallowReadonly / markRaw：需要 ReadonlyReactiveHandler 与浅层版本
