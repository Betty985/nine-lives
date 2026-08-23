# 为什么需要模板编译器？

> **一句话结论**：模板比手写 render 函数更接近 HTML、更易读，而且**静态可分析**——
> 编译器能提前算出哪些节点永不变化，把信息写进生成的代码，让运行时少干活。
> 这是 Vue 3 "compiler-informed" 性能策略的前提，也是"运行时 + 编译时"双引擎分工的原因。

## 1. 问题：模板如何变成程序？

模板 `{{ count }}` 只是文本，浏览器不认识。必须在某个时刻把它变成 JS 代码（render 函数），
然后交给渲染器（见 [为什么需要渲染器与虚拟 DOM](why-renderer.md)）。有两个时机可选：

| 方案 | 时机 | 例子 |
| --- | --- | --- |
| 运行时编译 | 应用启动时用编译器把模板转成 render | `<script>` 全局版 Vue、`template` 选项 |
| 编译时（预编译） | 构建期转好，运行时只带 render | SFC（.vue 文件）、Vite 构建产物 |

Vue 两者都支持：预编译是默认路径（SFC），运行时编译是兜底（字符串模板）。

## 2. 为什么需要编译器，而不是直接手写 render？

官方文档（Rendering Mechanism 的 "Templates vs. Render Functions" 一节）明确推荐模板，
理由正是编译器存在的意义：

1. **可读性**——模板接近最终 HTML，语义一目了然；render 函数是编程代码，读起来是函数调用嵌套；
2. **静态可分析 → 可优化**——编译器能静态区分"静态部分"与"动态部分"：静态节点提升
   （hoisting，只创建一次）、补丁标记（patch flag，运行时只 diff 动态节点）。
   这就是 [为什么需要渲染器与虚拟 DOM](why-renderer.md) 里说的 **compiler-informed vdom**：手写 render 函数
   等于放弃了这些优化；
3. **更安全**——插值输出默认转义，XSS 面比直接拼接 HTML 小；
   需要原样输出的 `v-html` 必须显式声明。

## 3. 编译管线：parse → transform → generate

编译器内部是一条三段流水线（`compiler-core` 的结构）：

```
模板 → parse（语法分析）→ AST → transform（变换 / 优化）→ 代码 AST → generate（代码生成）→ render 函数
```

- **parse**：模板字符串 → AST（抽象语法树），不依赖任何平台概念；
- **transform**：遍历 AST 做变换——识别插值 / 指令、标记动态节点、静态提升；
- **generate**：把变换后的 AST 拼成 JS 源码字符串。

分层上与渲染器同构：`compiler-core` 平台无关，`compiler-dom` 注入 DOM 特有的 transform
（`v-html`、事件修饰符等），`.vue` 文件由 `compiler-sfc` 统一编排 script / template / style。

## 4. 权威信源

- [官方文档：Rendering Mechanism（Templates vs. Render Functions 一节）](https://vuejs.org/guide/extras/rendering-mechanism.html)
- [vuejs/core · packages/compiler-core](https://github.com/vuejs/core/tree/main/packages/compiler-core) —— parse / transform / codegen 的一手实现
- [Template Explorer（官方在线编译器）](https://template-explorer.vuejs.org/) —— 把模板编译成 render 函数，直观查看编译产物
- [vuejs/rfcs](https://github.com/vuejs/rfcs)

## 5. 对我们的实现意味着什么

最小范围只做三件事，正好覆盖"模板能用"的闭环：

1. **插值**：`{{ count }}` → 读取响应式数据的表达式；
2. **元素**：`<div>` 带属性和子节点；
3. **文本**：普通文本节点。

产出物只有一个函数：`compile(template) → render 函数`。
`compiler` 目录内部沿用官方三段式：`parse.ts` / `transform.ts` / `codegen.ts`。
指令（`v-if` / `v-for`）、组件、事件修饰符等全部不做——它们只是同一套 transform 机制上的插件。
