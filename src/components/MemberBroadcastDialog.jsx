import { useState } from 'react';
import { callable } from '../lib/firebase';
import { uploadBroadcastImage } from '../lib/imageUpload';
import { useAuth } from '../hooks/useAuth';
import { DM_MAX_LENGTH } from '../utils/messenger';
import { broadcastSkipLines } from '../utils/members';
import { getPlainTextLength, sanitizeHtml, stripHtml } from '../utils/sanitize';
import RichTextEditorLazy from './RichTextEditorLazy';
import RichTextView from './RichTextView';

function newRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function errorText(err) {
  // The callable's own messages are written for the admin (German, plain).
  const own = [
    'functions/invalid-argument',
    'functions/failed-precondition',
    'functions/resource-exhausted',
  ];
  if (own.includes(err?.code) && typeof err?.message === 'string' && err.message) {
    return err.message;
  }
  return 'Das hat nicht geklappt. Bitte versuche es später noch einmal.';
}

function members(n) {
  return `${n} ${n === 1 ? 'Mitglied' : 'Mitglieder'}`;
}

// Whether the editor's HTML has something to send: text or at least one picture.
export function broadcastHasContent(html) {
  const clean = sanitizeHtml(html);
  return stripHtml(clean).trim() !== '' || /<img\b/i.test(clean);
}

// Super-Admin only: one formatted text (bold, lists, links, pictures) to many
// members, each as a private message from the admin's own account
// (adminSendBroadcastDm; the server sanitises the HTML again). Steps: write ->
// check (dryRun counts) -> send -> result. One request id per dialog, so a
// double click or a retry never sends twice. No time limit between two sends.
export default function MemberBroadcastDialog({ recipientUids, sourceLabel, onClose }) {
  const { user } = useAuth();
  const [html, setHtml] = useState('');
  const [step, setStep] = useState('compose');
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [requestId] = useState(newRequestId);
  const length = getPlainTextLength(html);
  const hasContent = broadcastHasContent(html);

  const call = (dryRun) =>
    callable('adminSendBroadcastDm')({
      recipientUids,
      html,
      // Plain-text version for older servers; the server derives its own from the HTML.
      text: stripHtml(html),
      dryRun,
      requestId,
    }).then((r) => r.data);

  const check = async () => {
    setError(null);
    if (!hasContent) {
      setError('Die Nachricht ist leer.');
      return;
    }
    if (length > DM_MAX_LENGTH) {
      setError(`Die Nachricht darf höchstens ${DM_MAX_LENGTH} Zeichen lang sein.`);
      return;
    }
    setBusy(true);
    try {
      setPreview(await call(true));
      setStep('confirm');
    } catch (err) {
      console.error('Broadcast check failed:', err?.code, err);
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    setError(null);
    setBusy(true);
    try {
      setResult(await call(false));
      setStep('done');
    } catch (err) {
      console.error('Broadcast send failed:', err?.code, err);
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const skipLines = broadcastSkipLines((step === 'done' ? result : preview)?.skipReasons);

  return (
    <div className="members-dialog-backdrop" role="presentation">
      <div
        className="members-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Nachricht an Mitglieder"
        data-testid="member-broadcast-dialog"
      >
        <h2>Nachricht an {members(recipientUids.length)}</h2>
        <p className="members-dialog-hint">
          {sourceLabel} Die Nachricht kommt von deinem Konto ins Postfach der Mitglieder. Wer
          E-Mail-Benachrichtigungen für neue Nachrichten an hat, bekommt auch eine E-Mail. Antworten
          landen in deinem Postfach.
        </p>

        {step === 'compose' && (
          <>
            <span className="members-broadcast-label">Nachricht</span>
            <RichTextEditorLazy
              value={html}
              onChange={setHtml}
              placeholder="Deine Nachricht an die Mitglieder…"
              maxLength={DM_MAX_LENGTH}
              testId="member-broadcast-text"
              uploadImage={(file) => uploadBroadcastImage(file, user?.uid)}
            />
          </>
        )}

        {step === 'confirm' && preview && (
          <>
            <div className="members-broadcast-preview" aria-label="Vorschau">
              <span className="members-broadcast-preview-label">Vorschau</span>
              <RichTextView html={html} />
            </div>
            <p data-testid="member-broadcast-summary">
              Wird an <strong>{members(preview.sent)}</strong> gesendet
              {preview.skipped > 0 ? `, ${preview.skipped} übersprungen.` : '.'}
            </p>
            {skipLines.length > 0 && (
              <ul className="members-broadcast-reasons">
                {skipLines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </>
        )}

        {step === 'done' && result && (
          <p data-testid="member-broadcast-result" role="status">
            {result.alreadyProcessed
              ? 'Diese Nachricht wurde bereits gesendet.'
              : `Gesendet an ${members(result.sent)}.`}
            {result.skipped > 0 ? ` ${result.skipped} übersprungen.` : ''}
            {result.failed > 0 ? ` Bei ${members(result.failed)} hat es nicht geklappt.` : ''}
          </p>
        )}

        {error && (
          <p className="members-error" role="alert">
            {error}
          </p>
        )}

        <div className="members-dialog-actions">
          {step === 'compose' && (
            <>
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
                Abbrechen
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={check}
                disabled={busy || !hasContent || length > DM_MAX_LENGTH}
              >
                Weiter
              </button>
            </>
          )}
          {step === 'confirm' && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setStep('compose')}
                disabled={busy}
              >
                Text ändern
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={send}
                disabled={busy || !preview || preview.sent === 0}
              >
                Jetzt an {members(preview?.sent ?? 0)} senden
              </button>
            </>
          )}
          {step === 'done' && (
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Schließen
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
