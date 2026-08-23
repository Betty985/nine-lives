/**
 * dep.ts —— Dep：一个 key 的全部依赖 effect 的集合。
 *
 * 参考 @vue/reactivity 3.4.x 的 dep.ts。
 * 官方 3.4 的 dep 是 `Map<ReactiveEffect, trackId>`：trackId 是 effect 每次 run 递增的编号，
 * 用「编号比对」实现依赖的增量清理（只有失效的依赖才删）。我们简化为 `Set<ReactiveEffect>`，
 * 清理策略改成「run 前全量清空、重跑时重新收集」——语义等价，省掉了 trackId 簿记，
 * 代价是每次重跑要遍历旧 deps 删除（官方 3.5 又换成了双向链表 + Link 节点，同样是增量清理）。
 *
 * 教学关注点：dep 的增删只发生在这两个函数里（trackEffects 添加 / cleanupEffect 删除），
 * 所以「依赖收集」与「依赖清理」都只在一处维护。
 */

import type { ReactiveEffect } from './effect';

export type Dep = Set<ReactiveEffect>;

export const createDep = (effects?: ReactiveEffect[]): Dep =>
  new Set<ReactiveEffect>(effects);
