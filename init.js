const fs = require('fs');
const path = require('path');

// 依赖关系极简：各自只依赖 shared
const config = [
  { name: 'shared', deps: [] },
  { name: 'mini-vue', deps: ['shared'] },
  { name: 'mini-react', deps: ['shared'] },
  { name: 'mini-next', deps: ['shared'] },
];

// 每个框架专属的子目录（在生成时额外创建）
const vueSubDirs = ['reactivity', 'runtime-core', 'runtime-dom', 'compiler'];
const reactSubDirs = ['reconciler', 'renderer', 'hooks'];

function buildPkgJson(name, deps) {
  return {
    name: `@mini/${name}`,
    version: '0.0.0',
    private: true,
    type: 'module',
    main: './src/index.ts',
    scripts: {
      dev: `tsx watch ./src/index.ts`,
    },
    dependencies: Object.fromEntries(
      deps.map((d) => [`@mini/${d}`, 'workspace:*'])
    ),
    devDependencies: {
      typescript: '^5.3.0',
      tsx: '^4.0.0',
      '@types/node': '^20.0.0',
    },
  };
}

// 1. 根 package.json
fs.writeFileSync(
  'package.json',
  JSON.stringify(
    {
      name: 'mini-frameworks',
      version: '0.0.0',
      private: true,
      scripts: {
        'dev:vue': 'pnpm --filter @mini/mini-vue dev',
        'dev:react': 'pnpm --filter @mini/mini-react dev',
      },
    },
    null,
    2
  )
);

// 2. pnpm workspace
fs.writeFileSync('pnpm-workspace.yaml', "packages:\n  - 'packages/*'\n");

// 3. 根 tsconfig
fs.writeFileSync(
  'tsconfig.json',
  JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2020',
        module: 'ESNext',
        moduleResolution: 'bundler',
        strict: true,
        skipLibCheck: true,
        baseUrl: '.',
        paths: { '@mini/*': ['./packages/*/src'] },
        declaration: true,
      },
      include: ['packages/*/src'],
    },
    null,
    2
  )
);

// 4. 生成各包
config.forEach(({ name, deps }) => {
  const pkgDir = path.join('packages', name);
  const srcDir = path.join(pkgDir, 'src');
  fs.mkdirSync(srcDir, { recursive: true });

  // 如果是 vue/react，额外创建子目录
  if (name === 'mini-vue') {
    vueSubDirs.forEach((dir) =>
      fs.mkdirSync(path.join(srcDir, dir), { recursive: true })
    );
  }
  if (name === 'mini-react') {
    reactSubDirs.forEach((dir) =>
      fs.mkdirSync(path.join(srcDir, dir), { recursive: true })
    );
  }
  if (name === 'shared') {
    // shared 放 scheduler 和 utils
    fs.writeFileSync(
      path.join(srcDir, 'scheduler.ts'),
      `export const nextTick = (cb: () => void) => Promise.resolve().then(cb);\n`
    );
    fs.writeFileSync(
      path.join(srcDir, 'utils.ts'),
      `export const isObject = (v: unknown): v is object => typeof v === 'object' && v !== null;\n`
    );
  }

  // 写入 package.json
  fs.writeFileSync(
    path.join(pkgDir, 'package.json'),
    JSON.stringify(buildPkgJson(name, deps), null, 2)
  );

  // 写入占位 index.ts
  const importStatement = deps.length
    ? `import { nextTick } from '@mini/shared';\n`
    : '';
  fs.writeFileSync(
    path.join(srcDir, 'index.ts'),
    `${importStatement}
// Package: ${name}
// 职责: ${
      name === 'shared'
        ? '纯工具函数和调度器'
        : name === 'mini-vue'
          ? 'Vue 运行时（响应式 + VNode 渲染 + 编译）'
          : name === 'mini-react'
            ? 'React 运行时（Fiber + Hooks + 渲染）'
            : '实验性框架占位'
    }

export const tag = '${name}';
console.log('[${name}] 已加载');
`
  );
});

console.log('✅ 架构已生成（Vue 和 React 完全独立，仅共享 shared 工具包）');
console.log('📦 执行: pnpm install');
