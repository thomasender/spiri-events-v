import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MemberViewDetails, ViewAsBanner } from '../../src/components/ViewAsMember';
import EventAdminListRow from '../../src/components/EventAdminListRow';
import { ViewAsContext } from '../../src/hooks/useViewAs';

const data = {
  profile: {
    uid: 'm1',
    email: 'mia@x.at',
    emailVerified: true,
    disabled: false,
    createdAt: '2026-01-02T10:00:00.000Z',
    lastSignInAt: null,
    displayName: 'Mia',
    username: 'mia',
    slug: 'mia',
    bio: '',
    website: '',
    contact: '',
    socialMedia: {},
    listedInDirectory: false,
    directoryCategories: [],
    directoryRegions: [],
    notifications: { notifyOnPublished: false },
    instagramConsentDefault: false,
    showOnlineStatus: false,
    allowMentions: true,
    onboardingCompleted: true,
    termsVersion: '',
  },
  staff: { role: null, regionIds: [] },
  favorites: [
    {
      eventId: 'e1',
      title: 'Yoga',
      date: '2026-12-24',
      slug: 'yoga',
      status: 'approved',
      exists: true,
    },
    { eventId: 'e2', title: '', date: null, slug: null, status: null, exists: false },
  ],
  mailbox: {
    conversationCount: 2,
    unreadCount: 1,
    conversations: [
      { partnerName: 'Anna', lastMessageAt: '2026-12-01T09:00:00.000Z', unread: true },
      { partnerName: 'Bob', lastMessageAt: '2026-11-01T09:00:00.000Z', unread: false },
    ],
  },
};

describe('ViewAsBanner', () => {
  it('says whose Verwaltung is shown, read only, and ends the view', () => {
    const onExit = vi.fn();
    render(<ViewAsBanner name="Mia" onExit={onExit} />);
    expect(screen.getByTestId('view-as-banner')).toHaveTextContent(
      'Du siehst die Verwaltung von Mia (nur lesen)'
    );
    fireEvent.click(screen.getByTestId('view-as-exit'));
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});

describe('MemberViewDetails', () => {
  it('shows profile, favourites and only the metadata of the Postfach', () => {
    render(<MemberViewDetails data={data} />, { wrapper: MemoryRouter });
    expect(screen.getByText('mia@x.at (bestätigt)')).toBeInTheDocument();
    expect(screen.getByText('Favoriten (2)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Yoga' })).toHaveAttribute('href', '/event/yoga');
    expect(screen.getByText('Event gibt es nicht mehr')).toBeInTheDocument();
    expect(screen.getByText(/Postfach \(2 Unterhaltungen, 1 ungelesen\)/)).toBeInTheDocument();
    const mailbox = screen.getByTestId('view-as-mailbox');
    expect(mailbox).toHaveTextContent('Anna');
    expect(mailbox).toHaveTextContent('ungelesen');
    expect(screen.getByText(/Nachrichteninhalte sind nicht einsehbar/)).toBeInTheDocument();
  });
});

describe('EventAdminListRow inside "Ansicht als …"', () => {
  it('keeps "Ansehen" and hides every action that would change something', () => {
    const event = {
      id: 'e1',
      title: 'Yoga',
      date: '2026-12-24',
      status: 'draft',
      recurrence: 'none',
    };
    render(
      <MemoryRouter>
        <ViewAsContext.Provider value={{ uid: 'm1', role: null, regionIds: [], readOnly: true }}>
          <EventAdminListRow
            event={event}
            showSubmit
            showRevert
            showDuplicate
            showApprove
            showReject
            onRestore={() => {}}
            onPermanentDelete={() => {}}
          />
        </ViewAsContext.Provider>
      </MemoryRouter>
    );
    expect(screen.getByLabelText('Ansehen')).toBeInTheDocument();
    for (const label of [
      'Einreichen',
      'Zu Entwurf',
      'Duplizieren',
      'Genehmigen',
      'Ablehnen',
      'Wiederherstellen',
      'Bearbeiten',
      'Endgültig löschen',
    ]) {
      expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    }
  });
});
