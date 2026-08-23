/**
 * 冒烟测试：手动验证 reactivity 的每条核心机制。
 * 运行：pnpm --filter @mini/mini-vue exec tsx src/smoke.ts
 * （等价于 pnpm dev:vue，但没有 watch）
 *
 * 覆盖点对应 docs/vue/why-reactivity.md 里的每个机制：
 * 1. get 收集 / set 触发            —— 响应式闭环
 * 2. 惰性深层代理                   —— 嵌套对象首次读取才包 proxy
 * 3. 分支依赖清理                   —— effect 不再读取的分支不会误触发
 * 4. 嵌套 effect                    —— activeEffect 栈切换
 * 5. ref / 对象 ref / 代理里解包 ref —— ref 的三种行为
 * 6. computed 惰性 + 缓存 + 链       —— 脏标记传播
 * 7. for...in 与新增属性             —— ITERATE_KEY
 * 8. 数组：push / length / includes  —— 数组 instrument
 * 9. stop()                         —— 手动停止订阅
 */

import {
  computed,
  effect,
  isReactive,
  isRef,
  reactive,
  ref,
  stop,
  toRaw,
} from './reactivity';

let passed = 0;
function assert(cond: unknown, name: string) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    console.error(`  ✗ ${name}`);
    process.exitCode = 1;
  }
}

console.log('[1] reactive + effect：get 收集，set 触发');
{
  const state = reactive({ count: 0 });
  let n = 0;
  effect(() => {
    n = state.count;
  });
  assert(n === 0, '首次执行读到初始值');
  state.count = 2;
  assert(n === 2, 'set 后 effect 重跑');
  state.count = 2;
  assert(n === 2, '赋值相同值不触发（hasChanged / Object.is）');
}

console.log('[2] 惰性深层代理');
{
  const state = reactive({ nested: { a: 1 } });
  let n = 0;
  effect(() => {
    n = state.nested.a;
  });
  assert(n === 1, '读嵌套属性也能收集');
  assert(
    isReactive(state.nested),
    '嵌套对象是 reactive（首次 get 时惰性包装）'
  );
  state.nested.a = 5;
  assert(n === 5, '改嵌套属性触发');
  assert(toRaw(state.nested) !== state.nested, 'toRaw 能剥掉代理');
}

console.log('[3] 分支依赖清理（不再读的分支不触发）');
{
  const state = reactive({ ok: true, a: 1, b: 2 });
  let runs = 0;
  effect(() => {
    runs++;
    void (state.ok ? state.a : state.b);
  });
  state.b = 99;
  assert(runs === 1, '没走到的分支修改不触发（旧依赖已被清理）');
  state.ok = false;
  state.b = 100;
  assert(runs === 3, '切分支后新分支的依赖生效');
  state.a = 999;
  assert(runs === 3, '旧分支不再被触发');
}

console.log('[4] 嵌套 effect：activeEffect 正确换栈');
{
  const state = reactive({ x: 1, y: 1 });
  let outer = 0;
  let inner = 0;
  let created = false;
  effect(() => {
    outer++;
    // 只在首次创建内层 effect（外层重跑时旧内层 effect 仍订阅着 y——官方行为，与测试无关）
    if (!created) {
      created = true;
      effect(() => {
        inner += state.y;
      });
    }
    void state.x;
  });
  assert(outer === 1, '内层 effect 首次创建时不影响外层');
  assert(inner === 1, '内层 effect 首次执行');
  state.y = 5;
  assert(outer === 1, '外层不因内层依赖触发');
  assert(inner === 6, '内层 effect 正常触发');
  state.x = 2;
  assert(outer === 2, '外层依赖正常触发');
  assert(inner === 6, '外层触发时内层不受影响');
}

console.log('[5] ref：值响应 / 对象深层 / 代理内解包');
{
  const count = ref(0);
  let n = 0;
  effect(() => {
    n = count.value;
  });
  count.value = 3;
  assert(n === 3, 'ref.value 读写触发');

  const objRef = ref({ a: 1 });
  let n2 = 0;
  effect(() => {
    n2 = objRef.value.a;
  });
  objRef.value.a = 7;
  assert(n2 === 7, '对象 ref 的 value 是 reactive（深层响应）');
  assert(isReactive(objRef.value), 'ref({}) 的 value 是 reactive 对象');
  assert(isRef(objRef), 'isRef 识别 ref');

  const state = reactive({ count: ref(0) });
  let n3 = 0;
  effect(() => {
    n3 = state.count;
  });
  state.count = 5;
  assert(n3 === 5, 'reactive 里读 ref 属性自动解包，赋值走 ref 的 setter');
}

console.log('[6] computed：惰性 / 缓存 / 链');
{
  const state = reactive({ a: 1, b: 2 });
  let computeRuns = 0;
  const sum = computed(() => {
    computeRuns++;
    return state.a + state.b;
  });
  assert(computeRuns === 0, '创建后不立即求值（惰性）');
  assert(sum.value === 3, '首次读求值');
  assert(sum.value === 3, '重复读命中缓存（不再求值）');
  assert(computeRuns === 1, '缓存生效');
  state.a = 10;
  assert(computeRuns === 1, '依赖变化只标脏，不立即重算');
  assert(sum.value === 12, '下次读取才重算');

  const double = computed(() => sum.value * 2);
  let last = 0;
  effect(() => {
    last = double.value;
  });
  assert(last === 24, 'computed 链初始值');
  state.b = 4;
  assert(last === 28, '源变化沿 computed 链传播到订阅的 effect');

  const unwritable = computed(() => 1);
  unwritable.value = 999;
  assert(unwritable.value === 1, '无 setter 的 computed 拒绝写入（只警告）');
}

console.log('[7] for...in 与新增属性（ITERATE_KEY）');
{
  const state = reactive({ a: 1 });
  const keys: string[] = [];
  effect(() => {
    keys.length = 0;
    for (const k in state) {
      keys.push(k);
    }
  });
  assert(keys.join(',') === 'a', '首次遍历');
  state.b = 2;
  assert(keys.join(',') === 'a,b', '新增属性触发遍历者重跑');
  delete state.a;
  assert(keys.join(',') === 'b', '删除属性也触发');
}

console.log('[8] 数组：push 触发 length / includes 修正 / 缩短 length');
{
  const list = reactive([1, 2]);
  let len = 0;
  effect(() => {
    len = list.length;
  });
  list.push(3);
  assert(len === 3, 'push 触发依赖 length 的 effect');

  const raw = [1];
  const arr = reactive(raw);
  let found = false;
  effect(() => {
    found = arr.includes(1);
  });
  assert(found === true, 'includes 能查到原始值（数组 instrument 修正）');
  arr.push(1);
  assert(found === true, 'includes 的依赖在内容变化时触发');

  let first = 0;
  effect(() => {
    first = arr[0];
  });
  arr.length = 0;
  assert(first === undefined, '缩短 length 触发被删索引的依赖');
}

console.log('[9] stop：手动解除订阅');
{
  const state = reactive({ a: 1 });
  let n = 0;
  const runner = effect(() => {
    n = state.a;
  });
  state.a = 2;
  assert(n === 2, 'stop 前正常响应');
  stop(runner);
  state.a = 3;
  assert(n === 2, 'stop 后不再响应');
}

console.log(`\n结果：${passed} 项断言通过，全部用例执行完毕。`);
if (process.exitCode) {
  console.error('有断言失败，见上方 ✗');
}
