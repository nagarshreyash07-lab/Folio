export const MAX_SCALE = 4;
export const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(1, s));
/** Keeps a zoomed page from being dragged past its own edge. */
export const clampPan = (offset: number, scale: number, size: number) => {
  const max = (size * (scale - 1)) / 2;
  return Math.min(max, Math.max(-max, offset)) || 0;
};
/** 1 = next page, -1 = previous, 0 = not a page turn. */
export function swipe(dx: number, dy: number, scale: number): -1 | 0 | 1 {
  if (scale > 1.01 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}
export const sliderPage = (x: number, width: number, count: number) =>
  count <= 1 || width <= 0 ? 1 : 1 + Math.round(Math.min(1, Math.max(0, x / width)) * (count - 1));
export const toggle = (list: number[], value: number) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
