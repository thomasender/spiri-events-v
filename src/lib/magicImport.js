// Magic Import (docs/magic-import.md): link, text and photos -> one set of `fields` for the
// wizard. No AI: links go to the callable `magicImport` (functions/src/magicImport.ts, fetches
// the page with SSRF guards), texts and photo texts (OCR in the browser) go through the
// rule-based parser (src/utils/magicImportParse.js). Component specs mock this module.
import { callable } from './firebase';
import {
  fieldsFromPage,
  mergeFields,
  parseEventText,
  todayInVienna,
} from '../utils/magicImportParse';
import {
  PhotoError,
  classifyPhoto,
  isReadable,
  preparePhoto,
  readPhotoText,
  releaseOcr,
} from './magicImportPhotos';

const DOMAIN_LIKE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d{1,5})?(?:[/?#]\S*)?$/i;

/** A lone link in the field (also without https://), else null. */
export function singleLink(input) {
  const text = String(input ?? '').trim();
  if (!text || /\s/.test(text)) return null;
  if (/^https?:\/\//i.test(text)) return text;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text) && DOMAIN_LIKE.test(text)) return `https://${text}`;
  return null;
}

/** Page sources of a link: `{ status: 'ok', page }` or `{ status: 'link-unreadable' }`. */
export async function fetchLinkSources(url) {
  return (await callable('magicImport', { timeout: 45000 })({ url })).data;
}

/** A photo of a page (og:image) as a File for the Titelbild, or null when it cannot be read. */
export async function fetchPageImage(imageUrl) {
  const res = (await callable('magicImport', { timeout: 45000 })({ imageUrl })).data;
  if (res?.status !== 'image' || !res.data) return null;
  const bytes = Uint8Array.from(atob(res.data), (c) => c.charCodeAt(0));
  const ext =
    res.contentType === 'image/png' ? 'png' : res.contentType === 'image/webp' ? 'webp' : 'jpg';
  return new File([bytes], `titelbild.${ext}`, { type: res.contentType });
}

/**
 * Runs the whole import. `input` is the text field, `photos` the picked Files.
 * Resolves with one of:
 *  - `{ status: 'ok', fields, sourceUrl, photos: [{ file, kind }], pageImages: [url] }`
 *  - `{ status: 'link-unreadable' }`, `{ status: 'photo-unreadable' }`, `{ status: 'nothing-found' }`
 * Throws the callable's error (e.g. code 'functions/resource-exhausted') otherwise.
 * `deps` lets the specs stand in for the network and the OCR.
 */
export async function runMagicImport({ input = '', photos = [] }, deps = {}) {
  const today = deps.today ?? todayInVienna();
  const fetchLink = deps.fetchLink ?? fetchLinkSources;
  const prepare = deps.preparePhoto ?? preparePhoto;
  const readText = deps.readPhotoText ?? readPhotoText;
  const sets = [];
  let sourceUrl = null;
  let pageImages = [];
  let found = false;

  const link = singleLink(input);
  if (link) {
    const res = await fetchLink(link);
    if (res?.status !== 'ok') return { status: 'link-unreadable' };
    const { fields, eventFound } = fieldsFromPage(res.page, { today });
    sets.push(fields);
    sourceUrl = res.page?.url ?? link;
    pageImages = Array.isArray(res.page?.images) ? res.page.images : [];
    found ||= eventFound;
  } else if (String(input).trim()) {
    const { fields, eventFound } = parseEventText(input, { today });
    sets.push(fields);
    found ||= eventFound;
  }

  const readPhotos = [];
  const flyerTexts = [];
  try {
    for (const original of photos) {
      const file = await prepare(original);
      const { text, words } = await readText(file);
      const kind = classifyPhoto(words);
      readPhotos.push({ file, kind });
      if (isReadable(words)) flyerTexts.push(text);
    }
  } finally {
    if (!deps.readPhotoText) await releaseOcr();
  }
  if (flyerTexts.length) {
    // The texts of all photos (e.g. a carousel) are read as one.
    const { fields, eventFound } = parseEventText(flyerTexts.join('\n\n'), { today });
    sets.push(fields);
    found ||= eventFound;
  }

  const fields = mergeFields(...sets);
  const usable = Object.values(fields).some((f) => f?.confidence === 'high');
  if (!found || !usable) {
    if (photos.length && !flyerTexts.length && !String(input).trim()) {
      return { status: 'photo-unreadable', photos: readPhotos };
    }
    return { status: 'nothing-found', photos: readPhotos };
  }
  return { status: 'ok', fields, sourceUrl, photos: readPhotos, pageImages };
}

export { PhotoError };
