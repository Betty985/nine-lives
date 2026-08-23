# 为什么需要 Fiber 协调器？

> **一句话结论**：React 把"状态 → 视图"的同步建模为"重新执行组件函数 + 对比新旧树"，
> 而非 Vue 式的依赖追踪；既然每次更新都要重渲染整棵子树，就必须让渲染过程
> **可中断、可恢复、有优先级**——Fiber 链表把递归调用栈改造成结构化工作单元，
> 这是 React 一切并发特性的地基。

## 1. 问题：状态与视图的同步

与 Vue 一样（见 [为什么需要响应式系统](../vue/why-reactivity.md)），React 存在的基本理由
也是把"状态 → 视图"的同步从**命令式**变成**声明式**：

```js
// 命令式：每次状态变化，你都要亲手找到并更新对应的 DOM 节点
let count = 0
el.textContent = count
count++                 // 忘了更新 DOM，界面就错了

// 声明式（React）：只描述"视图长什么样"，更新由框架负责
function Counter() {
  const [count, setCount] = useState(0)
  return <div>{count}</div>   // 视图 = 状态的函数；setCount 后视图自动变
}
```

但 React 感知状态变化的方式与 Vue 截然不同：**没有 Proxy，没有依赖追踪**。
组件被建模为纯函数 `UI = f(state)`，`setState` 显式触发后，React 重新执行组件函数、
产出新的元素树，与上一次的树做 diff，再提交到 DOM（官方文档的三段式：
render → reconcile → commit）。

| | Vue | React |
| --- | --- | --- |
| 感知变化 | Proxy 自动追踪"读了哪些属性" | `setState` 显式触发，不追踪读取 |
| 更新范围 | 只重跑依赖了该状态的 effect / render | 重新执行组件函数，diff 整棵子树 |
| 更新时机 | trigger 同步 + 渲染器批处理 | 异步调度，按优先级排队 |

Vue 用运行期代理换来"自动化"，代价是拦截的复杂度；React 坚持
**显式 setState + 纯函数渲染**，代价是**每次更新都要全量重渲染**——
树越大、更新越频繁，这个成本越不能接受。Fiber 就是为了让"全量重渲染"可控而生的。

## 2. 为什么是 Fiber 而不是递归？

React 最初的协调器（Stack Reconciler）对组件树做**同步递归**：从根一路递归到叶子，
整棵树 render 完才返回。它有两个结构性缺陷（React 18 的并发特性正是为解决它们而来）：

1. **不可中断**——一次更新必须一口气跑完，期间主线程被占死；
   大组件树的一次渲染可能超过 100ms，输入、动画全部卡顿（掉帧）；
2. **没有优先级**——所有更新一视同仁排队，低优先级更新（如大数据列表渲染）
   会挡住高优先级交互（点击、输入）的响应。

Fiber（React 16 引入）把协调器重写为**可中断、可恢复、可放弃**的结构化算法，
三个关键设计：

1. **Fiber 节点 = 结构化工作单元**——每个组件 / 元素对应一个 Fiber 对象，
   保存 `tag` / `type` / `key` / `props`，用 `child` / `sibling` / `return`
   三个指针把**递归调用栈变成链表**。链表是普通对象，遍历随时可以停、可以续，
   不依赖 JS 调用栈；
2. **可中断渲染（时间切片）**——渲染被拆成小片，每片约 5ms（调度器默认时间片），
   用完就把主线程让回浏览器处理输入与动画，下次从未完成的遍历继续。为此保留
   两棵树：**current**（已提交、正在展示）与 **workInProgress**（正在构建），
   通过 `alternate` 互指——双缓冲保证"渲染到一半"的树永远不会被用户看到；
3. **优先级调度（lane 模型）**——每次更新标记一条 lane（React 18 起共 31 条可用），
   高优先级更新（点击、输入）可以**打断**正在进行的低优先级渲染；
   低优先级更新过期（expired）后强制同步完成，避免永远饿死。

这套能力在 React 18 汇总为**并发渲染（Concurrent Rendering）**：`createRoot` 开启后，
渲染可以暂停、恢复、放弃（配合 Suspense 甚至可以等待异步数据）；
`startTransition` 则允许把非紧急更新显式标记为低优先级。

## 3. 权威信源

- [官方文档：Render and Commit](https://react.dev/learn/render-and-commit) —— 渲染管线：render → reconcile → commit
- [React 18 发布博客（Concurrent Features）](https://react.dev/blog/2022/03/29/react-v18)
- [The Plan for React 18（并发渲染的官方路线图）](https://react.dev/blog/2021/06/08/the-plan-for-react-18)
- [facebook/react · packages/react-reconciler](https://github.com/facebook/react/tree/main/packages/react-reconciler) —— Fiber 节点、beginWork / completeWork、双缓冲的一手实现
- [Inside Fiber（对新协调算法的深度剖析）](https://indepth.dev/posts/1001/inside-fiber-in-depth-overview-of-the-new-reconciliation-algorithm-in-react)

## 4. 对我们的实现意味着什么

`reconciler/` 目录实现一条最小链路：`element → Fiber 树（beginWork / completeWork）→ commit`。

1. **FiberNode**：`tag`（区分组件 / 原生元素 / 文本）、`type`、`key`、`props`，
   `child` / `sibling` / `return` 指针、`alternate`、`updateQueue`（更新队列）、
   `memoizedState`（Hooks 链表，见 [为什么需要 Hooks](why-hooks.md)）；
2. **beginWork / completeWork**：深度优先遍历 fiber 树——begin 时执行组件函数、
   对比新旧 props 产出子 fiber；complete 时组装完成的子树；
3. **commit**：遍历完成树，真正操作 DOM（增删改节点、更新 props）；
4. **调度**：第一步先做同步调度（更新来了立即跑完 render + commit）。
   lane 优先级与时间切片留作第二步——它们只是"遍历到一半能不能停"的策略，
   并不改变协调算法本身。
