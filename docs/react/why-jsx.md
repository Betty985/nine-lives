# 为什么是 JSX 而不是模板？

> **一句话结论**：React 没有模板语言，视图直接用 JS 书写——JSX 只是 `jsx()` 函数调用
> 的语法糖，构建期转译掉之后运行时没有编译器。换来的是"完整 JS 能力 + 类型安全"，
> 代价是转译产物不携带任何静态优化信息，运行时只能全量 diff 兜底，
> 直到 React Compiler 出现才补上"编译时知情"。

## 1. 问题：视图如何变成程序？

Vue 的模板 `{{ count }}` 只是文本，必须在某个时刻被编译器（见
[为什么需要模板编译器](../vue/why-compiler.md)）变成 render 函数。React 换了条路：
**视图本身就是 JS**。

```jsx
// 你写的 JSX：看起来像 HTML，但它只是语法糖
const el = <div className="app">{count}</div>

// 构建期（Babel / SWC / esbuild）转译后的产物：一次普通函数调用
const el = jsx('div', { className: 'app', children: count })
```

关键区别：**转译 ≠ 编译优化**。JSX transform（React 17 起默认 automatic runtime，
从 `react/jsx-runtime` 导入 `jsx`，不再要求 `import React`）只做语法展开——
不分析数据流、不生成任何"哪些节点会变"的信息。运行时拿到的是一棵
由普通函数调用组成的**元素树（React element）**，这就是 React 的"虚拟 DOM"。
（插值默认转义这一点两者相同：JSX 文本同样被默认转义，XSS 面不因此放大。）

## 2. 为什么选 JSX？

官方文档（Writing Markup with JSX）的理由，本质是"用 JS，而不是发明一种迷你语言"：

1. **完整 JS 能力**——条件、循环、嵌套都是原生表达式：
   `{items.map(i => <li key={i}>{i}</li>)}`，不需要 `v-if` / `v-for` 之类的模板指令，
   也不存在"模板表达式能写什么"的编译器限制；
2. **类型安全**——TSX 在编译期检查 props 类型；模板的类型检查（vue-tsc）是后补的，
   且只能覆盖静态模板；
3. **可组合**——JSX 可以出现在任意表达式位置（变量、函数参数、返回值），
   天然支持 render props 等组合模式。

代价同样明确——**放弃了模板的静态可分析性**：

- Vue 编译器可在编译期区分静态 / 动态部分（静态提升、patch flag），运行时只 diff 动态节点；
- JSX 转译产物没有这些信息，React 每次更新只能重新执行组件函数并对整棵子树 diff。
  React 的应对是双管齐下：运行时靠 Fiber 调度摊薄成本（见 [为什么需要 Fiber 协调器](why-fiber.md)）；
  编译期则靠 2024 年开源的 **React Compiler**——分析完整 JS 语义、自动给组件插入
  记忆化（相当于把 `useMemo` / `useCallback` 自动写出来）。注意两者的难度差异：
  模板编译器只需理解受限的模板语法，React Compiler 要理解任意 JS 代码，
  这正是 React 多年来"没有编译器"的根本原因。

此外，**渲染器是平台无关的**：`react` 包（元素、Hooks、Fiber 协调）不依赖任何 DOM API，
`react-dom` 只是注入 DOM 宿主操作的薄层（创建 / 插入 / 移除节点、设置属性）；
React Native、react-test-renderer 复用同一核心。这与 Vue 拆分 runtime-core / runtime-dom
是同一笔架构交易。

## 3. 权威信源

- [官方文档：Writing Markup with JSX](https://react.dev/learn/writing-markup-with-jsx)
- [官方文档：Render and Commit](https://react.dev/learn/render-and-commit)
- [React Compiler 官方文档](https://react.dev/learn/react-compiler)
- [facebook/react · compiler](https://github.com/facebook/react/tree/main/compiler) —— React Compiler 源码
- [facebook/react · packages/react-dom](https://github.com/facebook/react/tree/main/packages/react-dom) —— DOM 宿主实现的薄层
- [Babel：React JSX transform 插件](https://babeljs.io/docs/babel-plugin-transform-react-jsx)

## 4. 对我们的实现意味着什么

- `renderer/` 扮演 `react-dom` 的角色：`createElement / appendChild / removeChild / setProps`
  等宿主操作 + commit 阶段的 DOM 落盘。`reconciler/` 不认识 DOM，通过宿主配置接口
  与渲染器解耦（对齐官方 `HostConfig` 的思路）；
- JSX 部分不写编译器：直接提供 `createElement(type, props, ...children) → element`，
  用 tsx 的 `jsxImportSource` 配置把 JSX 转成对它的调用；
- element 结构对齐官方：`{ type, props: { children, ...rest }, key }`，
  `children` 统一规范化为数组，供协调器遍历。
