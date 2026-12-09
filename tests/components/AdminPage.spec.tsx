import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import AdminPage from '../../src/pages/AdminPage';
import { ViewAsContext } from '../../src/hooks/useViewAs';

const mockAuth = vi.hoisted(() => ({
  user: { uid: 'test-uid' } as { uid: string } | null,
  role: 'User',
  staffRegionIds: [] as string[],
  loading: false,
}));

const mockUseUnread = vi.hoisted(() => ({
  count: 0,
  loading: false,
}));

const mockUseEventsWithMessages = vi.hoisted(() => ({
  events: [] as Array<{ id: string; title: string; date: string; slug?: string }>,
  unreadCountByEvent: {} as Record<string, number>,
  hasMessagesByEvent: {} as Record<string, boolean>,
  inKlaerungAuthorNameByEvent: {} as Record<string, string | null>,
  loading: false,
}));

const mockUseHasMessages = vi.hoisted(() => ({
  hasMessages: false,
  loading: false,
}));

const mockUseUnreadFeedbackCount = vi.hoisted(() => ({
  count: 0,
  loading: false,
}));

const mockUseHasFeedback = vi.hoisted(() => ({
  hasFeedback: false,
  loading: false,
}));

const mockUseTrashedCount = vi.hoisted(() => ({
  count: 0,
  loading: false,
}));

const mockUseHelpers = vi.hoisted(() => ({
  helpers: [] as Array<{ id: string; name: string }>,
  loading: false,
  error: null as string | null,
  canEdit: true,
  addHelper: vi.fn(),
  updateHelper: vi.fn(),
  deleteHelper: vi.fn(),
  reorderHelpers: vi.fn(),
}));

const mockUseDonors = vi.hoisted(() => ({
  donors: [] as Array<{ id: string; name?: string | null }>,
  loading: false,
  error: null as string | null,
  isAdmin: true,
  addDonor: vi.fn(),
  updateDonor: vi.fn(),
  deleteDonor: vi.fn(),
  reorderDonors: vi.fn(),
}));

const mockUseEvents = vi.hoisted(() => ({
  events: [] as Array<{ id: string; title: string; status?: string }>,
  loading: false,
  deleteEvent: vi.fn(),
  updateEvent: vi.fn(),
  duplicateEvent: vi.fn(),
  submitForReview: vi.fn(),
  revertToDraft: vi.fn(),
}));

const mockUsePendingEvents = vi.hoisted(() => ({
  pendingEvents: [] as Array<{ id: string; title: string }>,
  loading: false,
  approveEvent: vi.fn(),
}));

const mockUseAllEvents = vi.hoisted(() => ({
  events: [] as Array<{ id: string; title: string; status?: string }>,
  loading: false,
  error: null as string | null,
}));

const mockUseEventById = vi.hoisted(() => ({
  event: null as null | {
    id: string;
    title: string;
    slug?: string | null;
    status?: string;
  },
  loading: false,
  error: null as string | null,
}));

const mockReview = vi.hoisted(() => ({
  count: 0,
  newIds: [] as string[],
  markSeen: vi.fn(async () => {}),
}));

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => mockAuth,
}));

vi.mock('../../src/hooks/useReviewNotifications', () => ({
  useReviewNotifications: (_uid: string, enabled: boolean) =>
    enabled ? mockReview : { count: 0, newIds: [], markSeen: mockReview.markSeen },
}));

vi.mock('../../src/hooks/useUnreadMessageCount', () => ({
  useUnreadMessageCount: () => mockUseUnread,
  useHasMessages: () => mockUseHasMessages,
}));

vi.mock('../../src/hooks/useEvents', () => ({
  useEvents: () => mockUseEvents,
  usePendingEvents: () => mockUsePendingEvents,
  useEventById: () => mockUseEventById,
  useAllEvents: () => mockUseAllEvents,
}));
vi.mock('../../src/hooks/useEventsWithMessages', () => ({
  useEventsWithMessages: () => mockUseEventsWithMessages,
}));
vi.mock('../../src/hooks/useFeedbackList', () => ({
  useUnreadFeedbackCount: () => mockUseUnreadFeedbackCount,
  useHasFeedback: () => mockUseHasFeedback,
}));
vi.mock('../../src/hooks/useTrashedEventsCount', () => ({
  useTrashedEventsCount: () => mockUseTrashedCount,
}));
vi.mock('../../src/hooks/useHelpers', () => ({
  useHelpers: () => mockUseHelpers,
}));
vi.mock('../../src/hooks/useDonors', () => ({
  useDonors: () => mockUseDonors,
}));
vi.mock('../../src/components/ModerationTab', () => ({
  default: () => <div data-testid="moderation-tab-stub">Moderation</div>,
}));
vi.mock('../../src/components/ModerationLogTab', () => ({
  default: () => <div data-testid="moderation-log-tab-stub">Protokoll</div>,
}));
vi.mock('../../src/components/FunFactsTab', () => ({
  default: () => <div data-testid="funfacts-tab-stub">Fun Facts</div>,
}));
vi.mock('../../src/components/RegionsTab', () => ({
  default: () => <div data-testid="regions-tab-stub">Regionen</div>,
}));
vi.mock('../../src/components/ImportTab', () => ({
  default: () => <div data-testid="import-tab-stub">Import</div>,
}));
const mockTeamNotes = vi.hoisted(() => ({ unread: 0 }));
vi.mock('../../src/hooks/useStaffNotifications', () => ({
  useStaffNotifications: (_uid: string, enabled: boolean) => ({
    unreadCount: enabled ? mockTeamNotes.unread : 0,
  }),
}));
vi.mock('../../src/components/StaffNotificationsTab', () => ({
  default: () => <div data-testid="team-tab-stub">Team-Hinweise</div>,
}));
vi.mock('../../src/components/MembersTab', () => ({
  default: () => <div data-testid="members-tab-stub">Mitglieder</div>,
}));

function renderAdmin(initialEntries: string[] = ['/admin']) {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/new" element={<div>New Event Page</div>} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>
  );
}

beforeEach(() => {
  mockAuth.user = { uid: 'test-uid' };
  mockAuth.role = 'User';
  mockAuth.staffRegionIds = [];
  mockAuth.loading = false;
  mockUseUnread.count = 0;
  mockUseUnread.loading = false;
  mockUseHasMessages.hasMessages = false;
  mockUseHasMessages.loading = false;
  mockUseEventsWithMessages.events = [];
  mockUseEventsWithMessages.unreadCountByEvent = {};
  mockUseEventsWithMessages.hasMessagesByEvent = {};
  mockUseEventsWithMessages.inKlaerungAuthorNameByEvent = {};
  mockUseEventsWithMessages.loading = false;
  mockUseUnreadFeedbackCount.count = 0;
  mockUseUnreadFeedbackCount.loading = false;
  mockUseHasFeedback.hasFeedback = false;
  mockUseHasFeedback.loading = false;
  mockUseTrashedCount.count = 0;
  mockUseTrashedCount.loading = false;
  mockUseEvents.events = [];
  mockUseEvents.loading = false;
  mockUsePendingEvents.pendingEvents = [];
  mockUsePendingEvents.loading = false;
  mockReview.count = 0;
  mockReview.newIds = [];
  mockReview.markSeen.mockClear();
  mockUseEventById.event = null;
  mockUseEventById.loading = false;
  mockUseEventById.error = null;
  mockUseAllEvents.events = [];
  mockUseAllEvents.loading = false;
  mockUseAllEvents.error = null;
  mockUseHelpers.helpers = [];
  mockUseHelpers.loading = false;
  mockUseHelpers.error = null;
  mockUseDonors.donors = [];
  mockUseDonors.loading = false;
  mockUseDonors.error = null;
  mockTeamNotes.unread = 0;
});

describe('AdminPage tabs (zejdjTnm)', () => {
  it('renders the Events tab by default', () => {
    renderAdmin();
    expect(screen.getByTestId('admin-tab-events')).toBeInTheDocument();
  });

  it('hides the Messages tab when there are no messages', () => {
    mockUseHasMessages.hasMessages = false;
    renderAdmin();
    expect(screen.queryByTestId('admin-tab-messages')).not.toBeInTheDocument();
  });

  it('shows the Messages tab when there are messages', () => {
    mockUseHasMessages.hasMessages = true;
    renderAdmin();
    expect(screen.getByTestId('admin-tab-messages')).toBeInTheDocument();
  });

  it('shows the Events tab content by default', () => {
    renderAdmin();
    const eventsPanel = document.getElementById('admin-tab-events');
    expect(eventsPanel).not.toHaveAttribute('hidden');
  });

  it('activates the Messages tab when ?tab=messages is in the URL and there are messages', () => {
    mockUseHasMessages.hasMessages = true;
    renderAdmin(['/admin?tab=messages']);
    const eventsPanel = document.getElementById('admin-tab-events');
    const messagesPanel = document.getElementById('admin-tab-messages');
    expect(eventsPanel).toHaveAttribute('hidden');
    expect(messagesPanel).not.toHaveAttribute('hidden');
    expect(screen.getByTestId('admin-tab-messages')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('admin-tab-events')).toHaveAttribute('aria-selected', 'false');
  });

  it('falls back to the Events tab for unknown tab values', () => {
    renderAdmin(['/admin?tab=unknown']);
    const eventsPanel = document.getElementById('admin-tab-events');
    expect(eventsPanel).not.toHaveAttribute('hidden');
    expect(screen.getByTestId('admin-tab-events')).toHaveAttribute('aria-selected', 'true');
  });

  it('falls back to the Events tab when ?tab=messages is requested but no messages exist', () => {
    mockUseHasMessages.hasMessages = false;
    renderAdmin(['/admin?tab=messages']);
    const eventsPanel = document.getElementById('admin-tab-events');
    expect(eventsPanel).not.toHaveAttribute('hidden');
    expect(screen.getByTestId('admin-tab-events')).toHaveAttribute('aria-selected', 'true');
  });

  it('shows a badge on the Nachrichten tab when unread count > 0', () => {
    mockUseHasMessages.hasMessages = true;
    mockUseUnread.count = 5;
    renderAdmin();
    const badge = screen.getByTestId('admin-tab-messages-badge');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('5');
  });

  it('caps the tab badge at 9+ when unread count is very high', () => {
    mockUseHasMessages.hasMessages = true;
    mockUseUnread.count = 42;
    renderAdmin();
    expect(screen.getByTestId('admin-tab-messages-badge')).toHaveTextContent('9+');
  });

  it('does not show the tab badge when there are no unread messages', () => {
    mockUseHasMessages.hasMessages = true;
    mockUseUnread.count = 0;
    renderAdmin();
    expect(screen.queryByTestId('admin-tab-messages-badge')).not.toBeInTheDocument();
  });
});

describe('AdminPage Entwürfe tab (Bslx5TQW)', () => {
  it('hides the Entwürfe tab when there are no drafts', () => {
    mockUseEvents.events = [];
    renderAdmin();
    expect(screen.queryByTestId('admin-tab-drafts')).not.toBeInTheDocument();
  });

  it('shows the Entwürfe tab when drafts exist', () => {
    mockUseEvents.events = [{ id: 'd1', title: 'Draft 1', status: 'draft' }];
    renderAdmin();
    expect(screen.getByTestId('admin-tab-drafts')).toBeInTheDocument();
    expect(screen.getByTestId('admin-tab-drafts')).toHaveTextContent('Entwürfe');
  });

  it('activates the Entwürfe tab when ?tab=drafts is in the URL', () => {
    mockUseEvents.events = [{ id: 'd1', title: 'Draft 1', status: 'draft' }];
    renderAdmin(['/admin?tab=drafts']);
    const draftsPanel = document.getElementById('admin-tab-drafts');
    const eventsPanel = document.getElementById('admin-tab-events');
    expect(draftsPanel).not.toHaveAttribute('hidden');
    expect(eventsPanel).toHaveAttribute('hidden');
    expect(screen.getByTestId('admin-tab-drafts')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('admin-tab-events')).toHaveAttribute('aria-selected', 'false');
  });

  it('falls back to the Events tab when ?tab=drafts is requested but no drafts exist', () => {
    mockUseEvents.events = [];
    renderAdmin(['/admin?tab=drafts']);
    const eventsPanel = document.getElementById('admin-tab-events');
    expect(eventsPanel).not.toHaveAttribute('hidden');
    expect(screen.getByTestId('admin-tab-events')).toHaveAttribute('aria-selected', 'true');
  });

  it('shows a badge with the draft count when drafts exist', () => {
    mockUseEvents.events = [
      { id: 'd1', title: 'Draft 1', status: 'draft' },
      { id: 'd2', title: 'Draft 2', status: 'draft' },
      { id: 'a1', title: 'Approved', status: 'approved' },
    ];
    renderAdmin();
    const badge = screen.getByTestId('admin-tab-drafts-badge');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('2');
  });

  it('caps the drafts badge at 9+', () => {
    mockUseEvents.events = Array.from({ length: 12 }, (_, i) => ({
      id: `d${i}`,
      title: `Draft ${i}`,
      status: 'draft',
    }));
    renderAdmin();
    expect(screen.getByTestId('admin-tab-drafts-badge')).toHaveTextContent('9+');
  });

  it('does NOT show the drafts badge when there are no drafts', () => {
    mockUseEvents.events = [{ id: 'a1', title: 'Approved', status: 'approved' }];
    renderAdmin();
    expect(screen.queryByTestId('admin-tab-drafts-badge')).not.toBeInTheDocument();
  });
});

describe('AdminPage Feedback tab (admin only)', () => {
  it('does not show the Feedback tab for non-admin users', () => {
    mockAuth.role = 'User';
    mockUseHasFeedback.hasFeedback = true;
    renderAdmin();
    expect(screen.queryByTestId('admin-tab-feedback')).not.toBeInTheDocument();
  });

  it('does not show the Feedback tab for admins when there is no feedback', () => {
    mockAuth.role = 'Admin';
    mockUseHasFeedback.hasFeedback = false;
    renderAdmin();
    expect(screen.queryByTestId('admin-tab-feedback')).not.toBeInTheDocument();
  });

  it('shows the Feedback tab for admins when there is feedback', () => {
    mockAuth.role = 'Admin';
    mockUseHasFeedback.hasFeedback = true;
    renderAdmin();
    expect(screen.getByTestId('admin-tab-feedback')).toBeInTheDocument();
    expect(screen.getByTestId('admin-tab-feedback')).toHaveTextContent('Feedback');
  });
});

describe('AdminPage Papierkorb tab', () => {
  it('hides the Papierkorb tab when there are no trashed events', () => {
    mockUseTrashedCount.count = 0;
    renderAdmin();
    expect(screen.queryByTestId('admin-tab-trash')).not.toBeInTheDocument();
  });

  it('shows the Papierkorb tab when there are trashed events', () => {
    mockUseTrashedCount.count = 2;
    renderAdmin();
    expect(screen.getByTestId('admin-tab-trash')).toBeInTheDocument();
    expect(screen.getByTestId('admin-tab-trash')).toHaveTextContent('Papierkorb');
  });
});

describe('AdminPage Helfer tab (5dlVbOmf)', () => {
  it('hides the Helfer tab for organizers', () => {
    mockAuth.role = 'User';
    renderAdmin();
    expect(screen.queryByTestId('admin-tab-helpers')).not.toBeInTheDocument();
  });

  it('shows the Helfer tab for admins', () => {
    mockAuth.role = 'Admin';
    renderAdmin();
    expect(screen.getByTestId('admin-tab-helpers')).toBeInTheDocument();
    expect(screen.getByTestId('admin-tab-helpers')).toHaveTextContent('Helfer');
  });

  it('activates the Helfer tab when ?tab=helpers is in the URL', () => {
    mockAuth.role = 'Admin';
    renderAdmin(['/admin?tab=helpers']);
    expect(screen.getByTestId('admin-tab-helpers')).toHaveAttribute('aria-selected', 'true');
    const eventsPanel = document.getElementById('admin-tab-events');
    expect(eventsPanel).toHaveAttribute('hidden');
  });
});

describe('AdminPage Spender tab (5dlVbOmf)', () => {
  it('hides the Spender tab for non-admin users', () => {
    mockAuth.role = 'User';
    renderAdmin();
    expect(screen.queryByTestId('admin-tab-donors')).not.toBeInTheDocument();
  });

  it('shows the Spender tab for admins', () => {
    mockAuth.role = 'Admin';
    renderAdmin();
    expect(screen.getByTestId('admin-tab-donors')).toBeInTheDocument();
    expect(screen.getByTestId('admin-tab-donors')).toHaveTextContent('Spender');
  });

  it('activates the Spender tab when ?tab=donors is in the URL', () => {
    mockAuth.role = 'Admin';
    renderAdmin(['/admin?tab=donors']);
    expect(screen.getByTestId('admin-tab-donors')).toHaveAttribute('aria-selected', 'true');
    const eventsPanel = document.getElementById('admin-tab-events');
    expect(eventsPanel).toHaveAttribute('hidden');
  });
});

describe('AdminPage Review tab (dUWoE5vu)', () => {
  it('hides the Review tab for non-admin users', () => {
    mockAuth.role = 'User';
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Pending', status: 'pending' }];
    renderAdmin();
    expect(screen.queryByTestId('admin-tab-review')).not.toBeInTheDocument();
  });

  it('shows the Review tab for admins even when there are no pending events', () => {
    mockAuth.role = 'Admin';
    mockUsePendingEvents.pendingEvents = [];
    renderAdmin();
    expect(screen.getByTestId('admin-tab-review')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-tab-review-badge')).not.toBeInTheDocument();
  });

  it('shows the Review tab for admins when there are pending events', () => {
    mockAuth.role = 'Admin';
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Pending One', status: 'pending' }];
    renderAdmin();
    expect(screen.getByTestId('admin-tab-review')).toBeInTheDocument();
    expect(screen.getByTestId('admin-tab-review')).toHaveTextContent('Review');
  });

  it('shows a badge with the number of NEW events on the Review tab', () => {
    mockAuth.role = 'Admin';
    mockUsePendingEvents.pendingEvents = [
      { id: 'p1', title: 'Pending One', status: 'pending' },
      { id: 'p2', title: 'Pending Two', status: 'pending' },
    ];
    mockReview.count = 1;
    renderAdmin();
    expect(screen.getByTestId('admin-tab-review-badge')).toHaveTextContent('1');
    // The group shows the sum of its tabs.
    expect(screen.getByTestId('admin-group-events-group-badge')).toHaveTextContent('1');
  });

  it('shows no Review badge for events this account has already seen, even if they still wait', () => {
    mockAuth.role = 'Admin';
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Pending One', status: 'pending' }];
    mockReview.count = 0;
    renderAdmin();
    expect(screen.queryByTestId('admin-tab-review-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-group-events-group-badge')).not.toBeInTheDocument();
  });

  it('opening Review marks its news as seen; other tabs do not', () => {
    mockAuth.role = 'Admin';
    mockReview.count = 2;
    const { unmount } = renderAdmin();
    expect(mockReview.markSeen).not.toHaveBeenCalled();
    unmount();
    renderAdmin(['/admin?tab=review']);
    expect(mockReview.markSeen).toHaveBeenCalled();
  });

  it('caps the Review tab badge at 9+', () => {
    mockAuth.role = 'Admin';
    mockReview.count = 15;
    renderAdmin();
    expect(screen.getByTestId('admin-tab-review-badge')).toHaveTextContent('9+');
  });

  it('activates the Review tab when ?tab=review is in the URL and pending events exist', () => {
    mockAuth.role = 'Admin';
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Pending One', status: 'pending' }];
    renderAdmin(['/admin?tab=review']);
    const reviewPanel = document.getElementById('admin-tab-review');
    const eventsPanel = document.getElementById('admin-tab-events');
    expect(reviewPanel).not.toHaveAttribute('hidden');
    expect(eventsPanel).toHaveAttribute('hidden');
    expect(screen.getByTestId('admin-tab-review')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('admin-tab-events')).toHaveAttribute('aria-selected', 'false');
  });

  it('activates the Review tab when ?tab=review is requested but no pending events exist', () => {
    mockAuth.role = 'Admin';
    mockUsePendingEvents.pendingEvents = [];
    renderAdmin(['/admin?tab=review']);
    const eventsPanel = document.getElementById('admin-tab-events');
    expect(eventsPanel).toHaveAttribute('hidden');
    expect(screen.getByTestId('admin-tab-review')).toHaveAttribute('aria-selected', 'true');
  });
});

describe('AdminPage EventStatusMismatchBanner (hehX4tTc)', () => {
  it('does not show the banner when no event id is in the URL hash', () => {
    mockAuth.role = 'Admin';
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Pending', status: 'pending' }];
    mockUseEventById.event = { id: 'p1', title: 'Pending', status: 'pending' };
    renderAdmin(['/admin?tab=review']);
    expect(screen.queryByTestId('event-status-mismatch-banner')).not.toBeInTheDocument();
  });

  it('does not show the banner when the event is still pending', () => {
    mockAuth.role = 'Admin';
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Pending', status: 'pending' }];
    mockUseEventById.event = { id: 'p1', title: 'Pending', status: 'pending' };
    renderAdmin(['/admin?tab=review#p1']);
    expect(screen.queryByTestId('event-status-mismatch-banner')).not.toBeInTheDocument();
  });

  it('shows an "approved" banner with a link to the public event page when the event was approved in the meantime', () => {
    mockAuth.role = 'Admin';
    mockUsePendingEvents.pendingEvents = [];
    mockUseEventById.event = {
      id: 'p1',
      title: 'Yoga Workshop',
      slug: 'yoga-workshop',
      status: 'approved',
    };
    renderAdmin(['/admin?tab=review#p1']);
    const banner = screen.getByTestId('event-status-mismatch-banner');
    expect(banner).toBeInTheDocument();
    expect(banner.dataset.status).toBe('approved');
    expect(banner).toHaveTextContent('bereits freigegeben');
    expect(banner).toHaveTextContent('Yoga Workshop');
    const eventLink = banner.querySelector('a[href="/event/yoga-workshop"]');
    expect(eventLink).toBeInTheDocument();
    expect(eventLink).toHaveTextContent('Event ansehen');
    expect(banner.querySelector('a[href="/admin"]')).toBeInTheDocument();
  });

  it('shows a "trashed" banner with a link to the Papierkorb tab', () => {
    mockAuth.role = 'Admin';
    mockUseTrashedCount.count = 1;
    mockUsePendingEvents.pendingEvents = [];
    mockUseEventById.event = {
      id: 'p1',
      title: 'Yoga Workshop',
      slug: 'yoga-workshop',
      status: 'trashed',
    };
    renderAdmin(['/admin?tab=review#p1']);
    const banner = screen.getByTestId('event-status-mismatch-banner');
    expect(banner).toBeInTheDocument();
    expect(banner.dataset.status).toBe('trashed');
    expect(banner).toHaveTextContent('Papierkorb');
    const papierkorbLink = banner.querySelector('a[href="/admin?tab=trash"]');
    expect(papierkorbLink).toBeInTheDocument();
    expect(papierkorbLink).toHaveTextContent('Zum Papierkorb');
  });

  it('shows a "draft" banner with a link to the Entwürfe tab when the event was reverted to draft', () => {
    mockAuth.role = 'Admin';
    mockUseEvents.events = [{ id: 'p1', title: 'Yoga Workshop', status: 'draft' }];
    mockUsePendingEvents.pendingEvents = [];
    mockUseEventById.event = {
      id: 'p1',
      title: 'Yoga Workshop',
      slug: 'yoga-workshop',
      status: 'draft',
    };
    renderAdmin(['/admin?tab=review#p1']);
    const banner = screen.getByTestId('event-status-mismatch-banner');
    expect(banner).toBeInTheDocument();
    expect(banner.dataset.status).toBe('draft');
    expect(banner).toHaveTextContent('Entwurf');
    const draftsLink = banner.querySelector('a[href="/admin?tab=drafts"]');
    expect(draftsLink).toBeInTheDocument();
    expect(draftsLink).toHaveTextContent('Zu den Entwürfen');
  });

  it('shows a "missing" banner when the event no longer exists', () => {
    mockAuth.role = 'Admin';
    mockUsePendingEvents.pendingEvents = [];
    mockUseEventById.event = null;
    renderAdmin(['/admin?tab=review#deleted-id']);
    const banner = screen.getByTestId('event-status-mismatch-banner');
    expect(banner).toBeInTheDocument();
    expect(banner.dataset.status).toBe('missing');
    expect(banner).toHaveTextContent('nicht gefunden');
    expect(banner.querySelector('a[href="/admin"]')).toBeInTheDocument();
  });

  it('does not render anything while the event lookup is still loading', () => {
    mockAuth.role = 'Admin';
    mockUsePendingEvents.pendingEvents = [];
    mockUseEventById.event = null;
    mockUseEventById.loading = true;
    renderAdmin(['/admin?tab=review#p1']);
    expect(screen.queryByTestId('event-status-mismatch-banner')).not.toBeInTheDocument();
  });

  it('hides the banner and clears the hash when the dismiss button is clicked', async () => {
    mockAuth.role = 'Admin';
    mockUsePendingEvents.pendingEvents = [];
    mockUseEventById.event = {
      id: 'p1',
      title: 'Yoga Workshop',
      slug: 'yoga-workshop',
      status: 'approved',
    };
    renderAdmin(['/admin?tab=review#p1']);
    const banner = screen.getByTestId('event-status-mismatch-banner');
    expect(banner).toBeInTheDocument();
    const dismiss = screen.getByTestId('event-status-mismatch-banner-dismiss');
    await dismiss.click();
    expect(screen.queryByTestId('event-status-mismatch-banner')).not.toBeInTheDocument();
  });
});

describe('AdminPage access per role', () => {
  const SUPER_ADMIN_ONLY = [
    'admin-tab-categories',
    'admin-tab-theme',
    'admin-tab-donors',
    'admin-tab-instagram',
    'admin-tab-analytics',
    'admin-tab-moderation',
    'admin-tab-protokoll',
    'admin-tab-regions',
    'admin-tab-funfacts',
  ];

  function asModerator(regionIds = ['tirol']) {
    mockAuth.role = 'RegionModerator';
    mockAuth.staffRegionIds = regionIds;
  }

  it('Super-Admin sees every area including the Moderation tab', () => {
    mockAuth.role = 'Admin';
    mockUseHasFeedback.hasFeedback = true;
    renderAdmin();
    for (const id of [
      ...SUPER_ADMIN_ONLY,
      'admin-tab-review',
      'admin-tab-members',
      'admin-tab-helpers',
      'admin-tab-feedback',
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });

  it('Super-Admin opens the Moderation tab by URL', () => {
    mockAuth.role = 'Admin';
    renderAdmin(['/admin?tab=moderation']);
    expect(screen.getByTestId('admin-tab-moderation')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('moderation-tab-stub')).toBeInTheDocument();
  });

  it('moderator sees Review, Mitglieder and Helfer but none of the Super-Admin areas', () => {
    asModerator();
    mockUseHasFeedback.hasFeedback = true;
    mockUseHasMessages.hasMessages = true;
    mockUseTrashedCount.count = 1;
    renderAdmin();
    for (const id of [
      'admin-tab-events',
      'admin-tab-review',
      'admin-tab-members',
      'admin-tab-helpers',
      'admin-tab-messages',
      'admin-tab-trash',
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    for (const id of [...SUPER_ADMIN_ONLY, 'admin-tab-feedback']) {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    }
  });

  it('moderator gets the new events of her queue on the Review tab', () => {
    asModerator();
    mockUsePendingEvents.pendingEvents = [{ id: 'p1', title: 'Yoga Innsbruck' }];
    mockReview.count = 1;
    renderAdmin();
    expect(screen.getByTestId('admin-tab-review-badge')).toHaveTextContent('1');
  });

  it.each([
    'categories',
    'theme',
    'instagram',
    'analytics',
    'feedback',
    'donors',
    'moderation',
    'protokoll',
    'regions',
    'import',
    'funfacts',
  ])('moderator opening ?tab=%s directly gets "Kein Zugriff", not the content', (tab) => {
    asModerator();
    mockUseHasFeedback.hasFeedback = true;
    renderAdmin([`/admin?tab=${tab}`]);
    expect(screen.getByTestId('no-access')).toHaveTextContent('Kein Zugriff');
    expect(document.getElementById('admin-tab-events')).toHaveAttribute('hidden');
    expect(screen.queryByTestId('moderation-tab-stub')).not.toBeInTheDocument();
    expect(screen.queryByTestId('moderation-log-tab-stub')).not.toBeInTheDocument();
    expect(screen.queryByTestId('regions-tab-stub')).not.toBeInTheDocument();
    expect(screen.queryByTestId('funfacts-tab-stub')).not.toBeInTheDocument();
  });

  it('Super-Admin opens Fun Facts under Dashboard & Einstellungen', () => {
    mockAuth.role = 'Admin';
    renderAdmin(['/admin?tab=funfacts']);
    expect(screen.getByTestId('admin-group-menu-settings')).toContainElement(
      screen.getByTestId('admin-tab-funfacts')
    );
    expect(screen.getByTestId('admin-tab-funfacts')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('funfacts-tab-stub')).toBeInTheDocument();
  });

  it('organizers get "Kein Zugriff" for Fun Facts', () => {
    mockAuth.role = 'User';
    renderAdmin(['/admin?tab=funfacts']);
    expect(screen.getByTestId('no-access')).toBeInTheDocument();
    expect(screen.queryByTestId('funfacts-tab-stub')).not.toBeInTheDocument();
  });

  it('Super-Admin opens the Protokoll tab by URL', () => {
    mockAuth.role = 'Admin';
    renderAdmin(['/admin?tab=protokoll']);
    expect(screen.getByTestId('admin-tab-protokoll')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('moderation-log-tab-stub')).toBeInTheDocument();
  });

  it('team notes: moderators and Super-Admins get the tab with its badge, organizers do not', () => {
    asModerator();
    mockTeamNotes.unread = 2;
    const { unmount } = renderAdmin(['/admin?tab=team']);
    expect(screen.getByTestId('admin-tab-team')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('admin-tab-team-badge')).toHaveTextContent('2');
    expect(screen.getByTestId('team-tab-stub')).toBeInTheDocument();
    unmount();

    mockAuth.role = 'Admin';
    mockAuth.staffRegionIds = [];
    const admin = renderAdmin(['/admin?tab=team']);
    expect(screen.getByTestId('team-tab-stub')).toBeInTheDocument();
    admin.unmount();

    mockAuth.role = 'User';
    renderAdmin(['/admin?tab=team']);
    expect(screen.getByTestId('no-access')).toBeInTheDocument();
    expect(screen.queryByTestId('team-tab-stub')).not.toBeInTheDocument();
  });

  it('Super-Admin opens the Regionen tab by URL', () => {
    mockAuth.role = 'Admin';
    renderAdmin(['/admin?tab=regions']);
    expect(screen.getByTestId('admin-tab-regions')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('regions-tab-stub')).toBeInTheDocument();
  });

  it('a moderator doc without a valid region grants nothing', () => {
    asModerator(['atlantis']);
    renderAdmin(['/admin?tab=review']);
    expect(screen.queryByTestId('admin-tab-review')).not.toBeInTheDocument();
    expect(screen.getByTestId('no-access')).toBeInTheDocument();
  });

  it('organizer sees only her own areas and is blocked from staff tabs by URL', () => {
    mockAuth.role = 'User';
    renderAdmin(['/admin?tab=members']);
    expect(screen.queryByTestId('admin-tab-review')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-tab-members')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-tab-moderation')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-tab-regions')).not.toBeInTheDocument();
    expect(screen.getByTestId('no-access')).toBeInTheDocument();
    expect(screen.queryByTestId('members-tab-stub')).not.toBeInTheDocument();
  });

  it('waits for the role before deciding about a blocked tab', () => {
    mockAuth.role = null as unknown as string;
    mockAuth.loading = true;
    renderAdmin(['/admin?tab=categories']);
    expect(screen.queryByTestId('no-access')).not.toBeInTheDocument();
    expect(document.querySelector('.loading-spinner')).toBeTruthy();
  });
});

describe('AdminPage tab groups', () => {
  it('groups the admin tabs into the four drop-down menus', () => {
    mockAuth.role = 'Admin';
    renderAdmin();
    for (const [group, tabs] of Object.entries({
      'events-group': ['events', 'review'],
      community: ['members', 'helpers', 'donors', 'categories'],
      communication: ['chat', 'instagram', 'mailgun'],
      settings: ['analytics', 'theme'],
    })) {
      const menu = screen.getByTestId(`admin-group-menu-${group}`);
      for (const tab of tabs) {
        expect(menu).toContainElement(screen.getByTestId(`admin-tab-${tab}`));
      }
    }
  });

  it('opens a menu on click and closes it after choosing an entry', () => {
    mockAuth.role = 'Admin';
    renderAdmin();
    const toggle = screen.getByTestId('admin-group-community');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByTestId('admin-tab-helpers'));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('admin-tab-helpers')).toHaveAttribute('aria-selected', 'true');
  });

  it('shows the red signal on the group as well as on the entry', () => {
    mockAuth.role = 'Admin';
    mockUsePendingEvents.pendingEvents = [{ id: 'a', title: 'A' }];
    mockReview.count = 1;
    mockUseHasMessages.hasMessages = true;
    mockUseUnread.count = 2;
    renderAdmin();
    expect(screen.getByTestId('admin-tab-review-badge')).toHaveTextContent('1');
    expect(screen.getByTestId('admin-group-events-group-badge')).toHaveTextContent('1');
    expect(screen.getByTestId('admin-tab-messages-badge')).toHaveTextContent('2');
    expect(screen.getByTestId('admin-group-communication-badge')).toHaveTextContent('2');
  });

  it('hides a group whose entries are all hidden', () => {
    mockAuth.role = 'User';
    renderAdmin();
    expect(screen.queryByTestId('admin-group-community')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-group-settings')).not.toBeInTheDocument();
  });
});

describe('AdminPage inside "Ansicht als …" (read only)', () => {
  function renderViewAs(
    subject: { role: string | null; regionIds?: string[] },
    initialEntries: string[] = ['/admin/ansicht/member-uid']
  ) {
    const value = {
      uid: 'member-uid',
      role: subject.role,
      regionIds: subject.regionIds ?? [],
      displayName: 'Mia',
      readOnly: true,
    };
    return render(
      <HelmetProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <Routes>
            <Route
              path="/admin/ansicht/:uid"
              element={
                <ViewAsContext.Provider value={value}>
                  <AdminPage />
                </ViewAsContext.Provider>
              }
            />
          </Routes>
        </MemoryRouter>
      </HelmetProvider>
    );
  }

  beforeEach(() => {
    // The viewer is a Super-Admin; the tabs must follow the member, not her.
    mockAuth.role = 'Admin';
  });

  it('shows the tabs of an ordinary member, not those of the Super-Admin', () => {
    mockUseHasMessages.hasMessages = true;
    renderViewAs({ role: null });
    expect(screen.getByTestId('admin-tab-events')).toBeInTheDocument();
    expect(screen.getByTestId('admin-tab-messages')).toBeInTheDocument();
    for (const tab of ['review', 'protokoll', 'members', 'analytics', 'moderation', 'theme']) {
      expect(screen.queryByTestId(`admin-tab-${tab}`)).not.toBeInTheDocument();
    }
  });

  it('lists the tabs of a moderator, but shows only a note instead of staff tools', () => {
    renderViewAs({ role: 'RegionModerator', regionIds: ['tirol'] }, [
      '/admin/ansicht/member-uid?tab=members',
    ]);
    expect(screen.getByTestId('admin-tab-review')).toBeInTheDocument();
    expect(screen.getByTestId('admin-tab-members')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-tab-analytics')).not.toBeInTheDocument();
    expect(screen.queryByTestId('members-tab-stub')).not.toBeInTheDocument();
    expect(screen.getByTestId('view-as-unavailable')).toBeInTheDocument();
  });

  it('offers no "Neues Event" and no action buttons on the events', () => {
    mockUseEvents.events = [
      { id: 'e1', title: 'Yoga', status: 'approved' },
      { id: 'd1', title: 'Entwurf', status: 'draft' },
    ];
    renderViewAs({ role: null });
    expect(screen.queryByRole('link', { name: /Neues Event/ })).not.toBeInTheDocument();
    expect(screen.getAllByLabelText('Ansehen').length).toBeGreaterThan(0);
    for (const label of ['Bearbeiten', 'Event löschen', 'Einreichen', 'Duplizieren']) {
      expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    }
  });

  it("does not read or mark the viewer's own review dot, feedback or team notes", () => {
    mockReview.count = 3;
    mockTeamNotes.unread = 2;
    mockUseHasFeedback.hasFeedback = true;
    renderViewAs({ role: 'RegionModerator', regionIds: ['tirol'] }, [
      '/admin/ansicht/member-uid?tab=review',
    ]);
    expect(mockReview.markSeen).not.toHaveBeenCalled();
    expect(screen.queryByTestId('admin-tab-review-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-tab-team-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-tab-feedback')).not.toBeInTheDocument();
  });
});
