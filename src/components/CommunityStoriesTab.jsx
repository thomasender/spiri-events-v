import { useMemo, useState } from 'react';
import { Check, Heart, Pencil, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useStaffRole } from '../hooks/useStaffRole';
import { useRegionLabels } from '../hooks/useRegionLabels';
import { useCommunityStoriesAdmin } from '../hooks/useCommunityStories';
import {
  STORY_ROLE_LABELS,
  STORY_STATUS_LABELS,
  storyAnswerLabel,
} from '../utils/communityStories';
import './FeedbackTab.css';
import './CommunityStoriesTab.css';

// Admin tab "Erfahrungen" ("Tribe verbindet.", Trello 6b1933de): approve, reject or shorten
// experience reports. Super-Admins see all, a Regions-Moderator:in those of her regions.
// Approving a report with platform consent shows it in the ticker on the start page (the
// server mirrors it into `public_stories`, Trello 6b1fe046). Without that consent it cannot
// be approved; Instagram comes later and will only use approved reports with its consent.

const FILTERS = [
  { id: 'pending', label: 'Wartet' },
  { id: 'approved', label: 'Freigegeben' },
  { id: 'rejected', label: 'Abgelehnt' },
  { id: 'all', label: 'Alle' },
];

function formatDate(timestamp) {
  if (!timestamp) return '';
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  return date.toLocaleString('de-DE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function CommunityStoriesTab() {
  const { user } = useAuth();
  const access = useStaffRole();
  const { labelFor } = useRegionLabels();
  const { items, loading, error, review } = useCommunityStoriesAdmin(access, user?.uid);
  const [filter, setFilter] = useState('pending');
  const [editing, setEditing] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState('');

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, rejected: 0, all: items.length };
    items.forEach((s) => {
      if (c[s.status] !== undefined) c[s.status] += 1;
    });
    return c;
  }, [items]);
  const shown = filter === 'all' ? items : items.filter((s) => s.status === filter);

  const act = async (storyId, changes) => {
    setBusyId(storyId);
    setActionError('');
    try {
      await review(storyId, changes);
      if (editing?.id === storyId) setEditing(null);
    } catch (err) {
      console.warn('Story review failed:', err);
      setActionError('Das hat leider nicht geklappt. Bitte versuche es erneut.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading || access.loading) {
    return <div className="loading-spinner" data-testid="stories-tab-loading"></div>;
  }

  if (error) {
    return (
      <div className="feedback-tab-error" role="alert" data-testid="stories-tab-error">
        Erfahrungen konnten nicht geladen werden.
      </div>
    );
  }

  return (
    <div className="stories-tab" data-testid="stories-tab">
      <p className="stories-tab-intro">
        Erfahrungsberichte aus „Tribe verbindet.“. Veröffentlicht wird nur, was hier freigegeben
        ist, und nur dort, wo die Person zugestimmt hat. Lange Texte kannst du kürzen.
      </p>
      <div className="stories-tab-filters" role="tablist" aria-label="Status">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            className={`stories-tab-filter${filter === f.id ? ' stories-tab-filter--active' : ''}`}
            onClick={() => setFilter(f.id)}
            data-testid={`stories-filter-${f.id}`}
          >
            {f.label} ({counts[f.id]})
          </button>
        ))}
      </div>

      {actionError && (
        <div className="feedback-tab-error" role="alert">
          {actionError}
        </div>
      )}

      {shown.length === 0 ? (
        <div className="feedback-tab-empty" data-testid="stories-tab-empty">
          <Heart size={32} aria-hidden="true" />
          <p>Hier ist gerade nichts.</p>
        </div>
      ) : (
        <ul className="feedback-tab-list">
          {shown.map((story) => {
            const region = labelFor(story);
            const answers = (story.answers ?? [])
              .map((key) => storyAnswerLabel(story.role, key))
              .filter(Boolean);
            const isEditing = editing?.id === story.id;
            const tooLong = isEditing && editing.text.trim().length > (story.text ?? '').length;
            return (
              <li
                key={story.id}
                className={`feedback-item stories-item stories-item--${story.status}`}
                data-testid="story-item"
                data-story-status={story.status}
              >
                <header className="feedback-item-header">
                  <div className="feedback-item-meta">
                    <span className="feedback-item-status">
                      {STORY_STATUS_LABELS[story.status] ?? story.status}
                    </span>
                    <time className="feedback-item-time">{formatDate(story.createdAt)}</time>
                    {region && <span className="stories-item-region">{region}</span>}
                  </div>
                  <div className="feedback-item-actions">
                    {story.status !== 'approved' && (
                      <button
                        type="button"
                        className="feedback-item-action"
                        onClick={() => act(story.id, { status: 'approved' })}
                        disabled={busyId === story.id || !story.consentPlatform}
                        title={
                          story.consentPlatform
                            ? undefined
                            : 'Keine Zustimmung für die Website: nicht freigebbar.'
                        }
                        data-testid="story-approve"
                      >
                        <Check size={16} aria-hidden="true" />
                        <span>Freigeben</span>
                      </button>
                    )}
                    {story.status !== 'rejected' && (
                      <button
                        type="button"
                        className="feedback-item-action"
                        onClick={() => act(story.id, { status: 'rejected' })}
                        disabled={busyId === story.id}
                        data-testid="story-reject"
                      >
                        <X size={16} aria-hidden="true" />
                        <span>Ablehnen</span>
                      </button>
                    )}
                    {story.text && !isEditing && (
                      <button
                        type="button"
                        className="feedback-item-action"
                        onClick={() => setEditing({ id: story.id, text: story.text })}
                        data-testid="story-shorten"
                      >
                        <Pencil size={16} aria-hidden="true" />
                        <span>Text kürzen</span>
                      </button>
                    )}
                  </div>
                </header>

                <div className="stories-item-person">
                  {story.displayMode === 'firstName' && story.photoURL && (
                    <img src={story.photoURL} alt="" className="stories-item-photo" />
                  )}
                  <span>
                    <strong>
                      {story.displayMode === 'firstName' ? story.firstName : 'Anonym'}
                    </strong>
                    {' · '}
                    {STORY_ROLE_LABELS[story.role] ?? story.role}
                  </span>
                </div>

                {answers.length > 0 && (
                  <ul className="stories-item-answers">
                    {answers.map((label) => (
                      <li key={label}>{label}</li>
                    ))}
                  </ul>
                )}

                {isEditing ? (
                  <div className="stories-item-edit">
                    <textarea
                      value={editing.text}
                      onChange={(e) => setEditing({ id: story.id, text: e.target.value })}
                      rows={4}
                      aria-label="Text kürzen"
                      data-testid="story-shorten-text"
                    />
                    {tooLong && (
                      <span className="error-text">
                        Der Text darf nur kürzer werden, nicht länger.
                      </span>
                    )}
                    <div className="feedback-item-actions">
                      <button
                        type="button"
                        className="feedback-item-action"
                        onClick={() => act(story.id, { text: editing.text })}
                        disabled={
                          busyId === story.id ||
                          tooLong ||
                          (!editing.text.trim() && answers.length === 0)
                        }
                        data-testid="story-shorten-save"
                      >
                        <Check size={16} aria-hidden="true" />
                        <span>Speichern</span>
                      </button>
                      <button
                        type="button"
                        className="feedback-item-action"
                        onClick={() => setEditing(null)}
                      >
                        <span>Abbrechen</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  story.text && <p className="feedback-item-description">{story.text}</p>
                )}

                {!story.consentPlatform && (
                  <p className="stories-item-no-consent" role="note" data-testid="story-no-consent">
                    Diese Person hat der Veröffentlichung auf der Website nicht (mehr) zugestimmt.
                    Der Bericht kann deshalb nicht freigegeben werden und erscheint nicht im
                    Laufband.
                  </p>
                )}

                <p className="stories-item-consent" data-testid="story-consents">
                  Plattform: {story.consentPlatform ? 'ja' : 'nein'} · Instagram:{' '}
                  {story.consentInstagram ? 'ja' : 'nein'}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
