// Magic Import (docs/magic-import.md): photos are read in the browser only. Nothing leaves the
// device: the photo is shrunk to at most 2000 px (which also drops EXIF / location data,
// because the canvas re-encodes only the pixels), its text is read with Tesseract (OCR,
// German + English), and the rule-based parser reads that text like a pasted one.
//
// Tesseract (~4 MB WebAssembly + language data) is loaded only when the first photo is read;
// its files are served from our own origin (/ocr/, copied from node_modules by vite.config.ts)
// so no third party sees anything. The worker runs from /ocr/worker.min.js (no blob: worker),
// WebAssembly needs 'wasm-unsafe-eval' in the CSP (firebase.json).

export const MAX_PHOTOS = 5;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_PHOTO_SIDE = 2000;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const HEIC = /\.(heic|heif)$/i;
export const OCR_BASE = '/ocr';

/** Words of at least 3 letters / digits that OCR read: below FLYER_MIN_WORDS it is a photo. */
export const FLYER_MIN_WORDS = 12;
const MIN_READABLE_WORDS = 3;

export class PhotoError extends Error {
  /** reason: 'format' | 'size' | 'heic' | 'unreadable' */
  constructor(reason) {
    super(`photo: ${reason}`);
    this.name = 'PhotoError';
    this.reason = reason;
  }
}

export function isHeic(file) {
  return /image\/hei[cf]/i.test(file?.type ?? '') || HEIC.test(file?.name ?? '');
}

/** Checks type and size before anything is read; throws PhotoError. */
export function checkPhotoFile(file) {
  const typeOk = ACCEPTED_TYPES.includes(file?.type) || HEIC.test(file?.name ?? '');
  if (!file || !typeOk) throw new PhotoError('format');
  if (file.size > MAX_PHOTO_BYTES) throw new PhotoError('size');
}

/** Longest side at most `max`, aspect ratio kept. */
export function fitSize(width, height, max = MAX_PHOTO_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * The photo as a fresh JPEG of at most MAX_PHOTO_SIDE px (EXIF and location dropped, the
 * orientation applied). Throws PhotoError('heic') when the browser cannot open a HEIC file
 * (only Safari can), PhotoError('unreadable') for anything else it cannot decode.
 */
export async function preparePhoto(file) {
  checkPhotoFile(file);
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoError(isHeic(file) ? 'heic' : 'unreadable');
  }
  const { width, height } = fitSize(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new PhotoError('unreadable');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  if (!blob) throw new PhotoError('unreadable');
  const base =
    String(file.name || 'foto')
      .replace(/\.[^.]+$/, '')
      .slice(0, 80) || 'foto';
  return new File([blob], `${base}.jpg`, { type: 'image/jpeg' });
}

let workerPromise = null;

async function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      return createWorker(['deu', 'eng'], 1, {
        workerPath: `${OCR_BASE}/worker.min.js`,
        corePath: `${OCR_BASE}/core`,
        langPath: `${OCR_BASE}/lang`,
        workerBlobURL: false,
        gzip: true,
      });
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

/** Frees the OCR worker (after an import; it is created again for the next one). */
export async function releaseOcr() {
  const pending = workerPromise;
  workerPromise = null;
  if (pending) {
    try {
      (await pending).terminate();
    } catch {
      /* already gone */
    }
  }
}

/** Text of a (prepared) photo: `{ text, words }`; `words` counts the words read with confidence. */
export async function readPhotoText(file) {
  const worker = await getWorker();
  const { data } = await worker.recognize(file);
  const text = String(data?.text ?? '');
  return { text, words: countWords(text) };
}

export function countWords(text) {
  return (String(text).match(/[\p{L}\p{N}]{3,}/gu) ?? []).length;
}

/** "Flyer / Grafik mit viel Text" or "stimmungsvolles Foto", by the amount of text on it. */
export function classifyPhoto(words) {
  return words >= FLYER_MIN_WORDS ? 'flyer' : 'photo';
}

/** True when OCR found enough to be worth reading. */
export function isReadable(words) {
  return words >= MIN_READABLE_WORDS;
}
