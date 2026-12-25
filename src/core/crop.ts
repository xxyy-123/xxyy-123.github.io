export interface CropImage { width: number; height: number; data: Uint8ClampedArray | Uint8Array; }
export interface CropSignals { inlineAnswer: boolean; initialWidth: number; firstExcludedRow: number; }
export interface CropPlan { width: number; height: number; expanded: boolean; trimmed: boolean; }
export interface RowInkIndex { width: number; height: number; rowRight: Int16Array; }
const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
export function isInkPixel(r: number, g: number, b: number, a = 255): boolean {
  if (a <= 0) return false;
  const luma = 299 * r + 587 * g + 114 * b;
  return a >= 255 ? luma < 175000 : a * luma + 255000 * (255 - a) < 44625000;
}
function validateSignals(w: number, h: number, s: CropSignals): void {
  if (s.inlineAnswer !== false) throw new RangeError('inlineAnswer must be false');
  if (!Number.isInteger(s.initialWidth) || s.initialWidth < 1 || s.initialWidth > w) throw new RangeError('initialWidth out of bounds');
  if (!Number.isInteger(s.firstExcludedRow) || s.firstExcludedRow < 0 || s.firstExcludedRow >= h) throw new RangeError('firstExcludedRow out of bounds');
}
function getWords(img: CropImage): Uint32Array | null {
  const { width: w, height: h, data } = img;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || data.length < w * h * 4) throw new RangeError('invalid image');
  return LITTLE_ENDIAN && data.byteOffset % 4 === 0 ? new Uint32Array(data.buffer, data.byteOffset, w * h) : null;
}
function scanRowRight(data: Uint8ClampedArray | Uint8Array, words: Uint32Array | null, width: number, y: number): number {
  const base = y * width;
  if (words !== null) {
    for (let idx = base + width - 1; idx >= base; idx--) {
      while (idx >= base + 3 && (words[idx] & words[idx - 1] & words[idx - 2] & words[idx - 3]) === -1) idx -= 4;
      if (idx < base) return -1;
      const w = words[idx];
      if (w !== 0xffffffff) {
        const a = w >>> 24, luma = 299 * (w & 0xff) + 587 * ((w >>> 8) & 0xff) + 114 * ((w >>> 16) & 0xff);
        if (a === 255 ? luma < 175000 : a > 0 && a * luma + 255000 * (255 - a) < 44625000) return idx - base;
      }
    }
    return -1;
  }
  for (let x = width - 1; x >= 0; x--) { const p = (base + x) << 2; if (isInkPixel(data[p], data[p + 1], data[p + 2], data[p + 3])) return x; }
  return -1;
}
const finishPlan = (w: number, h: number, initW: number, right: number, bottom: number): CropPlan => {
  const nextW = Math.min(w, Math.max(initW, right >= 0 ? right + 53 : initW));
  return { width: nextW, height: bottom, expanded: nextW > initW, trimmed: bottom < h };
};
export function planCropLegacy(image: CropImage, signals: CropSignals): CropPlan {
  const { width, height, data } = image;
  if (signals.inlineAnswer) throw new RangeError('inlineAnswer must be false');
  let right = 0, last = -1, bottom = height;
  for (let y = 0; y < height; y++) {
    let edge = width - 1;
    while (edge >= 0 && data[4 * (width * y + edge)] > 155) edge--;
    if (edge < 0) continue;
    if (last >= 0 && y >= signals.firstExcludedRow && y - last >= 24) { bottom = Math.floor((last + y) / 2); break; }
    last = y; if (edge > right) right = edge;
  }
  const nextW = Math.max(signals.initialWidth, Math.min(width, right + 53));
  return { width: nextW, height: bottom, expanded: nextW > signals.initialWidth, trimmed: bottom < height };
}
export function indexInkRows(image: CropImage): RowInkIndex {
  const words = getWords(image);
  if (image.width > 32767) throw new RangeError('width exceeds Int16');
  const rowRight = new Int16Array(image.height);
  for (let y = 0; y < image.height; y++) rowRight[y] = scanRowRight(image.data, words, image.width, y);
  return { width: image.width, height: image.height, rowRight };
}
export function planCropIndexed(index: RowInkIndex, signals: CropSignals): CropPlan {
  const { width, height, rowRight } = index;
  validateSignals(width, height, signals);
  let right = -1, last = -1, bottom = height;
  for (let y = 0; y < height; y++) {
    const edge = rowRight[y];
    if (edge < 0) continue;
    if (last >= 0 && y >= signals.firstExcludedRow && y - last >= 24) { bottom = Math.floor((last + y) / 2); break; }
    last = y; if (edge > right) right = edge;
  }
  return finishPlan(width, height, signals.initialWidth, right, bottom);
}
export function planCrop(image: CropImage, signals: CropSignals): CropPlan {
  const words = getWords(image), { width, height, data } = image;
  validateSignals(width, height, signals);
  let right = -1, last = -1, bottom = height;
  for (let y = 0; y < height; y++) {
    const edge = scanRowRight(data, words, width, y);
    if (edge < 0) continue;
    if (last >= 0 && y >= signals.firstExcludedRow && y - last >= 24) { bottom = Math.floor((last + y) / 2); break; }
    last = y; if (edge > right) right = edge;
  }
  return finishPlan(width, height, signals.initialWidth, right, bottom);
}
