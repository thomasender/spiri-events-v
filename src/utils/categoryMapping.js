// Free-text category guess -> an EXISTING category (CATEGORY_COLORS). Browser-safe (no
// node:crypto), so both the ingest script (eventImportIngest.js re-exports `mapCategory`) and
// the Magic Import in the event wizard (magicImportMap.js) use it.
import { CATEGORY_COLORS } from './categoryColors.js';

export const GENERIC_CATEGORY = 'Sonstiges';

const CATEGORY_NAMES = Object.keys(CATEGORY_COLORS);

// Same normalisation as normalizeTitle() in eventImportServer.js.
function normalize(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// Keyword -> existing category (never a new one). Checked in order.
const CATEGORY_KEYWORDS = [
  [
    /\b(yoga|yogi|yogini|asana|vinyasa|hatha|yin|ashtanga|astanga|kundalini|iyengar|jivamukti|sivananda|nidra|restorative|acro\s?yoga)\b/,
    'Yoga',
  ],
  [/\b(breath\w*|atem\w*|pranayama|holotrop\w*)\b/, 'Breathwork'],
  [/\b(meditat\w*|mindful\w*|achtsam\w*|zazen|zen|vipassana|stille)\b/, 'Meditation'],
  [/\b(sound\w*|klang\w*|gong\w*|handpan|schalen)\b/, 'Soundhealing'],
  [/\b(kirtan|mantra\w*|sing\w*|chant\w*|chor|choir|gesang)\b/, 'Singen'],
  [/\b(dance|tanz\w*|ecstatic|5\s?rhythms|movement|bewegung)\b/, 'Tanz'],
  [/\b(coach\w*)\b/, 'Coaching'],
  [
    /\b(body\s?work|k[oö]rper\w*|massage|somatic\w*|feldenkrais|tre|pilates|qi\s?gong|qigong|tai\s?chi)\b/,
    'Körperarbeit',
  ],
  [/\b(ern[aä]hr\w*|nutrition|fasten|kochen)\b/, 'Ernährung'],
  [/\b(therap\w*|heilung|healing)\b/, 'Therapie'],
];

function keywordCategory(value) {
  const t = normalize(value);
  for (const [pattern, name] of CATEGORY_KEYWORDS) if (pattern.test(t)) return name;
  return null;
}

/** How often each existing category is named in `text` (one hit per line / sentence). */
export function categoryVotes(text) {
  const votes = new Map();
  for (const line of String(text ?? '').split(/\n|[.!?]\s/)) {
    const hit = keywordCategory(line);
    if (hit) votes.set(hit, (votes.get(hit) ?? 0) + 1);
  }
  return votes;
}

/**
 * The existing category a guess clearly stands for (exact name, case-insensitive, then
 * keywords of the guess, then keywords of the title), or null when there is none. Unlike
 * `mapCategory` it never falls back to "Sonstiges".
 */
export function matchCategory(categoryGuess, title = '') {
  const guess = normalize(categoryGuess);
  const exact = CATEGORY_NAMES.find((name) => normalize(name) === guess);
  if (exact) return exact;
  return keywordCategory(categoryGuess) ?? keywordCategory(title);
}

/**
 * Nearest EXISTING category (CATEGORY_COLORS) for a free-text guess: exact
 * name (case-insensitive), then keywords of the guess, then keywords of the
 * title, else the most generic one ("Sonstiges"). Never creates a category.
 */
export function mapCategory(categoryGuess, title = '') {
  return matchCategory(categoryGuess, title) ?? GENERIC_CATEGORY;
}
