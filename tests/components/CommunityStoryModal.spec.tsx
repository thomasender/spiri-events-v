import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RegionContext, DEFAULT_REGION_CONTEXT } from '../../src/hooks/useRegion';
import { STORY_INVITE_DISMISSED_KEY } from '../../src/utils/communityStories';

const PHOTO = 'https://firebasestorage.googleapis.com/v0/b/x/o/users%2Fu1%2Fp.jpg?alt=media';
const authState: { user: Record<string, unknown> | null } = { user: null };

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: () => authState,
}));
vi.mock('../../src/hooks/useProfile', () => ({
  useProfile: () => ({ profile: { displayName: 'Maria Muster', photoURL: PHOTO } }),
}));
const requestStoryCard = vi.fn();
vi.mock('../../src/hooks/useCommunityStories', () => ({
  submitCommunityStory: vi.fn(),
  requestStoryCard: (...args: unknown[]) => requestStoryCard(...args),
}));
vi.mock('../../src/components/FeedbackModal', () => ({
  default: ({ open }: { open: boolean }) => (open ? <div data-testid="feedback-modal" /> : null),
}));

import CommunityStoryModal from '../../src/components/CommunityStoryModal';
import FeedbackButton from '../../src/components/FeedbackButton';
import StoryCardPreview from '../../src/components/StoryCardPreview';

const user = { uid: 'u1', displayName: 'Maria Muster', photoURL: null };

function renderModal(submit = vi.fn(async () => 'story-1'), regions = DEFAULT_REGION_CONTEXT) {
  render(
    <RegionContext.Provider value={regions}>
      <CommunityStoryModal open onClose={() => {}} submit={submit} />
    </RegionContext.Provider>
  );
  return submit;
}

beforeEach(() => {
  authState.user = user;
  requestStoryCard.mockReset();
  requestStoryCard.mockReturnValue(new Promise(() => {}));
  window.localStorage.clear();
});

describe('CommunityStoryModal', () => {
  it('titles with "Dein Tribe" only, while fewer than two regions are active', () => {
    renderModal();
    expect(screen.getByTestId('story-title')).toHaveTextContent(
      'Wie hast du von Dein Tribe profitiert?'
    );
    expect(
      screen.getByLabelText('Was soll die Welt über „Dein Tribe“ wissen?')
    ).toBeInTheDocument();
  });

  it('adds the region name with two or more active regions', () => {
    const tirol = { ...DEFAULT_REGION_CONTEXT.region, slug: 'tirol', id: 'tirol', name: 'Tirol' };
    renderModal(undefined, {
      ...DEFAULT_REGION_CONTEXT,
      region: tirol,
      regionId: 'tirol',
      regions: [DEFAULT_REGION_CONTEXT.region, tirol],
    });
    expect(screen.getByTestId('story-title')).toHaveTextContent(
      'Wie hast du von Dein Tribe Tirol profitiert?'
    );
  });

  it('shows the answers of the chosen role and clears them on a role change', () => {
    renderModal();
    expect(screen.queryByTestId('story-answers')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('story-role-organizer'));
    const bubbles = within(screen.getByTestId('story-answers')).getAllByRole('button');
    expect(bubbles).toHaveLength(6);
    expect(screen.getByText('Ich habe Buchungen erhalten.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('story-answer-bookings'));
    expect(screen.getByTestId('story-answer-bookings')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('story-role-participant'));
    expect(screen.queryByText('Ich habe Buchungen erhalten.')).not.toBeInTheDocument();
    expect(screen.getByTestId('story-answer-metPeople')).toHaveAttribute('aria-pressed', 'false');
  });

  it('prefills the first name and shows the photo; "anonym" hides both', () => {
    renderModal();
    expect(screen.getByTestId('story-first-name')).toHaveValue('Maria');
    expect(screen.getByTestId('story-photo')).toHaveAttribute('src', PHOTO);
    fireEvent.click(screen.getByTestId('story-mode-anonymous'));
    expect(screen.queryByTestId('story-photo')).not.toBeInTheDocument();
    expect(screen.queryByTestId('story-first-name')).not.toBeInTheDocument();
    expect(screen.getByTestId('story-anonymous-hint')).toBeInTheDocument();
  });

  it('does not send without a role or anything to tell', async () => {
    const submit = renderModal();
    fireEvent.click(screen.getByTestId('story-submit'));
    expect(await screen.findByTestId('story-role-error')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('story-role-participant'));
    fireEvent.click(screen.getByTestId('story-submit'));
    expect(await screen.findByTestId('story-answers-error')).toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
  });

  it('sends role, answers, text, name and the consents, then shows the card', async () => {
    const submit = renderModal();
    fireEvent.click(screen.getByTestId('story-role-participant'));
    fireEvent.click(screen.getByTestId('story-answer-community'));
    fireEvent.change(screen.getByTestId('story-text'), { target: { value: 'Wunderbar.' } });
    fireEvent.click(screen.getByTestId('story-consent-instagram'));
    fireEvent.click(screen.getByTestId('story-submit'));

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit).toHaveBeenCalledWith({
      uid: 'u1',
      role: 'participant',
      answers: ['community'],
      text: 'Wunderbar.',
      displayMode: 'firstName',
      firstName: 'Maria',
      photoURL: PHOTO,
      regionId: 'vorarlberg',
      consentPlatform: false,
      consentInstagram: true,
    });
    expect(await screen.findByTestId('story-success')).toBeInTheDocument();
    expect(screen.getByTestId('story-card-loading')).toBeInTheDocument();
    expect(requestStoryCard).toHaveBeenCalledWith('story-1');
  });

  it('shows the error and keeps the form when saving fails', async () => {
    renderModal(vi.fn(async () => Promise.reject(new Error('boom'))));
    fireEvent.click(screen.getByTestId('story-role-organizer'));
    fireEvent.click(screen.getByTestId('story-answer-network'));
    fireEvent.click(screen.getByTestId('story-submit'));
    expect(await screen.findByTestId('story-error')).toHaveTextContent(/nicht gespeichert/);
    expect(screen.getByTestId('story-submit')).toBeInTheDocument();
  });
});

describe('StoryCardPreview', () => {
  it('offers download, and sharing only where files can be shared', async () => {
    const blob = new Blob(['x'], { type: 'image/jpeg' });
    const load = vi.fn(async () => ({ blob }));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:card');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const { unmount } = render(<StoryCardPreview storyId="s1" load={load} />);
    expect(await screen.findByTestId('story-card-image')).toHaveAttribute('src', 'blob:card');
    expect(screen.getByTestId('story-card-download')).toHaveAttribute(
      'download',
      'tribe-verbindet.jpg'
    );
    expect(screen.queryByTestId('story-card-share')).not.toBeInTheDocument();
    unmount();

    const share = vi.fn(async () => {});
    Object.assign(navigator, { share, canShare: () => true });
    render(<StoryCardPreview storyId="s1" load={load} />);
    fireEvent.click(await screen.findByTestId('story-card-share'));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining('deintribe.at') })
    );
    delete (navigator as { share?: unknown }).share;
    delete (navigator as { canShare?: unknown }).canShare;
  });

  it('offers a retry when the card fails', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('x'))
      .mockReturnValue(new Promise(() => {}));
    render(<StoryCardPreview storyId="s1" load={load} />);
    fireEvent.click(await screen.findByText('Nochmal versuchen'));
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('FeedbackButton', () => {
  const renderButton = () =>
    render(
      <MemoryRouter>
        <FeedbackButton />
      </MemoryRouter>
    );

  it('guests: no invitation, the button opens the feedback form directly', () => {
    authState.user = null;
    renderButton();
    expect(screen.queryByTestId('story-invite')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('feedback-fab'));
    expect(screen.getByTestId('feedback-modal')).toBeInTheDocument();
    expect(screen.queryByTestId('feedback-menu')).not.toBeInTheDocument();
  });

  it('members: invitation until closed, remembered in localStorage', () => {
    renderButton();
    expect(screen.getByTestId('story-invite')).toHaveTextContent(
      'Du kannst jetzt deine Erfahrung mit der Welt teilen'
    );
    fireEvent.click(screen.getByTestId('story-invite-close'));
    expect(screen.queryByTestId('story-invite')).not.toBeInTheDocument();
    expect(Number(window.localStorage.getItem(STORY_INVITE_DISMISSED_KEY))).toBeGreaterThan(0);
  });

  it('members: no invitation within a month of closing it', () => {
    window.localStorage.setItem(STORY_INVITE_DISMISSED_KEY, String(Date.now() - 1000));
    renderButton();
    expect(screen.queryByTestId('story-invite')).not.toBeInTheDocument();
  });

  it('members choose between feedback and sharing an experience', () => {
    renderButton();
    fireEvent.click(screen.getByTestId('feedback-fab'));
    fireEvent.click(screen.getByTestId('feedback-choice-feedback'));
    expect(screen.getByTestId('feedback-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('feedback-fab'));
    fireEvent.click(screen.getByTestId('feedback-choice-story'));
    expect(screen.getByTestId('story-modal')).toBeInTheDocument();
  });
});
