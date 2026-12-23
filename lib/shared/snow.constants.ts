/** A drift may stand this many times the average depth. */
const HEADROOM = 2.3;

/** The room a surface's canvas keeps above the element's top edge, in CSS pixels. */
const headOf = (depth: number): number => Math.ceil(depth * HEADROOM) + 5;

export { HEADROOM, headOf };
