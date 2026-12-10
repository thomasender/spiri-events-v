import { describe, it, expect } from 'vitest';
import {
  BACKFILL_SUBJECT,
  EMPTY_WEEK_TEXT,
  LINK_REMOVED,
  REDACTED,
  buildBackfillMail,
  buildWeeklyMail,
  currentWeekEnding,
  isAuthorized,
  isoWeekId,
  redactSecrets,
  releaseNotesLink,
  reportPeriod,
  sendToEach,
  validateIngestRequest,
  weeklySubject,
} from '../../functions/src/releaseNotesLogic';

const NOW = new Date('2026-12-11T14:05:00Z'); // Friday 15:05 Vienna

const item = (over: Record<string, unknown> = {}) => ({
  group: 'Neu',
  title: 'Du kannst jetzt deinen Ort auf einer Karte wählen.',
  details: { was: 'Eine Karte im Fenster.', wo: 'Startseite.', tun: 'Nein.' },
  ...over,
});

const weekly = (report: Record<string, unknown>) => ({
  mode: 'weekly',
  report: { weekEnding: '2026-12-11', summary: 'Kurz.', items: [item()], ...report },
});

describe('week id and period (Friday 15:00 Europe/Vienna)', () => {
  it('names the week after the ISO week of its Friday', () => {
    expect(isoWeekId('2026-12-11')).toBe('2026-W50');
    expect(isoWeekId('2027-01-01')).toBe('2026-W53');
    expect(isoWeekId('2027-01-08')).toBe('2027-W01');
  });

  it('runs from Friday 15:00 to Friday 15:00 in winter (UTC+1)', () => {
    const p = reportPeriod('2026-12-11');
    expect(p.weekId).toBe('2026-W50');
    expect(p.periodStart.toISOString()).toBe('2026-12-04T14:00:00.000Z');
    expect(p.periodEnd.toISOString()).toBe('2026-12-11T14:00:00.000Z');
  });

  it('uses 13:00 UTC in summer', () => {
    const p = reportPeriod('2026-07-03');
    expect(p.periodStart.toISOString()).toBe('2026-06-26T13:00:00.000Z');
    expect(p.periodEnd.toISOString()).toBe('2026-07-03T13:00:00.000Z');
  });

  it('is 167 hours long across the start of summer time and 169 across its end', () => {
    const hours = (w: string) => {
      const p = reportPeriod(w);
      return (p.periodEnd.getTime() - p.periodStart.getTime()) / 3_600_000;
    };
    expect(hours('2026-04-03')).toBe(167);
    expect(hours('2026-10-30')).toBe(169);
  });

  it('refuses a day that is not a Friday', () => {
    expect(() => reportPeriod('2026-12-10')).toThrow();
  });

  it.each([
    ['2026-12-11T14:00:30Z', '2026-12-11'], // Friday 15:00:30 Vienna
    ['2026-12-11T13:30:00Z', '2026-12-11'], // 14:30, up to an hour early still counts
    ['2026-12-11T12:00:00Z', '2026-12-04'], // 13:00, too early: last week
    ['2026-12-10T09:00:00Z', '2026-12-04'], // Thursday
    ['2026-12-13T09:00:00Z', '2026-12-11'], // Sunday after
    ['2026-07-03T13:05:00Z', '2026-07-03'], // summer: 15:05 Vienna
  ])('the report due at %s ends on %s', (now, expected) => {
    expect(currentWeekEnding(new Date(now))).toBe(expected);
  });
});

describe('redactSecrets', () => {
  it('keeps plain German text untouched', () => {
    const text = 'Im Formular „Neues Event“ siehst du jetzt sofort, wenn ein Feld fehlt.';
    expect(redactSecrets(text)).toEqual({ text, count: 0 });
  });

  it('removes e-mail addresses', () => {
    const r = redactSecrets('Gemeldet von anna.muster@example.com heute.');
    expect(r.text).toBe(`Gemeldet von ${REDACTED} heute.`);
    expect(r.count).toBe(1);
  });

  it('removes tokens, keys and passwords', () => {
    const r = redactSecrets(
      'Key ghp_abcdefghijklmnop1234 und Bearer abc.def.ghi123456 und AIzaSyA1234567890abcdef und Passwort: geheim123 und 3f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a'
    );
    expect(r.text).not.toMatch(/ghp_|abc\.def|AIza|geheim123|3f9a8b7c/);
    expect(r.count).toBe(5);
  });

  it('removes links except trello.com and thetribe.at', () => {
    const r = redactSecrets(
      'Siehe https://trello.com/c/AbCd1234/12-x, https://www.thetribe.at/admin?tab=review und https://console.cloud.google.com/x sowie http://10.0.0.1:8080/'
    );
    expect(r.text).toContain('https://trello.com/c/AbCd1234/12-x,');
    expect(r.text).toContain('https://www.thetribe.at/admin?tab=review');
    expect(r.text).not.toContain('google.com');
    expect(r.text).not.toContain('10.0.0.1');
    expect(r.text.split(LINK_REMOVED)).toHaveLength(3);
  });

  it('does not trust look-alike hosts or credentials in an allowed link', () => {
    expect(redactSecrets('https://trello.com.evil.io/x').text).toBe(LINK_REMOVED);
    expect(redactSecrets('https://user:pw@thetribe.at/').text).toBe(LINK_REMOVED);
  });

  it('removes internal IP addresses', () => {
    expect(redactSecrets('Server 192.168.1.20 neu gestartet.').text).toBe(
      `Server ${REDACTED} neu gestartet.`
    );
  });
});

describe('validateIngestRequest', () => {
  it('accepts a weekly report and computes week and period', () => {
    const r = validateIngestRequest(weekly({}), NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.mode).toBe('weekly');
    const report = r.value.reports[0];
    expect(report.weekId).toBe('2026-W50');
    expect(report.empty).toBe(false);
    expect(report.items[0].group).toBe('Neu');
  });

  it('takes this week when weekEnding is missing', () => {
    const r = validateIngestRequest(weekly({ weekEnding: undefined }), NOW);
    expect(r.ok && r.value.reports[0].weekEnding).toBe('2026-12-11');
  });

  it('only accepts the whitelisted groups (a plain hyphen is read as the dash)', () => {
    expect(validateIngestRequest(weekly({ items: [item({ group: 'Sonstiges' })] }), NOW).ok).toBe(
      false
    );
    const r = validateIngestRequest(
      weekly({ items: [item({ group: 'Aus Trello: archiviert - nicht umgesetzt' })] }),
      NOW
    );
    expect(r.ok && r.value.reports[0].items[0].group).toBe(
      'Aus Trello: archiviert – nicht umgesetzt'
    );
  });

  it('sorts items into the fixed group order', () => {
    const r = validateIngestRequest(
      weekly({
        items: [item({ group: 'Wichtig für dich' }), item({ group: 'Behoben' }), item()],
      }),
      NOW
    );
    expect(r.ok && r.value.reports[0].items.map((i) => i.group)).toEqual([
      'Neu',
      'Behoben',
      'Wichtig für dich',
    ]);
  });

  it.each([
    ['missing title', { items: [item({ title: '' })] }],
    ['missing details', { items: [item({ details: undefined })] }],
    ['title too long', { items: [item({ title: 'x'.repeat(201) })] }],
    ['summary too long', { summary: 'x'.repeat(601) }],
    ['no summary with items', { summary: '' }],
    ['not a Friday', { weekEnding: '2026-12-10' }],
    ['in the future', { weekEnding: '2027-01-08' }],
    ['foreign card link', { items: [item({ trelloUrl: 'https://evil.io/c/abc123' })] }],
    ['too many items', { items: Array.from({ length: 41 }, () => item()) }],
  ])('rejects %s', (_name, patch) => {
    expect(validateIngestRequest(weekly(patch), NOW).ok).toBe(false);
  });

  it('rejects an unknown mode', () => {
    expect(validateIngestRequest({ mode: 'daily' }, NOW).ok).toBe(false);
    expect(validateIngestRequest(null, NOW).ok).toBe(false);
  });

  it('marks a week without items as empty with the fixed sentence', () => {
    const r = validateIngestRequest(weekly({ items: [], summary: '' }), NOW);
    expect(r.ok && r.value.reports[0]).toMatchObject({ empty: true, summary: EMPTY_WEEK_TEXT });
  });

  it('filters secrets and counts them', () => {
    const r = validateIngestRequest(
      weekly({ items: [item({ details: { was: 'Mail an a@b.at', wo: 'x', tun: 'Nein.' } })] }),
      NOW
    );
    expect(r.ok && r.value.reports[0].items[0].details.was).toBe(`Mail an ${REDACTED}`);
    expect(r.ok && r.redactions).toBe(1);
  });

  it('accepts a backfill, newest week first, and refuses a week twice', () => {
    const body = {
      mode: 'backfill',
      overview: 'Viel passiert.',
      reports: [
        { weekEnding: '2026-11-27', summary: 'a', items: [item()] },
        { weekEnding: '2026-12-11', summary: '', items: [] },
      ],
    };
    const r = validateIngestRequest(body, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok || r.value.mode !== 'backfill') return;
    expect(r.value.reports.map((x) => x.weekId)).toEqual(['2026-W50', '2026-W48']);
    expect(r.value.overview).toBe('Viel passiert.');
    const twice = { ...body, reports: [body.reports[0], body.reports[0]] };
    expect(validateIngestRequest(twice, NOW).ok).toBe(false);
    expect(validateIngestRequest({ ...body, overview: '' }, NOW).ok).toBe(false);
  });
});

describe('mails', () => {
  const link = releaseNotesLink('https://www.thetribe.at/');

  it('links to the admin tab', () => {
    expect(link).toBe('https://www.thetribe.at/admin?tab=releasenotes');
  });

  it('weekly: subject, summary, one line per change, no details, link', () => {
    const r = validateIngestRequest(
      weekly({
        summary: 'Die Karte ist da.',
        items: [item(), item({ group: 'Behoben', title: 'Der <Knopf> geht wieder.' })],
      }),
      NOW
    );
    if (!r.ok) throw new Error(r.error);
    const mail = buildWeeklyMail(r.value.reports[0], link);
    expect(mail.subject).toBe('Was ist neu? – Woche vom 4.12.2026 bis 11.12.2026');
    expect(mail.subject).toBe(weeklySubject('2026-12-11'));
    expect(mail.text).toContain('Die Karte ist da.');
    expect(mail.text).toContain('Neu\n- Du kannst jetzt deinen Ort auf einer Karte wählen.');
    expect(mail.text).toContain('Behoben\n- Der <Knopf> geht wieder.');
    expect(mail.text).not.toContain('Eine Karte im Fenster.');
    expect(mail.text).toContain(`Alle Details findest du hier: ${link}`);
    expect(mail.html).toContain('Der &lt;Knopf&gt; geht wieder.');
    expect(mail.html).not.toContain('<Knopf>');
  });

  it('weekly: goes out for a week without changes too', () => {
    const r = validateIngestRequest(weekly({ items: [], summary: '' }), NOW);
    if (!r.ok) throw new Error(r.error);
    const mail = buildWeeklyMail(r.value.reports[0], link);
    expect(mail.text.match(new RegExp(EMPTY_WEEK_TEXT, 'g'))).toHaveLength(1);
    expect(mail.text).toContain(link);
  });

  it('backfill: one mail with the overview and the link', () => {
    const mail = buildBackfillMail('Drei Sätze.', link);
    expect(mail.subject).toBe(BACKFILL_SUBJECT);
    expect(mail.text).toBe(`Drei Sätze.\n\nAlle Details findest du hier: ${link}`);
  });

  it('sends to each address on its own and collects the failures', async () => {
    const sent: string[] = [];
    const result = await sendToEach(['a@x.at', 'bad@x.at', 'A@x.at', 'c@x.at'], async (to) => {
      if (to === 'bad@x.at') throw new Error('Mailgun 400');
      sent.push(to);
    });
    expect(sent).toEqual(['a@x.at', 'c@x.at']);
    expect(result).toEqual({
      sentTo: ['a@x.at', 'c@x.at'],
      failed: [{ email: 'bad@x.at', error: 'Mailgun 400' }],
    });
  });
});

describe('isAuthorized', () => {
  it('needs the exact bearer token', () => {
    expect(isAuthorized('Bearer s3cret-token', 's3cret-token')).toBe(true);
    expect(isAuthorized('bearer  s3cret-token ', 's3cret-token')).toBe(true);
    expect(isAuthorized('Bearer wrong', 's3cret-token')).toBe(false);
    expect(isAuthorized('s3cret-token', 's3cret-token')).toBe(false);
    expect(isAuthorized(undefined, 's3cret-token')).toBe(false);
  });

  it('lets nobody in while no token is configured', () => {
    expect(isAuthorized('Bearer ', '')).toBe(false);
    expect(isAuthorized('Bearer x', undefined)).toBe(false);
  });
});
