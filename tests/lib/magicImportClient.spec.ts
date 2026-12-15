import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/firebase', () => ({ callable: () => vi.fn() }));
vi.mock('tesseract.js', () => ({ createWorker: vi.fn() }));

import { runMagicImport, singleLink } from '../../src/lib/magicImport';
import {
  FLYER_MIN_WORDS,
  PhotoError,
  checkPhotoFile,
  classifyPhoto,
  countWords,
  fitSize,
} from '../../src/lib/magicImportPhotos';

const TODAY = '2026-12-15';
const file = (name: string, type: string, size = 100) => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

describe('input detection', () => {
  it('a lone link, also without https://; text with a link stays text', () => {
    expect(singleLink('le-studio.at/kakao')).toBe('https://le-studio.at/kakao');
    expect(singleLink(' https://x.at/a?b=1 ')).toBe('https://x.at/a?b=1');
    expect(singleLink('Kakao am 14.3. le-studio.at')).toBeNull();
    expect(singleLink('javascript:alert(1)')).toBeNull();
    expect(singleLink('Kakao')).toBeNull();
  });
});

describe('runMagicImport', () => {
  const deps = (over = {}) => ({
    today: TODAY,
    fetchLink: vi.fn(),
    preparePhoto: vi.fn(async (f: File) => f),
    readPhotoText: vi.fn(),
    ...over,
  });

  it('text goes through the parser, nothing leaves the browser', async () => {
    const d = deps();
    const res = await runMagicImport({ input: 'Yin Yoga\nJeden Montag 17:30–18:45 bis 20.12.' }, d);
    expect(d.fetchLink).not.toHaveBeenCalled();
    expect(res.status).toBe('ok');
    expect(res.fields.recurrence.value).toBe('weekly');
  });

  it('a link goes to the server; a login wall gives "link-unreadable"', async () => {
    const d = deps({
      fetchLink: vi.fn(async () => ({ status: 'link-unreadable', reason: 'login-wall' })),
    });
    expect(await runMagicImport({ input: 'instagram.com/p/abc' }, d)).toEqual({
      status: 'link-unreadable',
    });
    expect(d.fetchLink).toHaveBeenCalledWith('https://instagram.com/p/abc');
  });

  it('a page with JSON-LD fills the fields and hands on the page photos', async () => {
    const d = deps({
      fetchLink: vi.fn(async () => ({
        status: 'ok',
        page: {
          url: 'https://le-studio.at/kakao',
          jsonLd: [{ type: 'Event', name: 'Kakao', startDate: '2027-03-14T19:00' }],
          openGraph: {},
          pageText: '',
          images: ['https://le-studio.at/k.jpg'],
        },
      })),
    });
    const res = await runMagicImport({ input: 'https://le-studio.at/kakao' }, d);
    expect(res.status).toBe('ok');
    expect(res.fields.title.value).toBe('Kakao');
    expect(res.sourceUrl).toBe('https://le-studio.at/kakao');
    expect(res.pageImages).toEqual(['https://le-studio.at/k.jpg']);
  });

  it('photos: the OCR text goes through the same parser; flyer or mood photo by its text', async () => {
    const flyerText =
      'Ecstatic Dance Feldkirch\nFreitag 9. Jänner 2027 19:30 – 22:00 Uhr\nPförtnerhaus Feldkirch\nEnergieausgleich 20 €\nTanz dich frei mit Musik und Bewegung';
    const d = deps({
      readPhotoText: vi
        .fn()
        .mockResolvedValueOnce({ text: flyerText, words: countWords(flyerText) })
        .mockResolvedValueOnce({ text: 'ok', words: 0 }),
    });
    const flyer = file('flyer.jpg', 'image/jpeg');
    const mood = file('mood.jpg', 'image/jpeg');
    const res = await runMagicImport({ photos: [flyer, mood] }, d);
    expect(res.status).toBe('ok');
    expect(res.fields.date.value).toBe('2027-01-09');
    expect(res.photos.map((p: { kind: string }) => p.kind)).toEqual(['flyer', 'photo']);
  });

  it('a photo without readable text: "photo-unreadable"; plain chat: "nothing-found"', async () => {
    const d = deps({ readPhotoText: vi.fn(async () => ({ text: '', words: 0 })) });
    expect((await runMagicImport({ photos: [file('a.jpg', 'image/jpeg')] }, d)).status).toBe(
      'photo-unreadable'
    );
    expect((await runMagicImport({ input: 'Hallo, wie geht es dir?' }, deps())).status).toBe(
      'nothing-found'
    );
  });
});

describe('photo rules', () => {
  it('JPG, PNG, WebP and HEIC up to 10 MB', () => {
    expect(() => checkPhotoFile(file('a.jpg', 'image/jpeg'))).not.toThrow();
    expect(() => checkPhotoFile(file('IMG.HEIC', ''))).not.toThrow();
    expect(() => checkPhotoFile(file('a.gif', 'image/gif'))).toThrow(PhotoError);
    expect(() => checkPhotoFile(file('a.jpg', 'image/jpeg', 10 * 1024 * 1024 + 1))).toThrow(
      PhotoError
    );
  });

  it('shrinks to at most 2000 px on the long side', () => {
    expect(fitSize(4032, 3024)).toEqual({ width: 2000, height: 1500 });
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('lots of text = flyer, little text = mood photo', () => {
    expect(classifyPhoto(FLYER_MIN_WORDS)).toBe('flyer');
    expect(classifyPhoto(FLYER_MIN_WORDS - 1)).toBe('photo');
    expect(countWords('Yoga am 14.3. um 19 Uhr – €')).toBe(2);
  });
});
