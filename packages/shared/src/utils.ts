// 工具函数与 @vue/shared（vuejs/core/packages/shared）一一对应，只取 reactivity 用得到的

export const isObject = (v: unknown): v is object =>
  typeof v === 'object' && v !== null;

export const isArray = Array.isArray;

export const isSymbol = (v: unknown): v is symbol => typeof v === 'symbol';

export const isFunction = (v: unknown): v is Function =>
  typeof v === 'function';

export const isIntegerKey = (key: unknown): boolean =>
  // 官方语义：只有"非负整数的十进制字符串"才算索引 key（'NaN'、'-1'、'1.5' 都不算）
  typeof key === 'string' &&
  key !== 'NaN' &&
  key[0] !== '-' &&
  '' + parseInt(key, 10) === key;

export const hasOwn = (val: object, key: string | symbol): boolean =>
  Object.prototype.hasOwnProperty.call(val, key);

export const hasChanged = (value: unknown, oldValue: unknown): boolean =>
  !Object.is(value, oldValue);

export const extend = Object.assign;

/** 官方 makeMap：把 'a,b,c' 变成 O(1) 的包含判断函数 */
export const makeMap = (str: string, expectsLowerCase?: boolean) => {
  const map = Object.create(null) as Record<string, boolean>;
  const list = str.split(',');
  for (let i = 0; i < list.length; i++) map[list[i]] = true;
  return expectsLowerCase
    ? (val: string) => !!map[val.toLowerCase()]
    : (val: string) => !!map[val];
};

/** Object.prototype.toString 的 '[object Object]' → 'Object' */
export const toRawType = (value: unknown): string =>
  Object.prototype.toString.call(value).slice(8, -1);
