/**
 * Magic Import: fetching the page behind a pasted link, guarded against SSRF
 * (docs/magic-import.md).
 *
 * - Only http(s) on the standard ports, no credentials, no internal host names
 *   (`normalizeImportUrl`), checked again on every redirect (at most MAX_REDIRECTS).
 * - The address is checked where the connection is made: our own `lookup` resolves the
 *   name and refuses it when ANY address is private / loopback / link-local, and the
 *   socket connects to exactly that checked address (no second DNS answer, no rebinding).
 *   IP literals never go through `lookup`, so they are checked before the request.
 * - Pages: only text/html, at most MAX_HTML_BYTES (also after decompression). Photos
 *   (`fetchPublicImage`, "Als Titelbild verwenden"): only JPEG / PNG / WebP, checked by the
 *   header AND the first bytes, at most MAX_IMAGE_BYTES. FETCH_TIMEOUT_MS for the whole
 *   thing including redirects.
 *
 * Nothing about the page or the URL is logged here; callers log only the error reason.
 */
import * as http from 'node:http';
import * as https from 'node:https';
import { promises as dns } from 'node:dns';
import { isIP } from 'node:net';
import * as zlib from 'node:zlib';
import type { LookupFunction } from 'node:net';
import {
  FETCH_TIMEOUT_MS,
  MAX_HTML_BYTES,
  MAX_REDIRECTS,
  isLoginWallUrl,
  isPublicIp,
  normalizeImportUrl,
} from './magicImportSource';

export type LinkFailure =
  | 'invalid-url'
  | 'login-wall'
  | 'blocked-address'
  | 'dns'
  | 'too-many-redirects'
  | 'http-status'
  | 'not-html'
  | 'not-image'
  | 'too-large'
  | 'timeout'
  | 'network';

/** The page could not (or must not) be read; `reason` is safe to log. */
export class LinkUnreadableError extends Error {
  constructor(public readonly reason: LinkFailure) {
    super(`link unreadable: ${reason}`);
    this.name = 'LinkUnreadableError';
  }
}

export type Resolver = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

export interface FetchPageOptions {
  /** DNS resolution; default all A / AAAA records via the system resolver. */
  resolve?: Resolver;
  /** Which resolved addresses may be connected to; default `isPublicIp`. */
  isAllowedAddress?: (ip: string) => boolean;
  /** Which ports a URL may name ('' = standard port); default only ''. */
  allowPort?: (port: string) => boolean;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
}

export interface FetchedPage {
  url: string;
  html: string;
}

export interface FetchedImage {
  url: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  data: Buffer;
}

/** Largest photo we fetch for "Als Titelbild verwenden" (the wizard takes up to 15 MB). */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

type Kind = 'html' | 'image';

const ACCEPT: Record<Kind, string> = {
  html: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
  image: 'image/jpeg,image/png,image/webp;q=0.9',
};

function typeAllowed(kind: Kind, contentType: string): boolean {
  return kind === 'html'
    ? /^\s*text\/html\b/i.test(contentType)
    : /^\s*image\/(jpeg|png|webp)\b/i.test(contentType);
}

/** The real type of a photo by its first bytes (never by the header or the file name alone). */
export function sniffImageType(data: Buffer): FetchedImage['contentType'] | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    data.length >= 8 &&
    data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString('latin1') === 'RIFF' &&
    data.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

const defaultResolve: Resolver = (hostname) => dns.lookup(hostname, { all: true, verbatim: true });

/**
 * A `lookup` for http(s).request that only ever hands out addresses that passed the check.
 * Every address of the name must pass, so a name with one public and one private record is
 * refused as a whole.
 */
export function guardedLookup(
  resolve: Resolver,
  isAllowedAddress: (ip: string) => boolean
): LookupFunction {
  return ((
    hostname: string,
    options: { all?: boolean },
    callback: (...args: unknown[]) => void
  ) => {
    resolve(hostname).then(
      (addresses) => {
        if (!addresses.length) {
          callback(Object.assign(new Error('no address'), { code: 'ENOTFOUND' }));
          return;
        }
        if (addresses.some((a) => !isAllowedAddress(a.address))) {
          callback(Object.assign(new Error('blocked address'), { code: 'EBLOCKED' }));
          return;
        }
        if (options?.all) callback(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
      },
      (err: unknown) => callback(err)
    );
  }) as unknown as LookupFunction;
}

interface RawResponse {
  status: number;
  location: string | null;
  contentType: string;
  body: Buffer | null;
}

function charsetOf(contentType: string, head: Buffer): string {
  const fromHeader = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1];
  if (fromHeader) return fromHeader;
  const sniff = head.subarray(0, 4096).toString('latin1');
  return /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(sniff)?.[1] ?? 'utf-8';
}

export function decodeBody(body: Buffer, contentType: string): string {
  const charset = charsetOf(contentType, body);
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder('utf-8').decode(body);
  }
}

function decompressor(encoding: string): zlib.Gunzip | zlib.Inflate | zlib.BrotliDecompress | null {
  const e = encoding.trim().toLowerCase();
  if (e === 'gzip' || e === 'x-gzip') return zlib.createGunzip();
  if (e === 'deflate') return zlib.createInflate();
  if (e === 'br') return zlib.createBrotliDecompress();
  return null;
}

function requestOnce(
  url: string,
  lookup: LookupFunction,
  signal: AbortSignal,
  maxBytes: number,
  kind: Kind
): Promise<RawResponse> {
  return new Promise((resolvePromise, reject) => {
    const target = new URL(url);
    const lib = target.protocol === 'https:' ? https : http;
    const req = lib.request(
      target,
      {
        method: 'GET',
        lookup,
        signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; TribeMagicImport/1.0)',
          Accept: ACCEPT[kind],
          'Accept-Encoding': 'gzip, deflate, br',
          'Accept-Language': 'de,en;q=0.8',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === 'string' ? res.headers.location : null;
        const contentType = String(res.headers['content-type'] ?? '');
        if ((status >= 300 && status < 400) || status < 200 || status >= 300) {
          res.resume();
          resolvePromise({ status, location, contentType, body: null });
          return;
        }
        if (!typeAllowed(kind, contentType)) {
          res.resume();
          reject(new LinkUnreadableError(kind === 'html' ? 'not-html' : 'not-image'));
          return;
        }
        const declared = Number(res.headers['content-length']);
        if (Number.isFinite(declared) && declared > maxBytes) {
          res.destroy();
          reject(new LinkUnreadableError('too-large'));
          return;
        }
        const unzip = decompressor(String(res.headers['content-encoding'] ?? ''));
        const stream = unzip ? res.pipe(unzip) : res;
        const chunks: Buffer[] = [];
        let raw = 0;
        let size = 0;
        const tooLarge = () => {
          res.destroy();
          stream.destroy();
          reject(new LinkUnreadableError('too-large'));
        };
        res.on('data', (chunk: Buffer) => {
          raw += chunk.length;
          if (raw > maxBytes) tooLarge();
        });
        stream.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) tooLarge();
          else chunks.push(chunk);
        });
        stream.on('end', () =>
          resolvePromise({ status, location, contentType, body: Buffer.concat(chunks) })
        );
        const broken = () =>
          reject(new LinkUnreadableError(signal.aborted ? 'timeout' : 'network'));
        stream.on('error', broken);
        res.on('error', broken);
        res.on('close', () => {
          if (!res.complete) broken();
        });
      }
    );
    req.on('error', (err: NodeJS.ErrnoException) => {
      if (err instanceof LinkUnreadableError) return reject(err);
      if (signal.aborted || err.name === 'AbortError') {
        return reject(new LinkUnreadableError('timeout'));
      }
      if (err.code === 'EBLOCKED') return reject(new LinkUnreadableError('blocked-address'));
      if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') {
        return reject(new LinkUnreadableError('dns'));
      }
      reject(new LinkUnreadableError('network'));
    });
    req.end();
  });
}

interface Fetched {
  url: string;
  contentType: string;
  body: Buffer;
}

async function fetchGuarded(
  rawUrl: string,
  options: FetchPageOptions,
  kind: Kind,
  defaultMaxBytes: number
): Promise<Fetched> {
  const resolve = options.resolve ?? defaultResolve;
  const isAllowedAddress = options.isAllowedAddress ?? isPublicIp;
  const allowPort = options.allowPort;
  const maxBytes = options.maxBytes ?? defaultMaxBytes;
  const maxRedirects = options.maxRedirects ?? MAX_REDIRECTS;
  const lookup = guardedLookup(resolve, isAllowedAddress);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? FETCH_TIMEOUT_MS);

  try {
    let url = normalizeImportUrl(rawUrl, { allowPort });
    for (let hop = 0; ; hop += 1) {
      if (!url) throw new LinkUnreadableError('invalid-url');
      if (isLoginWallUrl(url)) throw new LinkUnreadableError('login-wall');
      const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
      if (isIP(host) && !isAllowedAddress(host)) {
        throw new LinkUnreadableError('blocked-address');
      }
      const res = await requestOnce(url, lookup, controller.signal, maxBytes, kind);
      if (res.status >= 300 && res.status < 400 && res.location) {
        if (hop >= maxRedirects) throw new LinkUnreadableError('too-many-redirects');
        let next: string | null = null;
        try {
          next = new URL(res.location, url).toString();
        } catch {
          next = null;
        }
        url = next ? normalizeImportUrl(next, { allowPort }) : null;
        continue;
      }
      if (!res.body) throw new LinkUnreadableError('http-status');
      return { url, contentType: res.contentType, body: res.body };
    }
  } catch (err) {
    if (err instanceof LinkUnreadableError) throw err;
    throw new LinkUnreadableError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * GET a public HTML page (see the file comment for the guards). Resolves with the final URL
 * and the decoded HTML; rejects with LinkUnreadableError.
 */
export async function fetchPublicPage(
  rawUrl: string,
  options: FetchPageOptions = {}
): Promise<FetchedPage> {
  const res = await fetchGuarded(rawUrl, options, 'html', MAX_HTML_BYTES);
  return { url: res.url, html: decodeBody(res.body, res.contentType) };
}

/**
 * GET a public photo (JPEG / PNG / WebP, same guards as a page). The type is taken from the
 * first bytes; a body that is not one of the three is refused ('not-image').
 */
export async function fetchPublicImage(
  rawUrl: string,
  options: FetchPageOptions = {}
): Promise<FetchedImage> {
  const res = await fetchGuarded(rawUrl, options, 'image', MAX_IMAGE_BYTES);
  const contentType = sniffImageType(res.body);
  if (!contentType) throw new LinkUnreadableError('not-image');
  return { url: res.url, contentType, data: res.body };
}
