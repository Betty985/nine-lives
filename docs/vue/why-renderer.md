# 为什么需要渲染器与虚拟 DOM？

> **一句话结论**：渲染器把"组件状态"变成"真实 DOM"；虚拟 DOM 是渲染器的中间表示，
> 让"声明式描述"与"具体平台"解耦。它是一笔权衡交易而非唯一解，
> Vue 3 靠"编译器知情"（compiler-informed）让这笔交易更划算。

## 1. 问题：状态变化后，谁来更新视图？

响应式系统（见 [为什么需要响应式系统](why-reactivity.md)）解决了"感知变化"，
但还没有解决"变化之后做什么"。把组件状态渲染成真实 DOM、并在状态变化时更新它——
这是**渲染器（renderer）**的职责。Vue 3 的渲染管线（官方文档图示的简化）：

```
模板 → 编译 → render 函数 → vnode（虚拟节点） → mount / patch → 真实 DOM
```

关键设计：**组件的 mount 本身就是一个响应式 effect**。render 函数执行时读取了哪些响应式数据，
数据变化就会重跑 render，产出新的 vnode 树交给 patch。渲染器 + 响应式 = 自动更新闭环。

## 2. 为什么需要虚拟 DOM（vnode）？

vnode 是"一个描述 UI 的普通 JS 对象"。为什么要这层中间表示，而不是直接操作 DOM？

1. **声明式的基础**——模板 / render 函数产出的都是 vnode，patch 只对 vnode 树做 diff，
   与浏览器 API 无关；
2. **平台无关**——渲染器可以运行在任何"能执行 JS 的地方"（DOM、canvas、小程序、原生应用…）；
3. **可测试**——官方的 `@vue/runtime-test` 包就是在浏览器之外的环境里测 runtime-core 的。

**但注意：虚拟 DOM 是权衡，不是金科玉律。** 社区给出了反例：
[Svelte](https://svelte.dev)（编译时直接生成命令式 DOM 更新，无 vdom）、
[Solid](https://www.solidjs.com)（细粒度信号，无 vdom），以及尤雨溪本人主导的
[Vapor 模式](https://vueschool.io/articles/news/vn-talk-evan-you-preview-of-vue-3-6-vapor-mode/)
（Vue 3.6 起可选：编译时生成无 vdom 的更新代码）。Vue 保留 vdom 的核心理由是
**"编译器知情"**：模板是静态可分析的，编译器可以在生成的代码里留下补丁标记
（patch flag），运行时只 diff 动态部分——纯运行时 vdom（如手写 render 函数）做不到这一点。

## 3. 为什么拆分 runtime-core 与 runtime-dom？

`@vue/runtime-core` 是**平台无关**的渲染器核心：vnode、组件实例、patch 算法。
它不知道 DOM 是什么。平台差异被抽象成一个接口 `RendererOptions`：

```ts
createRenderer({
  createElement, createText, insert, remove,  // nodeOps：节点操作
  patchProp,                                  // 属性 / 事件补丁
})
```

`@vue/runtime-dom` 只是给 `createRenderer` 传入浏览器实现（`nodeOps` + `patchProp`）。
这个设计（官方[自定义渲染器文档](https://vuejs.org/api/custom-renderer.html)）带来三个直接收益：

1. **换平台不改核心**——官方生态里的小程序、原生渲染都走这条 API；
2. **tree-shaking**——预编译模板的 runtime-only 构建可以整个丢掉编译器；
3. **测试友好**——`runtime-test` 注入一套假 nodeOps 即可测渲染器。

## 4. 权威信源

- [官方文档：Rendering Mechanism](https://vuejs.org/guide/extras/rendering-mechanism.html)
- [官方文档：Custom Renderer API](https://vuejs.org/api/custom-renderer.html)
- [The process: Making Vue 3（尤雨溪）](https://increment.com/frontend/making-vue-3/)
- [vuejs/core · packages/runtime-core](https://github.com/vuejs/core/tree/main/packages/runtime-core)
- [vuejs/core · packages/runtime-dom](https://github.com/vuejs/core/tree/main/packages/runtime-dom)
- [Vapor 模式：Vue 3.6 预告（尤雨溪 · Vue.js Nation 2025）](https://vueschool.io/articles/news/vn-talk-evan-you-preview-of-vue-3-6-vapor-mode/)

## 5. 对我们的实现意味着什么

- `runtime-core` 只做：vnode 结构、`createApp`、`renderer`（mount/patch 的 element、text 两个分支）、
  组件实例、`scheduler`（job 队列批处理）；
- `runtime-dom` 只做两个模块：`nodeOps.ts`（DOM 增删改查）+ `patchProp.ts`（属性 / 事件）；
- 渲染器函数签名对齐官方：`createRenderer(options: RendererOptions)`——
  这同时是给将来"换平台"（如控制台渲染、测试渲染）留的接口。
