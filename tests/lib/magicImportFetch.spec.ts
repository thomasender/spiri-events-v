import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import {
  LinkUnreadableError,
  fetchPublicImage,
  fetchPublicPage,
  guardedLookup,
  sniffImageType,
  type FetchPageOptions,
} from '../../functions/src/magicImportFetch';

// A local server stands in for the internet: "site.test" resolves to 127.0.0.1 and only in
// these tests is 127.0.0.1 an allowed address (and any port). Everything else uses the
// real guards.
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
let server: Server;
let port = 0;

beforeAll(async () => {
  server = createServer((req, res) => {
    const path = req.url ?? '/';
    if (path === '/page') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><title>Kakao</title><p>Grüß Gott</p></html>');
    } else if (path === '/latin1') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=iso-8859-1' });
      res.end(Buffer.from('<p>Grüß</p>', 'latin1'));
    } else if (path === '/gzip') {
      res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip' });
      res.end(gzipSync('<p>gzipped</p>'));
    } else if (path.startsWith('/hop/')) {
      const n = Number(path.slice(5));
      res.writeHead(302, { Location: n > 0 ? `/hop/${n - 1}` : '/page' });
      res.end();
    } else if (path === '/to-private') {
      res.writeHead(301, { Location: 'http://10.0.0.1/' });
      res.end();
    } else if (path === '/to-metadata') {
      res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data' });
      res.end();
    } else if (path === '/to-instagram') {
      res.writeHead(302, { Location: 'https://www.instagram.com/p/x/' });
      res.end();
    } else if (path === '/pdf') {
      res.writeHead(200, { 'Content-Type': 'application/pdf' });
      res.end('%PDF');
    } else if (path === '/big') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('x'.repeat(5000));
    } else if (path === '/slow') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.write('<p>');
      // never ends
    } else if (path === '/photo.png') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(PNG);
    } else if (path === '/fake.jpg') {
      // Says JPEG, is HTML.
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      res.end('<html>not a photo</html>');
    } else if (path === '/missing') {
      res.writeHead(404, { 'Content-Type': 'text/html' });
      res.end('nope');
    } else {
      res.writeHead(500);
      res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const local: FetchPageOptions = {
  resolve: async (host) => {
    if (host === 'site.test') return [{ address: '127.0.0.1', family: 4 }];
    if (host === 'evil.test') return [{ address: '10.0.0.7', family: 4 }];
    if (host === 'mixed.test') {
      return [
        { address: '127.0.0.1', family: 4 },
        { address: '192.168.0.1', family: 4 },
      ];
    }
    throw Object.assign(new Error('not found'), { code: 'ENOTFOUND' });
  },
  isAllowedAddress: (ip) => ip === '127.0.0.1',
  allowPort: () => true,
  timeoutMs: 2000,
  maxBytes: 1000,
};

const url = (path: string, host = 'site.test') => `http://${host}:${port}${path}`;

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(LinkUnreadableError);
    return (err as LinkUnreadableError).reason;
  }
  throw new Error('expected a failure');
}

describe('fetchPublicPage', () => {
  it('reads an HTML page (UTF-8, Latin-1, gzip)', async () => {
    const page = await fetchPublicPage(url('/page'), local);
    expect(page.url).toBe(url('/page'));
    expect(page.html).toContain('Grüß Gott');
    expect((await fetchPublicPage(url('/latin1'), local)).html).toContain('Grüß');
    expect((await fetchPublicPage(url('/gzip'), local)).html).toContain('gzipped');
  });

  it('follows at most 3 redirects', async () => {
    const page = await fetchPublicPage(url('/hop/2'), local);
    expect(page.url).toBe(url('/page'));
    expect(await failure(fetchPublicPage(url('/hop/3'), local))).toBe('too-many-redirects');
  });

  it('never connects to a private address: by DNS, by redirect, as literal', async () => {
    expect(await failure(fetchPublicPage(url('/page', 'evil.test'), local))).toBe(
      'blocked-address'
    );
    // One private record poisons the whole name.
    expect(await failure(fetchPublicPage(url('/page', 'mixed.test'), local))).toBe(
      'blocked-address'
    );
    expect(await failure(fetchPublicPage(url('/to-private'), local))).toBe('invalid-url');
    expect(await failure(fetchPublicPage(url('/to-metadata'), local))).toBe('invalid-url');
    // With the default guards even the loopback test server is refused.
    expect(await failure(fetchPublicPage(`http://127.0.0.1:${port}/page`))).toBe('invalid-url');
    expect(
      await failure(fetchPublicPage(`http://127.0.0.1:${port}/page`, { allowPort: () => true }))
    ).toBe('invalid-url');
  });

  it('refuses login walls (also behind a redirect), non-HTML, big, missing and slow pages', async () => {
    expect(await failure(fetchPublicPage('https://www.instagram.com/p/abc/', local))).toBe(
      'login-wall'
    );
    expect(await failure(fetchPublicPage(url('/to-instagram'), local))).toBe('login-wall');
    expect(await failure(fetchPublicPage(url('/pdf'), local))).toBe('not-html');
    expect(await failure(fetchPublicPage(url('/big'), local))).toBe('too-large');
    expect(await failure(fetchPublicPage(url('/missing'), local))).toBe('http-status');
    expect(await failure(fetchPublicPage(url('/slow'), { ...local, timeoutMs: 200 }))).toBe(
      'timeout'
    );
    expect(await failure(fetchPublicPage(url('/page', 'unknown.test'), local))).toBe('dns');
    expect(await failure(fetchPublicPage('ftp://site.test/', local))).toBe('invalid-url');
  });
});

describe('fetchPublicImage', () => {
  it('reads a photo with the same guards and checks its type by its first bytes', async () => {
    const image = await fetchPublicImage(url('/photo.png'), local);
    expect(image.contentType).toBe('image/png');
    expect(image.data.equals(PNG)).toBe(true);
    expect(await failure(fetchPublicImage(url('/fake.jpg'), local))).toBe('not-image');
    expect(await failure(fetchPublicImage(url('/page'), local))).toBe('not-image');
    expect(await failure(fetchPublicImage(url('/photo.png', 'evil.test'), local))).toBe(
      'blocked-address'
    );
    expect(await failure(fetchPublicImage(url('/to-metadata'), local))).toBe('invalid-url');
  });

  it('sniffImageType knows JPEG, PNG and WebP only', () => {
    expect(sniffImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImageType(PNG)).toBe('image/png');
    expect(sniffImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'))).toBe('image/webp');
    expect(sniffImageType(Buffer.from('GIF89a'))).toBeNull();
  });
});

describe('guardedLookup', () => {
  const lookup = (resolve: FetchPageOptions['resolve'], all: boolean) =>
    new Promise<{ err: unknown; args: unknown[] }>((done) => {
      const fn = guardedLookup(resolve!, (ip) => ip.startsWith('93.'));
      (fn as unknown as (h: string, o: object, cb: (...a: unknown[]) => void) => void)(
        'example.at',
        { all },
        (err, ...args) => done({ err, args })
      );
    });

  it('hands out only checked addresses, all of them must pass', async () => {
    const ok = await lookup(async () => [{ address: '93.184.216.34', family: 4 }], false);
    expect(ok.err).toBeNull();
    expect(ok.args).toEqual(['93.184.216.34', 4]);
    const all = await lookup(async () => [{ address: '93.184.216.34', family: 4 }], true);
    expect(all.args).toEqual([[{ address: '93.184.216.34', family: 4 }]]);
    const bad = await lookup(
      async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ],
      false
    );
    expect((bad.err as { code?: string }).code).toBe('EBLOCKED');
    const none = await lookup(async () => [], false);
    expect((none.err as { code?: string }).code).toBe('ENOTFOUND');
  });
});
