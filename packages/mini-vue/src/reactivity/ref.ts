/**
 * ref.ts —— ref：把「单个值」变成响应式（reactive 只能代理对象）。
 *
 * 参考 @vue/reactivity 3.4.x 的 ref.ts。
 * - RefImpl 内部维护两个值：_rawValue（原始值，用于比较）与 _value（对象值会被 reactive 包装）；
 * - 对象型 ref 的深层响应不是递归，而是和 reactive 一样靠 toReactive 惰性包装；
 * - 未实现：shallowRef / customRef / toRefs / toRef / proxyRefs（setup 解构时才会用到 toRefs 家族）。
 *
 * 注意：模板里直接写 ref 属性（`count`）拿到的不是 ref 对象而是 .value（解包），
 * 这个解包发生在 baseHandlers.ts 的 get trap 与 setup 返回值的 proxyRefs 里，不在本文件。
 */

import { hasChanged } from '@mini/shared';
import type { Dep } from './dep';
import { createDep } from './dep';
import {
  activeEffect,
  shouldTrack,
  trackEffects,
  triggerEffects,
} from './effect';
import { toRaw, toReactive } from './reactive';

export interface Ref<T = any> {
  value: T;
  dep?: Dep;
  /** 官方用字符串常量标记（ReactiveFlags.IS_REF），我们直接写字符串 */
  __v_isRef: true;
}

export function ref<T>(value: T): Ref<T> {
  return createRef(value) as Ref<T>;
}

function createRef(rawValue: unknown): Ref {
  // 传进来的是 ref 就直接返回（ref(ref(x)) 幂等，官方同款）
  if (isRef(rawValue)) {
    return rawValue as Ref;
  }
  return new RefImpl(rawValue);
}

class RefImpl<T = any> {
  public __v_isRef = true;
  public dep?: Dep;
  private _value: T;

  constructor(private _rawValue: T) {
    // 对象值存进 _value 前包一层 reactive（惰性，只有这一个是包装过的）
    this._value = toReactive(_rawValue) as T;
  }

  get value() {
    // 读 ref.value 与读对象的属性一样收集依赖（activeEffect 会订阅这个 ref 的 dep）
    trackRefValue(this);
    return this._value;
  }

  set value(newVal: T) {
    newVal = toRaw(newVal) as T;
    if (hasChanged(newVal, this._rawValue)) {
      this._rawValue = newVal;
      this._value = toReactive(newVal) as T;
      triggerRefValue(this, newVal);
    }
  }
}

export function isRef(r: unknown): r is Ref {
  return !!(r && (r as Ref).__v_isRef === true);
}

export function unref<T>(ref: T): T extends Ref<infer V> ? V : T {
  return isRef(ref) ? (ref as Ref).value : (ref as T);
}

/** 官方 trackRefValue：ref 的 dep 是惰性创建的（没人读它之前连 dep 都不存在） */
export function trackRefValue(ref: Ref) {
  if (shouldTrack && activeEffect) {
    ref = toRaw(ref) as Ref;
    trackEffects((ref.dep ||= createDep()));
  }
}

export function triggerRefValue(ref: Ref, newVal?: unknown) {
  ref = toRaw(ref) as Ref;
  const dep = ref.dep;
  if (dep) {
    triggerEffects(dep);
  }
}
