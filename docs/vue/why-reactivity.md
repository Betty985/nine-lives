
# 为什么需要响应式系统？

> **一句话结论**：声明式 UI 要求"状态变、视图自动变"，响应式系统就是实现这个自动同步的
> 观察者机制；Vue 3 用 Proxy 重写了它，是因为 Vue 2 的 `Object.defineProperty` 方案
> 存在三个结构性缺陷，补丁无法根治。

## 1. 问题：状态与视图的同步

框架存在的基本理由，是把"状态 → 视图"的同步从**命令式**变成**声明式**：

```js
// 命令式：每次状态变化，你都要亲手找到并更新对应的 DOM 节点
let count = 0
el.innerHTML = count
count++                 // 忘了更新 DOM，界面就错了
el.innerHTML = count    // 手动同步，极易遗漏

// 声明式（Vue）：只描述"视图长什么样"，同步由框架负责
const state = reactive({ count: 0 })
// 视图 = 状态的函数；state.count 变了，视图自动变
```

要做到这一点，框架必须在"状态被读取"和"状态被修改"时都能感知——
这就是**观察者（依赖追踪）**机制：读取时记录"谁依赖了它"，修改时通知"依赖它的人"。
响应式系统 = 自动化的观察者。

## 2. 为什么 Vue 3 要重写成 Proxy？

### Vue 1/2：Object.defineProperty + 依赖收集

Vue 2 在 getter 中收集依赖（track），在 setter 中触发更新（trigger）。但 `defineProperty`
只能拦截**已存在的属性**，这带来三个结构性缺陷（不是 bug，是 API 的边界）：

1. **无法检测属性新增与删除**——必须用 `Vue.set` / `Vue.delete` 补丁 API 才能让新属性响应式；
2. **无法检测数组索引赋值与 `length` 变化**——只能篡改 7 个数组方法
   （`push` / `pop` / `shift` / `unshift` / `splice` / `sort` / `reverse`）来补救；
3. **初始化必须递归遍历所有属性**——创建响应式对象时全量 walk，
   深层大对象的初始化开销随对象深度增长。

### Vue 3：为什么是 Proxy

1. **覆盖所有操作**——Proxy 能拦截 13 种内部方法（`get` / `set` / `has` / `deleteProperty` /
   `ownKeys` / `getOwnPropertyDescriptor` / `defineProperty` / …），新增、删除、数组索引、
   `length`、`in`、`for...in` 全部自然响应，不再需要补丁 API；
2. **惰性代理（lazy）**——嵌套对象不在创建时递归代理，而是在**第一次访问时**才代理，
   初始化成本从"遍历整棵树"降为"只沿着访问路径走"；
3. **原生支持 Map / Set / WeakMap / WeakSet**；
4. **按需精确收集**——依赖关系只在 effect 执行期间建立：访问了哪些属性，就收集哪些。
   Vue 2 是创建对象时全量遍历并挂 getter/setter，依赖粒度粗、边界问题多；
   Vue 3 是运行期按需追踪，effect 只对真正读过的属性建立依赖。

### 三个基本构件（Vue 3 的最小响应式单元）

| 构件 | 职责 | 官方源文件 |
| --- | --- | --- |
| `effect` | 依赖收集的"上下文"：effect 运行期间读取的响应式数据会被记录 | `reactivity/src/effect.ts` |
| `track` / `trigger` | 建立与触发 `target → key → effect` 的依赖关系 | `reactivity/src/effect.ts` |
| `reactive` / `ref` / `computed` | 面向用户的响应式状态 API | `reactive.ts` / `ref.ts` / `computed.ts` |

一个关键事实：**响应式触发本身是同步的**。`trigger` 只做两件事——找出依赖该状态的 effect，
并把它们交给**调度器**（scheduler）排队。真正的"批处理 + 异步刷新"在运行时层
（`runtime-core/src/scheduler.ts`）完成：一次事件循环里修改 100 次数据，
也只在微任务里渲染 1 次。这个分层是刻意的：`@vue/reactivity` 保持框架无关，
调度的时机交给使用方（渲染器）决定。

## 3. 权威信源

- [官方文档：Reactivity in Depth](https://vuejs.org/guide/extras/reactivity-in-depth.html)
- [Rethinking Reactivity（尤雨溪 · Reactivity Conf 2021）](https://www.youtube.com/watch?v=rzBG2wWjVX8)
- [vuejs/core · packages/reactivity](https://github.com/vuejs/core/tree/main/packages/reactivity) —— Proxy 陷阱、惰性代理、track/trigger 的一手实现
- [vuejs/rfcs](https://github.com/vuejs/rfcs) —— 设计决策的 RFC 流程

## 4. 对我们的实现意味着什么

第一步只实现一条最小链路：`reactive → track → trigger → effect`，外加 `ref` 与 `computed`。
文件命名对齐官方：`reactive.ts` / `baseHandlers.ts`（get/set 陷阱）/ `effect.ts` / `ref.ts` / `computed.ts`。
`readonly`、`shallow*`、`toRaw` 等变体暂不做——它们只是同一套机制的参数化，
等骨架跑通后再按需补充。
