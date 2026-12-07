declare module 'pixelmatch' {
  export default function pixelmatch(
    a: Uint8Array,
    b: Uint8Array,
    out: Uint8Array | null,
    w: number,
    h: number,
    o?: { threshold?: number },
  ): number;
}
