/**
 * Magic Import (docs/magic-import.md): the callable `magicImport`.
 *
 * Without any AI. A signed-in person pastes a link into the event wizard; we fetch the page
 * (magicImportFetch.ts, SSRF guards) and hand back what it says about the event in a fixed
 * shape: schema.org JSON-LD events (incl. `@graph`), Open Graph / meta, the cleaned page text
 * and photo candidates. The browser turns that into form fields with the rule-based parser
 * (src/utils/magicImportParse.js), the same one that reads pasted texts and photo text (OCR).
 *
 * The second mode fetches one of the photo candidates for "Als Titelbild verwenden" (same
 * guards, JPEG / PNG / WebP only), because the browser cannot read a foreign image (CORS).
 *
 * Nothing is stored: no Firestore write, no Storage, and no content (URL, page, photo) is
 * logged, only error reasons.
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { appCheckOptions, logMissingAppCheck } from './appCheck';
import { enforceRateLimit } from './rateLimit';
import { ALLOWED_ORIGINS } from './allowedOrigins';
import {
  LinkUnreadableError,
  fetchPublicImage,
  fetchPublicPage,
  type FetchedImage,
  type FetchedPage,
} from './magicImportFetch';
import {
  buildPageSources,
  detectInput,
  hasPageContent,
  isLoginWallUrl,
  type PageSources,
} from './magicImportSource';

/** 30 link imports per account and hour (in-memory per instance, like every enforceRateLimit). */
export const MAGIC_IMPORT_RATE_LIMIT = { maxAttempts: 30, windowMs: 60 * 60 * 1000 };
/** Photos of a page ("Als Titelbild verwenden"). */
export const MAGIC_IMPORT_IMAGE_RATE_LIMIT = { maxAttempts: 20, windowMs: 60 * 60 * 1000 };

export type MagicImportResponse =
  | { status: 'ok'; page: PageSources }
  | { status: 'image'; contentType: FetchedImage['contentType']; data: string }
  | { status: 'link-unreadable'; reason: 'login-wall' | 'unreadable' };

export interface MagicImportRequest {
  auth?: { uid?: string } | null;
  data?: unknown;
  rawRequest?: unknown;
}

export interface MagicImportDeps {
  fetchPage?: (url: string) => Promise<FetchedPage>;
  fetchImage?: (url: string) => Promise<FetchedImage>;
  enforceRateLimit?: typeof enforceRateLimit;
}

function failure(err: unknown): MagicImportResponse {
  const reason = err instanceof LinkUnreadableError ? err.reason : 'error';
  logger.warn('magicImport: link not readable', { reason });
  return {
    status: 'link-unreadable',
    reason: reason === 'login-wall' ? 'login-wall' : 'unreadable',
  };
}

/**
 * data: `{ url: string }` -> `{ status: 'ok', page }`, or `{ imageUrl: string }` ->
 * `{ status: 'image', contentType, data (base64) }`; `{ status: 'link-unreadable' }` when the
 * link must not or cannot be read (Instagram / Facebook & Co. need a login: 'login-wall').
 * Signed in only, rate limited per account.
 */
export async function magicImportHandler(
  request: MagicImportRequest,
  deps: MagicImportDeps = {}
): Promise<MagicImportResponse> {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Must be signed in.');
  }
  const data = (request.data ?? {}) as { url?: unknown; imageUrl?: unknown };
  const limit = deps.enforceRateLimit ?? enforceRateLimit;

  if (typeof data.imageUrl === 'string' && data.imageUrl.trim()) {
    const input = detectInput(data.imageUrl);
    if (input.kind !== 'url') throw new HttpsError('invalid-argument', 'Not a link.');
    limit(request as never, 'magicImportImage', MAGIC_IMPORT_IMAGE_RATE_LIMIT);
    if (!input.url) return { status: 'link-unreadable', reason: 'unreadable' };
    try {
      const image = await (deps.fetchImage ?? fetchPublicImage)(input.url);
      return {
        status: 'image',
        contentType: image.contentType,
        data: image.data.toString('base64'),
      };
    } catch (err) {
      return failure(err);
    }
  }

  const input = detectInput(typeof data.url === 'string' ? data.url : '');
  if (input.kind !== 'url') {
    throw new HttpsError('invalid-argument', 'Not a link.');
  }
  limit(request as never, 'magicImport', MAGIC_IMPORT_RATE_LIMIT);
  if (!input.url) return { status: 'link-unreadable', reason: 'unreadable' };
  if (isLoginWallUrl(input.url)) return { status: 'link-unreadable', reason: 'login-wall' };

  let page: PageSources;
  try {
    const fetched = await (deps.fetchPage ?? fetchPublicPage)(input.url);
    page = buildPageSources(fetched.url, fetched.html);
  } catch (err) {
    return failure(err);
  }
  // A page that is only a login form or an empty app shell says nothing: same as a login wall.
  if (!hasPageContent(page)) return { status: 'link-unreadable', reason: 'unreadable' };
  return { status: 'ok', page };
}

export const magicImport = onCall(
  {
    region: 'europe-west3',
    cors: ALLOWED_ORIGINS,
    timeoutSeconds: 40,
    memory: '256MiB',
    ...appCheckOptions(),
  },
  (request) => {
    logMissingAppCheck('magicImport', request);
    return magicImportHandler(request);
  }
);
