import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, Link, useNavigationType } from 'react-router-dom';
import { arrayUnion, arrayRemove } from 'firebase/firestore';

const mockAuth = vi.hoisted(() => ({
  user: null as { uid: string } | null,
  role: null as string | null,
  loading: false,
}));

const mockFavoriteCount = vi.hoisted(() => ({ count: 3 as number | null, calls: [] as boolean[] }));

vi.mock('../../src/components/ModerationGuidanceNotice', () => ({ default: () => null }));
vi.mock('../../src/hooks/useEventFavoriteCount', () => ({
  useEventFavoriteCount: (_id: string, enabled: boolean) => {
    mockFavoriteCount.calls.push(enabled);
    return enabled ? mockFavoriteCount.count : null;
  },
}));

const mockEvents = vi.hoisted(() => ({
  deleteEvent: vi.fn(async () => {}),
  updateEvent: vi.fn(async () => {}),
  approveEvent: vi.fn(async () => {}),
  unpublishEvent: vi.fn(async () => {}),
}));

const mockFirestoreDoc = vi.hoisted(() => ({
  getDocResult: null as null | { id: string; data: Record<string, unknown> },
}));

const mockOrganizerProfile = vi.hoisted(() => ({
  // Map<uid, profile | null>. When a uid is not present, a default profile is
  // returned so the foreignEvent's organizer (Anna Schmidt) is treated as a
  // known profile. Setting a uid to `null` simulates a missing profile doc.
  profileByUid: new Map<string, { displayName: string; slug: string } | null>(),
}));

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockAuth.user,
    role: mockAuth.role,
    loading: mockAuth.loading,
  }),
}));

const mockAlerts = vi.hoisted(() => ({
  unreadByEvent: {} as Record<string, unknown>,
  markRead: vi.fn(async () => {}),
}));

vi.mock('../../src/hooks/useAdminAlerts', () => ({
  useAdminAlerts: () => mockAlerts,
}));

const mockCalendar = vi.hoisted(() => ({
  requestCalendarFeedToken: vi.fn(async () => 'tok-1'),
  startCalendarDownload: vi.fn(),
}));

vi.mock('../../src/hooks/useCalendarFeedToken', () => mockCalendar);

vi.mock('../../src/hooks/useEvents', () => ({
  useEvents: () => mockEvents,
  // SimilarEvents reads the public list only with two or more active regions.
  usePublicEvents: () => ({ events: [], loading: false, error: null }),
}));

vi.mock('../../src/hooks/useCategoryRegistry', () => ({
  useCategoryRegistry: () => ({
    categories: [],
    colorByName: new Map(),
    nameExists: () => false,
    loading: false,
    error: null,
    isAdmin: false,
    addCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
  }),
}));

vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual('firebase/firestore');
  return {
    ...actual,
    getDoc: async () => {
      if (!mockFirestoreDoc.getDocResult) {
        return { exists: () => false, data: () => ({}) };
      }
      return {
        exists: () => true,
        data: () => mockFirestoreDoc.getDocResult.data,
      };
    },
    getDocs: async () => ({ empty: true, docs: [] }),
    collection: () => ({ type: 'collection' }),
    query: () => ({ type: 'query' }),
    where: () => ({ type: 'where' }),
    onSnapshot: (ref: { id?: string; path?: string }, callback: (snap: unknown) => void) => {
      // Default to "profile exists with matching displayName" when
      // `useOrganizerProfile` subscribes to `users/{uid}/publicProfile/data`.
      // The default profile mirrors foreignEvent (Anna Schmidt) so the
      // organizer-link tests behave the way they used to. Tests that need a
      // missing profile seed `mockOrganizerProfile.profileByUid.set(uid, null)`;
      // tests that need a different profile set one.
      const path = ref?.path || '';
      const match = path.match(/^users\/([^/]+)\/publicProfile\/(.+)$/);
      if (match) {
        const uid = match[1];
        const profile = mockOrganizerProfile.profileByUid.has(uid)
          ? mockOrganizerProfile.profileByUid.get(uid)
          : { displayName: 'Anna Schmidt', slug: 'anna-schmidt' };
        if (profile === null) {
          callback({ exists: () => false, id: 'data', data: () => ({}) });
        } else {
          callback({
            exists: () => true,
            id: 'data',
            data: () => ({ displayName: profile.displayName, slug: profile.slug }),
          });
        }
        return () => {};
      }
      callback({ exists: () => false, data: () => ({}) });
      return () => {};
    },
    doc: (_db: unknown, ...segments: string[]) => ({
      type: 'doc',
      path: segments.join('/'),
      id: segments[segments.length - 1],
    }),
  };
});

vi.mock('../../src/components/EventMessages', () => ({
  default: () => null,
}));

vi.mock('../../src/components/EventHistory', () => ({
  default: () => null,
}));

vi.mock('react-helmet-async', () => ({
  Helmet: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="helmet">{children}</div>
  ),
}));

vi.mock('../../src/lib/firebase', () => ({
  db: {},
}));

vi.mock('../../src/lib/slug', () => ({
  isLegacyId: () => true,
}));

vi.mock('../../src/utils/eventFallbacks', () => ({
  getEventFallbackImage: () => '/hero.jpeg',
}));

const mockGetEventOccurrences = vi.hoisted(() => vi.fn());
const mockGetNextUpcomingOccurrence = vi.hoisted(() => vi.fn());
const mockGetRecurrenceDatesForDetail = vi.hoisted(() => vi.fn());

vi.mock('../../src/utils/eventOccurrences', async () => {
  const actual = await vi.importActual('../../src/utils/eventOccurrences');
  return {
    ...actual,
    getEventOccurrences: (...args) => mockGetEventOccurrences(...args),
    getNextUpcomingOccurrence: (...args) => mockGetNextUpcomingOccurrence(...args),
    getRecurrenceDatesForDetail: (...args) => mockGetRecurrenceDatesForDetail(...args),
    getOccurrenceCount: vi.fn(),
    getRecurrenceLabel: vi.fn(),
  };
});

import EventDetailPage from '../../src/pages/EventDetailPage';
import ScrollToTop from '../../src/components/ScrollToTop';

const foreignEvent = {
  id: 'remote-event-id',
  title: 'Yoga heute',
  slug: 'yoga-heute-yogastudio-dornbirn-20260804',
  date: '2026-08-04',
  endDate: null,
  time: '10:00',
  endTime: '11:30',
  place: 'Yogastudio Dornbirn',
  description: 'Yoga Kurs.',
  category: 'Yoga',
  bezirk: 'Dornbirn',
  organizer: { firstName: 'Anna', lastName: 'Schmidt', email: 'admin@test.com' },
  organizerSlug: 'anna-schmidt',
  kontakt: '0676 1234567',
  status: 'approved',
  createdBy: 'other-user-uid',
};

const recurringEvent = {
  id: 'recurring-event-id',
  title: 'Wochen-Yoga',
  slug: 'wochen-yoga-20260804',
  date: '2026-08-04',
  endDate: null,
  time: '10:00',
  endTime: '11:30',
  place: 'Yogastudio Dornbirn',
  description: 'Wöchentlicher Yoga Kurs.',
  category: 'Yoga',
  bezirk: 'Dornbirn',
  organizer: { firstName: 'Anna', lastName: 'Schmidt', email: 'admin@test.com' },
  kontakt: '0676 1234567',
  status: 'approved',
  createdBy: 'other-user-uid',
  recurrence: 'weekly',
  recurrenceEndDate: '2026-12-31',
};

const customDatesEvent = {
  id: 'custom-dates-event-id',
  title: 'Individuelle Termine',
  slug: 'individuelle-termine-workshop-raum-20260804',
  date: '2026-08-04',
  endDate: null,
  time: '17:00',
  endTime: '19:00',
  place: 'Workshop Raum',
  description: 'Workshopreihe mit individuellen Terminen.',
  category: 'Yoga',
  bezirk: 'Dornbirn',
  organizer: { firstName: 'Anna', lastName: 'Schmidt', email: 'admin@test.com' },
  kontakt: 'anna@example.com',
  status: 'approved',
  createdBy: 'other-user-uid',
  recurrence: 'custom',
  customDates: ['2026-08-04', '2026-08-18', '2026-09-01', '2026-10-06'],
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/event/yoga-heute-yogastudio-dornbirn-20260804']}>
      <Routes>
        <Route path="/event/:slug" element={<EventDetailPage />} />
      </Routes>
    </MemoryRouter>
  );

const renderPageWithState = (from: string) =>
  render(
    <MemoryRouter
      initialEntries={[
        { pathname: '/event/yoga-heute-yogastudio-dornbirn-20260804', state: { from } },
      ]}
    >
      <Routes>
        <Route path="/event/:slug" element={<EventDetailPage />} />
      </Routes>
    </MemoryRouter>
  );

const renderRecurringEventPage = (occurrenceDate) =>
  render(
    <MemoryRouter
      initialEntries={[
        `/event/wochen-yoga-20260804${occurrenceDate ? `?occurrenceDate=${occurrenceDate}` : ''}`,
      ]}
    >
      <Routes>
        <Route path="/event/:slug" element={<EventDetailPage />} />
      </Routes>
    </MemoryRouter>
  );

const renderCustomDatesEventPage = (occurrenceDate?: string | null) =>
  render(
    <MemoryRouter
      initialEntries={[
        `/event/individuelle-termine-workshop-raum-20260804${occurrenceDate ? `?occurrenceDate=${occurrenceDate}` : ''}`,
      ]}
    >
      <Routes>
        <Route path="/event/:slug" element={<EventDetailPage />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  mockAuth.user = null;
  mockAuth.role = null;
  mockAuth.loading = false;
  mockAlerts.unreadByEvent = {};
  mockAlerts.markRead.mockClear();
  mockFirestoreDoc.getDocResult = {
    id: foreignEvent.id,
    data: foreignEvent,
  };
  mockOrganizerProfile.profileByUid.clear();
  mockEvents.deleteEvent.mockClear();
  mockEvents.approveEvent.mockClear();
  mockEvents.unpublishEvent.mockClear();
  mockGetRecurrenceDatesForDetail.mockReset();
  mockGetRecurrenceDatesForDetail.mockReturnValue([]);
});

describe('EventDetailPage — edit/delete visibility', () => {
  it('shows no edit or delete buttons for guest visitors', async () => {
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /event bearbeiten/i })).toBeNull();
    expect(screen.queryByTestId('delete-event-button')).toBeNull();
  });

  it('shows edit and delete buttons for the event owner', async () => {
    mockAuth.user = { uid: 'other-user-uid' };

    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    const editLink = screen.getByRole('link', { name: /event bearbeiten/i });
    expect(editLink).toHaveAttribute('href', '/admin/edit/remote-event-id');

    expect(screen.getByTestId('delete-event-button')).toBeInTheDocument();
  });

  it('shows edit and delete buttons for an admin even on a non-owned event', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';

    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    const editLink = screen.getByRole('link', { name: /event bearbeiten/i });
    expect(editLink).toHaveAttribute('href', '/admin/edit/remote-event-id');

    expect(screen.getByTestId('delete-event-button')).toBeInTheDocument();
  });

  it('hides edit and delete buttons for a non-admin non-owner user', async () => {
    mockAuth.user = { uid: 'random-user-uid' };

    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    expect(screen.queryByRole('link', { name: /event bearbeiten/i })).toBeNull();
    expect(screen.queryByTestId('delete-event-button')).toBeNull();
  });
});

describe('EventDetailPage — anonymous favorite count', () => {
  beforeEach(() => {
    mockFavoriteCount.count = 3;
  });

  it('shows the number of favorites to the event owner', async () => {
    mockAuth.user = { uid: 'other-user-uid' };
    renderPage();
    expect(await screen.findByTestId('favorite-count')).toHaveTextContent('3 Favoriten');
  });

  it('uses the singular for one favorite and shows 0 as well', async () => {
    mockAuth.user = { uid: 'other-user-uid' };
    mockFavoriteCount.count = 1;
    const { unmount } = renderPage();
    expect(await screen.findByTestId('favorite-count')).toHaveTextContent('1 Favorit');
    unmount();
    mockFavoriteCount.count = 0;
    renderPage();
    expect(await screen.findByTestId('favorite-count')).toHaveTextContent('0 Favoriten');
  });

  it('shows it to an admin but not to guests or other users', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';
    const { unmount } = renderPage();
    expect(await screen.findByTestId('favorite-count')).toBeInTheDocument();
    unmount();

    mockAuth.role = null;
    mockAuth.user = { uid: 'random-user-uid' };
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.queryByTestId('favorite-count')).toBeNull();
  });
});

describe('EventDetailPage — add to calendar', () => {
  beforeEach(() => {
    mockCalendar.requestCalendarFeedToken.mockReset();
    mockCalendar.requestCalendarFeedToken.mockResolvedValue('tok-1');
    mockCalendar.startCalendarDownload.mockReset();
  });

  it('asks visitors to log in instead of downloading', async () => {
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    const button = screen.getByTestId('add-to-calendar-link');
    expect(button).not.toHaveAttribute('href');
    // Icon-only: the long text is only the accessible name / tooltip (Ux5Fw0fU)
    expect(button).toHaveAttribute('aria-label', 'Zum Kalender hinzufügen');
    expect(button).toHaveAttribute('title', 'Zum Kalender hinzufügen');
    expect(button.textContent).toBe('');
    fireEvent.click(button);

    expect(await screen.findByTestId('login-prompt-modal')).toHaveTextContent('Kalender');
    expect(mockCalendar.requestCalendarFeedToken).not.toHaveBeenCalled();
    expect(mockCalendar.startCalendarDownload).not.toHaveBeenCalled();
  });

  it('downloads the event with the personal token for a signed-in user', async () => {
    mockAuth.user = { uid: 'random-user-uid' };
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    // No token anywhere in the page before the click.
    expect(document.body.innerHTML).not.toContain('tok-1');
    expect(mockCalendar.requestCalendarFeedToken).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('add-to-calendar-link'));

    await vi.waitFor(() =>
      expect(mockCalendar.startCalendarDownload).toHaveBeenCalledWith(
        '/calendar/event/yoga-heute-yogastudio-dornbirn-20260804.ics?token=tok-1'
      )
    );
    expect(screen.queryByTestId('login-prompt-modal')).toBeNull();
  });

  it('tells a signed-in user when the download could not start', async () => {
    mockAuth.user = { uid: 'random-user-uid' };
    mockCalendar.requestCalendarFeedToken.mockRejectedValue(new Error('offline'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderPage();
    fireEvent.click(await screen.findByTestId('add-to-calendar-link'));

    expect(await screen.findByTestId('add-to-calendar-error')).toBeInTheDocument();
    expect(mockCalendar.startCalendarDownload).not.toHaveBeenCalled();
  });

  it('offers no calendar download for an event that is not approved yet', async () => {
    mockAuth.user = { uid: 'other-user-uid' };
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, status: 'draft' },
    };

    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.queryByTestId('add-to-calendar-link')).toBeNull();
  });
});

describe('EventDetailPage — unavailable event for guests', () => {
  it('offers a login link back to the event when a guest cannot see it', async () => {
    mockFirestoreDoc.getDocResult = null;

    renderPage();
    const login = await screen.findByTestId('event-login-prompt');
    expect(login).toHaveAttribute('href', '/login');
    expect(screen.getByText(/wird gerade von den Admins geprüft/)).toBeInTheDocument();
  });

  it('does not show the login prompt to a logged-in user', async () => {
    mockAuth.user = { uid: 'random-user-uid' };
    mockFirestoreDoc.getDocResult = null;

    renderPage();
    expect(await screen.findByText(/wird gerade von den Admins geprüft/)).toBeInTheDocument();
    expect(screen.queryByTestId('event-login-prompt')).toBeNull();
  });
});

describe('EventDetailPage — admin approve button', () => {
  const setStatus = (status: string) => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, status },
    };
  };

  it('lets an admin approve a pending event and hides the button afterwards', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';
    setStatus('pending');

    renderPage();
    const button = await screen.findByTestId('approve-event-button');
    await act(async () => {
      fireEvent.click(button);
    });

    expect(mockEvents.approveEvent).toHaveBeenCalledWith('remote-event-id');
    expect(screen.queryByTestId('approve-event-button')).toBeNull();
  });

  it('marks the admin edit alert as read once the admin has opened the event', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';
    setStatus('pending');
    mockAlerts.unreadByEvent = { 'remote-event-id': { kind: 'edited' } };

    renderPage();
    await screen.findByTestId('approve-event-button');

    expect(mockAlerts.markRead).toHaveBeenCalledWith('remote-event-id');
  });

  it('does not touch alerts when the event has none', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';
    setStatus('pending');

    renderPage();
    await screen.findByTestId('approve-event-button');

    expect(mockAlerts.markRead).not.toHaveBeenCalled();
  });

  it('disables approval for an imported event without consent and says why', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: {
        ...foreignEvent,
        status: 'pending',
        curation: { organizerRef: 'o1', claimable: true },
      },
    };

    renderPage();
    const button = await screen.findByTestId('approve-event-button');
    expect(button).toBeDisabled();
    expect(screen.getByTestId('approve-event-error')).toHaveTextContent(
      'Dieses importierte Event hat noch keine Zustimmung des Veranstalters und kann nicht genehmigt werden.'
    );
    await act(async () => {
      fireEvent.click(button);
    });
    expect(mockEvents.approveEvent).not.toHaveBeenCalled();
  });

  it('does not offer approval to the event owner', async () => {
    mockAuth.user = { uid: 'other-user-uid' };
    setStatus('pending');

    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.queryByTestId('approve-event-button')).toBeNull();
  });

  it('does not offer approval for an already approved event', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';
    setStatus('approved');

    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.queryByTestId('approve-event-button')).toBeNull();
  });
});

describe('EventDetailPage — contact text spacing (cQ80gpL3)', () => {
  it('keeps the blank between contact text and phone number', async () => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, kontakt: 'Whatsapp oder Telegram 068181828713' },
    };
    renderPage();
    const kontakt = await screen.findByTestId('event-kontakt');
    const link = within(kontakt).getByRole('link', { name: '068181828713' });
    // The text and the link must share one inline parent, not be separate flex items.
    expect(link.parentElement).not.toBe(kontakt);
    expect(link.parentElement?.textContent).toBe('Whatsapp oder Telegram 068181828713');
  });
});

describe('EventDetailPage — messenger links for the contact number (6af6d067)', () => {
  it('links only the messengers the organizer chose, after the phone number', async () => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, kontakt: '0676 555 0000', kontaktMessenger: ['signal', 'whatsapp'] },
    };
    renderPage();
    const kontakt = await screen.findByTestId('event-kontakt');
    expect(within(kontakt).getByRole('link', { name: '06765550000' })).toHaveAttribute(
      'href',
      'tel:06765550000'
    );
    const links = within(screen.getByTestId('contact-messengers')).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['WhatsApp', 'Signal']);
    expect(links[0]).toHaveAttribute('href', 'https://wa.me/436765550000');
    expect(links[1]).toHaveAttribute('href', 'https://signal.me/#p/+436765550000');
    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it('shows no messenger links for older events or an e-mail contact', async () => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, kontakt: '0676 555 0000' },
    };
    const { unmount } = renderPage();
    await screen.findByTestId('event-kontakt');
    expect(screen.queryByTestId('contact-messengers')).toBeNull();
    unmount();

    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, kontakt: 'anna@example.com', kontaktMessenger: ['whatsapp'] },
    };
    renderPage();
    await screen.findByTestId('event-kontakt');
    expect(screen.queryByTestId('contact-messengers')).toBeNull();
  });
});

describe('EventDetailPage — cover crop in header and review', () => {
  const coverEvent = {
    ...foreignEvent,
    imageUrl: 'https://x/cover.jpg',
    imageFocalPoint: { x: 0.2, y: 0.8 },
    imageZoom: 2,
  };
  const setEvent = (status: string) => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...coverEvent, status },
    };
  };

  it('shows the header image with the saved focal point and zoom', async () => {
    setEvent('approved');
    renderPage();
    const img = await screen.findByAltText('Yoga heute');
    expect(img).toHaveStyle({ objectPosition: '20% 80%', transform: 'scale(2)' });
  });

  it('offers the cover crop editor to admins on pending events only', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';
    setEvent('pending');
    renderPage();
    expect(await screen.findByTestId('admin-cover-crop-edit')).toBeInTheDocument();
  });

  it('hides the cover crop editor for admins on approved events and for guests', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';
    setEvent('approved');
    const { unmount } = renderPage();
    await screen.findByAltText('Yoga heute');
    expect(screen.queryByTestId('admin-cover-crop-edit')).toBeNull();
    unmount();

    mockAuth.user = null;
    mockAuth.role = null;
    setEvent('approved');
    renderPage();
    await screen.findByAltText('Yoga heute');
    expect(screen.queryByTestId('admin-cover-crop-edit')).toBeNull();
  });
});

describe('EventDetailPage — admin back-to-draft button', () => {
  const setStatus = (status: string) => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, status },
    };
  };

  it('lets an admin set an approved event back to draft after confirming', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';
    setStatus('approved');

    renderPage();
    fireEvent.click(await screen.findByTestId('unpublish-event-button'));
    expect(mockEvents.unpublishEvent).not.toHaveBeenCalled();

    const dialog = screen.getByRole('heading', { name: 'Zurück zu Entwurf' }).parentElement!;
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Zurück zu Entwurf' }));
    });

    expect(mockEvents.unpublishEvent).toHaveBeenCalledWith('remote-event-id');
    expect(screen.queryByTestId('unpublish-event-button')).toBeNull();
  });

  it('does not offer it to the owner or for events that are not approved', async () => {
    mockAuth.user = { uid: 'other-user-uid' };
    setStatus('approved');
    const { unmount } = renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.queryByTestId('unpublish-event-button')).toBeNull();
    unmount();

    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';
    setStatus('pending');
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.queryByTestId('unpublish-event-button')).toBeNull();
  });
});

describe('EventDetailPage — trash flow', () => {
  it('calls deleteEvent and navigates to the trash tab when the user confirms (SS79oSci)', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';

    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    const deleteButton = await screen.findByTestId('delete-event-button');
    await act(async () => {
      fireEvent.click(deleteButton);
    });

    expect(await screen.findByText(/in den Papierkorb verschoben/i)).toBeInTheDocument();

    // An admin deleting someone else's event must give a reason for the owner.
    const confirmButton = screen.getByRole('button', { name: /papierkorb/i });
    expect(confirmButton).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Grund für das Löschen/), {
      target: { value: 'Doppelt eingetragen' },
    });
    await act(async () => {
      fireEvent.click(confirmButton);
    });

    expect(mockEvents.deleteEvent).toHaveBeenCalledWith('remote-event-id', {
      reason: 'Doppelt eingetragen',
    });
  });
});

describe('EventDetailPage — recurring event delete flow', () => {
  beforeEach(() => {
    mockFirestoreDoc.getDocResult = {
      id: recurringEvent.id,
      data: recurringEvent,
    };
    mockEvents.updateEvent.mockClear();
    mockEvents.deleteEvent.mockClear();
    mockGetEventOccurrences.mockReturnValue([
      { ...recurringEvent, date: '2026-08-10' },
      { ...recurringEvent, date: '2026-08-17' },
    ]);
    mockGetNextUpcomingOccurrence.mockReturnValue('2026-08-10');
  });

  it('shows recurring delete dialog when deleting a recurring event', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';

    renderRecurringEventPage('2026-08-10');
    expect(await screen.findByText('Wochen-Yoga')).toBeInTheDocument();

    const deleteButton = await screen.findByTestId('delete-event-button');
    await act(async () => {
      fireEvent.click(deleteButton);
    });

    expect(await screen.findByRole('heading', { name: /termin auswählen/i })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    });

    await screen.findByRole('heading', { name: /termin löschen/i });
    expect(screen.getByText('Gesamte Serie löschen')).toBeInTheDocument();
  });

  it('calls updateEvent to add exception date when "delete this only" is clicked', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';

    renderRecurringEventPage('2026-08-10');
    expect(await screen.findByText('Wochen-Yoga')).toBeInTheDocument();

    const deleteButton = await screen.findByTestId('delete-event-button');
    await act(async () => {
      fireEvent.click(deleteButton);
    });

    expect(await screen.findByRole('heading', { name: /termin auswählen/i })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    });

    await screen.findByRole('heading', { name: /termin löschen/i });

    const deleteThisOnlyBtn = screen.getByText('Nur diesen Termin löschen');
    await deleteThisOnlyBtn.click();

    expect(mockEvents.updateEvent).toHaveBeenCalledWith('recurring-event-id', {
      exceptionDates: arrayUnion('2026-08-10'),
    });
  });

  it('calls updateEvent to set recurrenceEndDate when "delete this and future" is clicked', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';

    renderRecurringEventPage('2026-08-10');
    expect(await screen.findByText('Wochen-Yoga')).toBeInTheDocument();

    const deleteButton = await screen.findByTestId('delete-event-button');
    await act(async () => {
      fireEvent.click(deleteButton);
    });

    expect(await screen.findByRole('heading', { name: /termin auswählen/i })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    });

    await screen.findByRole('heading', { name: /termin löschen/i });

    const deleteThisAndFutureBtn = screen.getByText('Diesen und alle folgenden Termine löschen');
    await deleteThisAndFutureBtn.click();

    expect(mockEvents.updateEvent).toHaveBeenCalledWith('recurring-event-id', {
      recurrenceEndDate: '2026-08-09',
    });
  });

  it('sets recurrenceEndDate to day before selected occurrence when "delete this and future" is clicked without occurrenceDate', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';

    renderRecurringEventPage(null);
    expect(await screen.findByText('Wochen-Yoga')).toBeInTheDocument();

    const deleteButton = await screen.findByTestId('delete-event-button');
    await act(async () => {
      fireEvent.click(deleteButton);
    });

    expect(await screen.findByRole('heading', { name: /termin auswählen/i })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    });

    await screen.findByRole('heading', { name: /termin löschen/i });

    const deleteThisAndFutureBtn = screen.getByText('Diesen und alle folgenden Termine löschen');
    await deleteThisAndFutureBtn.click();

    expect(mockEvents.updateEvent).toHaveBeenCalledWith('recurring-event-id', {
      recurrenceEndDate: '2026-08-09',
    });
  });

  it('calls deleteEvent when "delete whole series" is clicked', async () => {
    mockAuth.user = { uid: 'admin-uid' };
    mockAuth.role = 'Admin';

    renderRecurringEventPage('2026-08-10');
    expect(await screen.findByText('Wochen-Yoga')).toBeInTheDocument();

    const deleteButton = await screen.findByTestId('delete-event-button');
    await act(async () => {
      fireEvent.click(deleteButton);
    });

    expect(await screen.findByRole('heading', { name: /termin auswählen/i })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    });

    await screen.findByRole('heading', { name: /termin löschen/i });

    fireEvent.change(screen.getByLabelText(/Grund für das Löschen/), {
      target: { value: 'Serie abgesagt' },
    });
    const deleteAllBtn = screen.getByText('Gesamte Serie löschen');
    await act(async () => {
      fireEvent.click(deleteAllBtn);
    });

    expect(mockEvents.deleteEvent).toHaveBeenCalledWith('recurring-event-id', {
      reason: 'Serie abgesagt',
    });
  });
});

describe('EventDetailPage — organizer profile photo', () => {
  const eventWithPhoto = {
    ...foreignEvent,
    organizer: {
      firstName: 'Anna',
      lastName: 'Schmidt',
      email: 'admin@test.com',
      photoURL: 'https://example.com/anna.png',
    },
  };

  beforeEach(() => {
    mockFirestoreDoc.getDocResult = {
      id: eventWithPhoto.id,
      data: eventWithPhoto,
    };
  });

  it('renders organizer profile photo when event has photoURL', async () => {
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    const organizer = screen.getByTestId('event-organizer');
    expect(organizer).toBeInTheDocument();

    const photo = screen.getByTestId('organizer-photo');
    expect(photo).toBeInTheDocument();
    expect(photo.tagName).toBe('IMG');
    expect(photo).toHaveAttribute('src', 'https://example.com/anna.png');
  });

  it('does not render organizer photo when event has no photoURL', async () => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: foreignEvent,
    };

    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    expect(screen.getByTestId('event-organizer')).toBeInTheDocument();
    expect(screen.queryByTestId('organizer-photo')).toBeNull();
  });
});

describe('EventDetailPage — organizer link to public profile (TYz5kp0d)', () => {
  beforeEach(() => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: foreignEvent,
    };
  });

  it('renders organizer name as a link to /:slug when the organizer name matches the profile displayName', async () => {
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    const link = screen.getByTestId('organizer-link');
    expect(link).toBeInTheDocument();
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', '/anna-schmidt');
    expect(link).toHaveTextContent('Anna Schmidt');
  });

  it('links a custom organizer name to the owner profile (UBexELod)', async () => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: {
        ...foreignEvent,
        organizer: { name: 'Yoga Studio Dornbirn', email: 'anna@example.com' },
      },
    };
    mockOrganizerProfile.profileByUid.set('other-user-uid', {
      displayName: 'Anna Schmidt',
      slug: 'anna-schmidt',
    });

    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    const link = screen.getByTestId('organizer-link');
    expect(link).toHaveAttribute('href', '/anna-schmidt');
    expect(link).toHaveTextContent('Yoga Studio Dornbirn');
  });

  it('does not render an organizer block at all when the organizer name is missing', async () => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, organizer: { email: 'anon@example.com' } },
    };

    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    expect(screen.queryByTestId('event-organizer')).toBeNull();
  });

  it('renders organizer as plain text when the user has not created a public profile', async () => {
    mockOrganizerProfile.profileByUid.set('other-user-uid', null);

    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    expect(screen.getByTestId('event-organizer')).toBeInTheDocument();
    expect(screen.queryByTestId('organizer-link')).toBeNull();
    expect(screen.getByTestId('organizer-text')).toHaveTextContent('Anna Schmidt');
  });

  it('ignores the stale organizerSlug field — resolution always goes through the live profile', async () => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: {
        ...foreignEvent,
        organizerSlug: 'some-other-slug-from-an-old-event',
      },
    };
    mockOrganizerProfile.profileByUid.set('other-user-uid', {
      displayName: 'Anna Schmidt',
      slug: 'anna-schmidt',
    });

    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    const link = screen.getByTestId('organizer-link');
    expect(link).toHaveAttribute('href', '/anna-schmidt');
  });
});

describe('EventDetailPage — back navigation from admin drafts', () => {
  it('shows "Zurück zur Verwaltung" pointing at /admin?tab=drafts when state.from is /admin?tab=drafts', async () => {
    renderPageWithState('/admin?tab=drafts');
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    const backLink = screen.getByRole('link', { name: /zurück zur verwaltung/i });
    expect(backLink).toHaveAttribute('href', '/admin?tab=drafts');
  });

  it('shows "Zurück zur Verwaltung" pointing at /admin when state.from is /admin', async () => {
    renderPageWithState('/admin');
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    const backLink = screen.getByRole('link', { name: /zurück zur verwaltung/i });
    expect(backLink).toHaveAttribute('href', '/admin');
  });

  it('shows "Zurück zum Kalender" pointing at / when state.from is /', async () => {
    renderPageWithState('/');
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    const backLink = screen.getByRole('link', { name: /zurück zum kalender/i });
    expect(backLink).toHaveAttribute('href', '/');
  });

  it('goes back in history when opened from the calendar, so its scroll position is restored', async () => {
    const scrollSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    function CalendarStub() {
      return (
        <div>
          <span>calendar via {useNavigationType()}</span>
          <Link to="/event/yoga-heute-yogastudio-dornbirn-20260804">open event</Link>
        </div>
      );
    }
    render(
      <MemoryRouter initialEntries={['/']}>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<CalendarStub />} />
          <Route path="/event/:slug" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('link', { name: 'open event' }));
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /zurück zum kalender/i }));
    // A new PUSH would open the calendar at the top; POP restores the old position.
    expect(await screen.findByText('calendar via POP')).toBeInTheDocument();
    scrollSpy.mockRestore();
    window.sessionStorage.clear();
  });
});

describe('EventDetailPage — recurrence dates list (4bVW6i7o)', () => {
  describe('custom-dates series', () => {
    beforeEach(() => {
      mockFirestoreDoc.getDocResult = {
        id: customDatesEvent.id,
        data: customDatesEvent,
      };
      mockGetRecurrenceDatesForDetail.mockReturnValue([...customDatesEvent.customDates].sort());
    });

    it('renders every date of the series as plain text without links', async () => {
      renderCustomDatesEventPage();

      expect(await screen.findByText('Individuelle Termine')).toBeInTheDocument();

      const datesList = screen.getByTestId('event-detail-dates-list');
      expect(datesList).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Mehr anzeigen' }));
      const items = screen.getAllByTestId('event-detail-date-item');
      expect(items).toHaveLength(customDatesEvent.customDates.length);

      // No anchors pointing at the same page with occurrenceDate=
      const anchors = within(datesList).queryAllByRole('link');
      const occurrenceAnchors = anchors.filter((a) =>
        (a.getAttribute('href') || '').includes('occurrenceDate=')
      );
      expect(occurrenceAnchors).toHaveLength(0);
    });

    it('keeps the list visible when navigated to a specific occurrence and marks the selected date as current', async () => {
      renderCustomDatesEventPage('2026-09-01');

      expect(await screen.findByText('Individuelle Termine')).toBeInTheDocument();

      const datesList = screen.getByTestId('event-detail-dates-list');
      expect(datesList).toBeInTheDocument();

      const items = screen.getAllByTestId('event-detail-date-item');
      expect(items).toHaveLength(3);

      const currentItems = screen.getAllByTestId('event-detail-date-current');
      expect(currentItems).toHaveLength(1);
      expect(currentItems[0]).toHaveTextContent('1. September 2026');
    });

    it('shows the own time of a date next to it and as Uhrzeit of that date (6afd86b4)', async () => {
      mockFirestoreDoc.getDocResult = {
        id: customDatesEvent.id,
        data: {
          ...customDatesEvent,
          customTimes: { '2026-08-18': { time: '09:00', endTime: '' } },
        },
      };
      renderCustomDatesEventPage('2026-08-18');
      expect(await screen.findByText('Individuelle Termine')).toBeInTheDocument();

      const times = screen.getAllByTestId('event-detail-date-time');
      expect(times).toHaveLength(1);
      expect(times[0]).toHaveTextContent('09:00 Uhr');
      expect(times[0].closest('li')).toHaveTextContent('18. August 2026');
      expect(screen.getByTestId('event-detail-time')).toHaveTextContent('09:00 Uhr');
    });
  });

  describe('weekly series', () => {
    beforeEach(() => {
      mockFirestoreDoc.getDocResult = {
        id: recurringEvent.id,
        data: recurringEvent,
      };
      mockGetRecurrenceDatesForDetail.mockReturnValue(['2026-09-07', '2026-09-14', '2026-09-21']);
    });

    it('renders every future occurrence as plain text without links', async () => {
      renderRecurringEventPage(null);

      expect(await screen.findByText('Wochen-Yoga')).toBeInTheDocument();

      const items = screen.getAllByTestId('event-detail-date-item');
      expect(items).toHaveLength(3);

      const anchors = screen.queryAllByRole('link');
      const occurrenceAnchors = anchors.filter((a) =>
        (a.getAttribute('href') || '').includes('occurrenceDate=')
      );
      expect(occurrenceAnchors).toHaveLength(0);
    });

    it('keeps the list visible when navigated to a specific weekly occurrence and marks the selected date as current', async () => {
      renderRecurringEventPage('2026-09-14');

      expect(await screen.findByText('Wochen-Yoga')).toBeInTheDocument();

      const datesList = screen.getByTestId('event-detail-dates-list');
      expect(datesList).toBeInTheDocument();

      const items = screen.getAllByTestId('event-detail-date-item');
      expect(items).toHaveLength(3);

      const currentItems = screen.getAllByTestId('event-detail-date-current');
      expect(currentItems).toHaveLength(1);
      expect(currentItems[0]).toHaveTextContent('14. September 2026');
    });
  });

  describe('long series', () => {
    beforeEach(() => {
      mockFirestoreDoc.getDocResult = { id: recurringEvent.id, data: recurringEvent };
      mockGetRecurrenceDatesForDetail.mockReturnValue([
        '2026-09-07',
        '2026-09-14',
        '2026-09-21',
        '2026-09-28',
        '2026-10-05',
      ]);
    });

    it('shows only three dates until "Mehr anzeigen" is clicked', async () => {
      renderRecurringEventPage(null);
      expect(await screen.findByText('Wochen-Yoga')).toBeInTheDocument();

      expect(screen.getAllByTestId('event-detail-date-item')).toHaveLength(3);

      fireEvent.click(screen.getByRole('button', { name: 'Mehr anzeigen' }));
      expect(screen.getAllByTestId('event-detail-date-item')).toHaveLength(5);

      fireEvent.click(screen.getByRole('button', { name: 'Weniger anzeigen' }));
      expect(screen.getAllByTestId('event-detail-date-item')).toHaveLength(3);
    });
  });

  describe('non-recurring event', () => {
    it('does not render a dates list', async () => {
      renderPage();
      expect(await screen.findByText('Yoga heute')).toBeInTheDocument();

      expect(screen.queryByTestId('event-detail-dates-list')).toBeNull();
      expect(screen.queryByTestId('event-detail-date-item')).toBeNull();
    });
  });
});

describe('EventDetailPage — contribution badge (VtFz800s)', () => {
  const baseEvent = { ...foreignEvent };

  beforeEach(() => {
    mockFirestoreDoc.getDocResult = {
      id: baseEvent.id,
      data: { ...baseEvent },
    };
  });

  it('shows "Kostenlos" badge for free events', async () => {
    mockFirestoreDoc.getDocResult = {
      id: baseEvent.id,
      data: { ...baseEvent, contribution: 'free' },
    };
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.getByText('Kostenlos')).toBeInTheDocument();
  });

  it('shows "Freie Spende" badge for donation events', async () => {
    mockFirestoreDoc.getDocResult = {
      id: baseEvent.id,
      data: { ...baseEvent, contribution: 'donation' },
    };
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.getByText('Freie Spende')).toBeInTheDocument();
  });

  it('shows "Keine Angabe" for events whose organizer named no price', async () => {
    mockFirestoreDoc.getDocResult = {
      id: baseEvent.id,
      data: { ...baseEvent, contribution: 'unspecified', fee: null },
    };
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.getByText('Keine Angabe')).toBeInTheDocument();
    expect(screen.queryByText('Kostenpflichtig')).not.toBeInTheDocument();
    expect(screen.queryByText('Kostenlos')).not.toBeInTheDocument();
  });

  it('shows formatted price only for fee events with a fee and no note', async () => {
    mockFirestoreDoc.getDocResult = {
      id: baseEvent.id,
      data: { ...baseEvent, contribution: 'fee', fee: 25, priceCurrency: 'EUR' },
    };
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.getByText('25 €')).toBeInTheDocument();
  });

  it('shows price with feeNote separator when both are present', async () => {
    mockFirestoreDoc.getDocResult = {
      id: baseEvent.id,
      data: {
        ...baseEvent,
        contribution: 'fee',
        fee: 120,
        priceCurrency: 'EUR',
        feeNote: '10er-Block',
      },
    };
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.getByText('120 € / 10er-Block')).toBeInTheDocument();
  });

  it('shows "Kostenpflichtig" when contribution is fee but fee and feeNote are both missing', async () => {
    mockFirestoreDoc.getDocResult = {
      id: baseEvent.id,
      data: { ...baseEvent, contribution: 'fee', fee: null, feeNote: '' },
    };
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.getByText('Kostenpflichtig')).toBeInTheDocument();
  });

  it('shows the feeNote alone when contribution is fee but no fee is set', async () => {
    mockFirestoreDoc.getDocResult = {
      id: baseEvent.id,
      data: {
        ...baseEvent,
        contribution: 'fee',
        fee: null,
        feeNote: 'Einzelstunde',
      },
    };
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.getByText('Einzelstunde')).toBeInTheDocument();
  });

  it('shows the "1. Einheit gratis" badge for fee events with firstSessionFree', async () => {
    mockFirestoreDoc.getDocResult = {
      id: baseEvent.id,
      data: { ...baseEvent, contribution: 'fee', fee: 20, firstSessionFree: true },
    };
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.getByTestId('first-session-free-badge')).toHaveTextContent('1. Einheit gratis');
  });

  it('hides the "1. Einheit gratis" badge when firstSessionFree is not set', async () => {
    mockFirestoreDoc.getDocResult = {
      id: baseEvent.id,
      data: { ...baseEvent, contribution: 'fee', fee: 20 },
    };
    renderPage();
    expect(await screen.findByText('Yoga heute')).toBeInTheDocument();
    expect(screen.queryByTestId('first-session-free-badge')).not.toBeInTheDocument();
  });
});

describe('EventDetailPage — friendly awaiting-review message (H8dgvGlD)', () => {
  it('shows the awaiting-review message when a guest opens a slug that cannot be resolved', async () => {
    mockFirestoreDoc.getDocResult = null;

    renderPage();

    const heading = await screen.findByRole('heading', {
      name: /wird gerade von den admins geprüft/i,
    });
    expect(heading).toBeInTheDocument();
    expect(screen.queryByText(/event nicht gefunden/i)).toBeNull();
  });
});

describe('EventDetailPage — cancelling an event or a single date', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-01T10:00:00'));
    mockEvents.updateEvent.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const confirmIn = async (heading: string, button: string) => {
    const dialog = screen.getByRole('heading', { name: heading }).parentElement!;
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: button }));
    });
  };

  it('lets the owner cancel a published event and take the cancellation back', async () => {
    mockAuth.user = { uid: 'other-user-uid' };
    renderPage();

    fireEvent.click(await screen.findByTestId('cancel-event-button'));
    expect(mockEvents.updateEvent).not.toHaveBeenCalled();
    await confirmIn('Event absagen', 'Event absagen');

    expect(mockEvents.updateEvent).toHaveBeenCalledWith('remote-event-id', { cancelled: true });
    expect(screen.getByTestId('event-cancelled-banner')).toHaveTextContent(
      'Dieses Event wurde abgesagt'
    );

    await act(async () => {
      fireEvent.click(screen.getByTestId('uncancel-event-button'));
    });
    expect(mockEvents.updateEvent).toHaveBeenLastCalledWith('remote-event-id', {
      cancelled: false,
    });
    expect(screen.queryByTestId('event-cancelled-banner')).toBeNull();
  });

  it('lets the owner cancel one date of a series; only that date is labelled', async () => {
    mockAuth.user = { uid: 'other-user-uid' };
    mockFirestoreDoc.getDocResult = { id: recurringEvent.id, data: recurringEvent };
    mockGetRecurrenceDatesForDetail.mockReturnValue(['2026-09-07', '2026-09-14', '2026-09-21']);
    renderRecurringEventPage(null);

    await screen.findByText('Wochen-Yoga');
    const items = screen.getAllByTestId('event-detail-date-item');
    fireEvent.click(within(items[1]).getByTestId('cancel-date-button'));
    await confirmIn('Termin absagen', 'Termin absagen');

    expect(mockEvents.updateEvent).toHaveBeenCalledWith('recurring-event-id', {
      cancelledDates: arrayUnion('2026-09-14'),
    });
    const after = screen.getAllByTestId('event-detail-date-item');
    expect(within(after[1]).getByTestId('cancelled-badge')).toBeInTheDocument();
    expect(within(after[0]).queryByTestId('cancelled-badge')).toBeNull();

    await act(async () => {
      fireEvent.click(within(after[1]).getByTestId('uncancel-date-button'));
    });
    expect(mockEvents.updateEvent).toHaveBeenLastCalledWith('recurring-event-id', {
      cancelledDates: arrayRemove('2026-09-14'),
    });
  });

  it('shows visitors the cancelled date of a series without any cancel controls', async () => {
    mockFirestoreDoc.getDocResult = {
      id: recurringEvent.id,
      data: { ...recurringEvent, cancelledDates: ['2026-09-14'] },
    };
    mockGetRecurrenceDatesForDetail.mockReturnValue(['2026-09-07', '2026-09-14', '2026-09-21']);
    renderRecurringEventPage('2026-09-14');

    expect(await screen.findByTestId('event-cancelled-banner')).toHaveTextContent(
      'Der Termin am Montag, 14. September 2026 wurde abgesagt'
    );
    expect(screen.getAllByTestId('cancelled-badge')).toHaveLength(2); // banner + list entry
    expect(screen.queryByTestId('cancel-date-button')).toBeNull();
    expect(screen.queryByTestId('cancel-event-button')).toBeNull();
  });

  it('offers no cancelling for events that are not published', async () => {
    mockAuth.user = { uid: 'other-user-uid' };
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, status: 'pending' },
    };
    renderPage();
    await screen.findByText('Yoga heute');
    expect(screen.queryByTestId('cancel-event-button')).toBeNull();
  });
});

describe('EventDetailPage — Anmeldung and reading order', () => {
  it('shows the registration with clickable link, e-mail and phone number', async () => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: {
        ...foreignEvent,
        registration:
          'Buchen unter https://example.com/buchen oder anmeldung@example.com oder 0676 7654321',
      },
    };
    renderPage();
    const item = await screen.findByTestId('event-registration');
    expect(within(item).getByText('Anmeldung')).toBeInTheDocument();
    const link = within(item).getByRole('link', { name: 'https://example.com/buchen' });
    expect(link).toHaveAttribute('href', 'https://example.com/buchen');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(item).getByRole('link', { name: 'anmeldung@example.com' })).toHaveAttribute(
      'href',
      'mailto:anmeldung@example.com'
    );
    expect(
      within(item).getByRole('link', { name: '0676 7654321'.replace(/\s/g, '') })
    ).toHaveAttribute('href', 'tel:06767654321');
  });

  it.each([undefined, '', '   '])('hides the Anmeldung item completely for %j', async (value) => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, registration: value },
    };
    renderPage();
    await screen.findByText('Yoga heute');
    expect(screen.queryByTestId('event-registration')).toBeNull();
    expect(screen.queryByText('Anmeldung')).toBeNull();
  });

  it('orders title, description, info box and ticket button', async () => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, link: 'https://example.com/tickets' },
    };
    renderPage();
    const title = await screen.findByRole('heading', { level: 1, name: 'Yoga heute' });
    const description = screen.getByText('Yoga Kurs.');
    const infoBox = screen.getByTestId('event-kontakt');
    const ticketButton = screen.getByRole('link', { name: /Mehr Infos & Tickets/ });
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(title, description)).toBe(true);
    expect(follows(description, infoBox)).toBe(true);
    expect(follows(infoBox, ticketButton)).toBe(true);
  });
});

describe('EventDetailPage — merged info box rows', () => {
  it('shows organizer and contact in one row, contact e-mail clickable', async () => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, kontakt: 'sandra@example.com' },
    };
    renderPage();
    const row = await screen.findByTestId('event-organizer-contact');
    expect(within(row).getByTestId('event-organizer')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'sandra@example.com' })).toHaveAttribute(
      'href',
      'mailto:sandra@example.com'
    );
    expect(row.textContent).toContain('(sandra@example.com)');
    expect(screen.queryByText('Kontakt')).toBeNull();
  });

  it('shows the address above the place in a single Ort row', async () => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, place: 'Hauptstrasse 1' },
    };
    renderPage();
    const address = await screen.findByTestId('event-detail-address');
    expect(address).toHaveTextContent('Hauptstrasse 1');
    expect(screen.queryByText('Adresse')).toBeNull();
    expect(screen.getAllByText('Ort')).toHaveLength(1);
  });

  it('ticket button links to the booking link, falls back to the website, else none', async () => {
    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: {
        ...foreignEvent,
        registration: 'Buchen: https://example.com/buchen',
        link: 'https://example.com/web',
      },
    };
    const { unmount } = renderPage();
    const button = await screen.findByRole('link', { name: /Mehr Infos & Tickets/ });
    expect(button).toHaveAttribute('href', 'https://example.com/buchen');
    unmount();

    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: {
        ...foreignEvent,
        registration: 'Mail an a@example.com',
        link: 'https://example.com/web',
      },
    };
    const second = renderPage();
    expect(await screen.findByRole('link', { name: /Mehr Infos & Tickets/ })).toHaveAttribute(
      'href',
      'https://example.com/web'
    );
    second.unmount();

    mockFirestoreDoc.getDocResult = {
      id: foreignEvent.id,
      data: { ...foreignEvent, registration: '', link: '' },
    };
    renderPage();
    await screen.findByText('Yoga heute');
    expect(screen.queryByRole('link', { name: /Mehr Infos & Tickets/ })).toBeNull();
  });
});
