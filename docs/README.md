# 设计文档（Docs）

> 先想清楚"为什么"，再动手写代码。本目录回答两个问题：
>
> 1. **框架为什么要做这些事情** —— 这些机制解决的是什么问题，不做会怎样；
> 2. **为什么要采用这种方案** —— 与其他方案相比为什么选它，含权威信源佐证。

## 阅读路径

| 文档 | 回答的问题 | 对应实现步骤 |
| --- | --- | --- |
| [vue/why-reactivity.md](vue/why-reactivity.md) | 为什么需要响应式系统？为什么用 Proxy 而不是 `Object.defineProperty`？ | 第 1 步 reactivity |
| [vue/why-renderer.md](vue/why-renderer.md) | 为什么需要虚拟 DOM 与渲染器？为什么拆分 runtime-core / runtime-dom？ | 第 3、4 步 runtime |
| [vue/why-compiler.md](vue/why-compiler.md) | 为什么需要模板编译器？编译时与运行时如何分工？ | 第 5 步 compiler |
| [react/why-fiber.md](react/why-fiber.md) | 为什么需要 Fiber 协调器？为什么全量重渲染需要可中断调度？ | reconciler |
| [react/why-jsx.md](react/why-jsx.md) | 为什么用 JSX 而不是模板？为什么拆分 react / react-dom？ | renderer |
| [react/why-hooks.md](react/why-hooks.md) | 为什么需要 Hooks？为什么调用顺序不能乱？ | hooks |

## 写作原则

- 每篇从"问题"出发，而不是从"特性"出发；
- 方案对比必须有依据，优先引用官方源码、官方文档、作者原话；
- 每篇结尾落到"对我们的实现意味着什么"，保证文档驱动代码。
