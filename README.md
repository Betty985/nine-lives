# mini-frameworks

> 从零手写 Vue / React 核心运行时，用一套代码读懂两大框架的内部机制。

`mini-frameworks` 是一个学习驱动的 Monorepo 项目：通过重新实现 Vue（响应式 + 虚拟 DOM + 编译）与 React（Fiber + Hooks）的运行时，让你以“写一遍”的方式真正理解现代前端框架的工作方式。

## 徽章

![TypeScript](https://img.shields.io/badge/TypeScript-5.3-blue)
![pnpm](https://img.shields.io/badge/pnpm-9.0-orange)
![Workspace](https://img.shields.io/badge/Monorepo-pnpm%20workspace-4a4a4a)
![Status](https://img.shields.io/badge/Status-WIP-yellow)

## 目录

- [背景](#背景)
- [项目结构](#项目结构)
- [设计文档](#设计文档)
- [快速开始](#快速开始)
- [模块说明](#模块说明)
- [技术栈](#技术栈)
- [项目状态](#项目状态)
- [贡献指南](#贡献指南)
- [License](#license)

## 背景

学习框架的正确姿势是什么？读源码容易迷失在细节里，背 API 只能停留在“会用”的层面。`mini-frameworks` 换了一条路：

**把 Vue 和 React 的运行时各写一遍最小的可运行版本。**

当你在一个包内亲手实现 `reactive` / `effect`、在另一个包内亲手实现 Fiber 的 work loop 时，`diff` 算法、调度、Hooks 依赖链这些概念就不再是黑盒。本项目刻意让 Vue 与 React 两套实现**完全独立**，只共享一层极薄的工具函数，从而对照学习两者设计上的异同。

## 项目结构

```text
mini-frameworks/
├── package.json              # 根工程：仅提供 dev 脚本
├── pnpm-workspace.yaml       # pnpm workspace 声明
├── tsconfig.json             # 统一 TS 配置（paths 指向 @mini/*）
├── init.js                   # 脚手架脚本：一键生成 / 重置架构
└── packages/
    ├── shared/               # ① 公共基础：零依赖，被所有框架引用
    │   └── src/
    │       ├── index.ts
    │       ├── scheduler.ts  # nextTick 等调度工具
    │       └── utils.ts      # isObject 等通用工具
    ├── mini-vue/             # ② Vue 运行时
    │   └── src/
    │       ├── index.ts
    │       ├── reactivity/   # 响应式：reactive / effect / computed
    │       ├── runtime-core/ # 虚拟 DOM 与渲染
    │       ├── runtime-dom/  # 浏览器宿主环境
    │       └── compiler/     # 模板编译（Vue 专属）
    ├── mini-react/           # ③ React 运行时
    │   └── src/
    │       ├── index.ts
    │       ├── reconciler/   # Fiber 协调器
    │       ├── renderer/     # 渲染器
    │       └── hooks/        # Hooks 实现
    └── mini-next/            # ④ 实验性框架占位
        └── src/
            └── index.ts
```

依赖关系保持极简：`shared` 不依赖任何包，`mini-vue` / `mini-react` / `mini-next` 各自仅依赖 `shared`。

## 设计文档

动手前先把"为什么"写清楚。每个实现步骤都对应一篇设计文档（见 [docs/](docs/)），
回答"框架为什么做这些事情"与"为什么采用这种方案"，并附权威信源：

| 文档 | 回答的问题 |
| --- | --- |
| [为什么需要响应式系统](docs/vue/why-reactivity.md) | 为什么用 Proxy 而不是 `Object.defineProperty` |
| [为什么需要渲染器与虚拟 DOM](docs/vue/why-renderer.md) | 为什么拆分 runtime-core / runtime-dom |
| [为什么需要模板编译器](docs/vue/why-compiler.md) | 编译时与运行时如何分工 |
| [为什么需要 Fiber 协调器](docs/react/why-fiber.md) | 为什么全量重渲染需要可中断、带优先级的调度 |
| [为什么是 JSX 而不是模板](docs/react/why-jsx.md) | 为什么没有模板编译器、为什么拆分 react / react-dom |
| [为什么需要 Hooks](docs/react/why-hooks.md) | 为什么 Hooks 取代 class，调用顺序为什么不能乱 |

## 快速开始

需要 Node.js ≥ 18 与 [pnpm](https://pnpm.io)。

```bash
# 1. 安装依赖
pnpm install

# 2. 启动 Vue 迷你运行时（tsx watch 热更新）
pnpm dev:vue

# 3. 启动 React 迷你运行时
pnpm dev:react
```

> 想重新生成 / 重置项目架构？运行 `node init.js` 即可，它会重建各包的 `package.json` 与源码骨架。

## 模块说明

| 包 | 作用域 | 职责 |
| --- | --- | --- |
| `@mini/shared` | `shared/` | 纯工具函数与调度器（`nextTick`、`isObject`），所有框架共用的唯一公共依赖 |
| `@mini/mini-vue` | `mini-vue/` | Vue 运行时：响应式系统（reactivity）+ 虚拟 DOM 渲染（runtime-core / runtime-dom）+ 模板编译（compiler） |
| `@mini/mini-react` | `mini-react/` | React 运行时：Fiber 协调器（reconciler）+ 渲染器（renderer）+ Hooks（hooks） |
| `@mini/mini-next` | `mini-next/` | 实验性框架占位：用于验证新架构思路的试验田 |

## 技术栈

| 技术 | 用途 |
| --- | --- |
| [TypeScript](https://www.typescriptlang.org/) ^5.3 | 全链路类型安全，`strict` 模式 |
| [pnpm](https://pnpm.io) workspace | Monorepo 依赖管理与 `workspace:*` 内部链接 |
| [tsx](https://tsx.is) ^4.0 | 直接运行 / 监听 TypeScript 源码，无需先编译 |
| ESM + ES2020 | 现代模块体系，`type: module` |

## 项目状态

当前处于 **WIP（早期脚手架）** 阶段：

- ✅ Monorepo 架构与工作区依赖打通
- ✅ 各包骨架与占位实现可运行
- 🚧 Vue：`reactivity` 响应式系统开发中
- 🚧 React：`reconciler` Fiber 协调器开发中
