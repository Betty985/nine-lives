/**
 * computed.ts —— 计算属性：有缓存的派生值。
 *
 * 参考 @vue/reactivity 3.4.x 的 computed.ts。
 * 官方 3.4 用 effect 的 dirtyLevel（0~4 的脏级别）做依赖链的精确刷新，
 * 我们采用 3.3 的经典简化版：一个 `_dirty` 布尔标记。
 *
 * 两个机制是核心：
 * 1. 惰性（lazy）：computed 的求值 effect 从不自动跑，只有第一次读 .value 才求值；
 * 2. 缓存 + 标脏：依赖变化时 scheduler 只把 _dirty 置 true 并通知订阅者（不立即重算），
 *    下一次读 .value 发现脏才重算。N 次触发 → 1 次重算。
 *
 * computed 链（computed 依赖 computed）的正确性来自 trigger 里「computed 优先重算」：
 * 最底层的源变化时，脏标记沿订阅链传播，任何一级 computed 都在被读取时才按序刷新。
 */

import { isFunction } from '@mini/shared';
import type { Dep } from './dep';
import { createDep } from './dep';
import { ReactiveEffect } from './effect';
import { ReactiveFlags, toRaw } from './reactive';
import { trackRefValue, triggerRefValue } from './ref';

export type ComputedGetter<T> = () => T;
export type ComputedSetter<T> = (v: T) => void;
export interface WritableComputedOptions<T> {
  get: ComputedGetter<T>;
  set: ComputedSetter<T>;
}

export function computed<T>(getter: ComputedGetter<T>): Ref<T>;
export function computed<T>(options: WritableComputedOptions<T>): Ref<T>;
export function computed<T>(
  getterOrOptions: ComputedGetter<T> | WritableComputedOptions<T>
): Ref<T> {
  let getter: ComputedGetter<T>;
  let setter: ComputedSetter<T> | undefined;
  if (isFunction(getterOrOptions)) {
    getter = getterOrOptions;
  } else {
    getter = getterOrOptions.get;
    setter = getterOrOptions.set;
  }
  return new ComputedRefImpl(getter, setter) as any;
}

class ComputedRefImpl<T> {
  public dep?: Dep;
  /** 惰性求值 effect：trigger 它的依赖时，scheduler 只标脏，不重跑 */
  public readonly effect: ReactiveEffect<T>;
  public readonly __v_isRef = true;
  public readonly [ReactiveFlags.IS_READONLY]: boolean;

  private _value!: T;
  private _dirty = true;

  constructor(
    getter: ComputedGetter<T>,
    private readonly _setter?: ComputedSetter<T>
  ) {
    this.effect = new ReactiveEffect<T>(
      () => getter(this._value),
      () => {
        // scheduler：依赖变化 → 标脏 → 通知订阅者（订阅者会在读取时触发真正的重算）
        if (!this._dirty) {
          this._dirty = true;
          triggerRefValue(this);
        }
      }
    );
    // 挂上 computed 标记：trigger 时 computed 优先重算（见 effect.ts trigger）
    this.effect.computed = this;
    this[ReactiveFlags.IS_READONLY] = !_setter;
  }

  get value() {
    const self = toRaw(this);
    // 1. 订阅者依赖收集（谁读了 computed.value，谁就被记进 computed 的 dep）
    trackRefValue(self);
    // 2. 脏了才重算（惰性 + 缓存）
    if (self._dirty) {
      self._dirty = false;
      self._value = self.effect.run()!;
    }
    return self._value;
  }

  set value(newValue: T) {
    if (this._setter) {
      this._setter(newValue);
    } else {
      console.warn('Write operation failed: computed value is readonly');
    }
  }
}
