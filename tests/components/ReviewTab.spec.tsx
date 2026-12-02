import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ReviewTab from '../../src/components/ReviewTab';

const mockApproveEvent = vi.hoisted(() => vi.fn());
const mockUserDisplayNames = vi.hoisted(() => ({ namesByUid: {}, loading: false }));

const mockUsePendingEvents = vi.hoisted(() => ({
  pendingEvents: [],
  loading: false,
  approveEvent: mockApproveEvent,
}));

const mockUseAllEvents = vi.hoisted(() => ({
  events: [],
  loading: false,
  error: null,
}));

const mockUseEventsWithMessages = vi.hoisted(() => ({
  events: [],
  unreadCountByEvent: {},
  hasMessagesByEvent: {},
  inKlaerungAuthorNameByEvent: {},
  lastStaffMessageByEvent: {} as Record<string, { id: string; text: string; kind: string | null }>,
  loading: false,
}));

vi.mock('../../src/hooks/useEvents', () => ({
  usePendingEvents: () => mockUsePendingEvents,
  useAllEvents: () => mockUseAllEvents,
}));

vi.mock('../../src/hooks/useEventsWithMessages', () => ({
  useEventsWithMessages: () => mockUseEventsWithMessages,
}));

const mockRegions = vi.hoisted(() => ({
  current: [
    { id: 'vorarlberg', slug: 'vorarlberg', name: 'Vorarlberg', active: true },
    { id: 'tirol', slug: 'tirol', name: 'Tirol', active: false },
    { id: 'steiermark', slug: 'steiermark', name: 'Steiermark', active: false },
  ] as Array<Record<string, unknown>>,
}));

vi.mock('../../src/hooks/useRegions', () => ({
  useRegions: () => ({ regions: mockRegions.current, loading: false }),
}));

const mockImport = vi.hoisted(() => ({
  organizers: [] as Array<Record<string, unknown>>,
  outreach: null as Record<string, unknown> | null,
}));

vi.mock('../../src/hooks/useImportData', () => ({
  useAllImportOrganizers: () => ({ items: mockImport.organizers, loading: false, error: null }),
  useLastOutreach: () => mockImport.outreach,
}));

vi.mock('../../src/hooks/useUserDisplayNames', () => ({
  useUserDisplayNames: () => mockUserDisplayNames,
}));

const mockUpdateDoc = vi.hoisted(() => vi.fn());
const mockAlerts = vi.hoisted(() => ({
  unreadByEvent: {} as Record<string, { kind: string; changeCount: number }>,
  markRead: vi.fn(async () => {}),
}));

vi.mock('../../src/hooks/useAdminAlerts', () => ({
  useAdminAlerts: () => mockAlerts,
}));

const mockAuth = vi.hoisted(() => ({
  current: { user: { uid: 'admin-uid' }, role: 'Admin' } as Record<string, unknown>,
}));

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => mockAuth.current,
}));

vi.mock('../../src/components/ModerationGuidanceNotice', () => ({ default: () => null }));
vi.mock('firebase/app', () => ({ getApp: vi.fn() }));

const mockCallable = vi.hoisted(() => ({ fn: vi.fn(async () => ({ data: {} })), name: '' }));
vi.mock('../../src/lib/firebase', () => ({
  db: {},
  callable: (name: string) => {
    mockCallable.name = name;
    return mockCallable.fn;
  },
}));

const mockOutdated = vi.hoisted(() => ({
  posts: [] as Array<Record<string, unknown>>,
  args: [] as unknown[],
}));
vi.mock('../../src/hooks/useInstagramAdmin', () => ({
  useOutdatedInstagramPosts: (...args: unknown[]) => {
    mockOutdated.args = args;
    return mockOutdated.posts;
  },
}));

const mockCopy = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../../src/utils/copyToClipboard', () => ({ copyToClipboard: mockCopy }));

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  getFirestore: vi.fn(),
  serverTimestamp: vi.fn(),
  updateDoc: mockUpdateDoc,
}));

function renderReviewTab() {
  return render(
    <MemoryRouter>
      <ReviewTab />
    </MemoryRouter>
  );
}

beforeEach(() => {
  sessionStorage.clear();
  mockRegions.current = mockRegions.current.map((r) => ({ ...r, active: r.id === 'vorarlberg' }));
  mockAuth.current = { user: { uid: 'admin-uid' }, role: 'Admin' };
  mockApproveEvent.mockReset();
  mockUpdateDoc.mockReset();
  mockAlerts.unreadByEvent = {};
  mockAlerts.markRead.mockClear();
  mockUpdateDoc.mockResolvedValue(undefined);
  mockUsePendingEvents.pendingEvents = [];
  mockUsePendingEvents.loading = false;
  mockUseAllEvents.events = [];
  mockUseAllEvents.loading = false;
  mockUseEventsWithMessages.unreadCountByEvent = {};
  mockUseEventsWithMessages.hasMessagesByEvent = {};
  mockUseEventsWithMessages.inKlaerungAuthorNameByEvent = {};
  mockUseEventsWithMessages.lastStaffMessageByEvent = {};
  mockUserDisplayNames.namesByUid = {};
  mockUserDisplayNames.loading = false;
  mockImport.organizers = [];
  mockImport.outreach = null;
  mockOutdated.posts = [];
  mockOutdated.args = [];
  mockCallable.fn.mockClear();
  mockCallable.name = '';
  mockCopy.mockClear();
});

describe('ReviewTab — three sections (j67qz6b2)', () => {
  it('renders the empty state when nothing is pending or recently approved', () => {
    renderReviewTab();
    expect(screen.getByTestId('review-empty-state')).toBeInTheDocument();
    expect(screen.queryByTestId('review-section-pending')).not.toBeInTheDocument();
    expect(screen.queryByTestId('review-section-approved')).not.toBeInTheDocument();
  });

  it('renders the pending section with one "Wartend auf Genehmigung" header and a count of all pending events', () => {
    mockUsePendingEvents.pendingEvents = [
      { id: 'p1', title: 'Neu 1', status: 'pending' },
      { id: 'p2', title: 'Neu 2', status: 'pending' },
      { id: 'p3', title: 'Klaerung', status: 'pending' },
    ];
    mockUseEventsWithMessages.hasMessagesByEvent = { p3: true };
    renderReviewTab();
    const section = screen.getByTestId('review-section-pending');
    expect(section).toBeInTheDocument();
    expect(screen.getByTestId('review-section-pending-count')).toHaveTextContent('3');
    expect(section).toHaveTextContent('Wartend auf Genehmigung');
  });

  it('subsumes "Neu eingereicht" and "In Klärung" into one "Wartend auf Genehmigung" section', () => {
    mockUsePendingEvents.pendingEvents = [
      { id: 'p1', title: 'Neu Event', status: 'pending' },
      { id: 'p2', title: 'Klärung Event', status: 'pending' },
    ];
    mockUseEventsWithMessages.hasMessagesByEvent = { p2: true };
    renderReviewTab();
    expect(screen.getByTestId('review-subsection-neu')).toBeInTheDocument();
    expect(screen.getByTestId('review-subsection-klaerung')).toBeInTheDocument();
    expect(screen.getByTestId('review-subsection-neu')).toHaveTextContent('Neu eingereicht');
    expect(screen.getByTestId('review-subsection-klaerung')).toHaveTextContent('In Klärung');
  });

  it('puts pending events with messages into the "In Klärung" subsection, not "Neu eingereicht"', () => {
    mockUsePendingEvents.pendingEvents = [
      { id: 'p1', title: 'Neu Event', status: 'pending' },
      { id: 'p2', title: 'Klärung Event', status: 'pending' },
    ];
    mockUseEventsWithMessages.hasMessagesByEvent = { p2: true };
    renderReviewTab();
    expect(screen.getByTestId('review-subsection-neu-count')).toHaveTextContent('1');
    expect(screen.getByTestId('review-subsection-klaerung-count')).toHaveTextContent('1');
    expect(screen.getByTestId('review-section-pending')).toHaveTextContent('Neu Event');
    expect(screen.getByTestId('review-section-pending')).toHaveTextContent('Klärung Event');
    expect(screen.getByTestId('review-subsection-klaerung-block')).toHaveTextContent(
      'Klärung Event'
    );
    expect(screen.getByTestId('review-subsection-neu-block')).toHaveTextContent('Neu Event');
    expect(screen.getByTestId('review-subsection-neu-block')).not.toHaveTextContent(
      'Klärung Event'
    );
  });

  it('hides the "In Klärung" subsection when no pending events have messages', () => {
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Neu Event', status: 'pending' }];
    renderReviewTab();
    expect(screen.queryByTestId('review-subsection-klaerung')).not.toBeInTheDocument();
  });

  it('renders the "Genehmigt in den letzten 7 Tagen" section for recently approved events', () => {
    const now = Date.now();
    mockUseAllEvents.events = [
      {
        id: 'a1',
        title: 'Recent Approval',
        status: 'approved',
        approvedBy: 'admin-uid',
        approvedAt: { toDate: () => new Date(now - 2 * 24 * 60 * 60 * 1000) },
      },
      {
        id: 'a2',
        title: 'Old Approval',
        status: 'approved',
        approvedBy: 'admin-uid',
        approvedAt: { toDate: () => new Date(now - 30 * 24 * 60 * 60 * 1000) },
      },
    ];
    mockUserDisplayNames.namesByUid = { 'admin-uid': 'Test Admin' };
    renderReviewTab();
    const section = screen.getByTestId('review-section-approved');
    expect(section).toBeInTheDocument();
    expect(section).toHaveTextContent('Genehmigt in den letzten 7 Tagen');
    expect(section).toHaveTextContent('Recent Approval');
    expect(section).not.toHaveTextContent('Old Approval');
    expect(screen.getByTestId('review-section-approved-count')).toHaveTextContent('1');
  });

  it('hides the approved section when no approved events fall within the 7-day window', () => {
    const now = Date.now();
    mockUseAllEvents.events = [
      {
        id: 'a1',
        title: 'Old Approval',
        status: 'approved',
        approvedAt: { toDate: () => new Date(now - 30 * 24 * 60 * 60 * 1000) },
      },
    ];
    renderReviewTab();
    expect(screen.queryByTestId('review-section-approved')).not.toBeInTheDocument();
  });

  it('hides the approved section when approved events have no approvedAt timestamp', () => {
    mockUseAllEvents.events = [{ id: 'a1', title: 'Legacy Approved', status: 'approved' }];
    renderReviewTab();
    expect(screen.queryByTestId('review-section-approved')).not.toBeInTheDocument();
  });

  it('renders both sections side by side when there are pending and recently approved events', () => {
    const now = Date.now();
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Pending Now', status: 'pending' }];
    mockUseAllEvents.events = [
      {
        id: 'a1',
        title: 'Recent Approved',
        status: 'approved',
        approvedAt: { toDate: () => new Date(now - 1 * 24 * 60 * 60 * 1000) },
      },
    ];
    renderReviewTab();
    expect(screen.getByTestId('review-section-pending')).toBeInTheDocument();
    expect(screen.getByTestId('review-section-approved')).toBeInTheDocument();
  });
});

describe('ReviewTab — collapsible sections (rnp10LBx)', () => {
  it('keeps pending open and approved closed by default, and toggles with aria-expanded', () => {
    const now = Date.now();
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Pending Now', status: 'pending' }];
    mockUseAllEvents.events = [
      {
        id: 'a1',
        title: 'Recent Approved',
        status: 'approved',
        approvedAt: { toDate: () => new Date(now - 24 * 60 * 60 * 1000) },
      },
    ];
    renderReviewTab();
    const pendingToggle = screen.getByTestId('review-toggle-pending');
    const approvedToggle = screen.getByTestId('review-toggle-approved');
    expect(pendingToggle).toHaveAttribute('aria-expanded', 'true');
    expect(approvedToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Pending Now')).toBeVisible();
    expect(screen.getByText('Recent Approved')).not.toBeVisible();

    fireEvent.click(approvedToggle);
    expect(approvedToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Recent Approved')).toBeVisible();

    fireEvent.click(pendingToggle);
    expect(screen.getByText('Pending Now')).not.toBeVisible();
    expect(screen.getByTestId('review-section-pending-count')).toHaveTextContent('1');
  });
});

describe('ReviewTab — rich metadata on each row (j67qz6b2)', () => {
  it('shows "Eingereicht am" on pending rows from createdAt', () => {
    mockUsePendingEvents.pendingEvents = [
      {
        id: 'p1',
        title: 'Pending One',
        status: 'pending',
        createdAt: { toDate: () => new Date('2026-09-20T10:00:00Z') },
      },
    ];
    renderReviewTab();
    expect(screen.getByTestId('event-card-submitted-at-p1')).toHaveTextContent(/Eingereicht am/);
  });

  it('shows "Genehmigt von [name] am [date]" on approved rows', () => {
    const now = Date.now();
    mockUseAllEvents.events = [
      {
        id: 'a1',
        title: 'Approved One',
        status: 'approved',
        approvedBy: 'admin-uid',
        approvedAt: { toDate: () => new Date(now - 1 * 24 * 60 * 60 * 1000) },
      },
    ];
    mockUserDisplayNames.namesByUid = { 'admin-uid': 'Anna Schmidt' };
    renderReviewTab();
    const meta = screen.getByTestId('event-card-approved-by-a1');
    expect(meta).toHaveTextContent('Genehmigt von Anna Schmidt');
    expect(meta).toHaveTextContent(/am /);
  });

  it('falls back to "einem Admin" when the reviewer profile name is not yet known', () => {
    const now = Date.now();
    mockUseAllEvents.events = [
      {
        id: 'a1',
        title: 'Approved One',
        status: 'approved',
        approvedBy: 'admin-uid',
        approvedAt: { toDate: () => new Date(now - 1 * 24 * 60 * 60 * 1000) },
      },
    ];
    mockUserDisplayNames.namesByUid = {};
    renderReviewTab();
    expect(screen.getByTestId('event-card-approved-by-a1')).toHaveTextContent('einem Admin');
  });

  it('shows "In Klärung mit [admin-name]" on rows where messages are present', () => {
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Klärung Event', status: 'pending' }];
    mockUseEventsWithMessages.hasMessagesByEvent = { p1: true };
    mockUseEventsWithMessages.inKlaerungAuthorNameByEvent = { p1: 'Anna Schmidt' };
    renderReviewTab();
    const meta = screen.getByTestId('event-card-in-klaerung-by-p1');
    expect(meta).toHaveTextContent('In Klärung mit Anna Schmidt');
  });

  it('renders the full-width "KLÄRUNG LÄUFT" ribbon when hasMessages is true', () => {
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Klärung Event', status: 'pending' }];
    mockUseEventsWithMessages.hasMessagesByEvent = { p1: true };
    renderReviewTab();
    expect(screen.getByTestId('event-card-clarification-ribbon')).toHaveTextContent(
      /Klärung läuft/i
    );
    expect(screen.getByTestId('event-card-clarification-ribbon').className).toContain(
      'event-card-clarification-ribbon'
    );
  });

  it('does not render the clarification ribbon when the event has no messages', () => {
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Plain Event', status: 'pending' }];
    renderReviewTab();
    expect(screen.queryByTestId('event-card-clarification-ribbon')).not.toBeInTheDocument();
  });
});

describe("ReviewTab — deleting another user's event", () => {
  it('requires a reason and stores it on the trashed event', async () => {
    mockUsePendingEvents.pendingEvents = [
      { id: 'p1', title: 'Fremdes Event', status: 'pending', createdBy: 'user-uid' },
    ];
    renderReviewTab();
    fireEvent.click(screen.getByRole('button', { name: 'Event löschen' }));
    const confirm = screen.getByRole('button', { name: 'In Papierkorb' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Grund für das Löschen/), {
      target: { value: '  Doppelt eingetragen ' },
    });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(mockUpdateDoc).toHaveBeenCalledTimes(1));
    expect(mockUpdateDoc.mock.calls[0][1]).toMatchObject({
      status: 'trashed',
      trashedBy: 'admin-uid',
      trashReason: 'Doppelt eingetragen',
    });
  });

  it('asks for no reason when the admin deletes their own event', () => {
    mockUsePendingEvents.pendingEvents = [
      { id: 'p1', title: 'Eigenes Event', status: 'pending', createdBy: 'admin-uid' },
    ];
    renderReviewTab();
    fireEvent.click(screen.getByRole('button', { name: 'Event löschen' }));
    expect(screen.queryByLabelText(/Grund für das Löschen/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'In Papierkorb' })).toBeEnabled();
  });
});

describe('ReviewTab — rejecting a pending event', () => {
  const pending = {
    id: 'p1',
    title: 'Fremdes Event',
    status: 'pending',
    createdBy: 'user-uid',
    slug: 'fremd',
  };

  it('blocks the rejection until a staff message gives a reason, with a link to the event', () => {
    mockUsePendingEvents.pendingEvents = [pending];
    renderReviewTab();
    fireEvent.click(screen.getByRole('button', { name: 'Ablehnen' }));
    expect(screen.getByTestId('review-reject-needs-reason')).toHaveTextContent(
      'Bitte zuerst im Nachrichtenbereich einen Grund schreiben'
    );
    expect(screen.getByRole('link', { name: 'Zum Event' })).toHaveAttribute(
      'href',
      '/event/fremd#event-messages'
    );
    const confirm = screen
      .getAllByRole('button', { name: 'Ablehnen' })
      .find((b) => b.classList.contains('confirm-confirm'));
    expect(confirm).toBeDisabled();
    expect(mockUpdateDoc).not.toHaveBeenCalled();
  });

  it('shows the newest staff message as the reason and writes the reject update', async () => {
    mockUsePendingEvents.pendingEvents = [pending];
    mockUseEventsWithMessages.hasMessagesByEvent = { p1: true };
    mockUseEventsWithMessages.lastStaffMessageByEvent = {
      p1: {
        id: 'm1',
        text: '<p>Hallo Lars,</p><p>leider doppelt eingetragen.</p>',
        kind: 'rejection',
      },
    };
    renderReviewTab();
    fireEvent.click(screen.getByRole('button', { name: 'Ablehnen' }));
    expect(screen.getByTestId('review-reject-reason')).toHaveTextContent(
      'leider doppelt eingetragen.'
    );
    const confirm = screen
      .getAllByRole('button', { name: 'Ablehnen' })
      .find((b) => b.classList.contains('confirm-confirm'))!;
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(mockUpdateDoc).toHaveBeenCalledTimes(1));
    expect(mockUpdateDoc.mock.calls[0][1]).toMatchObject({
      status: 'trashed',
      trashedBy: 'admin-uid',
      trashKind: 'rejected',
      trashReason: 'Hallo Lars,\nleider doppelt eingetragen.',
    });
  });

  it('offers no rejection for an own event', () => {
    mockUsePendingEvents.pendingEvents = [{ ...pending, createdBy: 'admin-uid' }];
    renderReviewTab();
    expect(screen.queryByRole('button', { name: 'Ablehnen' })).not.toBeInTheDocument();
  });

  it('lets a Regions-Moderator:in reject events of her region', () => {
    mockAuth.current = {
      user: { uid: 'mod-uid' },
      role: 'RegionModerator',
      staffRegionIds: ['tirol'],
    };
    mockUsePendingEvents.pendingEvents = [{ ...pending, regionId: 'tirol' }];
    renderReviewTab();
    expect(screen.getByRole('button', { name: 'Ablehnen' })).toBeInTheDocument();
  });
});

describe('ReviewTab for a Regions-Moderator:in', () => {
  beforeEach(() => {
    mockAuth.current = {
      user: { uid: 'mod-uid' },
      role: 'RegionModerator',
      staffRegionIds: ['tirol'],
    };
  });

  it('names her region, offers approve but no edit link on other people’s events', () => {
    mockUsePendingEvents.pendingEvents = [
      { id: 'p1', title: 'Yoga Innsbruck', status: 'pending', regionId: 'tirol', createdBy: 'o' },
    ];
    renderReviewTab();
    expect(screen.getByText(/Events aus Tirol, die auf deine Freigabe warten/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Genehmigen' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Bearbeiten' })).not.toBeInTheDocument();
  });

  it('shows only recently approved events of her regions', () => {
    const approvedAt = new Date().toISOString();
    mockUseAllEvents.events = [
      { id: 'a1', title: 'Tirol Event', status: 'approved', regionId: 'tirol', approvedAt },
      { id: 'a2', title: 'Vorarlberg Event', status: 'approved', approvedAt },
    ];
    renderReviewTab();
    expect(screen.getByText('Tirol Event')).toBeInTheDocument();
    expect(screen.queryByText('Vorarlberg Event')).not.toBeInTheDocument();
  });
});

describe('ReviewTab - regions', () => {
  const pendingEvent = (id: string, regionId?: string, bezirk = 'Bregenz') => ({
    id,
    title: `Event ${id}`,
    date: '2026-12-01',
    status: 'pending',
    bezirk,
    ...(regionId ? { regionId } : {}),
  });

  const activate = (...ids: string[]) => {
    mockRegions.current = mockRegions.current.map((r) => ({
      ...r,
      active: ids.includes(r.id as string),
    }));
  };

  beforeEach(() => {
    mockUsePendingEvents.pendingEvents = [
      pendingEvent('a'),
      pendingEvent('b', 'tirol', 'Innsbruck'),
      pendingEvent('c', 'tirol', 'Imst'),
    ];
  });

  it('shows no region badge, location suffix or filter with one active region', () => {
    mockUsePendingEvents.pendingEvents = [pendingEvent('a'), pendingEvent('x')];
    renderReviewTab();
    expect(screen.queryByTestId('event-card-region-badge-a')).not.toBeInTheDocument();
    expect(screen.queryByTestId('review-region-filter')).not.toBeInTheDocument();
    expect(screen.queryByText(/Bregenz ·/)).not.toBeInTheDocument();
  });

  it('shows the region badge and "Bezirk · Region" with two active regions', () => {
    activate('vorarlberg', 'tirol');
    renderReviewTab();
    expect(screen.getByTestId('event-card-region-badge-a')).toHaveTextContent('Vorarlberg');
    expect(screen.getByTestId('event-card-region-badge-b')).toHaveTextContent('Tirol');
    expect(screen.getByText('Innsbruck · Tirol')).toBeInTheDocument();
  });

  it('Super-Admin gets a filter with pending counts per region that narrows lists and counts', () => {
    activate('vorarlberg', 'tirol');
    renderReviewTab();
    const select = screen.getByTestId('review-region-filter') as HTMLSelectElement;
    const labels = Array.from(select.options).map((o) => o.textContent);
    expect(labels).toEqual(['Alle (3)', 'Vorarlberg (1)', 'Tirol (2)']);
    expect(screen.getByTestId('review-section-pending-count')).toHaveTextContent('3');

    fireEvent.change(select, { target: { value: 'tirol' } });
    expect(screen.getByTestId('review-section-pending-count')).toHaveTextContent('2');
    expect(screen.queryByText('Event a')).not.toBeInTheDocument();
    expect(screen.getByText('Event b')).toBeInTheDocument();
    expect(sessionStorage.getItem('review:regionFilter')).toBe('tirol');
  });

  it('restores the remembered filter choice', () => {
    activate('vorarlberg', 'tirol');
    sessionStorage.setItem('review:regionFilter', 'vorarlberg');
    renderReviewTab();
    expect(screen.getByTestId('review-section-pending-count')).toHaveTextContent('1');
  });

  it('offers a Super-Admin an inactive region that has items', () => {
    activate('vorarlberg');
    renderReviewTab();
    const select = screen.getByTestId('review-region-filter') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      'Alle (3)',
      'Vorarlberg (1)',
      'Tirol (2)',
    ]);
  });

  it('a moderator of two regions sees only her regions in the filter', () => {
    activate('vorarlberg', 'tirol', 'steiermark');
    mockAuth.current = {
      user: { uid: 'mod' },
      role: 'RegionModerator',
      staffRegionIds: ['tirol', 'steiermark'],
    };
    mockUsePendingEvents.pendingEvents = [
      pendingEvent('b', 'tirol', 'Innsbruck'),
      pendingEvent('s', 'steiermark', 'Graz'),
    ];
    renderReviewTab();
    const select = screen.getByTestId('review-region-filter') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      'Alle (2)',
      'Steiermark (1)',
      'Tirol (1)',
    ]);
  });

  it('a moderator of one region gets no filter', () => {
    activate('vorarlberg', 'tirol');
    mockAuth.current = {
      user: { uid: 'mod' },
      role: 'RegionModerator',
      staffRegionIds: ['tirol'],
    };
    mockUsePendingEvents.pendingEvents = [pendingEvent('b', 'tirol', 'Innsbruck')];
    renderReviewTab();
    expect(screen.queryByTestId('review-region-filter')).not.toBeInTheDocument();
  });
});

describe('ReviewTab — organizer edit alerts', () => {
  it('marks only the events with an unread alert as "Vom User bearbeitet"', () => {
    mockUsePendingEvents.pendingEvents = [
      { id: 'p1', title: 'Bearbeitet', status: 'pending' },
      { id: 'p2', title: 'Unberührt', status: 'pending' },
    ];
    mockAlerts.unreadByEvent = { p1: { kind: 'edited', changeCount: 2 } };
    renderReviewTab();
    const ribbons = screen.getAllByTestId('event-card-edit-ribbon');
    expect(ribbons).toHaveLength(1);
    expect(ribbons[0]).toHaveTextContent('Vom User bearbeitet');
  });

  it('labels a re-submission differently', () => {
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Zurück', status: 'pending' }];
    mockAlerts.unreadByEvent = { p1: { kind: 'resubmitted', changeCount: 1 } };
    renderReviewTab();
    expect(screen.getByTestId('event-card-edit-ribbon')).toHaveTextContent('Erneut eingereicht');
  });

  it('marks the alert as read when the admin approves the event', async () => {
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Bearbeitet', status: 'pending' }];
    mockAlerts.unreadByEvent = { p1: { kind: 'edited', changeCount: 1 } };
    mockApproveEvent.mockResolvedValue(undefined);
    renderReviewTab();
    fireEvent.click(screen.getByRole('button', { name: 'Genehmigen' }));
    await waitFor(() => expect(mockAlerts.markRead).toHaveBeenCalledWith('p1'));
  });
});

describe('ReviewTab — image check on pending rows', () => {
  it('opens the cover crop from "Bild prüfen" on a pending row with a cover', () => {
    mockUsePendingEvents.pendingEvents = [
      { id: 'p1', title: 'Mit Bild', status: 'pending', imageUrl: 'https://x/cover.jpg' },
    ];
    renderReviewTab();
    expect(screen.queryByTestId('admin-cover-preview')).toBeNull();
    fireEvent.click(screen.getByTestId('review-image-check-toggle-p1'));
    expect(screen.getByTestId('admin-cover-preview')).toBeInTheDocument();
    expect(screen.getByTestId('admin-cover-crop-edit')).toBeInTheDocument();
    expect(screen.queryByTestId('instagram-post-preview')).toBeNull();
    fireEvent.click(screen.getByTestId('review-image-check-toggle-p1'));
    expect(screen.queryByTestId('admin-cover-preview')).toBeNull();
  });

  it('also shows the Instagram preview when the organizer allowed the post', () => {
    mockUsePendingEvents.pendingEvents = [
      {
        id: 'p1',
        title: 'Mit Instagram',
        status: 'pending',
        imageUrl: 'https://x/cover.jpg',
        instagramConsent: true,
      },
    ];
    renderReviewTab();
    fireEvent.click(screen.getByTestId('review-image-check-toggle-p1'));
    expect(screen.getByTestId('admin-cover-preview')).toBeInTheDocument();
    expect(screen.getByTestId('instagram-post-preview')).toBeInTheDocument();
    expect(screen.getByTestId('admin-instagram-crop-edit')).toBeInTheDocument();
  });

  it('offers no image check for a row without a cover photo', () => {
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Ohne Bild', status: 'pending' }];
    renderReviewTab();
    expect(screen.queryByTestId('review-image-check-toggle-p1')).toBeNull();
  });
});

describe('ReviewTab — imported events without consent', () => {
  const curated = (consentAt: unknown) => ({
    id: 'imp1',
    title: 'Importiertes Event',
    status: 'pending',
    regionId: 'vorarlberg',
    createdBy: 'curator',
    curation: { sourceUrl: 'https://x.test', consentAt },
  });

  it('puts an import without consent into its own section, with no approve button', () => {
    mockUsePendingEvents.pendingEvents = [
      curated(null),
      { id: 'p1', title: 'Normal', status: 'pending' },
    ];
    renderReviewTab();
    const pending = screen.getByTestId('review-section-pending');
    expect(screen.getByTestId('review-section-pending-count')).toHaveTextContent('1');
    expect(pending).not.toHaveTextContent('Importiertes Event');
    const awaiting = screen.getByTestId('review-section-import-awaiting');
    expect(awaiting).toHaveTextContent('Import: wartet auf den Veranstalter');
    expect(screen.getByTestId('review-section-import-count')).toHaveTextContent('1');
    expect(awaiting).toHaveTextContent('Importiertes Event');
    const badges = screen.getByTestId('review-curation-imp1');
    expect(badges).toHaveTextContent('importiert');
    expect(badges).toHaveTextContent('ohne Consent');
    expect(awaiting.querySelector('button[title*="Genehmigen"]')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Genehmigen' })).toHaveLength(1);
  });

  it('shows only the import section (no empty pending section) when only imports wait', () => {
    mockUsePendingEvents.pendingEvents = [curated(null)];
    renderReviewTab();
    expect(screen.queryByTestId('review-section-pending')).not.toBeInTheDocument();
    expect(screen.getByTestId('review-section-import-awaiting')).toBeInTheDocument();
    expect(screen.queryByTestId('review-empty-state')).not.toBeInTheDocument();
  });

  it('groups by organizer and tells a Super-Admin how far the mail is', () => {
    mockUsePendingEvents.pendingEvents = [
      { ...curated(null), curation: { organizerRef: 'o1', sourceUrl: 'https://x.test' } },
      {
        ...curated(null),
        id: 'imp2',
        curation: { organizerRef: 'o1', sourceUrl: 'https://x.test' },
      },
    ];
    mockImport.organizers = [{ id: 'o1', name: 'Shambhala Berlin', consent: 'asked' }];
    mockImport.outreach = { status: 'sent', sentAt: new Date('2026-11-20T10:00:00Z') };
    renderReviewTab();
    const group = screen.getByTestId('review-import-organizer-o1');
    expect(group).toHaveTextContent('Shambhala Berlin');
    expect(screen.getByTestId('review-import-status-o1')).toHaveTextContent(
      'Mail gesendet am 20.11.2026, noch keine Antwort'
    );
  });

  it('says "noch nicht angeschrieben" without a mail', () => {
    mockUsePendingEvents.pendingEvents = [
      { ...curated(null), curation: { organizerRef: 'o1', sourceUrl: 'https://x.test' } },
    ];
    mockImport.organizers = [{ id: 'o1', name: 'Neu', consent: 'none' }];
    renderReviewTab();
    expect(screen.getByTestId('review-import-status-o1')).toHaveTextContent(
      'noch nicht angeschrieben'
    );
  });

  it('allows approve with consent', () => {
    mockUsePendingEvents.pendingEvents = [curated('TS')];
    renderReviewTab();
    expect(screen.getByTestId('review-curation-imp1')).not.toHaveTextContent('ohne Consent');
    expect((screen.getByRole('button', { name: 'Genehmigen' }) as HTMLButtonElement).disabled).toBe(
      false
    );
  });

  it('shows a clear German message when the rules refuse the approval', async () => {
    mockUsePendingEvents.pendingEvents = [curated('TS')];
    mockApproveEvent.mockRejectedValue({ code: 'permission-denied' });
    renderReviewTab();
    fireEvent.click(screen.getByRole('button', { name: 'Genehmigen' }));
    await waitFor(() =>
      expect(screen.getByTestId('review-approve-error')).toHaveTextContent(
        'Dieses importierte Event hat noch keine Zustimmung des Veranstalters und kann nicht genehmigt werden.'
      )
    );
  });

  it('rejects an unclaimed imported event without a reason and says no mail goes out', async () => {
    mockUsePendingEvents.pendingEvents = [curated('TS')];
    renderReviewTab();
    fireEvent.click(screen.getByRole('button', { name: 'Ablehnen' }));
    expect(screen.getByTestId('review-reject-internal')).toHaveTextContent(
      'keine E-Mail verschickt'
    );
    const confirm = screen
      .getAllByRole('button', { name: 'Ablehnen' })
      .find((b) => b.classList.contains('confirm-confirm'))!;
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(mockUpdateDoc).toHaveBeenCalledTimes(1));
    expect(mockUpdateDoc.mock.calls[0][1]).toMatchObject({
      status: 'trashed',
      trashKind: 'rejected',
      trashReason: null,
    });
  });
});

describe('ReviewTab — Instagram-Post anpassen', () => {
  const outdatedPost = {
    id: 'feed_e1',
    eventId: 'e1',
    eventTitle: 'Kakao Zeremonie',
    regionId: 'vorarlberg',
    permalink: 'https://www.instagram.com/p/abc/',
    outdatedFields: ['date', 'place'],
    suggestedCaption: '📅 So, 13. Dez · 18:00 Uhr\n\nKakao Zeremonie',
    outdatedAt: new Date('2026-11-25T10:00:00Z'),
  };

  it('is hidden without outdated posts', () => {
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Neu', status: 'pending' }];
    renderReviewTab();
    expect(screen.queryByTestId('review-section-instagram-outdated')).not.toBeInTheDocument();
  });

  it('lists the post with changed fields, new caption, link and how-to, even with nothing else to review', () => {
    mockOutdated.posts = [outdatedPost];
    renderReviewTab();
    expect(screen.queryByTestId('review-empty-state')).not.toBeInTheDocument();
    const item = screen.getByTestId('review-instagram-post-e1');
    expect(item).toHaveTextContent('Kakao Zeremonie');
    expect(screen.getByTestId('review-instagram-fields')).toHaveTextContent(
      'Geändert: Datum, Adresse'
    );
    expect(screen.getByTestId('review-instagram-caption')).toHaveValue(
      outdatedPost.suggestedCaption
    );
    expect(screen.getByTestId('review-instagram-open')).toHaveAttribute(
      'href',
      'https://www.instagram.com/p/abc/'
    );
    expect(item).toHaveTextContent('„Bearbeiten“');
    expect(screen.queryByTestId('review-instagram-pending-comment')).not.toBeInTheDocument();
    // A Super-Admin reads all regions.
    expect(mockOutdated.args).toEqual([true, null]);
  });

  it('shows the comment that is written under the post after "Erledigt"', () => {
    mockOutdated.posts = [
      { ...outdatedPost, pendingUpdateComment: 'Update: Neuer Ort: Spielboden, Dornbirn' },
    ];
    renderReviewTab();
    expect(screen.getByTestId('review-instagram-pending-comment')).toHaveTextContent(
      'Nach „Erledigt“ erscheint dieser Kommentar unter dem Post: „Update: Neuer Ort: Spielboden, Dornbirn“'
    );
  });

  it('a moderator only subscribes to her regions', () => {
    mockAuth.current = {
      user: { uid: 'mod-uid' },
      role: 'RegionModerator',
      staffRegionIds: ['tirol'],
    };
    renderReviewTab();
    expect(mockOutdated.args).toEqual([true, 'tirol']);
  });

  it('copies the new caption', async () => {
    mockOutdated.posts = [outdatedPost];
    renderReviewTab();
    fireEvent.click(screen.getByTestId('review-instagram-copy'));
    await waitFor(() =>
      expect(screen.getByTestId('review-instagram-copy')).toHaveTextContent('Kopiert')
    );
    expect(mockCopy).toHaveBeenCalledWith(outdatedPost.suggestedCaption);
  });

  it('"Erledigt" calls markInstagramPostUpdated for the event', async () => {
    mockOutdated.posts = [outdatedPost];
    renderReviewTab();
    fireEvent.click(screen.getByTestId('review-instagram-done'));
    await waitFor(() => expect(mockCallable.fn).toHaveBeenCalledWith({ eventId: 'e1' }));
    expect(mockCallable.name).toBe('markInstagramPostUpdated');
  });

  it('shows an error when "Erledigt" fails', async () => {
    mockOutdated.posts = [outdatedPost];
    mockCallable.fn.mockRejectedValueOnce(new Error('permission-denied'));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderReviewTab();
    fireEvent.click(screen.getByTestId('review-instagram-done'));
    expect(await screen.findByRole('alert')).toHaveTextContent('nicht geklappt');
    expect(screen.getByTestId('review-instagram-done')).not.toBeDisabled();
    consoleError.mockRestore();
  });
});
