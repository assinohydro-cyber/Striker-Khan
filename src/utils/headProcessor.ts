import { FaceDetector, FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';

export interface HeadFraming {
  offsetX: number; // -1 to 1 normalized pan
  offsetY: number; // -1 to 1 normalized pan
  zoom: number; // 0.9 to 3.5
  bgSensitivity: number; // 0 to 100
  autoRemoveBg: boolean;
  stickerRim: boolean;
}

export const DEFAULT_HEAD_FRAMING: HeadFraming = {
  offsetX: 0,
  offsetY: 0.08,
  zoom: 1.32,
  bgSensitivity: 55,
  autoRemoveBg: true,
  stickerRim: true,
};

export interface CutoutResult {
  /** Tightly cropped head PNG anchored so the chin rests cleanly at the bottom edge */
  headDataUrl: string;
  /** Full 320x320 uncropped working-space PNG for interactive brush/wand alignment */
  editorPreviewDataUrl: string;
}

const WORK_SIZE = 280;
const OUT_SIZE = 320;
const OUT_PAD = (OUT_SIZE - WORK_SIZE) / 2;

let visionFilesetPromise: Promise<Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>> | null = null;
let segmenterPromise: Promise<ImageSegmenter | null> | null = null;
let faceDetectorPromise: Promise<FaceDetector | null> | null = null;
let tfliteLogFilterInstalled = false;

function installMediaPipeLogFilter() {
  if (tfliteLogFilterInstalled || typeof console === 'undefined') return;
  tfliteLogFilterInstalled = true;
  const origError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const msg = args.filter((a): a is string => typeof a === 'string').join(' ');
    if (
      msg &&
      (/^INFO:\s.*(?:TensorFlow|XNNPACK|MediaPipe|delegate)/i.test(msg) ||
        /^WARNING:\s*Logging before InitGoogleLogging/i.test(msg) ||
        /^(?:I|W)\d{4}\s.*(?:TensorFlow|XNNPACK|MediaPipe|gl_context|inference_feedback)/i.test(
          msg
        ))
    ) {
      return;
    }
    origError(...args);
  };
}

function resolvePublicAsset(relativePath: string): string {
  if (typeof document !== 'undefined' && document.baseURI) {
    return new URL(relativePath, document.baseURI).href;
  }
  return `./${relativePath}`;
}

function getVisionFileset() {
  installMediaPipeLogFilter();
  if (!visionFilesetPromise) {
    visionFilesetPromise = FilesetResolver.forVisionTasks(
      resolvePublicAsset('mediapipe/wasm').replace(/\/$/, '')
    );
  }
  return visionFilesetPromise;
}

async function getSegmenter(): Promise<ImageSegmenter | null> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      try {
        const fileset = await getVisionFileset();
        return await ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: resolvePublicAsset('mediapipe/selfie_multiclass_256x256.tflite'),
          },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
      } catch {
        return null;
      }
    })();
  }
  return segmenterPromise;
}

async function getFaceDetector(): Promise<FaceDetector | null> {
  if (!faceDetectorPromise) {
    faceDetectorPromise = (async () => {
      try {
        const fileset = await getVisionFileset();
        return await FaceDetector.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: resolvePublicAsset('mediapipe/blaze_face_short_range.tflite'),
          },
          runningMode: 'IMAGE',
          minDetectionConfidence: 0.45,
        });
      } catch {
        return null;
      }
    })();
  }
  return faceDetectorPromise;
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

function isSkinPixel(r: number, g: number, b: number): boolean {
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  return (
    r > 65 &&
    g > 40 &&
    b > 22 &&
    r > g &&
    r > b &&
    maxC - minC > 12 &&
    Math.abs(r - g) > 7
  );
}

/**
 * Automatically locates the face using MediaPipe BlazeFace (with browser FaceDetector
 * and skin-tone centroid fallbacks) so full hair + chin fit cleanly inside the frame.
 */
export async function detectInitialHeadFraming(img: HTMLImageElement): Promise<HeadFraming> {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return { ...DEFAULT_HEAD_FRAMING };

  const computeFromBox = (bx: number, by: number, bw: number, bh: number): HeadFraming => {
    // Bias center slightly up toward forehead/hair so hair + ears aren't clipped
    const faceCenterX = (bx + bw / 2) / w;
    const faceCenterY = (by + bh * 0.36) / h;
    const minSide = Math.min(w, h);
    const faceSizeRatio = Math.max(bw, bh) / minSide;
    const zoom = Math.max(1.0, Math.min(2.6, 0.50 / Math.max(0.18, faceSizeRatio)));
    return {
      ...DEFAULT_HEAD_FRAMING,
      offsetX: Math.max(-0.85, Math.min(0.85, (0.5 - faceCenterX) * 2)),
      offsetY: Math.max(-0.85, Math.min(0.85, (0.5 - faceCenterY) * 2)),
      zoom: Number(zoom.toFixed(2)),
    };
  };

  // 1. MediaPipe BlazeFace detector (works across all browsers)
  try {
    const detector = await getFaceDetector();
    if (detector) {
      const res = detector.detect(img);
      const box = res.detections?.[0]?.boundingBox;
      if (box && box.width > 0 && box.height > 0) {
        return computeFromBox(box.originX, box.originY, box.width, box.height);
      }
    }
  } catch {
    // Fall through
  }

  // 2. Native Chrome FaceDetector fallback
  const NativeFaceDetector = (
    window as unknown as {
      FaceDetector?: new (opts?: { maxDetectedFaces?: number; fastMode?: boolean }) => {
        detect: (image: HTMLImageElement) => Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
      };
    }
  ).FaceDetector;

  if (NativeFaceDetector) {
    try {
      const detector = new NativeFaceDetector({ maxDetectedFaces: 1, fastMode: true });
      const faces = await detector.detect(img);
      if (faces.length > 0) {
        const box = faces[0].boundingBox;
        return computeFromBox(box.x, box.y, box.width, box.height);
      }
    } catch {
      // Fall through
    }
  }

  // 3. Upper-center skin centroid fallback
  const sampleSize = 96;
  const canvas = document.createElement('canvas');
  canvas.width = sampleSize;
  canvas.height = sampleSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { ...DEFAULT_HEAD_FRAMING };

  const minSide = Math.min(w, h);
  const sx = (w - minSide) / 2;
  const sy = (h - minSide) / 2;
  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, sampleSize, sampleSize);

  const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data;
  let sumX = 0;
  let sumY = 0;
  let weightSum = 0;

  for (let y = 6; y < Math.floor(sampleSize * 0.72); y++) {
    for (let x = 10; x < sampleSize - 10; x++) {
      const idx = (y * sampleSize + x) * 4;
      if (isSkinPixel(data[idx], data[idx + 1], data[idx + 2])) {
        const centerBias = 1.2 - Math.abs(x / sampleSize - 0.5);
        sumX += x * centerBias;
        sumY += y * centerBias;
        weightSum += centerBias;
      }
    }
  }

  if (weightSum > 40) {
    const cx = sumX / weightSum / sampleSize;
    const cy = sumY / weightSum / sampleSize;
    return {
      ...DEFAULT_HEAD_FRAMING,
      offsetX: Math.max(-0.5, Math.min(0.5, (0.5 - cx) * 1.4)),
      offsetY: Math.max(-0.5, Math.min(0.5, (0.44 - cy) * 1.4)),
      zoom: 1.32,
    };
  }

  return { ...DEFAULT_HEAD_FRAMING };
}

function drawFramedWorkCanvas(
  img: HTMLImageElement,
  framing: HeadFraming
): HTMLCanvasElement | null {
  const work = document.createElement('canvas');
  work.width = WORK_SIZE;
  work.height = WORK_SIZE;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const baseSide = Math.min(iw, ih);

  const drawScale = (WORK_SIZE / baseSide) * framing.zoom;
  const drawW = iw * drawScale;
  const drawH = ih * drawScale;
  const dx = (WORK_SIZE - drawW) / 2 + framing.offsetX * (WORK_SIZE * 0.45);
  const dy = (WORK_SIZE - drawH) / 2 + framing.offsetY * (WORK_SIZE * 0.45);

  ctx.clearRect(0, 0, WORK_SIZE, WORK_SIZE);
  ctx.drawImage(img, dx, dy, drawW, drawH);
  return work;
}

/**
 * Runs MediaPipe Selfie Multiclass Segmentation on the framed 280x280 head canvas.
 * Isolates Hair (1) + Face Skin (3) + Head Accessories (5) while discarding
 * Background (0), Clothes (4), and Body/Chest Skin (2) below the chin.
 * Returns a normalized 280x280 Float32Array probability map (0..1) or null if unavailable.
 */
export async function computeAiHeadMask(
  img: HTMLImageElement,
  framing: HeadFraming
): Promise<Float32Array | null> {
  const segmenter = await getSegmenter();
  if (!segmenter) return null;

  const work = drawFramedWorkCanvas(img, framing);
  if (!work) return null;

  try {
    const result = segmenter.segment(work);
    const masks = result.confidenceMasks;
    if (!masks || masks.length < 5) {
      result.close();
      return null;
    }

    // MediaPipe selfie_multiclass_256x256 classes:
    // 0: background, 1: hair, 2: body-skin, 3: face-skin, 4: clothes, 5: others/accessories
    const mw = masks[0].width;
    const mh = masks[0].height;
    const hair = masks[1].getAsFloat32Array();
    const bodySkin = masks[2].getAsFloat32Array();
    const faceSkin = masks[3].getAsFloat32Array();
    const clothes = masks[4].getAsFloat32Array();
    const accessories = masks[5] ? masks[5].getAsFloat32Array() : null;

    // Locate faceSkin centroid & chin bottom in mask space to gently clip neck below jawline
    let faceWeightSum = 0;
    let faceCxSum = 0;
    let faceCySum = 0;
    const faceYs: number[] = [];

    for (let my = 0; my < mh; my++) {
      for (let mx = 0; mx < mw; mx++) {
        const mi = my * mw + mx;
        const fs = faceSkin[mi];
        if (fs > 0.45) {
          faceWeightSum += fs;
          faceCxSum += mx * fs;
          faceCySum += my * fs;
          faceYs.push(my);
        }
      }
    }

    const hasFace = faceYs.length > 20;
    const faceCx = hasFace ? faceCxSum / faceWeightSum : mw * 0.5;
    const faceCy = hasFace ? faceCySum / faceWeightSum : mh * 0.46;
    let chinMaskY = mh * 0.85;
    if (hasFace) {
      faceYs.sort((a, b) => a - b);
      // 98th percentile of face-skin Y gives the exact bottom of the chin
      chinMaskY = faceYs[Math.min(faceYs.length - 1, Math.floor(faceYs.length * 0.985))] + mh * 0.025;
    }

    const outProb = new Float32Array(WORK_SIZE * WORK_SIZE);

    for (let y = 0; y < WORK_SIZE; y++) {
      const myF = (y / WORK_SIZE) * mh;
      const my0 = Math.min(mh - 1, Math.floor(myF));
      const my1 = Math.min(mh - 1, my0 + 1);
      const wy = myF - my0;

      for (let x = 0; x < WORK_SIZE; x++) {
        const mxF = (x / WORK_SIZE) * mw;
        const mx0 = Math.min(mw - 1, Math.floor(mxF));
        const mx1 = Math.min(mw - 1, mx0 + 1);
        const wx = mxF - mx0;

        const sample = (arr: Float32Array) => {
          const v00 = arr[my0 * mw + mx0];
          const v10 = arr[my0 * mw + mx1];
          const v01 = arr[my1 * mw + mx0];
          const v11 = arr[my1 * mw + mx1];
          return (v00 * (1 - wx) + v10 * wx) * (1 - wy) + (v01 * (1 - wx) + v11 * wx) * wy;
        };

        const pHair = sample(hair);
        const pFace = sample(faceSkin);
        const pAcc = accessories ? sample(accessories) : 0;
        const pBody = sample(bodySkin);
        const pClothes = sample(clothes);

        // Head likelihood: face skin + hair + glasses/hat accessories
        let prob = pFace + pHair + pAcc * 0.85;

        // Suppress neck/body-skin & shirt below the chin line cleanly
        if (hasFace && myF > chinMaskY) {
          const drop = Math.min(1, (myF - chinMaskY) / (mh * 0.07));
          // Keep long hair at the sides of the neck, only trim bodySkin/clothes below chin
          if (pHair < 0.45) {
            prob -= (pBody * 0.95 + pClothes * 1.1) * drop;
          }
          if (myF > chinMaskY + mh * 0.06 && pHair < 0.55) {
            prob *= Math.max(0, 1 - drop);
          }
        } else {
          // Small penalty where body-skin or clothes dominate over head
          prob -= Math.max(0, pBody - pFace) * 0.65 + pClothes * 0.5;
        }

        // Protect inner core of detected face (eyes/brows/mouth inside face)
        if (hasFace) {
          const fx = (mxF - faceCx) / (mw * 0.14);
          const fy = (myF - faceCy) / (mh * 0.17);
          if (fx * fx + fy * fy < 1.0) {
            prob = Math.max(prob, 0.95);
          }
        }

        outProb[y * WORK_SIZE + x] = Math.max(0, Math.min(1, prob));
      }
    }

    result.close();
    return outProb;
  } catch {
    return null;
  }
}

function rgbToYCbCr(r: number, g: number, b: number): [number, number, number] {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return [y, cb, cr];
}

/**
 * Flood-fills a clicked background spot inside the 280x280 working frame into the manualMask
 * so users can tap once to erase any leftover background pocket cleanly.
 */
export function floodEraseRegionAt(
  img: HTMLImageElement,
  framing: HeadFraming,
  normX: number,
  normY: number,
  manualMask: Int8Array
): void {
  const work = drawFramedWorkCanvas(img, framing);
  if (!work) return;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const data = ctx.getImageData(0, 0, WORK_SIZE, WORK_SIZE).data;
  const sx = Math.max(0, Math.min(WORK_SIZE - 1, Math.round(normX * WORK_SIZE)));
  const sy = Math.max(0, Math.min(WORK_SIZE - 1, Math.round(normY * WORK_SIZE)));
  const startIdx = sy * WORK_SIZE + sx;
  const [sy0, scb0, scr0] = rgbToYCbCr(
    data[startIdx * 4],
    data[startIdx * 4 + 1],
    data[startIdx * 4 + 2]
  );

  const visited = new Uint8Array(WORK_SIZE * WORK_SIZE);
  const queue = new Int32Array(WORK_SIZE * WORK_SIZE);
  let qHead = 0;
  let qTail = 0;
  visited[startIdx] = 1;
  queue[qTail++] = startIdx;

  const maxDistSq = 46 * 46;

  while (qHead < qTail) {
    const cur = queue[qHead++];
    const p = cur * 4;
    const [cy, ccb, ccr] = rgbToYCbCr(data[p], data[p + 1], data[p + 2]);
    const dy0 = (cy - sy0) * 0.55;
    const dcb = ccb - scb0;
    const dcr = ccr - scr0;
    if (dy0 * dy0 + dcb * dcb + dcr * dcr > maxDistSq) continue;

    manualMask[cur] = -1;

    const x = cur % WORK_SIZE;
    const y = (cur - x) / WORK_SIZE;
    if (x > 0 && !visited[cur - 1]) {
      visited[cur - 1] = 1;
      queue[qTail++] = cur - 1;
    }
    if (x < WORK_SIZE - 1 && !visited[cur + 1]) {
      visited[cur + 1] = 1;
      queue[qTail++] = cur + 1;
    }
    if (y > 0 && !visited[cur - WORK_SIZE]) {
      visited[cur - WORK_SIZE] = 1;
      queue[qTail++] = cur - WORK_SIZE;
    }
    if (y < WORK_SIZE - 1 && !visited[cur + WORK_SIZE]) {
      visited[cur + WORK_SIZE] = 1;
      queue[qTail++] = cur + WORK_SIZE;
    }
  }
}

function applyYCbCrFallbackAlpha(
  data: Uint8ClampedArray,
  framing: HeadFraming,
  alpha: Uint8ClampedArray
): { anchorX: number; anchorY: number } {
  const yccY = new Float32Array(WORK_SIZE * WORK_SIZE);
  const yccCb = new Float32Array(WORK_SIZE * WORK_SIZE);
  const yccCr = new Float32Array(WORK_SIZE * WORK_SIZE);
  for (let i = 0; i < WORK_SIZE * WORK_SIZE; i++) {
    const p = i * 4;
    const [yy, cb, cr] = rgbToYCbCr(data[p], data[p + 1], data[p + 2]);
    yccY[i] = yy;
    yccCb[i] = cb;
    yccCr[i] = cr;
  }

  let skinCount = 0;
  let skinSumX = 0;
  let skinSumY = 0;
  let maxSkinY = Math.round(WORK_SIZE * 0.72);
  const skinYValues: number[] = [];

  for (let y = Math.round(WORK_SIZE * 0.2); y < Math.round(WORK_SIZE * 0.88); y++) {
    for (let x = Math.round(WORK_SIZE * 0.25); x < Math.round(WORK_SIZE * 0.75); x++) {
      const idx = y * WORK_SIZE + x;
      const p = idx * 4;
      if (isSkinPixel(data[p], data[p + 1], data[p + 2])) {
        skinCount++;
        skinSumX += x;
        skinSumY += y;
        skinYValues.push(y);
      }
    }
  }

  const faceCx = skinCount > 120 ? skinSumX / skinCount : WORK_SIZE * 0.5;
  const faceCy = skinCount > 120 ? skinSumY / skinCount : WORK_SIZE * 0.48;
  if (skinYValues.length > 40) {
    skinYValues.sort((a, b) => a - b);
    maxSkinY = Math.min(WORK_SIZE - 14, skinYValues[Math.floor(skinYValues.length * 0.92)] + 8);
  }
  const chinY = Math.max(WORK_SIZE * 0.58, Math.min(WORK_SIZE * 0.84, maxSkinY));

  const palette: Array<[number, number, number]> = [];
  const visited = new Uint8Array(WORK_SIZE * WORK_SIZE);
  const queue = new Int32Array(WORK_SIZE * WORK_SIZE);
  let qHead = 0;
  let qTail = 0;

  const addSeed = (x: number, y: number) => {
    const idx = y * WORK_SIZE + x;
    if (visited[idx]) return;
    visited[idx] = 1;
    queue[qTail++] = idx;
    const yy = yccY[idx];
    const cb = yccCb[idx];
    const cr = yccCr[idx];
    const exists = palette.some(
      (p) => Math.abs(p[0] - yy) < 16 && Math.abs(p[1] - cb) < 9 && Math.abs(p[2] - cr) < 9
    );
    if (!exists && palette.length < 48) {
      palette.push([yy, cb, cr]);
    }
  };

  for (let x = 0; x < WORK_SIZE; x += 2) {
    addSeed(x, 0);
    addSeed(x, 4);
  }
  for (let y = 0; y < WORK_SIZE; y += 2) {
    addSeed(0, y);
    addSeed(WORK_SIZE - 1, y);
  }
  for (let x = 0; x < WORK_SIZE; x += 2) {
    if (Math.abs(x - faceCx) > WORK_SIZE * 0.16) {
      addSeed(x, WORK_SIZE - 1);
    }
  }

  const thresh = 14 + framing.bgSensitivity * 0.85;
  const threshSq = thresh * thresh;
  const parent = new Int32Array(WORK_SIZE * WORK_SIZE);
  parent.fill(-1);

  while (qHead < qTail) {
    const cur = queue[qHead++];
    const x = cur % WORK_SIZE;
    const y = (cur - x) / WORK_SIZE;

    const fx = (x - faceCx) / (WORK_SIZE * 0.19);
    const fy = (y - faceCy) / (WORK_SIZE * 0.22);
    if (fx * fx + fy * fy < 1.0) continue;

    const cy = yccY[cur];
    const ccb = yccCb[cur];
    const ccr = yccCr[cur];
    let isBg = false;
    for (let s = 0; s < palette.length; s++) {
      const dy0 = (cy - palette[s][0]) * 0.45;
      const dcb = (ccb - palette[s][1]) * 1.4;
      const dcr = (ccr - palette[s][2]) * 1.4;
      if (dy0 * dy0 + dcb * dcb + dcr * dcr <= threshSq) {
        isBg = true;
        break;
      }
    }
    if (!isBg) continue;

    alpha[cur] = 0;

    if (x > 0 && !visited[cur - 1]) {
      visited[cur - 1] = 1;
      parent[cur - 1] = cur;
      queue[qTail++] = cur - 1;
    }
    if (x < WORK_SIZE - 1 && !visited[cur + 1]) {
      visited[cur + 1] = 1;
      parent[cur + 1] = cur;
      queue[qTail++] = cur + 1;
    }
    if (y > 0 && !visited[cur - WORK_SIZE]) {
      visited[cur - WORK_SIZE] = 1;
      parent[cur - WORK_SIZE] = cur;
      queue[qTail++] = cur - WORK_SIZE;
    }
    if (y < WORK_SIZE - 1 && !visited[cur + WORK_SIZE]) {
      visited[cur + WORK_SIZE] = 1;
      parent[cur + WORK_SIZE] = cur;
      queue[qTail++] = cur + WORK_SIZE;
    }
  }

  // Trim shoulders / shirt below chin
  const jawBottomLimit = Math.min(WORK_SIZE - 6, chinY + 10);
  for (let y = Math.floor(chinY); y < WORK_SIZE; y++) {
    for (let x = 0; x < WORK_SIZE; x++) {
      const idx = y * WORK_SIZE + x;
      if (alpha[idx] === 0) continue;
      if (y > jawBottomLimit) {
        alpha[idx] = 0;
      } else {
        const progress = (y - chinY) / Math.max(1, jawBottomLimit - chinY);
        const allowedHalfW = WORK_SIZE * 0.22 * (1 - progress) + WORK_SIZE * 0.1 * progress;
        if (Math.abs(x - faceCx) > allowedHalfW) {
          alpha[idx] = 0;
        }
      }
    }
  }

  return { anchorX: faceCx, anchorY: faceCy };
}

/**
 * Produces both:
 * 1) `headDataUrl`: tightly cropped to the exact head + white-line bounds so the chin
 *    always rests right at the bottom edge of the PNG (attached directly to the bobblehead neck).
 * 2) `editorPreviewDataUrl`: full 320x320 working-space PNG for brush/wand alignment.
 */
export function renderHeadCutout(
  img: HTMLImageElement,
  framing: HeadFraming,
  manualMask?: Int8Array | null,
  aiMask?: Float32Array | null
): CutoutResult | null {
  const work = drawFramedWorkCanvas(img, framing);
  if (!work) return null;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const imgData = ctx.getImageData(0, 0, WORK_SIZE, WORK_SIZE);
  const data = imgData.data;

  const alpha = new Uint8ClampedArray(WORK_SIZE * WORK_SIZE);
  alpha.fill(255);

  let anchorX = WORK_SIZE * 0.5;
  let anchorY = WORK_SIZE * 0.48;

  if (framing.autoRemoveBg && framing.bgSensitivity > 0) {
    if (aiMask && aiMask.length === WORK_SIZE * WORK_SIZE) {
      // Sensitivity 1..95 maps threshold cleanly: higher sensitivity removes more fringe
      const threshold = 0.24 + (framing.bgSensitivity / 100) * 0.46;
      const featherSpan = 0.14;
      let sumX = 0;
      let sumY = 0;
      let count = 0;

      for (let i = 0; i < WORK_SIZE * WORK_SIZE; i++) {
        const p = aiMask[i];
        if (p >= threshold + featherSpan) {
          alpha[i] = 255;
          const x = i % WORK_SIZE;
          const y = (i - x) / WORK_SIZE;
          sumX += x;
          sumY += y;
          count++;
        } else if (p <= threshold - featherSpan) {
          alpha[i] = 0;
        } else {
          const t = (p - (threshold - featherSpan)) / (featherSpan * 2);
          alpha[i] = Math.round(t * 255);
        }
      }

      if (count > 50) {
        anchorX = sumX / count;
        anchorY = sumY / count;
      }
    } else {
      const res = applyYCbCrFallbackAlpha(data, framing, alpha);
      anchorX = res.anchorX;
      anchorY = res.anchorY;
    }

    // Fill enclosed holes inside the head (eyes, teeth, shiny patches) by flood-filling exterior 0s
    const extBg = new Uint8Array(WORK_SIZE * WORK_SIZE);
    const holeQ = new Int32Array(WORK_SIZE * WORK_SIZE);
    let hHead = 0;
    let hTail = 0;

    const pushIfOutside = (idx: number) => {
      if (!extBg[idx] && alpha[idx] < 96) {
        extBg[idx] = 1;
        holeQ[hTail++] = idx;
      }
    };
    for (let x = 0; x < WORK_SIZE; x++) {
      pushIfOutside(x);
      pushIfOutside((WORK_SIZE - 1) * WORK_SIZE + x);
    }
    for (let y = 0; y < WORK_SIZE; y++) {
      pushIfOutside(y * WORK_SIZE);
      pushIfOutside(y * WORK_SIZE + (WORK_SIZE - 1));
    }
    while (hHead < hTail) {
      const cur = holeQ[hHead++];
      const x = cur % WORK_SIZE;
      const y = (cur - x) / WORK_SIZE;
      if (x > 0) pushIfOutside(cur - 1);
      if (x < WORK_SIZE - 1) pushIfOutside(cur + 1);
      if (y > 0) pushIfOutside(cur - WORK_SIZE);
      if (y < WORK_SIZE - 1) pushIfOutside(cur + WORK_SIZE);
    }
    for (let i = 0; i < WORK_SIZE * WORK_SIZE; i++) {
      if (!extBg[i] && alpha[i] < 255) {
        alpha[i] = 255;
      }
    }
  }

  // Apply manual brush / Tap BG overrides
  if (manualMask && manualMask.length === WORK_SIZE * WORK_SIZE) {
    for (let i = 0; i < WORK_SIZE * WORK_SIZE; i++) {
      if (manualMask[i] === -1) {
        alpha[i] = 0;
      } else if (manualMask[i] === 1) {
        alpha[i] = 255;
      }
    }
  }

  // Keep only the largest connected head component anchored near head center
  let seedIdx = Math.round(anchorY) * WORK_SIZE + Math.round(anchorX);
  if (alpha[seedIdx] < 128) {
    // Search small radius around anchor for a solid pixel
    let found = -1;
    let bestDist = Infinity;
    for (let y = 20; y < WORK_SIZE - 20; y += 2) {
      for (let x = 20; x < WORK_SIZE - 20; x += 2) {
        const idx = y * WORK_SIZE + x;
        if (alpha[idx] >= 128) {
          const d = (x - anchorX) ** 2 + (y - anchorY) ** 2;
          if (d < bestDist) {
            bestDist = d;
            found = idx;
          }
        }
      }
    }
    if (found >= 0) seedIdx = found;
  }

  if (alpha[seedIdx] >= 64) {
    const keepMask = new Uint8Array(WORK_SIZE * WORK_SIZE);
    const cQueue = new Int32Array(WORK_SIZE * WORK_SIZE);
    let ch = 0;
    let ct = 0;
    keepMask[seedIdx] = 1;
    cQueue[ct++] = seedIdx;
    while (ch < ct) {
      const cur = cQueue[ch++];
      const x = cur % WORK_SIZE;
      const y = (cur - x) / WORK_SIZE;
      if (x > 0 && alpha[cur - 1] >= 48 && !keepMask[cur - 1]) {
        keepMask[cur - 1] = 1;
        cQueue[ct++] = cur - 1;
      }
      if (x < WORK_SIZE - 1 && alpha[cur + 1] >= 48 && !keepMask[cur + 1]) {
        keepMask[cur + 1] = 1;
        cQueue[ct++] = cur + 1;
      }
      if (y > 0 && alpha[cur - WORK_SIZE] >= 48 && !keepMask[cur - WORK_SIZE]) {
        keepMask[cur - WORK_SIZE] = 1;
        cQueue[ct++] = cur - WORK_SIZE;
      }
      if (y < WORK_SIZE - 1 && alpha[cur + WORK_SIZE] >= 48 && !keepMask[cur + WORK_SIZE]) {
        keepMask[cur + WORK_SIZE] = 1;
        cQueue[ct++] = cur + WORK_SIZE;
      }
    }
    for (let i = 0; i < WORK_SIZE * WORK_SIZE; i++) {
      if (!keepMask[i] && (!manualMask || manualMask[i] !== 1)) {
        alpha[i] = 0;
      }
    }
  }

  // Write final alpha onto working canvas
  for (let i = 0; i < WORK_SIZE * WORK_SIZE; i++) {
    data[i * 4 + 3] = alpha[i];
  }
  ctx.putImageData(imgData, 0, 0);

  // Build 320x320 uncropped preview canvas (with optional crisp white sticker outline)
  const out = document.createElement('canvas');
  out.width = OUT_SIZE;
  out.height = OUT_SIZE;
  const octx = out.getContext('2d', { willReadFrequently: true });
  if (!octx) return null;

  if (framing.stickerRim) {
    const whiteSil = document.createElement('canvas');
    whiteSil.width = WORK_SIZE;
    whiteSil.height = WORK_SIZE;
    const wctx = whiteSil.getContext('2d');
    if (wctx) {
      wctx.drawImage(work, 0, 0);
      wctx.globalCompositeOperation = 'source-in';
      wctx.fillStyle = '#FFFFFF';
      wctx.fillRect(0, 0, WORK_SIZE, WORK_SIZE);
    }

    octx.save();
    octx.shadowColor = 'rgba(24, 25, 43, 0.35)';
    octx.shadowBlur = 4;
    octx.shadowOffsetY = 2;

    const outlineRadius = 5;
    const steps = 20;
    for (let i = 0; i < steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      octx.drawImage(
        whiteSil,
        OUT_PAD + Math.cos(ang) * outlineRadius,
        OUT_PAD + Math.sin(ang) * outlineRadius
      );
    }
    octx.restore();

    for (let i = 0; i < steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      octx.drawImage(
        whiteSil,
        OUT_PAD + Math.cos(ang) * outlineRadius,
        OUT_PAD + Math.sin(ang) * outlineRadius
      );
    }
  }

  octx.drawImage(work, OUT_PAD, OUT_PAD);
  const editorPreviewDataUrl = out.toDataURL('image/png');

  // Tightly crop the final head PNG to its opaque bounding box so the chin ends at the bottom edge!
  const outPixels = octx.getImageData(0, 0, OUT_SIZE, OUT_SIZE).data;
  let minX = OUT_SIZE;
  let minY = OUT_SIZE;
  let maxX = 0;
  let maxY = 0;
  let hasOpaque = false;

  for (let y = 0; y < OUT_SIZE; y++) {
    for (let x = 0; x < OUT_SIZE; x++) {
      const a = outPixels[(y * OUT_SIZE + x) * 4 + 3];
      if (a > 24) {
        hasOpaque = true;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!hasOpaque) {
    return { headDataUrl: editorPreviewDataUrl, editorPreviewDataUrl };
  }

  const sidePad = 4;
  const cropX = Math.max(0, minX - sidePad);
  const cropY = Math.max(0, minY - sidePad);
  const cropW = Math.min(OUT_SIZE - cropX, maxX - minX + 1 + sidePad * 2);
  // Zero extra bottom padding past the outline so the chin attaches right onto the neck!
  const cropH = Math.min(OUT_SIZE - cropY, maxY - cropY + 2);

  const cropped = document.createElement('canvas');
  cropped.width = cropW;
  cropped.height = cropH;
  const cctx = cropped.getContext('2d');
  if (!cctx) {
    return { headDataUrl: editorPreviewDataUrl, editorPreviewDataUrl };
  }
  cctx.drawImage(out, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

  return {
    headDataUrl: cropped.toDataURL('image/png'),
    editorPreviewDataUrl,
  };
}

export interface HeadProfileSet {
  front: string;
  left: string;
  right: string;
}

const headProfilesCache = new Map<string, HeadProfileSet>();
const headProfilesPending = new Map<string, Promise<HeadProfileSet>>();

function cropCanvasTightToOpaque(src: HTMLCanvasElement): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const ctx = src.getContext('2d', { willReadFrequently: true });
  if (!ctx) return src;

  const pixels = ctx.getImageData(0, 0, w, h).data;
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let hasOpaque = false;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (pixels[(y * w + x) * 4 + 3] > 24) {
        hasOpaque = true;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!hasOpaque) return src;
  if (minX <= 5 && minY <= 5 && w - 1 - maxX <= 5 && h - 1 - maxY <= 3) {
    return src;
  }

  const sidePad = 4;
  const cropX = Math.max(0, minX - sidePad);
  const cropY = Math.max(0, minY - sidePad);
  const cropW = Math.min(w - cropX, maxX - minX + 1 + sidePad * 2);
  const cropH = Math.min(h - cropY, maxY - cropY + 2);

  const out = document.createElement('canvas');
  out.width = cropW;
  out.height = cropH;
  const octx = out.getContext('2d');
  if (!octx) return src;
  octx.drawImage(src, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return out;
}

function renderYawTurnedHead(frontCanvas: HTMLCanvasElement, yawRad: number): string {
  const w = frontCanvas.width;
  const h = frontCanvas.height;
  const srcCtx = frontCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return frontCanvas.toDataURL('image/png');

  const srcData = srcCtx.getImageData(0, 0, w, h).data;
  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = w;
  dstCanvas.height = h;
  const dstCtx = dstCanvas.getContext('2d', { willReadFrequently: true });
  if (!dstCtx) return frontCanvas.toDataURL('image/png');

  const dstImg = dstCtx.createImageData(w, h);
  const dstData = dstImg.data;

  const cosA = Math.cos(yawRad);
  const sinA = Math.sin(yawRad);

  const zBuf = new Float32Array(w);
  const rRow = new Float32Array(w);
  const gRow = new Float32Array(w);
  const bRow = new Float32Array(w);
  const aRow = new Float32Array(w);

  for (let y = 0; y < h; y++) {
    const rowOff = y * w * 4;
    let leftEdge = -1;
    let rightEdge = -1;

    for (let x = 0; x < w; x++) {
      if (srcData[rowOff + x * 4 + 3] > 28) {
        if (leftEdge === -1) leftEdge = x;
        rightEdge = x;
      }
    }

    if (leftEdge === -1 || rightEdge - leftEdge < 6) continue;

    const midX = (leftEdge + rightEdge) * 0.5;
    const halfSpan = (rightEdge - leftEdge) * 0.5;

    zBuf.fill(-1);
    rRow.fill(0);
    gRow.fill(0);
    bRow.fill(0);
    aRow.fill(0);

    const steps = Math.max(72, Math.ceil(halfSpan * 3.2));
    for (let s = 0; s <= steps; s++) {
      const u = -1 + (2 * s) / steps;
      const z = Math.sqrt(Math.max(0.05, 1 - 0.76 * u * u));
      const uRot = u * cosA + z * sinA;
      const zRot = -u * sinA + z * cosA;
      if (zRot <= 0.04) continue;

      const oxF = midX + uRot * halfSpan * 0.94;
      const ox0 = Math.floor(oxF);
      const ox1 = ox0 + 1;

      const srcXF = midX + u * halfSpan;
      const sx0 = Math.max(0, Math.min(w - 1, Math.floor(srcXF)));
      const sx1 = Math.max(0, Math.min(w - 1, sx0 + 1));
      const t = srcXF - sx0;

      const p0 = rowOff + sx0 * 4;
      const p1 = rowOff + sx1 * 4;

      const sr = srcData[p0] * (1 - t) + srcData[p1] * t;
      const sg = srcData[p0 + 1] * (1 - t) + srcData[p1 + 1] * t;
      const sb = srcData[p0 + 2] * (1 - t) + srcData[p1 + 2] * t;
      const sa = srcData[p0 + 3] * (1 - t) + srcData[p1 + 3] * t;
      if (sa < 20) continue;

      // Subtle 3D shading on turned-away side, keeping white outline crisp
      const isOutline = sr > 234 && sg > 234 && sb > 234;
      const shade = isOutline ? 1 : Math.max(0.84, Math.min(1.04, 0.86 + 0.18 * zRot));

      const deposit = (ox: number) => {
        if (ox < 0 || ox >= w) return;
        if (zRot > zBuf[ox]) {
          zBuf[ox] = zRot;
          rRow[ox] = Math.min(255, sr * shade);
          gRow[ox] = Math.min(255, sg * shade);
          bRow[ox] = Math.min(255, sb * shade);
          aRow[ox] = sa;
        }
      };
      deposit(ox0);
      deposit(ox1);
    }

    for (let x = 0; x < w; x++) {
      if (zBuf[x] > 0) {
        const dp = rowOff + x * 4;
        dstData[dp] = Math.round(rRow[x]);
        dstData[dp + 1] = Math.round(gRow[x]);
        dstData[dp + 2] = Math.round(bRow[x]);
        dstData[dp + 3] = Math.round(aRow[x]);
      }
    }
  }

  dstCtx.putImageData(dstImg, 0, 0);

  // Add a clean white sticker rim around the turned silhouette so the profile edge stays crisp
  const rimPad = 5;
  const rimCanvas = document.createElement('canvas');
  rimCanvas.width = w + rimPad * 2;
  rimCanvas.height = h + rimPad * 2;
  const rctx = rimCanvas.getContext('2d');
  if (!rctx) return dstCanvas.toDataURL('image/png');

  const whiteSil = document.createElement('canvas');
  whiteSil.width = w;
  whiteSil.height = h;
  const wctx = whiteSil.getContext('2d');
  if (wctx) {
    wctx.drawImage(dstCanvas, 0, 0);
    wctx.globalCompositeOperation = 'source-in';
    wctx.fillStyle = '#FFFFFF';
    wctx.fillRect(0, 0, w, h);

    const rimRadius = 3.2;
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      rctx.drawImage(
        whiteSil,
        rimPad + Math.cos(ang) * rimRadius,
        rimPad + Math.sin(ang) * rimRadius
      );
    }
  }
  rctx.drawImage(dstCanvas, rimPad, rimPad);

  return cropCanvasTightToOpaque(rimCanvas).toDataURL('image/png');
}

export function getHeadProfiles(dataUrl: string): Promise<HeadProfileSet> {
  const cached = headProfilesCache.get(dataUrl);
  if (cached) return Promise.resolve(cached);

  const pending = headProfilesPending.get(dataUrl);
  if (pending) return pending;

  const job = new Promise<HeadProfileSet>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const rawW = img.naturalWidth || img.width;
        const rawH = img.naturalHeight || img.height;
        if (!rawW || !rawH) {
          resolve({ front: dataUrl, left: dataUrl, right: dataUrl });
          return;
        }

        const scale = Math.min(1, 240 / Math.max(rawW, rawH));
        const w = Math.max(1, Math.round(rawW * scale));
        const h = Math.max(1, Math.round(rawH * scale));

        const base = document.createElement('canvas');
        base.width = w;
        base.height = h;
        const bctx = base.getContext('2d');
        if (!bctx) {
          resolve({ front: dataUrl, left: dataUrl, right: dataUrl });
          return;
        }
        bctx.drawImage(img, 0, 0, w, h);

        const frontTight = cropCanvasTightToOpaque(base);
        const frontUrl = frontTight === base && scale === 1 ? dataUrl : frontTight.toDataURL('image/png');
        const leftUrl = renderYawTurnedHead(frontTight, -0.46);
        const rightUrl = renderYawTurnedHead(frontTight, 0.46);

        const result = { front: frontUrl, left: leftUrl, right: rightUrl };
        headProfilesCache.set(dataUrl, result);
        resolve(result);
      } catch {
        resolve({ front: dataUrl, left: dataUrl, right: dataUrl });
      } finally {
        headProfilesPending.delete(dataUrl);
      }
    };
    img.onerror = () => {
      headProfilesPending.delete(dataUrl);
      resolve({ front: dataUrl, left: dataUrl, right: dataUrl });
    };
    img.src = dataUrl;
  });

  headProfilesPending.set(dataUrl, job);
  return job;
}

