// Mitbringliste der Tribe-Weihnachtsfeier (Popup für alle + Abschnitt auf /weihnachtsfeier).
// Reine Logik, keine Firebase-Imports.

export const CHECKLIST_ITEMS = [
  { text: 'Das Essen, das du eingetragen hast' },
  { text: 'Deine eigenen Getränke' },
  { text: 'Einen Teller oder eine Schüssel' },
  { text: 'Ein Glas oder eine Trinkflasche' },
  { text: 'Dein Besteck' },
  {
    text: 'Eine Matte oder eine Decke zum Draufsitzen',
    note: 'Zur Sicherheit, weil wir erfreulicherweise mehr Leute sind.',
  },
];

export const CHECKLIST_FACTS = {
  date: 'Sonntag, 13. Dezember 2026 · 14–18 Uhr',
  place: 'Gelbe Fabrik · Raum Sara',
  address: 'Widagasse 11, 6850 Dornbirn',
};

// Sonntag, 13.12.2026, 14:00 Uhr (MEZ = UTC+1): danach ist die Liste nicht mehr nötig.
export const CHECKLIST_END_MS = Date.UTC(2026, 11, 13, 13, 0, 0);
export const CHECKLIST_MAX_PER_DAY = 3;
// Mindestabstand, damit drei schnelle Seitenaufrufe nicht alle drei Einblendungen verbrauchen.
export const CHECKLIST_MIN_GAP_MS = 30 * 60 * 1000;
export const CHECKLIST_STORAGE_KEY = 'xmas-checklist-popup';
export const CHECKLIST_PREVIEW_PARAM = 'mitbringliste';

export function isChecklistActive(nowMs = Date.now()) {
  return nowMs < CHECKLIST_END_MS;
}

function dayKey(nowMs) {
  const d = new Date(nowMs);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** Gespeicherter Stand { day, count, lastAt } oder null bei Fehlern / fremden Werten. */
export function parseChecklistState(raw) {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (
      v &&
      typeof v.day === 'string' &&
      Number.isInteger(v.count) &&
      typeof v.lastAt === 'number'
    ) {
      return v;
    }
  } catch {
    /* kaputter Wert: wie nie gesehen */
  }
  return null;
}

/** Darf das Popup jetzt kommen: Zeitraum, höchstens 3 am Tag, Mindestabstand. */
export function shouldShowChecklist(state, nowMs = Date.now()) {
  if (!isChecklistActive(nowMs)) return false;
  if (!state || state.day !== dayKey(nowMs)) return true;
  if (state.count >= CHECKLIST_MAX_PER_DAY) return false;
  return nowMs - state.lastAt >= CHECKLIST_MIN_GAP_MS;
}

export function nextChecklistState(state, nowMs = Date.now()) {
  const sameDay = state && state.day === dayKey(nowMs);
  return { day: dayKey(nowMs), count: sameDay ? state.count + 1 : 1, lastAt: nowMs };
}
