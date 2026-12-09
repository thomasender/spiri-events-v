import { Link } from 'react-router-dom';
import { Eye, X } from 'lucide-react';
import './ViewAsMember.css';

// "Ansicht als …" (docs/view-as-member.md): banner and the member's profile,
// favourites and Postfach metadata. Purely presentational; data from
// adminGetMemberView (useMemberView).

const DATE_TIME = new Intl.DateTimeFormat('de-AT', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Vienna',
});

export function formatViewAsTime(iso) {
  if (!iso) return '–';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '–' : DATE_TIME.format(d);
}

function formatEventDate(value) {
  if (!value) return '';
  const [y, m, d] = value.split('-');
  return y && m && d ? `${d}.${m}.${y}` : value;
}

const NOTIFICATION_LABELS = {
  notifyOnSubmitted: 'E-Mail: Event eingereicht',
  notifyOnChangesRequested: 'E-Mail: Änderungswunsch',
  notifyOnPublished: 'E-Mail: Event veröffentlicht',
  notifyOnDeleted: 'E-Mail: Event gelöscht',
  notifyOnContactMessage: 'E-Mail: Kontaktanfrage',
  notifyOnFavoriteCancelled: 'E-Mail: Favorit abgesagt',
  notifyOnDirectMessage: 'E-Mail: Private Nachricht',
  notifyOnEventChat: 'E-Mail: Event-Chat',
  notifyNewsletter: 'Newsletter',
  pushOnEventStatus: 'Push: Event-Status',
  pushOnDirectMessage: 'Push: Private Nachricht',
  pushOnMention: 'Push: Erwähnung',
  pushOnEventChat: 'Push: Event-Chat',
  pushStaffReview: 'Push: Review (Team)',
};

const yesNo = (v) => (v ? 'ja' : 'nein');

export function ViewAsBanner({ name, onExit }) {
  return (
    <div className="view-as-banner" role="status" data-testid="view-as-banner">
      <Eye size={18} aria-hidden="true" />
      <p className="view-as-banner-text">
        Du siehst die Verwaltung von <strong>{name}</strong> (nur lesen)
      </p>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={onExit}
        data-testid="view-as-exit"
      >
        <X size={16} aria-hidden="true" />
        <span>Beenden</span>
      </button>
    </div>
  );
}

function Row({ label, children }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children || '–'}</dd>
    </>
  );
}

export function MemberViewDetails({ data }) {
  const { profile, favorites = [], mailbox } = data;
  const social = Object.entries(profile.socialMedia || {});
  const switches = Object.entries(profile.notifications || {});
  return (
    <div className="view-as-details" data-testid="view-as-details">
      <details className="view-as-section" open>
        <summary>Profil</summary>
        <dl className="view-as-list">
          <Row label="Name">{profile.displayName}</Row>
          <Row label="Benutzername">{profile.username}</Row>
          <Row label="E-Mail">
            {profile.email}
            {profile.email ? ` (${profile.emailVerified ? 'bestätigt' : 'nicht bestätigt'})` : ''}
          </Row>
          <Row label="Registriert">{formatViewAsTime(profile.createdAt)}</Row>
          <Row label="Zuletzt angemeldet">{formatViewAsTime(profile.lastSignInAt)}</Row>
          {profile.disabled && <Row label="Konto">gesperrt</Row>}
          <Row label="Öffentliches Profil">
            {profile.slug ? <Link to={`/${profile.slug}`}>/{profile.slug}</Link> : null}
          </Row>
          <Row label="Im Verzeichnis">{yesNo(profile.listedInDirectory)}</Row>
          <Row label="Kategorien">{profile.directoryCategories?.join(', ')}</Row>
          <Row label="Orte">{profile.directoryRegions?.join(', ')}</Row>
          <Row label="Website">{profile.website}</Row>
          <Row label="Kontakt">{profile.contact}</Row>
          <Row label="Social Media">{social.map(([k, v]) => `${k}: ${v}`).join(', ')}</Row>
          <Row label="Instagram-Teilen erlaubt">{yesNo(profile.instagramConsentDefault)}</Row>
          <Row label="Online-Status zeigen">{yesNo(profile.showOnlineStatus)}</Row>
          <Row label="Erwähnungen erlaubt">{yesNo(profile.allowMentions)}</Row>
          <Row label="Benachrichtigungen">
            {switches.length > 0
              ? switches
                  .map(([k, v]) => `${NOTIFICATION_LABELS[k] || k}: ${v ? 'an' : 'aus'}`)
                  .join(' · ')
              : 'Standard'}
          </Row>
        </dl>
      </details>

      <details className="view-as-section">
        <summary>Favoriten ({favorites.length})</summary>
        {favorites.length === 0 ? (
          <p className="view-as-muted">Keine Favoriten.</p>
        ) : (
          <ul className="view-as-items" data-testid="view-as-favorites">
            {favorites.map((f) => (
              <li key={f.eventId}>
                {f.exists ? (
                  <Link to={`/event/${f.slug || f.eventId}`}>{f.title || 'Ohne Titel'}</Link>
                ) : (
                  <span className="view-as-muted">Event gibt es nicht mehr</span>
                )}
                {f.date && <span className="view-as-muted"> · {formatEventDate(f.date)}</span>}
              </li>
            ))}
          </ul>
        )}
      </details>

      <details className="view-as-section">
        <summary>
          Postfach ({mailbox?.conversationCount ?? 0} Unterhaltungen
          {mailbox?.unreadCount ? `, ${mailbox.unreadCount} ungelesen` : ''})
        </summary>
        <p className="view-as-muted">
          Aus Datenschutzgründen nur Gesprächspartner, Zeitpunkt der letzten Nachricht und ob sie
          gelesen wurde. Nachrichteninhalte sind nicht einsehbar.
        </p>
        {mailbox?.conversations?.length > 0 && (
          <ul className="view-as-items" data-testid="view-as-mailbox">
            {mailbox.conversations.map((c, i) => (
              <li key={`${c.partnerName}-${i}`}>
                <strong>{c.partnerName}</strong>
                <span className="view-as-muted"> · {formatViewAsTime(c.lastMessageAt)}</span>
                {c.unread && <span className="view-as-unread"> · ungelesen</span>}
              </li>
            ))}
          </ul>
        )}
      </details>
    </div>
  );
}
