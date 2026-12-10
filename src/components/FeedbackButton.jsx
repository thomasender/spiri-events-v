import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bug, Heart, MessageSquare, X } from 'lucide-react';
import FeedbackModal from './FeedbackModal';
import CommunityStoryModal from './CommunityStoryModal';
import { useAuth } from '../hooks/useAuth';
import {
  STORY_INVITE_TEXT,
  readStoryInviteDismissedAt,
  rememberStoryInviteDismissed,
  shouldShowStoryInvite,
} from '../utils/communityStories';
import './FeedbackButton.css';

// Guests: the button opens the feedback form as before. Signed-in members first choose
// between "Fehler / Feedback melden" and "Erfahrung teilen" ("Tribe verbindet.",
// Trello 6b1933de), and see a small invitation bubble until they close it (then at most
// once a month again).
export default function FeedbackButton() {
  const { user } = useAuth();
  const signedIn = Boolean(user);
  const [open, setOpen] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dismissedAt, setDismissedAt] = useState(() => readStoryInviteDismissedAt());
  // Checked against the time the page was opened; the pause is a month, so that is enough.
  const [openedAt] = useState(() => Date.now());
  const location = useLocation();
  const [pageUrl, setPageUrl] = useState('');
  const wrapRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setPageUrl(window.location.href);
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const onPointer = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [menuOpen]);

  // A sign-out closes what belongs to members only.
  useEffect(() => {
    if (!signedIn) {
      setMenuOpen(false);
      setStoryOpen(false);
    }
  }, [signedIn]);

  const showInvite =
    !menuOpen && !storyOpen && shouldShowStoryInvite({ signedIn, dismissedAt, now: openedAt });

  const dismissInvite = () => {
    const now = Date.now();
    rememberStoryInviteDismissed(now);
    setDismissedAt(now);
  };

  const handleFab = () => {
    if (!signedIn) {
      setOpen(true);
      return;
    }
    setMenuOpen((v) => !v);
  };

  const openStory = () => {
    dismissInvite();
    setMenuOpen(false);
    setStoryOpen(true);
  };

  const openFeedback = () => {
    setMenuOpen(false);
    setOpen(true);
  };

  return (
    <>
      <div className="feedback-fab-wrap" ref={wrapRef}>
        {showInvite && (
          <div className="feedback-invite" data-testid="story-invite">
            <button
              type="button"
              className="feedback-invite-text"
              onClick={openStory}
              data-testid="story-invite-open"
            >
              {STORY_INVITE_TEXT}
            </button>
            <button
              type="button"
              className="feedback-invite-close"
              onClick={dismissInvite}
              aria-label="Hinweis schließen"
              data-testid="story-invite-close"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}
        {menuOpen && (
          <div className="feedback-menu" role="menu" data-testid="feedback-menu">
            <button
              type="button"
              role="menuitem"
              className="feedback-menu-item"
              onClick={openFeedback}
              data-testid="feedback-choice-feedback"
            >
              <Bug size={16} aria-hidden="true" />
              <span>Fehler / Feedback melden</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="feedback-menu-item"
              onClick={openStory}
              data-testid="feedback-choice-story"
            >
              <Heart size={16} aria-hidden="true" />
              <span>Erfahrung teilen</span>
            </button>
          </div>
        )}
        <button
          type="button"
          className="feedback-fab"
          onClick={handleFab}
          aria-label="Feedback geben"
          aria-haspopup={signedIn ? 'menu' : 'dialog'}
          aria-expanded={signedIn ? menuOpen : undefined}
          data-testid="feedback-fab"
        >
          <MessageSquare size={22} aria-hidden="true" />
          <span className="feedback-fab-label">Feedback</span>
        </button>
      </div>
      <FeedbackModal open={open} onClose={() => setOpen(false)} pageUrl={pageUrl} />
      {signedIn && <CommunityStoryModal open={storyOpen} onClose={() => setStoryOpen(false)} />}
    </>
  );
}
