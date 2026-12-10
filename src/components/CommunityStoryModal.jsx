import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Heart, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useProfile } from '../hooks/useProfile';
import { useRegion } from '../hooks/useRegion';
import { submitCommunityStory } from '../hooks/useCommunityStories';
import {
  MAX_STORY_FIRST_NAME_LENGTH,
  MAX_STORY_TEXT_LENGTH,
  STORY_ANSWERS,
  STORY_ROLE_LABELS,
  STORY_ROLES,
  STORY_SUBMIT_LABEL,
  STORY_TEXT_PLACEHOLDER,
  firstNameFromDisplayName,
  isAllowedStoryPhotoUrl,
  storyBrandName,
  storyQuestion,
  storyTextQuestion,
  validateStory,
} from '../utils/communityStories';
import StoryCardPreview from './StoryCardPreview';
import './CommunityStoryModal.css';

// "Tribe verbindet." (Trello 6b1933de): a signed-in member shares an experience. Saved as
// 'pending'; published nowhere until staff approve it (and only with the consents given).
// After sending, the personal sharing card is shown for download / sharing.
export default function CommunityStoryModal({ open, onClose, submit = submitCommunityStory }) {
  if (!open) return null;
  return <CommunityStoryDialog onClose={onClose} submit={submit} />;
}

function CommunityStoryDialog({ onClose, submit }) {
  const { user } = useAuth();
  const { profile } = useProfile(user?.uid);
  const { region, regionId, regions } = useRegion();
  // Dark launch: the region name only with two or more active regions.
  const brand = storyBrandName(region?.name, regions?.length ?? 0);

  const displayName = profile?.displayName || user?.displayName || '';
  const photoURL = [profile?.photoURL, user?.photoURL].find(isAllowedStoryPhotoUrl) ?? null;

  const [role, setRole] = useState('');
  const [answers, setAnswers] = useState([]);
  const [text, setText] = useState('');
  const [displayMode, setDisplayMode] = useState('firstName');
  const [firstName, setFirstName] = useState(() => firstNameFromDisplayName(displayName));
  const [firstNameTouched, setFirstNameTouched] = useState(false);
  const [consentPlatform, setConsentPlatform] = useState(false);
  const [consentInstagram, setConsentInstagram] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [storyId, setStoryId] = useState(null);

  // The profile arrives after the first render: fill the first name until the user types.
  useEffect(() => {
    if (!firstNameTouched) setFirstName(firstNameFromDisplayName(displayName));
  }, [displayName, firstNameTouched]);

  const handleClose = useCallback(() => {
    if (!submitting) onClose();
  }, [submitting, onClose]);

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape') handleClose();
    };
    document.addEventListener('keydown', handleEscape);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.body.style.overflow = '';
    };
  }, [handleClose]);

  const chooseRole = (next) => {
    if (next === role) return;
    setRole(next);
    // The answers differ per role.
    setAnswers([]);
  };

  const toggleAnswer = (key) =>
    setAnswers((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));

  const handleSubmit = async (e) => {
    e.preventDefault();
    const found = validateStory({ role, answers, text, displayMode, firstName });
    setErrors(found);
    if (Object.keys(found).length > 0 || !user) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const id = await submit({
        uid: user.uid,
        role,
        answers,
        text,
        displayMode,
        firstName,
        photoURL,
        regionId,
        consentPlatform,
        consentInstagram,
      });
      setStoryId(id);
    } catch (err) {
      console.error('Community story failed:', err);
      setSubmitError(
        err?.message?.startsWith('Du hast')
          ? err.message
          : 'Deine Erfahrung konnte nicht gespeichert werden. Bitte versuche es erneut.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-overlay fade-enter"
      onClick={handleClose}
      data-testid="story-modal-overlay"
    >
      <div
        className="modal-content feedback-modal story-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="story-modal-title"
        data-testid="story-modal"
      >
        <button
          type="button"
          className="modal-close"
          onClick={handleClose}
          aria-label="Schließen"
          disabled={submitting}
        >
          <X size={24} />
        </button>

        {storyId ? (
          <div className="story-modal-done" data-testid="story-success">
            <CheckCircle2 size={40} className="feedback-success-icon" aria-hidden="true" />
            <h2 id="story-modal-title">Danke fürs Teilen!</h2>
            <p>
              Hier ist deine persönliche Karte. Du kannst sie herunterladen oder direkt teilen.
              {(consentPlatform || consentInstagram) &&
                ' Veröffentlicht wird deine Erfahrung erst, nachdem unser Team sie freigegeben hat.'}
            </p>
            <StoryCardPreview storyId={storyId} />
            <button
              type="button"
              className="btn btn-secondary story-modal-close-done"
              onClick={handleClose}
              data-testid="story-close-success"
            >
              Schließen
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <p className="story-modal-kicker">
              <Heart size={16} aria-hidden="true" /> Tribe verbindet.
            </p>
            <h2 id="story-modal-title" className="story-modal-title" data-testid="story-title">
              {storyQuestion(brand)}
            </h2>

            <fieldset className="story-modal-fieldset">
              <legend>Ich bin …</legend>
              <div className="story-modal-roles" role="radiogroup" aria-label="Ich bin">
                {STORY_ROLES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={role === r}
                    className={`story-chip story-chip--role${role === r ? ' story-chip--active' : ''}`}
                    onClick={() => chooseRole(r)}
                    disabled={submitting}
                    data-testid={`story-role-${r}`}
                  >
                    {STORY_ROLE_LABELS[r]}
                  </button>
                ))}
              </div>
              {errors.role && (
                <span className="error-text" data-testid="story-role-error">
                  {errors.role}
                </span>
              )}
            </fieldset>

            {role && (
              <fieldset className="story-modal-fieldset" data-testid="story-answers">
                <legend>Was trifft auf dich zu? (mehrere möglich)</legend>
                <div className="story-modal-bubbles">
                  {STORY_ANSWERS[role].map((a) => (
                    <button
                      key={a.key}
                      type="button"
                      aria-pressed={answers.includes(a.key)}
                      className={`story-chip${answers.includes(a.key) ? ' story-chip--active' : ''}`}
                      onClick={() => toggleAnswer(a.key)}
                      disabled={submitting}
                      data-testid={`story-answer-${a.key}`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {errors.answers && (
              <span className="error-text" data-testid="story-answers-error">
                {errors.answers}
              </span>
            )}

            <div className="form-group">
              <label htmlFor="story-text">{storyTextQuestion(brand)}</label>
              <textarea
                id="story-text"
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, MAX_STORY_TEXT_LENGTH))}
                placeholder={STORY_TEXT_PLACEHOLDER}
                rows={5}
                maxLength={MAX_STORY_TEXT_LENGTH}
                disabled={submitting}
                data-testid="story-text"
              />
              <div className="feedback-modal-row-meta">
                {errors.text && <span className="error-text">{errors.text}</span>}
                <span className="feedback-modal-count">
                  {text.length} / {MAX_STORY_TEXT_LENGTH}
                </span>
              </div>
            </div>

            <fieldset className="story-modal-fieldset">
              <legend>Wie möchtest du teilen?</legend>
              <label className="story-modal-option">
                <input
                  type="radio"
                  name="story-display"
                  checked={displayMode === 'firstName'}
                  onChange={() => setDisplayMode('firstName')}
                  disabled={submitting}
                  data-testid="story-mode-firstName"
                />
                <span>Mit meinem Vornamen</span>
              </label>
              <label className="story-modal-option">
                <input
                  type="radio"
                  name="story-display"
                  checked={displayMode === 'anonymous'}
                  onChange={() => setDisplayMode('anonymous')}
                  disabled={submitting}
                  data-testid="story-mode-anonymous"
                />
                <span>Anonym</span>
              </label>
              {displayMode === 'firstName' ? (
                <div className="story-modal-person" data-testid="story-person">
                  {photoURL && (
                    <img
                      src={photoURL}
                      alt=""
                      className="story-modal-photo"
                      data-testid="story-photo"
                    />
                  )}
                  <div className="form-group story-modal-name">
                    <label htmlFor="story-first-name">Vorname</label>
                    <input
                      id="story-first-name"
                      type="text"
                      value={firstName}
                      onChange={(e) => {
                        setFirstNameTouched(true);
                        setFirstName(e.target.value.slice(0, MAX_STORY_FIRST_NAME_LENGTH));
                      }}
                      maxLength={MAX_STORY_FIRST_NAME_LENGTH}
                      disabled={submitting}
                      data-testid="story-first-name"
                    />
                    {errors.firstName && (
                      <span className="error-text" data-testid="story-first-name-error">
                        {errors.firstName}
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <p className="feedback-modal-hint" data-testid="story-anonymous-hint">
                  Ohne Namen und ohne Foto. Auf deiner Karte steht statt deines Fotos das
                  Tribe-Logo.
                </p>
              )}
            </fieldset>

            <fieldset className="story-modal-fieldset">
              <legend>Darf deine Erfahrung veröffentlicht werden? (freiwillig)</legend>
              <label className="story-modal-option">
                <input
                  type="checkbox"
                  checked={consentPlatform}
                  onChange={(e) => setConsentPlatform(e.target.checked)}
                  disabled={submitting}
                  data-testid="story-consent-platform"
                />
                <span>
                  Ja, auf der Tribe-Plattform (
                  {displayMode === 'anonymous' ? 'anonym' : 'mit Vornamen und Foto'}).
                </span>
              </label>
              <label className="story-modal-option">
                <input
                  type="checkbox"
                  checked={consentInstagram}
                  onChange={(e) => setConsentInstagram(e.target.checked)}
                  disabled={submitting}
                  data-testid="story-consent-instagram"
                />
                <span>Ja, auf dem regionalen Tribe-Instagram-Account.</span>
              </label>
              <p className="feedback-modal-hint">
                Veröffentlicht wird erst, nachdem unser Team deine Erfahrung freigegeben hat. Du
                kannst deine Zustimmung jederzeit in deinem Profil unter „Meine Erfahrungen“
                widerrufen. Mehr in der{' '}
                <a href="/datenschutz#erfahrungsberichte" target="_blank" rel="noopener noreferrer">
                  Datenschutzerklärung
                </a>
                .
              </p>
            </fieldset>

            {submitError && (
              <div className="feedback-modal-error" role="alert" data-testid="story-error">
                {submitError}
              </div>
            )}

            <div className="feedback-modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleClose}
                disabled={submitting}
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
                data-testid="story-submit"
              >
                {submitting ? 'Wird gespeichert…' : STORY_SUBMIT_LABEL}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
