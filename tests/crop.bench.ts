import { bench, describe } from 'vitest';
import { indexInkRows, planCrop, planCropIndexed, planCropLegacy, type CropImage, type CropSignals } from '../src/core/crop';

function buildExamCanvas(width: number, height: number): CropImage {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const drawRowBand = (y0: number, y1: number, x0: number, x1: number, r: number, g: number, b: number) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x += 2) {
        const p = (y * width + x) << 2;
        data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;
      }
    }
  };
  drawRowBand(32, 118, 48, 820, 26, 34, 30);
  drawRowBand(134, 210, 64, 940, 26, 34, 30);
  drawRowBand(224, 286, 64, 1100, 26, 34, 30);
  drawRowBand(348, 452, 48, 760, 26, 34, 30);
  return { width, height, data };
}

const examPage = buildExamCanvas(1195, 480);
const rowIndex = indexInkRows(examPage);
const signalsExpand: CropSignals = { inlineAnswer: false, initialWidth: 858, firstExcludedRow: 470 };
const signalsTrim: CropSignals = { inlineAnswer: false, initialWidth: 858, firstExcludedRow: 330 };

const checkExpand = planCropIndexed(rowIndex, signalsExpand);
const checkExpandLegacy = planCropLegacy(examPage, signalsExpand);
const checkExpandCold = planCrop(examPage, signalsExpand);
if (
  checkExpand.width !== 1153 ||
  checkExpand.height !== 480 ||
  checkExpandLegacy.width !== checkExpand.width ||
  checkExpandCold.width !== checkExpand.width
) {
  throw new Error('Expand benchmark parity check failed');
}

const checkTrim = planCropIndexed(rowIndex, signalsTrim);
const checkTrimLegacy = planCropLegacy(examPage, signalsTrim);
const checkTrimCold = planCrop(examPage, signalsTrim);
if (
  checkTrim.width !== 1153 ||
  checkTrim.height !== 317 ||
  checkTrimLegacy.height !== checkTrim.height ||
  checkTrimCold.height !== checkTrim.height
) {
  throw new Error('Trim benchmark parity check failed');
}

let sink = 0;

describe('exam crop 1195x480 — Case 01 full-page right expansion', () => {
  bench('planCropLegacy (byte R>155 scan)', () => {
    const p = planCropLegacy(examPage, signalsExpand);
    sink ^= p.width + p.height;
  });

  bench('planCrop (Uint32Array cold RGBA scan)', () => {
    const p = planCrop(examPage, signalsExpand);
    sink ^= p.width + p.height;
  });

  bench('planCropIndexed (Int16Array pre-indexed query)', () => {
    const p = planCropIndexed(rowIndex, signalsExpand);
    sink ^= p.width + p.height;
  });
});

describe('exam crop 1195x480 — Case 02 neighbor-question trim', () => {
  bench('planCropLegacy (byte R>155 scan)', () => {
    const p = planCropLegacy(examPage, signalsTrim);
    sink ^= p.width + p.height;
  });

  bench('planCrop (Uint32Array cold RGBA scan)', () => {
    const p = planCrop(examPage, signalsTrim);
    sink ^= p.width + p.height;
  });

  bench('planCropIndexed (Int16Array pre-indexed query)', () => {
    const p = planCropIndexed(rowIndex, signalsTrim);
    sink ^= p.width + p.height;
  });
});

void sink;
