/** The page's global object: window on a page (also on old Safari, which has no globalThis), globalThis in Node and workers. */
export const root: any = typeof window !== 'undefined' ? window : globalThis;
