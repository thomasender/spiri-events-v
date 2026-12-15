import { beforeEach, describe, expect, it, vi } from 'vitest';

const logger = vi.hoisted(() => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() }));
// functions/ has its own node_modules; mock the copy that functions/src resolves.
vi.mock('../../functions/node_modules/firebase-functions', () => ({ logger }));

import {
  MAGIC_IMPORT_IMAGE_RATE_LIMIT,
  MAGIC_IMPORT_RATE_LIMIT,
  magicImportHandler,
} from '../../functions/src/magicImport';
import { LinkUnreadableError } from '../../functions/src/magicImportFetch';

const JSON_LD_PAGE = `<html><head>
<meta property="og:title" content="OG-Titel">
<meta property="og:image" content="/kakao.jpg">
<script type="application/ld+json">{"@graph":[{"@type":"Event","name":"Kakao-Zeremonie",
"startDate":"2027-03-14T19:00","location":{"name":"Le Studio","address":{"addressLocality":"Dornbirn"}}}]}</script>
</head><body><p>Seitentext mit genug Inhalt für die Auswertung, mindestens vierzig Zeichen.</p></body></html>`;

const signedIn = (data: unknown) => ({
  auth: { uid: 'user-1' },
  data,
  rawRequest: { headers: {}, ip: '1.2.3.4' },
});

beforeEach(() => {
  logger.warn.mockClear();
  logger.error.mockClear();
});

describe('magicImportHandler', () => {
  it('needs a login', async () => {
    const fetchPage = vi.fn();
    await expect(
      magicImportHandler(
        { auth: null, data: { url: 'https://example.at' } },
        { fetchPage, enforceRateLimit: vi.fn() }
      )
    ).rejects.toMatchObject({ code: 'unauthenticated' });
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it('refuses anything but a link before counting it', async () => {
    const limit = vi.fn();
    for (const url of ['  ', 'Sa, 14.3., 19 Uhr Kakao', 42]) {
      await expect(
        magicImportHandler(signedIn({ url }), { enforceRateLimit: limit })
      ).rejects.toMatchObject({ code: 'invalid-argument' });
    }
    expect(limit).not.toHaveBeenCalled();
  });

  it('counts the imports per account (rateLimit.ts)', async () => {
    const limit = vi.fn();
    const fetchPage = vi.fn(async () => ({ url: 'https://example.at/', html: JSON_LD_PAGE }));
    await magicImportHandler(signedIn({ url: 'example.at' }), {
      fetchPage,
      enforceRateLimit: limit,
    });
    expect(limit).toHaveBeenCalledWith(expect.anything(), 'magicImport', MAGIC_IMPORT_RATE_LIMIT);
  });

  it('link: fetches the page and returns JSON-LD (incl. @graph), Open Graph, text and photos', async () => {
    const fetchPage = vi.fn(async () => ({
      url: 'https://le-studio.at/kakao',
      html: JSON_LD_PAGE,
    }));
    const result = await magicImportHandler(signedIn({ url: 'le-studio.at/kakao' }), {
      fetchPage,
      enforceRateLimit: vi.fn(),
    });
    expect(fetchPage).toHaveBeenCalledWith('https://le-studio.at/kakao');
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.page.url).toBe('https://le-studio.at/kakao');
    expect(result.page.jsonLd[0]).toMatchObject({
      name: 'Kakao-Zeremonie',
      startDate: '2027-03-14T19:00',
      location: { name: 'Le Studio', addressLocality: 'Dornbirn' },
    });
    expect(result.page.openGraph.title).toBe('OG-Titel');
    expect(result.page.pageText).toContain('Seitentext');
    expect(result.page.images).toEqual(['https://le-studio.at/kakao.jpg']);
  });

  it('Instagram / Facebook link: login wall, no fetch (no guessing)', async () => {
    const fetchPage = vi.fn();
    for (const url of [
      'https://www.instagram.com/p/abc123/',
      'instagram.com/p/abc',
      'https://m.facebook.com/events/1/',
    ]) {
      expect(
        await magicImportHandler(signedIn({ url }), { fetchPage, enforceRateLimit: vi.fn() })
      ).toEqual({ status: 'link-unreadable', reason: 'login-wall' });
    }
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it('internal address, redirect to a login wall or empty page: unreadable, only the reason is logged', async () => {
    const internal = await magicImportHandler(signedIn({ url: 'http://169.254.169.254/' }), {
      fetchPage: vi.fn(),
      enforceRateLimit: vi.fn(),
    });
    expect(internal).toEqual({ status: 'link-unreadable', reason: 'unreadable' });

    const behindRedirect = await magicImportHandler(signedIn({ url: 'https://short.link/x' }), {
      fetchPage: vi.fn(async () => {
        throw new LinkUnreadableError('login-wall');
      }),
      enforceRateLimit: vi.fn(),
    });
    expect(behindRedirect).toEqual({ status: 'link-unreadable', reason: 'login-wall' });

    const timeout = await magicImportHandler(signedIn({ url: 'https://secret-page.at/abc' }), {
      fetchPage: vi.fn(async () => {
        throw new LinkUnreadableError('timeout');
      }),
      enforceRateLimit: vi.fn(),
    });
    expect(timeout).toEqual({ status: 'link-unreadable', reason: 'unreadable' });
    expect(logger.warn).toHaveBeenCalledWith('magicImport: link not readable', {
      reason: 'timeout',
    });
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('secret-page');

    const empty = await magicImportHandler(signedIn({ url: 'https://app.example.at/' }), {
      fetchPage: vi.fn(async () => ({ url: 'https://app.example.at/', html: '<div id=root>' })),
      enforceRateLimit: vi.fn(),
    });
    expect(empty).toEqual({ status: 'link-unreadable', reason: 'unreadable' });
  });

  it('photo of a page: fetched with the same guards, returned as base64', async () => {
    const limit = vi.fn();
    const fetchImage = vi.fn(async () => ({
      url: 'https://le-studio.at/kakao.jpg',
      contentType: 'image/jpeg' as const,
      data: Buffer.from([0xff, 0xd8, 0xff]),
    }));
    const result = await magicImportHandler(
      signedIn({ imageUrl: 'https://le-studio.at/kakao.jpg' }),
      { fetchImage, enforceRateLimit: limit }
    );
    expect(result).toEqual({ status: 'image', contentType: 'image/jpeg', data: '/9j/' });
    expect(limit).toHaveBeenCalledWith(
      expect.anything(),
      'magicImportImage',
      MAGIC_IMPORT_IMAGE_RATE_LIMIT
    );
    const blocked = await magicImportHandler(signedIn({ imageUrl: 'http://10.0.0.1/x.jpg' }), {
      fetchImage,
      enforceRateLimit: vi.fn(),
    });
    expect(blocked).toEqual({ status: 'link-unreadable', reason: 'unreadable' });
    expect(fetchImage).toHaveBeenCalledTimes(1);
  });
});
