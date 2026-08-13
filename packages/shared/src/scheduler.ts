export const nextTick = (cb: () => void) => Promise.resolve().then(cb);
