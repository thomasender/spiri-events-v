import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import InstagramTab from '../../src/components/InstagramTab';

const DAY = 86400000;

const state = vi.hoisted(() => ({
  role: 'Admin',
  settings: null as Record<string, unknown> | null,
  posts: [] as Record<string, unknown>[],
  titles: {} as Record<string, string | null>,
  unposted: [] as Record<string, unknown>[],
  setDoc: vi.fn(),
  callable: vi.fn(),
  httpsCallable: vi.fn(),
}));

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => ({ role: state.role, user: { uid: 'admin-1' } }),
}));
vi.mock('../../src/hooks/useInstagramAdmin', () => ({
  useInstagramSettings: () => ({ settings: state.settings, loading: false, error: null }),
  useInstagramPosts: () => ({
    posts: state.posts,
    titles: state.titles,
    loading: false,
    error: null,
  }),
  useUnpostedConsentEvents: () => ({ events: state.unposted, loading: false, error: null }),
}));
vi.mock('../../src/lib/firebase', async () => {
  // lib/firebase loads the Functions SDK on first call; here it is the mock below.
  const { httpsCallable } = await import('firebase/functions');
  return {
    db: {},
    callable: (name: string, options?: unknown) => (data?: unknown) =>
      httpsCallable({} as never, name, options as never)(data as never),
  };
});
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  setDoc: (...args: unknown[]) => state.setDoc(...args),
  serverTimestamp: () => 'SERVER_TS',
}));
vi.mock('firebase/functions', () => ({
  httpsCallable: (_fn: unknown, name: string) => {
    state.httpsCallable(name);
    return state.callable;
  },
}));

const post = (id: string, status: string, over: Record<string, unknown> = {}) => ({
  id: `feed_${id}`,
  eventId: id,
  status,
  attempts: 1,
  permalink: null,
  error: null,
  createdAt: new Date('2026-10-01T10:00:00Z'),
  ...over,
});

beforeEach(() => {
  state.role = 'Admin';
  state.settings = {
    enabled: false,
    tokenExpiresAt: new Date(Date.now() + 40 * DAY),
    tokenRefreshedAt: new Date('2026-09-20T08:00:00Z'),
    tokenRefreshError: null,
  };
  state.posts = [];
  state.titles = {};
  state.unposted = [];
  state.setDoc.mockReset().mockResolvedValue(undefined);
  state.callable.mockReset().mockResolvedValue({ data: { outcome: 'published' } });
  state.httpsCallable.mockReset();
});

describe('InstagramTab', () => {
  it('renders nothing for non-admins', () => {
    state.role = 'User';
    const { container } = render(<InstagramTab />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the kill switch as off when the settings doc is missing', () => {
    state.settings = { enabled: false, tokenExpiresAt: null, tokenRefreshedAt: null };
    render(<InstagramTab />);
    expect(screen.getByTestId('instagram-state')).toHaveTextContent('Ausgeschaltet');
    expect(screen.getByTestId('instagram-toggle')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('instagram-token-expiry')).toHaveTextContent('–');
  });

  it('toggling writes enabled, updatedAt and updatedBy only', async () => {
    render(<InstagramTab />);
    fireEvent.click(screen.getByTestId('instagram-toggle'));
    await waitFor(() => expect(state.setDoc).toHaveBeenCalledTimes(1));
    const [ref, data, options] = state.setDoc.mock.calls[0];
    expect(ref).toBe('app_settings/instagram');
    expect(data).toEqual({ enabled: true, updatedAt: 'SERVER_TS', updatedBy: 'admin-1' });
    expect(options).toEqual({ merge: true });
  });

  it('switches off when currently enabled', async () => {
    state.settings = { ...state.settings, enabled: true };
    render(<InstagramTab />);
    expect(screen.getByTestId('instagram-state')).toHaveTextContent('Eingeschaltet');
    fireEvent.click(screen.getByTestId('instagram-toggle'));
    await waitFor(() => expect(state.setDoc).toHaveBeenCalled());
    expect(state.setDoc.mock.calls[0][1].enabled).toBe(false);
  });

  it('shows an error when saving the toggle fails', async () => {
    state.setDoc.mockRejectedValue(new Error('denied'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<InstagramTab />);
    fireEvent.click(screen.getByTestId('instagram-toggle'));
    expect(await screen.findByText(/Speichern fehlgeschlagen/)).toBeInTheDocument();
  });

  it('shows no warning when the token has plenty of time left', () => {
    render(<InstagramTab />);
    expect(screen.queryByTestId('instagram-token-warning')).not.toBeInTheDocument();
    expect(screen.getByTestId('instagram-token-error')).toHaveTextContent('Keiner');
  });

  it('warns when the token expires in less than 14 days', () => {
    state.settings = {
      ...state.settings,
      tokenExpiresAt: new Date(Date.now() + 5 * DAY + 3600000),
    };
    render(<InstagramTab />);
    expect(screen.getByTestId('instagram-token-warning')).toHaveTextContent('5 Tagen');
  });

  it('warns that the token is expired', () => {
    state.settings = { ...state.settings, tokenExpiresAt: new Date(Date.now() - 2 * DAY) };
    render(<InstagramTab />);
    expect(screen.getByTestId('instagram-token-warning')).toHaveTextContent('abgelaufen');
  });

  it('renders the last token refresh error', () => {
    state.settings = { ...state.settings, tokenRefreshError: 'Refresh failed (HTTP 400)' };
    render(<InstagramTab />);
    expect(screen.getByTestId('instagram-token-error')).toHaveTextContent(
      'Refresh failed (HTTP 400)'
    );
  });

  const open = (...ids: string[]) =>
    ids.forEach((id) => fireEvent.click(screen.getByTestId(`instagram-toggle-${id}`)));

  it('keeps every section collapsed by default and expands on click', () => {
    state.posts = [post('e1', 'published')];
    render(<InstagramTab />);
    for (const id of ['unposted', 'failed', 'skipped', 'published', 'archived']) {
      expect(screen.getByTestId(`instagram-toggle-${id}`)).toHaveAttribute(
        'aria-expanded',
        'false'
      );
    }
    expect(screen.queryByTestId('instagram-post')).not.toBeInTheDocument();
    open('published');
    expect(screen.getByTestId('instagram-toggle-published')).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(screen.getAllByTestId('instagram-post')).toHaveLength(1);
  });

  it('shows the count of each section in a pill', () => {
    state.unposted = [{ eventId: 'ev1', title: 'A', date: '2026-10-16' }];
    state.posts = [
      post('p1', 'published'),
      post('p2', 'published'),
      post('f1', 'failed'),
      post('f2', 'publishing'),
      post('s1', 'skipped'),
    ];
    render(<InstagramTab />);
    expect(screen.getByTestId('instagram-count-unposted')).toHaveTextContent('1');
    expect(screen.getByTestId('instagram-count-failed')).toHaveTextContent('2');
    expect(screen.getByTestId('instagram-count-skipped')).toHaveTextContent('1');
    expect(screen.getByTestId('instagram-count-published')).toHaveTextContent('2');
  });

  it('shows an empty state per section without posts', () => {
    render(<InstagramTab />);
    open('failed', 'skipped', 'published');
    expect(screen.getByTestId('instagram-empty-failed')).toBeInTheDocument();
    expect(screen.getByTestId('instagram-empty-skipped')).toBeInTheDocument();
    expect(screen.getByTestId('instagram-empty-published')).toBeInTheDocument();
  });

  it('lists posts with title (or eventId fallback), badge, attempts, error and permalink', () => {
    state.titles = { e1: 'Kakao Zeremonie', e2: null };
    state.posts = [
      post('e1', 'published', { permalink: 'https://www.instagram.com/p/abc/' }),
      post('e2', 'failed', { attempts: 2, error: 'Instagram media publish failed (HTTP 400)' }),
    ];
    render(<InstagramTab />);
    open('failed', 'published');
    const pubRow = within(screen.getByTestId('instagram-section-published')).getByTestId(
      'instagram-post'
    );
    const failRow = within(screen.getByTestId('instagram-section-failed')).getByTestId(
      'instagram-post'
    );
    expect(within(pubRow).getByText('Kakao Zeremonie')).toBeInTheDocument();
    expect(within(pubRow).getByTestId('instagram-post-status')).toHaveTextContent('Veröffentlicht');
    expect(within(pubRow).getByRole('link')).toHaveAttribute(
      'href',
      'https://www.instagram.com/p/abc/'
    );
    expect(within(failRow).getByText('e2')).toBeInTheDocument();
    expect(within(failRow).getByTestId('instagram-post-status')).toHaveTextContent(
      'Fehlgeschlagen'
    );
    expect(within(failRow).getByText('Versuche: 2')).toBeInTheDocument();
    expect(within(failRow).getByTestId('instagram-post-error')).toHaveTextContent('HTTP 400');
  });

  it('offers retry and skip only on the right statuses', () => {
    state.posts = [
      post('pub', 'published'),
      post('fail', 'failed'),
      post('pend', 'publishing'),
      post('skip', 'skipped'),
    ];
    render(<InstagramTab />);
    open('failed', 'skipped', 'published');
    const rowIn = (section: string, index = 0) =>
      within(screen.getByTestId(`instagram-section-${section}`)).getAllByTestId('instagram-post')[
        index
      ];
    expect(within(rowIn('published')).queryByRole('button')).not.toBeInTheDocument();
    const skipped = rowIn('skipped');
    expect(within(skipped).getByRole('button', { name: /Erneut versuchen/ })).toBeInTheDocument();
    expect(within(skipped).queryByRole('button', { name: /Überspringen/ })).not.toBeInTheDocument();
    const fail = rowIn('failed', 0);
    const pend = rowIn('failed', 1);
    expect(within(fail).getByRole('button', { name: /Erneut versuchen/ })).toBeInTheDocument();
    expect(within(fail).getByRole('button', { name: /Überspringen/ })).toBeInTheDocument();
    expect(
      within(pend).queryByRole('button', { name: /Erneut versuchen/ })
    ).not.toBeInTheDocument();
    expect(within(pend).getByRole('button', { name: /Überspringen/ })).toBeInTheDocument();
  });

  it('retry calls adminRetryInstagramPost with the eventId and shows the outcome', async () => {
    state.posts = [post('fail', 'failed')];
    render(<InstagramTab />);
    open('failed');
    fireEvent.click(screen.getByRole('button', { name: /Erneut versuchen/ }));
    await waitFor(() => expect(state.callable).toHaveBeenCalledWith({ eventId: 'fail' }));
    expect(state.httpsCallable).toHaveBeenCalledWith('adminRetryInstagramPost');
    expect(await screen.findByTestId('instagram-action-feedback')).toHaveTextContent(
      'Geschafft! Der Beitrag ist jetzt auf Instagram online.'
    );
  });

  it('archives a skipped post and lists archived posts in their own section', async () => {
    state.posts = [post('skip', 'skipped'), post('old', 'archived')];
    state.callable.mockResolvedValue({ data: { outcome: 'archived' } });
    render(<InstagramTab />);
    expect(screen.getByTestId('instagram-count-archived')).toHaveTextContent('1');
    open('skipped', 'archived');
    const archived = within(screen.getByTestId('instagram-section-archived')).getByTestId(
      'instagram-post'
    );
    expect(within(archived).getByTestId('instagram-post-status')).toHaveTextContent('Archiviert');
    expect(within(archived).queryByRole('button')).not.toBeInTheDocument();
    fireEvent.click(
      within(screen.getByTestId('instagram-section-skipped')).getByRole('button', {
        name: /Archivieren/,
      })
    );
    await waitFor(() => expect(state.callable).toHaveBeenCalledWith({ eventId: 'skip' }));
    expect(state.httpsCallable).toHaveBeenCalledWith('adminArchiveInstagramPost');
  });

  it('shows why a post was skipped', () => {
    state.posts = [
      post('a', 'skipped', { skipReason: 'past-event' }),
      post('b', 'skipped', { skipReason: 'admin' }),
      post('c', 'skipped'),
    ];
    render(<InstagramTab />);
    open('skipped');
    const reasons = screen.getAllByTestId('instagram-post-skip-reason').map((r) => r.textContent);
    expect(reasons).toEqual([
      'Das Event lag beim Genehmigen bereits in der Vergangenheit.',
      'Ein Admin hat den Beitrag übersprungen.',
      'Grund unbekannt (älterer Eintrag).',
    ]);
  });

  it('retries a skipped post via adminRetryInstagramPost', async () => {
    state.posts = [post('skip', 'skipped', { skipReason: 'admin' })];
    render(<InstagramTab />);
    open('skipped');
    fireEvent.click(screen.getByRole('button', { name: /Erneut versuchen/ }));
    await waitFor(() => expect(state.callable).toHaveBeenCalledWith({ eventId: 'skip' }));
    expect(state.httpsCallable).toHaveBeenCalledWith('adminRetryInstagramPost');
    expect(await screen.findByText(/jetzt auf Instagram online/)).toBeInTheDocument();
  });

  it('explains a refused retry in plain words', async () => {
    state.posts = [post('skip', 'skipped')];
    state.callable.mockRejectedValue({
      code: 'functions/failed-precondition',
      details: { reason: 'not-approved' },
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<InstagramTab />);
    open('skipped');
    fireEvent.click(screen.getByRole('button', { name: /Erneut versuchen/ }));
    expect(await screen.findByText(/nicht \(mehr\) genehmigt/)).toBeInTheDocument();
  });

  it('names a missing regional Instagram account instead of guessing', async () => {
    state.posts = [post('skip', 'skipped')];
    state.callable.mockRejectedValue({
      code: 'functions/failed-precondition',
      details: { reason: 'region-not-configured', regionId: 'zuerich' },
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<InstagramTab />);
    open('skipped');
    fireEvent.click(screen.getByRole('button', { name: /Erneut versuchen/ }));
    expect(await screen.findByText(/kein aktives Instagram-Konto/)).toBeInTheDocument();
    expect(screen.queryByText(/nicht \(mehr\) genehmigt/)).not.toBeInTheDocument();
  });

  it('does not invent a cause when the server names none', async () => {
    state.posts = [post('skip', 'skipped')];
    state.callable.mockRejectedValue({ code: 'functions/failed-precondition' });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<InstagramTab />);
    open('skipped');
    fireEvent.click(screen.getByRole('button', { name: /Erneut versuchen/ }));
    expect(await screen.findByText(/genaue Grund wurde nicht mitgeliefert/)).toBeInTheDocument();
  });

  it('skip calls adminSkipInstagramPost with the eventId', async () => {
    state.posts = [post('pend', 'publishing')];
    state.callable.mockResolvedValue({ data: { outcome: 'skipped' } });
    render(<InstagramTab />);
    open('failed');
    fireEvent.click(screen.getByRole('button', { name: /Überspringen/ }));
    await waitFor(() => expect(state.callable).toHaveBeenCalledWith({ eventId: 'pend' }));
    expect(state.httpsCallable).toHaveBeenCalledWith('adminSkipInstagramPost');
    // Skipping must not claim the event is in the past.
    expect(await screen.findByTestId('instagram-action-feedback')).toHaveTextContent(
      /wurde übersprungen und wird nicht gepostet/
    );
  });

  it('force-posts a skipped carousel by its own id after the confirmation', async () => {
    state.posts = [
      {
        ...post('x', 'skipped', { skipReason: 'admin' }),
        id: 'carousel_bregenz_2026-11-02',
        eventId: 'carousel_bregenz_2026-11-02',
        type: 'carousel',
      },
    ];
    const confirm = vi.fn().mockReturnValue(true);
    vi.stubGlobal('confirm', confirm);
    render(<InstagramTab />);
    open('skipped');
    fireEvent.click(screen.getByRole('button', { name: /Trotzdem posten/ }));
    expect(confirm.mock.calls[0][0]).toMatch(/Karussell/);
    await waitFor(() =>
      expect(state.callable).toHaveBeenCalledWith({
        eventId: 'carousel_bregenz_2026-11-02',
        force: true,
      })
    );
    expect(await screen.findByRole('status')).toHaveTextContent(/jetzt auf Instagram online/);
    vi.unstubAllGlobals();
  });

  it('tells the admin what to do when a post fails again', async () => {
    state.posts = [post('fail', 'failed')];
    state.callable.mockResolvedValue({ data: { outcome: 'failed' } });
    render(<InstagramTab />);
    open('failed');
    fireEvent.click(screen.getByRole('button', { name: /Erneut versuchen/ }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/nicht geklappt/);
    expect(alert).toHaveTextContent(/„Erneut versuchen“/);
    fireEvent.click(within(alert).getByRole('button', { name: 'Meldung schließen' }));
    expect(screen.queryByTestId('instagram-action-feedback')).not.toBeInTheDocument();
  });

  it('offers no repost for stories', () => {
    state.posts = [{ ...post('s', 'failed'), id: 'story_bregenz_2026-11-03', type: 'story' }];
    render(<InstagramTab />);
    open('failed');
    expect(screen.queryByRole('button', { name: /Erneut versuchen/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Überspringen/ })).toBeInTheDocument();
  });

  it('shows an error when the callable fails', async () => {
    state.posts = [post('fail', 'failed')];
    state.callable.mockRejectedValue({ code: 'functions/permission-denied' });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<InstagramTab />);
    open('failed');
    fireEvent.click(screen.getByRole('button', { name: /Erneut versuchen/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/melde dich neu an/);
  });

  it('lists consented events without a post and posts them via the retry callable', async () => {
    state.unposted = [{ eventId: 'ev1', title: 'Yoga & Breathwork', date: '2026-10-16' }];
    render(<InstagramTab />);
    open('unposted');
    const row = within(screen.getByTestId('instagram-unposted')).getByTestId(
      'instagram-unposted-event'
    );
    expect(row).toHaveTextContent('Yoga & Breathwork');
    fireEvent.click(within(row).getByRole('button', { name: /Jetzt posten/ }));
    await waitFor(() => expect(state.callable).toHaveBeenCalledWith({ eventId: 'ev1' }));
    expect(state.httpsCallable).toHaveBeenCalledWith('adminRetryInstagramPost');
  });
});

describe('InstagramTab weekly carousels', () => {
  const group = (over: Record<string, unknown> = {}) => ({
    postId: 'carousel_dornbirn_2026-10-12',
    bezirk: 'Dornbirn',
    part: 1,
    parts: 1,
    cover: {
      heading: 'Events nächste Woche',
      bezirk: 'in Dornbirn',
      dateRange: '12. – 18. Okt 2026',
    },
    caption: 'Events nächste Woche in Dornbirn\n\n• Kakao Zeremonie',
    events: [
      {
        id: 'e1',
        title: 'Kakao Zeremonie',
        date: '2026-10-14',
        time: '18:00',
        place: 'Studio',
        organizerHandle: '@kakao',
      },
    ],
    existingStatus: null,
    ...over,
  });

  const withPreview = (groups: unknown[]) =>
    state.callable.mockResolvedValue({ data: { weekLabel: '12. – 18. Okt 2026', groups } });

  const runPreview = async () => {
    render(<InstagramTab />);
    fireEvent.click(screen.getByTestId('instagram-carousel-preview'));
    await screen.findByTestId('instagram-carousel-result');
  };

  it('shows the dry run with slides and caption and posts nothing', async () => {
    withPreview([group()]);
    await runPreview();

    expect(state.httpsCallable).toHaveBeenCalledWith('adminPreviewWeeklyCarousels');
    expect(state.httpsCallable).not.toHaveBeenCalledWith('adminPostWeeklyCarousels');
    expect(screen.getByTestId('instagram-carousel-caption')).toHaveTextContent('Kakao Zeremonie');
    expect(screen.getByText(/Kakao Zeremonie \(Studio\) · @kakao/)).toBeInTheDocument();
  });

  it('names the weekdays of a split carousel instead of "Teil x von y"', async () => {
    withPreview([
      group({ parts: 2, daysLabel: 'am Montag und Dienstag' }),
      group({ postId: 'p2', part: 2, parts: 2, daysLabel: 'am Mittwoch' }),
    ]);
    await runPreview();

    const rows = screen.getAllByTestId('instagram-carousel-group');
    expect(rows[0]).toHaveTextContent('Dornbirn am Montag und Dienstag');
    expect(rows[1]).toHaveTextContent('Dornbirn am Mittwoch');
    expect(rows[0]).not.toHaveTextContent('Teil');
  });

  it('keeps the post button disabled while the automation is off', async () => {
    withPreview([group()]);
    await runPreview();

    expect(screen.getByTestId('instagram-carousel-post')).toBeDisabled();
    expect(screen.getByTestId('instagram-carousel-off')).toBeInTheDocument();
  });

  it('posts only after the confirmation when the automation is on', async () => {
    state.settings = { ...state.settings, enabled: true };
    withPreview([group()]);
    await runPreview();

    fireEvent.click(screen.getByTestId('instagram-carousel-post'));
    expect(state.httpsCallable).not.toHaveBeenCalledWith('adminPostWeeklyCarousels');

    state.callable.mockResolvedValue({
      data: {
        status: 'done',
        results: [{ id: 'carousel_dornbirn_2026-10-12', outcome: 'published' }],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Jetzt veröffentlichen' }));

    await waitFor(() =>
      expect(state.httpsCallable).toHaveBeenCalledWith('adminPostWeeklyCarousels')
    );
    expect(await screen.findByRole('status')).toHaveTextContent('veröffentlicht');
  });

  it('does not offer carousels that already have a record', async () => {
    state.settings = { ...state.settings, enabled: true };
    withPreview([group({ existingStatus: 'published' })]);
    await runPreview();

    expect(screen.getByTestId('instagram-carousel-existing')).toBeInTheDocument();
    expect(screen.getByTestId('instagram-carousel-post')).toBeDisabled();
  });

  it('explains why events of the week are left out', async () => {
    state.callable.mockResolvedValue({
      data: {
        weekLabel: '12. – 18. Okt 2026',
        summary: {
          total: 6,
          eligible: 0,
          notApproved: 0,
          withoutConsent: 4,
          online: 1,
          otherRegion: 1,
          details: {
            withoutConsent: [
              { id: 'a', title: 'Kakao Abend', date: '2026-10-14', bezirk: 'Dornbirn' },
            ],
            online: [],
            otherRegion: [{ id: 'b', title: 'Yoga in Wien', date: '2026-10-15', bezirk: 'Wien' }],
            notApproved: [],
          },
        },
        groups: [],
      },
    });
    await runPreview();

    const summary = screen.getByTestId('instagram-carousel-summary');
    expect(summary).toHaveTextContent('6 Termine');
    expect(summary).toHaveTextContent('4 Termine ohne Zustimmung');
    expect(summary).toHaveTextContent('1 Online-Termin');
    expect(summary).toHaveTextContent('1 Termin ohne passenden Bezirk');
    expect(summary).toHaveTextContent('2026-10-14 · Kakao Abend (Dornbirn)');
    expect(summary).toHaveTextContent('2026-10-15 · Yoga in Wien (Wien)');
  });

  it('says so when there is nothing to post', async () => {
    withPreview([]);
    await runPreview();

    expect(screen.getByTestId('instagram-carousel-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('instagram-carousel-post')).toBeNull();
  });
});
