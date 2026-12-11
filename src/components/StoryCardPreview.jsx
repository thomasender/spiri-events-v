import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Loader2, RefreshCw, Share2 } from 'lucide-react';
import { requestStoryCard } from '../hooks/useCommunityStories';
import { canShareFile, STORY_CARD_FILE_NAME, STORY_SHARE_TEXT } from '../utils/communityStories';

// "Tribe verbindet." card of one report: rendered on the server on request, then shown
// with "Herunterladen" and, where the browser can share files (mostly phones), "Teilen".
// Nothing is posted anywhere from here.
export default function StoryCardPreview({ storyId, load = requestStoryCard }) {
  const [state, setState] = useState({ status: 'loading', blob: null, error: null });
  const [objectUrl, setObjectUrl] = useState(null);
  const [shareError, setShareError] = useState('');
  const attempt = useRef(0);

  const run = useCallback(async () => {
    const mine = ++attempt.current;
    setState({ status: 'loading', blob: null, error: null });
    try {
      const { blob } = await load(storyId);
      if (mine === attempt.current) setState({ status: 'ready', blob, error: null });
    } catch (error) {
      console.warn('Story card failed:', error);
      if (mine === attempt.current) setState({ status: 'error', blob: null, error });
    }
  }, [load, storyId]);

  useEffect(() => {
    run();
    return () => {
      attempt.current += 1;
    };
  }, [run]);

  useEffect(() => {
    if (!state.blob) {
      setObjectUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(state.blob);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [state.blob]);

  const file =
    state.blob && typeof File !== 'undefined'
      ? new File([state.blob], STORY_CARD_FILE_NAME, { type: 'image/jpeg' })
      : null;
  const shareable = file && typeof navigator !== 'undefined' && canShareFile(navigator, file);

  const handleShare = async () => {
    setShareError('');
    try {
      await navigator.share({ files: [file], title: 'Tribe verbindet.', text: STORY_SHARE_TEXT });
    } catch (err) {
      // Closing the share sheet is not an error.
      if (err?.name !== 'AbortError') {
        setShareError('Teilen hat nicht geklappt. Lade die Karte herunter und teile sie selbst.');
      }
    }
  };

  if (state.status === 'loading') {
    return (
      <div
        className="story-card-preview story-card-preview--loading"
        data-testid="story-card-loading"
      >
        <Loader2 size={22} className="spin" aria-hidden="true" />
        <span>Deine Karte wird erstellt…</span>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="story-card-preview" data-testid="story-card-error">
        <p className="story-card-preview-error" role="alert">
          Die Karte konnte gerade nicht erstellt werden. Deine Erfahrung ist aber gespeichert.
        </p>
        <button type="button" className="btn btn-secondary" onClick={run}>
          <RefreshCw size={16} aria-hidden="true" />
          <span>Nochmal versuchen</span>
        </button>
      </div>
    );
  }

  return (
    <div className="story-card-preview" data-testid="story-card-ready">
      {objectUrl && (
        <img
          src={objectUrl}
          alt="Deine Karte „Tribe verbindet.“"
          className="story-card-preview-image"
          data-testid="story-card-image"
        />
      )}
      <div className="story-card-preview-actions">
        {objectUrl && (
          <a
            href={objectUrl}
            download={STORY_CARD_FILE_NAME}
            className="btn btn-secondary"
            data-testid="story-card-download"
          >
            <Download size={16} aria-hidden="true" />
            <span>Herunterladen</span>
          </a>
        )}
        {shareable && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleShare}
            data-testid="story-card-share"
          >
            <Share2 size={16} aria-hidden="true" />
            <span>Teilen</span>
          </button>
        )}
      </div>
      {shareError && (
        <p className="story-card-preview-error" role="alert">
          {shareError}
        </p>
      )}
    </div>
  );
}
