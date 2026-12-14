import { useEffect, useMemo, useState } from 'react';
import { Heart, Pause, Play, X } from 'lucide-react';
import { usePublicStories } from '../hooks/useCommunityStories';
import { useRegionLabels } from '../hooks/useRegionLabels';
import {
  readStoryTickerClosed,
  rememberStoryTickerClosed,
  tickerSentence,
} from '../utils/communityStories';
import './StoryTicker.css';

// "Tribe verbindet." ticker above the calendar (Trello 6b1fe046): approved experience
// reports (public copies in `public_stories`, see usePublicStories) run through one line.
// CSS marquee without a library; with prefers-reduced-motion the sentences change one by
// one instead of scrolling. Pauses on hover, focus and tap; closed until the next visit
// (sessionStorage). Without reports nothing renders. Dark launch: labelFor() gives a
// region name only with two or more active regions.

const ROTATE_MS = 7000;
/** Seconds per character of the whole line; keeps the reading speed the same. */
const SECONDS_PER_CHAR = 0.2;
const MIN_DURATION_S = 20;

function prefersReducedMotion() {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
  } catch {
    return false;
  }
}

export default function StoryTicker({ regionId }) {
  const { items } = usePublicStories(regionId);
  const { labelFor } = useRegionLabels();
  const [closed, setClosed] = useState(() => readStoryTickerClosed());
  const [paused, setPaused] = useState(false);
  const [reducedMotion] = useState(prefersReducedMotion);
  const [index, setIndex] = useState(0);

  const sentences = useMemo(
    () =>
      items
        .map((story) => ({
          id: story.id,
          text: tickerSentence(story, { regionName: labelFor(story) }),
        }))
        .filter((s) => s.text),
    [items, labelFor]
  );

  const rotating = reducedMotion && sentences.length > 1 && !paused && !closed;
  useEffect(() => {
    if (!rotating) return undefined;
    const timer = setInterval(() => setIndex((i) => i + 1), ROTATE_MS);
    return () => clearInterval(timer);
  }, [rotating]);

  if (closed || sentences.length === 0) return null;

  const close = () => {
    rememberStoryTickerClosed();
    setClosed(true);
  };
  const togglePaused = () => setPaused((p) => !p);
  const chars = sentences.reduce((sum, s) => sum + s.text.length, 0);
  const duration = `${Math.max(MIN_DURATION_S, Math.round(chars * SECONDS_PER_CHAR))}s`;
  const current = sentences[index % sentences.length];

  return (
    <section
      className={`story-ticker${paused ? ' story-ticker--paused' : ''}`}
      aria-label="Tribe verbindet. Erfahrungen aus der Community"
      data-testid="story-ticker"
    >
      <span className="story-ticker-label">
        <Heart size={14} aria-hidden="true" />
        <span>Tribe verbindet.</span>
      </span>
      {/* Tapping the line pauses it (and starts it again); the button does the same by keyboard. */}
      <div className="story-ticker-viewport" onClick={togglePaused} data-testid="story-ticker-line">
        {reducedMotion ? (
          <p className="story-ticker-single" key={current.id}>
            {current.text}
          </p>
        ) : (
          <div className="story-ticker-track" style={{ '--story-ticker-duration': duration }}>
            <ul className="story-ticker-list">
              {sentences.map((s) => (
                <li key={s.id}>{s.text}</li>
              ))}
            </ul>
            {/* Second copy for the seamless loop; screen readers read the line once. */}
            <ul className="story-ticker-list" aria-hidden="true">
              {sentences.map((s) => (
                <li key={s.id}>{s.text}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <button
        type="button"
        className="story-ticker-button"
        onClick={togglePaused}
        aria-label={paused ? 'Laufband fortsetzen' : 'Laufband anhalten'}
        data-testid="story-ticker-pause"
      >
        {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
      </button>
      <button
        type="button"
        className="story-ticker-button"
        onClick={close}
        aria-label="Laufband schließen"
        data-testid="story-ticker-close"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </section>
  );
}
