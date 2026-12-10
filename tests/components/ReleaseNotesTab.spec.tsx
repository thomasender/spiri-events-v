import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import ReleaseNotesTab from '../../src/components/ReleaseNotesTab';
import { allowedAdminTabs } from '../../src/utils/staffRoles';
import { groupItems, reportPeriodLabel, sortReports } from '../../src/utils/releaseNotes';

const state = vi.hoisted(() => ({
  reports: [] as Record<string, unknown>[],
  loading: false,
  error: null as unknown,
  refresh: vi.fn(),
}));

vi.mock('../../src/hooks/useReleaseNotes', () => ({
  useReleaseNotes: () => state,
}));

const entry = (over: Record<string, unknown> = {}) => ({
  group: 'Neu',
  title: 'Du kannst jetzt deinen Ort auf einer Karte wählen.',
  details: { was: 'Eine Karte im Fenster.', wo: 'Startseite.', tun: 'Nein.' },
  ...over,
});

const report = (over: Record<string, unknown> = {}) => ({
  id: '2026-W50',
  weekEnding: '2026-12-11',
  summary: 'Die Karte ist da.',
  items: [entry()],
  empty: false,
  backfilled: false,
  mail: { sentTo: ['a@x.at'], failed: [] },
  ...over,
});

beforeEach(() => {
  state.reports = [];
  state.loading = false;
  state.error = null;
  state.refresh = vi.fn();
});

describe('ReleaseNotesTab', () => {
  it('shows a report with its period, groups and a "Mehr erfahren" per entry', () => {
    state.reports = [
      report({
        items: [
          entry(),
          entry({
            group: 'Aus Trello: erledigt',
            title: 'Neue Texte für die Startseite.',
            trelloUrl: 'https://trello.com/c/AbCd1234',
          }),
        ],
      }),
    ];
    render(<ReleaseNotesTab />);
    const card = screen.getByTestId('release-notes-report');
    expect(
      within(card).getByRole('heading', {
        name: 'Was ist neu? – Woche vom 4.12.2026 bis 11.12.2026',
      })
    ).toBeInTheDocument();
    expect(within(card).getByText('Die Karte ist da.')).toBeInTheDocument();
    expect(within(card).getByRole('heading', { name: 'Neu' })).toBeInTheDocument();
    expect(within(card).getByRole('heading', { name: 'Aus Trello: erledigt' })).toBeInTheDocument();
    const entries = within(card).getAllByTestId('release-notes-entry');
    expect(entries).toHaveLength(2);
    expect(entries[0].tagName).toBe('DETAILS');
    expect(entries[0]).not.toHaveAttribute('open');
    fireEvent.click(within(entries[0]).getByText(entry().title));
    expect(entries[0]).toHaveAttribute('open');
    expect(within(entries[0]).getByText('Was genau ist anders?')).toBeInTheDocument();
    expect(within(entries[0]).getByText('Eine Karte im Fenster.')).toBeInTheDocument();
    expect(within(entries[1]).getByTestId('release-notes-trello-link')).toHaveAttribute(
      'href',
      'https://trello.com/c/AbCd1234'
    );
    expect(screen.queryByTestId('release-notes-mail-failed')).not.toBeInTheDocument();
  });

  it('shows "keine Änderungen" for an empty week', () => {
    state.reports = [
      report({ items: [], empty: true, summary: 'Diese Woche gab es keine Änderungen.' }),
    ];
    render(<ReleaseNotesTab />);
    expect(screen.getByTestId('release-notes-empty-week')).toHaveTextContent(
      'Diese Woche gab es keine Änderungen.'
    );
    expect(screen.getAllByText('Diese Woche gab es keine Änderungen.')).toHaveLength(1);
    expect(screen.queryByTestId('release-notes-entry')).not.toBeInTheDocument();
  });

  it('shows the failed addresses of the newest mail on top', () => {
    state.reports = [
      report({ mail: { sentTo: ['a@x.at'], failed: [{ email: 'b@x.at', error: '400' }] } }),
      report({
        id: '2026-W49',
        weekEnding: '2026-12-04',
        mail: { sentTo: [], failed: [{ email: 'old@x.at', error: '400' }] },
      }),
    ];
    render(<ReleaseNotesTab />);
    const alert = screen.getByTestId('release-notes-mail-failed');
    expect(alert).toHaveTextContent('Woche vom 4.12.2026 bis 11.12.2026');
    expect(alert).toHaveTextContent('b@x.at');
    expect(alert).not.toHaveTextContent('old@x.at');
  });

  it('marks look-back reports as "Nachträglich erstellt"', () => {
    state.reports = [report({ backfilled: true }), report({ id: 'b', weekEnding: '2026-12-04' })];
    render(<ReleaseNotesTab />);
    expect(screen.getAllByTestId('release-notes-backfilled')).toHaveLength(1);
  });

  it('never renders HTML from the report', () => {
    state.reports = [report({ items: [entry({ title: '<img src=x onerror=alert(1)>Hallo' })] })];
    const { container } = render(<ReleaseNotesTab />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>Hallo')).toBeInTheDocument();
  });

  it('drops links that are not Trello cards', () => {
    state.reports = [report({ items: [entry({ trelloUrl: 'javascript:alert(1)' })] })];
    render(<ReleaseNotesTab />);
    expect(screen.queryByTestId('release-notes-trello-link')).not.toBeInTheDocument();
  });

  it('says when there is no report yet, and shows load errors', () => {
    const { unmount } = render(<ReleaseNotesTab />);
    expect(screen.getByTestId('release-notes-none')).toBeInTheDocument();
    unmount();
    state.error = new Error('permission-denied');
    render(<ReleaseNotesTab />);
    expect(screen.getByTestId('release-notes-error')).toBeInTheDocument();
    expect(screen.queryByTestId('release-notes-none')).not.toBeInTheDocument();
  });

  it('reloads on "Aktualisieren"', () => {
    render(<ReleaseNotesTab />);
    fireEvent.click(screen.getByTestId('release-notes-refresh'));
    expect(state.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('release notes helpers', () => {
  it('sorts the newest week first', () => {
    expect(
      sortReports([{ weekEnding: '2026-11-27' }, { weekEnding: '2026-12-11' }]).map(
        (r) => r.weekEnding
      )
    ).toEqual(['2026-12-11', '2026-11-27']);
  });

  it('groups in the fixed order and skips unknown groups', () => {
    expect(
      groupItems([entry({ group: 'Behoben' }), entry({ group: 'Quatsch' }), entry()]).map(
        (g) => g.group
      )
    ).toEqual(['Neu', 'Behoben']);
  });

  it('labels the period from Friday to Friday', () => {
    expect(reportPeriodLabel('2027-01-01')).toBe('Woche vom 25.12.2026 bis 1.1.2027');
  });

  it('is a Super-Admin tab, not one for region moderators', () => {
    expect(allowedAdminTabs({ isSuperAdmin: true }).has('releasenotes')).toBe(true);
    expect(allowedAdminTabs({ isRegionModerator: true }).has('releasenotes')).toBe(false);
    expect(allowedAdminTabs({}).has('releasenotes')).toBe(false);
  });
});
