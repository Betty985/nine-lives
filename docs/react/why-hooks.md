# 为什么需要 Hooks？

> **一句话结论**：class 组件把同一关注点的逻辑拆散到多个生命周期、把无关逻辑捆在
> 同一个生命周期里，逻辑复用只能靠 HOC / render props，嵌套成"包装地狱"。
> Hooks 让函数组件拥有状态与副作用，把"按生命周期切分"改为"按关注点切分"，
> 复用逻辑退化为普通函数提取。

## 1. 问题：组件的状态与副作用

组件不只是"把 props 渲染成 UI"——它还有**状态**与**副作用**（订阅、请求、操作 DOM）。
React 早期只有 class 组件能承载这些，而 class 有三个官方反复承认的问题
（React Conf 2018 上 Dan Abramov 的总结）：

1. **逻辑复用难**——状态逻辑无法在组件间直接共享，只能抽成 HOC / render props，
   层层嵌套形成包装地狱（wrapper hell），元素树层级随之膨胀；
2. **同一关注点被生命周期拆散**——订阅一个数据源，要分别在
   `componentDidMount`（订阅）和 `componentDidUpdate`（重新订阅）写两遍；
   而同一个 `componentDidMount` 里又塞着互不相关的订阅与请求；
3. **class 本身的心智负担**——`this` 绑定、`super()`、`constructor`；
   函数组件（当时叫 stateless functional component）则完全没有状态能力。

## 2. 为什么是 Hooks？

Hooks（React 16.8，2019 年 2 月）把状态与副作用"注入"普通函数组件：

1. **函数组件 + 状态**——`useState` 让组件成为"纯函数 + 内部状态寄存器"，
   class、`this`、生命周期方法全部不再需要；
2. **副作用按关注点组织**——`useEffect` 把订阅 / 请求等副作用声明为
   "渲染完之后该做的事"，同一逻辑写在一处，依赖数组（`[dep]`）声明"什么变了才重跑"。
   这是把命令式的"在哪个时机做什么"变成声明式的"依赖什么、做什么"；
3. **复用 = 普通函数**——自定义 Hook（`useXxx`）只是"内部调用其他 hooks 的函数"，
   复用不再引入任何包装层。

实现细节值得单独强调：**Hooks 没有名字，只有顺序**。React 把组件每次渲染时
调用的 hooks 按顺序挂成一个链表（存在 fiber 的 `memoizedState` 上），下一次渲染
按同样顺序取回各自的 state。这就是 "Rules of Hooks" 的由来——不能在条件 / 循环里
调用 hooks：只要某次渲染少调用一个，链表就错位，state 会串到别的 hook 上。
这也正是 hooks 与 Vue 的 setup / Composition API 的机制差异：Vue 的 setup 闭包
按变量名引用状态，没有调用顺序约束；React 的 hooks 靠调用顺序对应 fiber 上的
链表节点，顺序不能乱。

## 3. 权威信源

- [官方文档：Hooks 参考](https://react.dev/reference/react/hooks)
- [Rules of Hooks](https://react.dev/reference/rules/rules-of-hooks)
- [React 16.8 发布博客（Hooks 正式发布）](https://react.dev/blog/2019/02/06/react-v16.8.0)
- [React Today and Tomorrow and 90% Cleaner React（Dan Abramov · React Conf 2018）](https://www.youtube.com/watch?v=dpw9EHDh2bM) —— Hooks 设计动机的第一手陈述
- [React Hooks RFC](https://github.com/reactjs/rfcs/blob/main/text/0068-react-hooks.md)
- [facebook/react · ReactFiberHooks.js](https://github.com/facebook/react/blob/main/packages/react-reconciler/src/ReactFiberHooks.js) —— memoizedState 链表的一手实现

## 4. 对我们的实现意味着什么

`hooks/` 目录先做两个最小 hook，正好覆盖"函数组件能跑起来"的闭环：

1. **useState**——首次渲染把 `{ state, queue }` 挂到 fiber 的 `memoizedState`
   链表节点上；`setState` 把新状态入队；下次渲染按顺序读回并合并队列；
2. **useEffect**——渲染期只登记（依赖数组 + 回调），commit 结束后统一执行；
   依赖用 `Object.is` 比较，变了才重跑，支持返回清理函数。

`useReducer` / `useRef` / `useMemo` / `useCallback` / `useContext` 暂不做——
它们只是 useState / useEffect 这套机制上的参数化变体，链路跑通后按需补充。
同时遵守官方 Rules of Hooks：只在函数组件顶层调用——链表实现天然要求这一点。
