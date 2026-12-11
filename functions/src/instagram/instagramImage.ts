/**
 * Renders Instagram images for an event. Feed (4:5): the event image itself
 * (without an image the category fallback photo of the website) with a small
 * text layer: only the event title and the organizer's name (everything else
 * is in the caption). Story 9:16 and carousel slides 4:5: image or
 * fallback photo as background with a category-coloured text overlay. If no
 * image can be loaded at all: plain category-coloured layout.
 *
 * Pipeline: satori (element tree -> SVG) -> resvg (SVG -> transparent PNG)
 * -> sharp (composite over the background, encode JPEG, which is the only
 * format the Instagram Graph API accepts for feed posts).
 *
 * Which text goes where is decided in ./instagramContent.ts (unit-tested);
 * this file is layout only, so it is checked by looking at the result.
 */

import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import {
  DEFAULT_SITE_DOMAIN,
  FORMAT_DIMENSIONS,
  buildEventImageModel,
  computeCropRect,
  getCategoryFallbackUrl,
  parseInstagramImageChoice,
  type InstagramImageChoice,
  type CoverModel,
  type EventImageModel,
  type InstagramEventInput,
  type InstagramFormat,
} from './instagramContent';
import type { StoryModel } from './instagramStory';

const JPEG_QUALITY = 90;
const STORAGE_PREFIX = 'instagram';

type FontWeight = 400 | 700;
interface LoadedFont {
  name: string;
  data: Buffer;
  weight: FontWeight;
  style: 'normal';
}

let fontCache: LoadedFont[] | null = null;

// Bundled via the @fontsource packages (same families as the website:
// Cormorant Garamond for headings, Inter for body). satori reads TTF/OTF/WOFF,
// not WOFF2.
export function loadFonts(): LoadedFont[] {
  if (fontCache) return fontCache;
  const read = (pkg: string, file: string) =>
    readFileSync(require.resolve(`@fontsource/${pkg}/files/${file}`));
  fontCache = [
    {
      name: 'Cormorant Garamond',
      data: read('cormorant-garamond', 'cormorant-garamond-latin-700-normal.woff'),
      weight: 700,
      style: 'normal',
    },
    {
      name: 'Inter',
      data: read('inter', 'inter-latin-400-normal.woff'),
      weight: 400,
      style: 'normal',
    },
    {
      name: 'Inter',
      data: read('inter', 'inter-latin-700-normal.woff'),
      weight: 700,
      style: 'normal',
    },
  ];
  return fontCache;
}

export type Node = {
  type: string;
  props: { style?: Record<string, unknown>; children?: unknown; [key: string]: unknown };
};

function el(
  type: string,
  style: Record<string, unknown>,
  children?: Node | string | Array<Node | string | null> | null
): Node {
  const kids = Array.isArray(children) ? children.filter(Boolean) : children;
  return { type, props: { style: { display: 'flex', ...style }, children: kids ?? undefined } };
}

export function buildLayout(
  model: EventImageModel,
  format: InstagramFormat,
  hasImage: boolean
): Node {
  const { width, height } = FORMAT_DIMENSIONS[format];
  const isStory = format === 'story';
  const pad = 80;
  // Stories keep the top/bottom ~250px clear: Instagram's UI covers them.
  const padTop = isStory ? 250 : pad;
  const padBottom = isStory ? 280 : pad;

  const titleSize = model.title.length > 45 ? 78 : model.title.length > 28 ? 92 : 108;

  const info = [model.dateLabel, model.timeLabel, model.location].filter(Boolean);

  return el(
    'div',
    {
      width,
      height,
      flexDirection: 'column',
      justifyContent: 'space-between',
      padding: `${padTop}px ${pad}px ${padBottom}px`,
      // With an image: only a dark gradient so the text stays readable and the
      // photo shines through. Without: solid category colour.
      background: hasImage
        ? 'linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.05) 35%, rgba(0,0,0,0.80) 100%)'
        : `linear-gradient(160deg, ${model.color} 0%, #1d1a1a 100%)`,
      color: '#ffffff',
      fontFamily: 'Inter',
    },
    [
      el('div', { flexDirection: 'column' }, [
        model.category
          ? el(
              'div',
              {
                alignSelf: 'flex-start',
                backgroundColor: model.color,
                border: '3px solid rgba(255,255,255,0.75)',
                borderRadius: 999,
                padding: '14px 36px',
                fontSize: 36,
                fontWeight: 700,
                letterSpacing: 2,
                textTransform: 'uppercase',
              },
              model.category
            )
          : null,
      ]),
      el('div', { flexDirection: 'column' }, [
        el(
          'div',
          {
            fontFamily: 'Cormorant Garamond',
            fontWeight: 700,
            fontSize: titleSize,
            lineHeight: 1.05,
            marginBottom: 48,
          },
          model.title
        ),
        ...info.map((line) =>
          el('div', { fontSize: 48, fontWeight: 400, marginBottom: 14, opacity: 0.95 }, line)
        ),
        format === 'carousel'
          ? el(
              'div',
              {
                marginTop: 40,
                justifyContent: 'space-between',
                alignItems: 'flex-end',
              },
              [
                el(
                  'div',
                  { fontSize: 34, fontWeight: 700, opacity: 0.9, maxWidth: 640 },
                  model.organizerName ?? ''
                ),
                el(
                  'div',
                  { fontSize: 26, fontWeight: 400, letterSpacing: 1, opacity: 0.6 },
                  model.siteDomain ?? DEFAULT_SITE_DOMAIN
                ),
              ]
            )
          : el(
              'div',
              {
                marginTop: 40,
                fontSize: 34,
                fontWeight: 700,
                letterSpacing: 3,
                textTransform: 'uppercase',
                opacity: 0.85,
              },
              model.siteDomain ?? DEFAULT_SITE_DOMAIN
            ),
      ]),
    ]
  );
}

/** Feed post: only title and organizer over a dark bottom gradient. */
export function buildFeedLayout(model: EventImageModel, hasImage: boolean): Node {
  const { width, height } = FORMAT_DIMENSIONS.feed;
  const pad = 80;
  const titleSize = model.title.length > 45 ? 72 : model.title.length > 28 ? 84 : 96;
  return el(
    'div',
    {
      width,
      height,
      flexDirection: 'column',
      justifyContent: 'flex-end',
      padding: `${pad}px`,
      // Top half stays untouched so the photo is fully visible.
      background: hasImage
        ? 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0) 50%, rgba(0,0,0,0.80) 100%)'
        : `linear-gradient(160deg, ${model.color} 0%, #1d1a1a 100%)`,
      color: '#ffffff',
      fontFamily: 'Inter',
    },
    [
      el(
        'div',
        {
          fontFamily: 'Cormorant Garamond',
          fontWeight: 700,
          fontSize: titleSize,
          lineHeight: 1.05,
        },
        model.title
      ),
      model.organizerName
        ? el(
            'div',
            { marginTop: 28, fontSize: 40, fontWeight: 700, opacity: 0.9 },
            model.organizerName
          )
        : null,
    ]
  );
}

export type ImageFetcher = (url: string) => Promise<Buffer>;

const defaultFetchImage: ImageFetcher = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Image download failed: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
};

/** Aspect ratios (w/h) treated as "already 4:5": cropped to fill, not letterboxed. */
const PORTRAIT_MIN_RATIO = 0.75;
const PORTRAIT_MAX_RATIO = 0.85;

/** Event photo/flyer fitted to the target size without cutting off content. */
async function fitEventImage(source: Buffer, width: number, height: number): Promise<Buffer> {
  // rotate(): honour EXIF orientation of phone photos
  const { data, info } = await sharp(source).rotate().toBuffer({ resolveWithObject: true });
  const ratio = info.width / info.height;
  if (ratio >= PORTRAIT_MIN_RATIO && ratio <= PORTRAIT_MAX_RATIO) {
    return sharp(data)
      .resize(width, height, { fit: 'cover', position: 'attention' })
      .jpeg({ quality: JPEG_QUALITY })
      .toBuffer();
  }
  // Flyers, landscape, square: show the whole image (no text cut off) centred
  // over a blurred, darkened copy of itself.
  const backdrop = await sharp(data)
    .resize(width, height, { fit: 'cover' })
    .blur(40)
    .modulate({ brightness: 0.55 })
    .toBuffer();
  const foreground = await sharp(data).resize(width, height, { fit: 'inside' }).png().toBuffer();
  return sharp(backdrop)
    .composite([{ input: foreground, gravity: 'centre' }])
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer();
}

/** Category fallback photo (landscape) cropped to fill the target size. */
async function coverImage(source: Buffer, width: number, height: number): Promise<Buffer> {
  return sharp(source)
    .rotate()
    .resize(width, height, { fit: 'cover', position: 'attention' })
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer();
}

/** The organizer's own crop (picked in the wizard), scaled to the target size. */
async function cropToChoice(
  source: Buffer,
  width: number,
  height: number,
  choice: InstagramImageChoice
): Promise<Buffer> {
  const { data, info } = await sharp(source).rotate().toBuffer({ resolveWithObject: true });
  const rect = computeCropRect(info.width, info.height, choice, width / height);
  return sharp(data)
    .extract(rect)
    .resize(width, height, { fit: 'fill' })
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer();
}

async function tryRender(
  url: string | null,
  fetchImage: ImageFetcher,
  render: (source: Buffer) => Promise<Buffer>
): Promise<Buffer | null> {
  if (!url) return null;
  try {
    return await render(await fetchImage(url));
  } catch {
    // A broken or unsupported image must not block the post.
    return null;
  }
}

export interface RenderOptions {
  fetchImage?: ImageFetcher;
  /** category name -> colour from the live `categories` registry */
  categoryColors?: Record<string, string> | null;
}

/**
 * Renders one event as a JPEG buffer in the requested Instagram format.
 *
 * feed: the event image itself (fitted), else the category fallback photo,
 * else a plain category-coloured background, with only title and organizer
 * on top. carousel/story: same background choice, with the full text overlay.
 */
export async function renderEventImage(
  event: InstagramEventInput,
  format: InstagramFormat,
  options: RenderOptions = {}
): Promise<Buffer> {
  const { width, height } = FORMAT_DIMENSIONS[format];
  const model = buildEventImageModel(event, options.categoryColors);
  const fetchImage = options.fetchImage ?? defaultFetchImage;
  const fallbackUrl = getCategoryFallbackUrl(event.category);
  const isFeed = format === 'feed';
  // The organizer's crop is 4:5, so it applies to feed and carousel, not story.
  const choice = format === 'story' ? null : parseInstagramImageChoice(event.instagramImage);

  const chosenImage = choice
    ? await tryRender(choice.url, fetchImage, (src) => cropToChoice(src, width, height, choice))
    : null;
  const ownImage =
    chosenImage ??
    (await tryRender(model.imageUrl, fetchImage, (src) =>
      isFeed ? fitEventImage(src, width, height) : coverImage(src, width, height)
    ));
  const background =
    ownImage ?? (await tryRender(fallbackUrl, fetchImage, (src) => coverImage(src, width, height)));

  const hasImage = background !== null;
  const layout = isFeed ? buildFeedLayout(model, hasImage) : buildLayout(model, format, hasImage);
  const svg = await satori(layout as never, {
    width,
    height,
    fonts: loadFonts(),
  });
  const overlay = new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();

  const base = background
    ? sharp(background)
    : sharp({ create: { width, height, channels: 3, background: '#1d1a1a' } });
  return base
    .composite([{ input: overlay }])
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
    .toBuffer();
}

interface BucketLike {
  name: string;
  file(path: string): {
    save(data: Buffer, options: { contentType: string; metadata: unknown }): Promise<unknown>;
  };
}

/**
 * Stores a rendered JPEG in Firebase Storage and returns a public,
 * unauthenticated URL (a download-token URL, so no storage.rules change is
 * needed; clients still cannot write under instagram/). Instagram fetches the
 * image from this URL when the media container is created.
 */
export async function uploadInstagramImage(
  bucket: BucketLike,
  name: string,
  jpeg: Buffer
): Promise<string> {
  const path = `${STORAGE_PREFIX}/${name}.jpg`;
  const token = randomUUID();
  await bucket.file(path).save(jpeg, {
    contentType: 'image/jpeg',
    metadata: { metadata: { firebaseStorageDownloadTokens: token } },
  });
  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(
    path
  )}?alt=media&token=${token}`;
}

const COVER_PAPER = '#f4f2f0';
const COVER_INK = '#161819';
const COVER_TERRACOTTA = '#c48e6a';

/** The website logo (terracotta circle over a thin arc) as the cover background. */
export function coverBackgroundSvg(width: number, height: number): Buffer {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
      `<rect width="${width}" height="${height}" fill="${COVER_PAPER}"/>` +
      `<circle cx="${width / 2}" cy="330" r="150" fill="${COVER_TERRACOTTA}"/>` +
      `<path d="M 70 360 A 470 300 0 0 0 ${width - 70} 360" fill="none" stroke="${COVER_INK}" stroke-width="5" stroke-linecap="round"/>` +
      `</svg>`
  );
}

export function buildCoverLayout(cover: CoverModel, format: InstagramFormat): Node {
  const { width, height } = FORMAT_DIMENSIONS[format];
  const pad = 90;
  return el(
    'div',
    {
      width,
      height,
      flexDirection: 'column',
      padding: `${pad}px`,
      color: COVER_INK,
      fontFamily: 'Inter',
    },
    [
      el(
        'div',
        {
          fontSize: 36,
          fontWeight: 700,
          letterSpacing: 3,
          textTransform: 'uppercase',
          opacity: 0.85,
        },
        cover.siteDomain ?? DEFAULT_SITE_DOMAIN
      ),
      // Keeps the text block below the logo drawn by coverBackgroundSvg().
      el('div', { height: 530 }),
      el('div', { flexDirection: 'column' }, [
        el(
          'div',
          { fontFamily: 'Cormorant Garamond', fontWeight: 700, fontSize: 112, lineHeight: 1.02 },
          cover.heading
        ),
        el('div', { fontSize: 64, fontWeight: 700, marginTop: 56 }, cover.bezirk),
        el('div', { fontSize: 52, fontWeight: 400, marginTop: 20, opacity: 0.95 }, cover.dateRange),
        cover.partLabel
          ? el(
              'div',
              { fontSize: 44, fontWeight: 400, marginTop: 14, opacity: 0.85 },
              cover.partLabel
            )
          : null,
      ]),
      el('div', { flexGrow: 1 }),
      el(
        'div',
        { fontSize: 40, fontWeight: 400, opacity: 0.9 },
        `${cover.eventCount} ${cover.eventCount === 1 ? 'Event' : 'Events'} - weiter wischen`
      ),
    ]
  );
}

/** Renders the cover slide of a weekly carousel as a JPEG buffer. */
export async function renderCoverImage(
  cover: CoverModel,
  format: InstagramFormat = 'carousel'
): Promise<Buffer> {
  const { width, height } = FORMAT_DIMENSIONS[format];
  const svg = await satori(buildCoverLayout(cover, format) as never, {
    width,
    height,
    fonts: loadFonts(),
  });
  const overlay = new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
  return sharp(coverBackgroundSvg(width, height))
    .composite([{ input: overlay }])
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
    .toBuffer();
}

/** Render + upload in one step; `name` should be deterministic, e.g. `feed_<eventId>`. */
export async function generateAndStoreEventImage(
  bucket: BucketLike,
  name: string,
  event: InstagramEventInput,
  format: InstagramFormat,
  options: RenderOptions = {}
): Promise<string> {
  const jpeg = await renderEventImage(event, format, options);
  return uploadInstagramImage(bucket, name, jpeg);
}

// Logo mark of the site (public/logo-mark.svg: sun above an arc), cropped to the
// mark itself so it can sit on any background. Same look as the carousel cover.
const LOGO_VIEWBOX = { x: 0, y: 30, width: 180, height: 120 };
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOGO_VIEWBOX.x} ${LOGO_VIEWBOX.y} ${LOGO_VIEWBOX.width} ${LOGO_VIEWBOX.height}"><circle cx="90" cy="70" r="36" fill="#c48e6a"/><path d="M 2 74 A 88 72 0 0 0 178 74" fill="none" stroke="#161819" stroke-width="1.5" stroke-linecap="round"/></svg>`;
const LOGO_DATA_URI = `data:image/svg+xml;base64,${Buffer.from(LOGO_SVG).toString('base64')}`;

function logoNode(width: number): Node {
  const height = Math.round((width * LOGO_VIEWBOX.height) / LOGO_VIEWBOX.width);
  return {
    type: 'img',
    props: { src: LOGO_DATA_URI, width, height, style: { display: 'flex' } },
  };
}

/** Story 9:16 with the day's events as a list; top/bottom stay clear of Instagram's UI. */
export function buildStoryListLayout(story: StoryModel, imageDataUri: string | null): Node {
  const { width, height } = FORMAT_DIMENSIONS.story;
  const pad = 90;
  const compact = story.items.length > 2 || imageDataUri !== null;
  // Up to 7 events: smaller logo, header and rows so everything fits above Instagram's footer area.
  const dense = story.items.length > 4;
  return el(
    'div',
    {
      width,
      height,
      flexDirection: 'column',
      justifyContent: 'space-between',
      padding: `250px ${pad}px 280px`,
      background: '#f4f2f0',
      color: '#1d1a1a',
      fontFamily: 'Inter',
    },
    [
      el('div', { flexDirection: 'column' }, [
        el('div', { alignSelf: 'center', marginBottom: dense ? 20 : compact ? 30 : 50 }, [
          logoNode(imageDataUri ? 300 : dense ? 220 : compact ? 420 : 600),
        ]),
        el(
          'div',
          {
            fontFamily: 'Cormorant Garamond',
            fontWeight: 700,
            fontSize: imageDataUri ? 120 : dense ? 110 : 150,
            lineHeight: 1,
          },
          story.heading
        ),
        el(
          'div',
          { fontSize: dense ? 56 : 64, fontWeight: 700, marginTop: dense ? 10 : 18 },
          story.bezirk
        ),
        el(
          'div',
          { fontSize: dense ? 46 : 56, fontWeight: 700, marginTop: dense ? 8 : 12 },
          [story.dateLabel, story.partLabel].filter(Boolean).join('  ·  ')
        ),
      ]),
      imageDataUri
        ? {
            type: 'img',
            props: {
              src: imageDataUri,
              width: STORY_IMAGE_SIZE.width,
              height: STORY_IMAGE_SIZE.height,
              style: { display: 'flex', borderRadius: 28 },
            },
          }
        : null,
      el(
        'div',
        { flexDirection: 'column' },
        story.items.map((item) =>
          el(
            'div',
            {
              alignItems: 'stretch',
              marginTop: dense ? 18 : compact ? 24 : 40,
              borderLeft: `10px solid ${item.color}`,
              paddingLeft: 28,
            },
            [
              el('div', { flexDirection: 'column' }, [
                el(
                  'div',
                  { fontSize: dense ? 30 : 34, fontWeight: 700, letterSpacing: 1, opacity: 0.7 },
                  [item.time && `${item.time} Uhr`, item.location].filter(Boolean).join('  ·  ')
                ),
                el(
                  'div',
                  {
                    fontFamily: 'Cormorant Garamond',
                    fontWeight: 700,
                    fontSize: dense ? 44 : compact ? 52 : 62,
                    lineHeight: 1.05,
                    marginTop: 4,
                  },
                  item.title
                ),
                item.organizer
                  ? el(
                      'div',
                      { fontSize: 34, fontWeight: 400, marginTop: 10, opacity: 0.7 },
                      `mit ${item.organizer}`
                    )
                  : null,
              ]),
            ]
          )
        )
      ),
      el(
        'div',
        {
          fontSize: 34,
          fontWeight: 700,
          letterSpacing: 3,
          textTransform: 'uppercase',
          opacity: 0.7,
        },
        `Mehr auf ${story.siteDomain ?? DEFAULT_SITE_DOMAIN}`
      ),
    ]
  );
}

/** Slot for the event picture in a single-event story (story width minus 2 x 90px padding). */
export const STORY_IMAGE_SIZE = { width: 900, height: 560 };

/** The event picture as a data URI for the story layout; null when missing or unreadable. */
async function storyPicture(
  choice: InstagramImageChoice,
  fetchImage: ImageFetcher
): Promise<string | null> {
  const jpeg = await tryRender(choice.url, fetchImage, (src) =>
    cropToChoice(src, STORY_IMAGE_SIZE.width, STORY_IMAGE_SIZE.height, choice)
  );
  return jpeg ? `data:image/jpeg;base64,${jpeg.toString('base64')}` : null;
}

/** Renders one story (overview list or single event) as a JPEG buffer. */
export async function renderStoryImage(
  story: StoryModel,
  options: Pick<RenderOptions, 'fetchImage'> = {}
): Promise<Buffer> {
  const { width, height } = FORMAT_DIMENSIONS.story;
  const picture = story.image
    ? await storyPicture(story.image, options.fetchImage ?? defaultFetchImage)
    : null;
  const svg = await satori(buildStoryListLayout(story, picture) as never, {
    width,
    height,
    fonts: loadFonts(),
  });
  const overlay = new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
  return sharp({ create: { width, height, channels: 3, background: '#f4f2f0' } })
    .composite([{ input: overlay }])
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
    .toBuffer();
}

// ── "Tribe verbindet." sharing card (Trello 6b1933de) ─────────────────────────
// 4:5 like a feed post, so it can later go to Instagram unchanged. What goes on it is
// decided in ../communityStoryLogic.ts (buildTribeCardModel); this is layout only.

export const TRIBE_CARD_SIZE = FORMAT_DIMENSIONS.feed;
/** Smallest and largest diameter of the round profile photo (or logo for "anonym"). */
export const TRIBE_CARD_AVATAR = 220;
export const TRIBE_CARD_AVATAR_MAX = 340;

/** The less text on the card, the larger the photo. */
export function tribeCardAvatarSize(model: {
  quote: string | null;
  answers: string[];
  summary?: string | null;
}): number {
  const length =
    (model.quote?.length ?? 0) +
    (model.summary?.length ?? 0) +
    model.answers.reduce((sum, a) => sum + a.length, 0);
  if (length <= 100) return TRIBE_CARD_AVATAR_MAX;
  if (length <= 200) return 260;
  return TRIBE_CARD_AVATAR;
}

const CARD_PAPER = '#f4f2f0';
const CARD_INK = '#161819';
const CARD_TERRACOTTA = '#c48e6a';

/** Model of the card; mirrors TribeCardModel in ../communityStoryLogic.ts (no import cycle). */
export interface TribeCardLayoutModel {
  title: string;
  name: string | null;
  roleLabel: string;
  quote: string | null;
  answers: string[];
  summary?: string | null;
  brand: string;
  siteDomain: string;
}

function quoteSize(length: number): number {
  if (length <= 90) return 66;
  if (length <= 160) return 56;
  if (length <= 220) return 48;
  return 42;
}

export function buildTribeCardLayout(
  model: TribeCardLayoutModel,
  photoDataUri: string | null
): Node {
  const { width, height } = TRIBE_CARD_SIZE;
  const pad = 90;
  const size = tribeCardAvatarSize(model);
  const avatar: Node = photoDataUri
    ? {
        type: 'img',
        props: {
          src: photoDataUri,
          width: size,
          height: size,
          style: {
            display: 'flex',
            borderRadius: size / 2,
            border: `6px solid ${CARD_TERRACOTTA}`,
          },
        },
      }
    : el(
        'div',
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: '#ffffff',
          border: `6px solid ${CARD_TERRACOTTA}`,
          alignItems: 'center',
          justifyContent: 'center',
        },
        [logoNode(Math.round(size * 0.68))]
      );

  const body: Node = model.quote
    ? el('div', { flexDirection: 'column' }, [
        el(
          'div',
          {
            fontFamily: 'Cormorant Garamond',
            fontWeight: 700,
            fontSize: 150,
            lineHeight: 0.8,
            color: CARD_TERRACOTTA,
            height: 80,
          },
          '“'
        ),
        el(
          'div',
          {
            fontFamily: 'Cormorant Garamond',
            fontWeight: 700,
            fontSize: quoteSize(model.quote.length),
            lineHeight: 1.18,
          },
          model.quote
        ),
        model.summary
          ? el(
              'div',
              { fontSize: 40, fontWeight: 400, lineHeight: 1.3, marginTop: 36, opacity: 0.85 },
              model.summary
            )
          : null,
      ])
    : el(
        'div',
        { flexDirection: 'column' },
        model.answers.map((answer) =>
          el('div', { alignItems: 'flex-start', marginTop: 26 }, [
            el('div', {
              width: 22,
              height: 22,
              borderRadius: 11,
              backgroundColor: CARD_TERRACOTTA,
              marginTop: 14,
              marginRight: 28,
              flexShrink: 0,
            }),
            el('div', { fontSize: 46, fontWeight: 400, lineHeight: 1.25 }, answer),
          ])
        )
      );

  return el(
    'div',
    {
      width,
      height,
      flexDirection: 'column',
      justifyContent: 'space-between',
      padding: `${pad}px`,
      background: CARD_PAPER,
      color: CARD_INK,
      fontFamily: 'Inter',
    },
    [
      el('div', { flexDirection: 'column' }, [
        el(
          'div',
          {
            fontFamily: 'Cormorant Garamond',
            fontWeight: 700,
            fontSize: model.title.length > 16 ? 104 : 124,
            lineHeight: 1,
          },
          model.title
        ),
        el('div', {
          width: 140,
          height: 8,
          borderRadius: 4,
          backgroundColor: CARD_TERRACOTTA,
          marginTop: 34,
        }),
      ]),
      body,
      el('div', { flexDirection: 'column' }, [
        el('div', { alignItems: 'center', marginBottom: 56 }, [
          avatar,
          el(
            'div',
            { flexDirection: 'column', marginLeft: 40, maxWidth: width - 2 * pad - size - 40 },
            [
              model.name
                ? el('div', { fontSize: 54, fontWeight: 700, lineHeight: 1.1 }, model.name)
                : null,
              el(
                'div',
                { fontSize: 38, fontWeight: 400, marginTop: model.name ? 10 : 0, opacity: 0.75 },
                model.name ? model.roleLabel : `${model.roleLabel} aus der Community`
              ),
            ]
          ),
        ]),
        el(
          'div',
          {
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: `2px solid rgba(22,24,25,0.15)`,
            paddingTop: 36,
          },
          [
            el('div', { alignItems: 'center' }, [
              logoNode(96),
              el(
                'div',
                {
                  fontFamily: 'Cormorant Garamond',
                  fontWeight: 700,
                  fontSize: 38,
                  marginLeft: 20,
                },
                model.brand
              ),
            ]),
            el(
              'div',
              {
                fontSize: 24,
                fontWeight: 700,
                letterSpacing: 2,
                textTransform: 'uppercase',
                marginLeft: 80,
                flexShrink: 0,
              },
              model.siteDomain
            ),
          ]
        ),
      ]),
    ]
  );
}

/** Square photo crop as a data URI for the avatar; null when the image cannot be read. */
export async function tribeCardPhotoDataUri(photo: Buffer | null): Promise<string | null> {
  if (!photo) return null;
  try {
    const jpeg = await sharp(photo)
      .rotate()
      .resize(TRIBE_CARD_AVATAR_MAX * 2, TRIBE_CARD_AVATAR_MAX * 2, {
        fit: 'cover',
        position: 'attention',
      })
      .jpeg({ quality: 88 })
      .toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
  } catch {
    return null;
  }
}

/** Renders the card as a JPEG. Without a readable photo the logo takes its place. */
export async function renderTribeCard(
  model: TribeCardLayoutModel,
  photo: Buffer | null = null
): Promise<Buffer> {
  const { width, height } = TRIBE_CARD_SIZE;
  const photoUri = await tribeCardPhotoDataUri(photo);
  const svg = await satori(buildTribeCardLayout(model, photoUri) as never, {
    width,
    height,
    fonts: loadFonts(),
  });
  const overlay = new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
  return sharp({ create: { width, height, channels: 3, background: CARD_PAPER } })
    .composite([{ input: overlay }])
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
    .toBuffer();
}
