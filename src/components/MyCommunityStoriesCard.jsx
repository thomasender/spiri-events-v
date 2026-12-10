import { useState } from 'react';
import {
  deleteCommunityStory,
  useMyCommunityStories,
  withdrawStoryConsents,
} from '../hooks/useCommunityStories';
import {
  STORY_ROLE_LABELS,
  STORY_STATUS_LABELS,
  storyAnswerLabel,
} from '../utils/communityStories';
import StoryCardPreview from './StoryCardPreview';
import './CommunityStoryModal.css';

// Profile: the member's own "Tribe verbindet." reports. Withdraw the consents (nothing is
// published any more) or delete a report (its card is deleted too). Hidden while there is
// none.
export default function MyCommunityStoriesCard({ uid }) {
  const { items, loading } = useMyCommunityStories(uid);
  const [cardFor, setCardFor] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  if (loading || items.length === 0) return null;

  const run = async (storyId, action) => {
    setBusyId(storyId);
    setError('');
    try {
      await action(storyId);
    } catch (err) {
      console.warn('Story action failed:', err);
      setError('Das hat leider nicht geklappt. Bitte versuche es erneut.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = (storyId) => {
    if (!window.confirm('Diese Erfahrung und ihre Karte wirklich löschen?')) return;
    if (cardFor === storyId) setCardFor(null);
    run(storyId, deleteCommunityStory);
  };

  return (
    <section className="profile-card" data-testid="profile-stories">
      <h2 className="profile-card-title">Meine Erfahrungen</h2>
      <p className="profile-card-hint">
        Was du bei „Tribe verbindet.“ geteilt hast. Veröffentlicht wird nur, wofür du zugestimmt
        hast und was unser Team freigegeben hat.
      </p>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <ul className="my-stories-list">
        {items.map((story) => {
          const consents = story.consentPlatform || story.consentInstagram;
          const answers = (story.answers ?? [])
            .map((key) => storyAnswerLabel(story.role, key))
            .filter(Boolean);
          return (
            <li key={story.id} className="my-stories-item" data-testid="my-story">
              <p className="my-stories-meta">
                {STORY_ROLE_LABELS[story.role]} ·{' '}
                {story.displayMode === 'firstName' ? story.firstName : 'anonym'} ·{' '}
                {STORY_STATUS_LABELS[story.status] ?? story.status}
              </p>
              {story.text ? (
                <p className="my-stories-text">{story.text}</p>
              ) : (
                <p className="my-stories-text">{answers.join(' ')}</p>
              )}
              <p className="my-stories-meta">
                Veröffentlichen erlaubt: Plattform {story.consentPlatform ? 'ja' : 'nein'},
                Instagram {story.consentInstagram ? 'ja' : 'nein'}
              </p>
              <div className="my-stories-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCardFor(cardFor === story.id ? null : story.id)}
                  data-testid="my-story-card"
                >
                  {cardFor === story.id ? 'Karte ausblenden' : 'Karte anzeigen'}
                </button>
                {consents && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => run(story.id, withdrawStoryConsents)}
                    disabled={busyId === story.id}
                    data-testid="my-story-withdraw"
                  >
                    Zustimmung widerrufen
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary my-stories-delete"
                  onClick={() => handleDelete(story.id)}
                  disabled={busyId === story.id}
                  data-testid="my-story-delete"
                >
                  Löschen
                </button>
              </div>
              {cardFor === story.id && <StoryCardPreview storyId={story.id} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
