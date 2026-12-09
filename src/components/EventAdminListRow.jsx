import { Link } from 'react-router-dom';
import {
  Edit2,
  Trash2,
  MapPin,
  Mail,
  Eye,
  CheckCircle,
  Repeat,
  Send,
  FileText,
  Copy,
  RefreshCw,
  MessageCircle,
  Pencil,
  Ban,
} from 'lucide-react';
import StatusBadge from './StatusBadge';
import { formatDayNumber, formatMonthShort, formatWeekdayShort } from '../utils/eventFormat';
import { getNextUpcomingOccurrence, getRecurrenceLabel } from '../utils/eventOccurrences';
import { getEventLocationLabel, isMultiDayEvent } from '../utils/eventFormat';
import { getEventFallbackImage } from '../utils/eventFallbacks';
import { getExpiryHint } from '../utils/eventExpiry';
import EventCoverImage from './EventCoverImage';
import { useViewAs } from '../hooks/useViewAs';
import './EventAdminListRow.css';

function formatDate(dateStr) {
  if (!dateStr) return '';
  let date;
  if (typeof dateStr === 'string') {
    const [year, month, day] = dateStr.split('-');
    date = new Date(year, month - 1, day);
  } else if (typeof dateStr === 'object' && typeof dateStr.toDate === 'function') {
    date = dateStr.toDate();
  } else if (dateStr instanceof Date) {
    date = dateStr;
  } else {
    date = new Date(dateStr);
  }
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('de-DE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatTimestamp(ts) {
  if (!ts) return '';
  const date =
    typeof ts === 'object' && typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('de-DE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function EventAdminListRow({
  event,
  showStatus = false,
  showApprove = false,
  showSubmit = false,
  showRevert = false,
  showReject = false,
  showDuplicate = false,
  showEdit = true,
  showDelete = true,
  unreadCount = 0,
  hasMessages = false,
  isAdmin = false,
  approving = null,
  duplicating = false,
  fromPath = '/admin',
  showTrashedAt = false,
  showSubmittedAt = false,
  showRevisionHint = false,
  editAlert = null,
  showApprovedBy = false,
  approvedByName = null,
  showInKlaerungBy = false,
  inKlaerungByName = null,
  regionLabel = null,
  extraBadges = null,
  approveBlockedReason = null,
  onApprove,
  onSubmit,
  onRevert,
  onReject,
  onDuplicate,
  onDeleteClick,
  onRestore,
  onPermanentDelete,
}) {
  // "Ansicht als …" (docs/view-as-member.md): only "Ansehen", no action that
  // would change something.
  const readOnly = Boolean(useViewAs()?.readOnly);
  const isRecurring = event.recurrence && event.recurrence !== 'none';
  const recurrenceLabel = getRecurrenceLabel(event);
  const nextOccurrence = isRecurring ? getNextUpcomingOccurrence(event) : null;
  const hasUnread = unreadCount > 0;
  const showConversationHighlight = hasMessages;
  const locationLabel = getEventLocationLabel(event);
  const multiDay = isMultiDayEvent(event);
  const fallbackImage = getEventFallbackImage(event);

  const eventDate = isRecurring && nextOccurrence ? nextOccurrence : event.date;

  const expiryHint = event.status === 'trashed' ? null : getExpiryHint(event);

  const eventLinkTarget = `/event/${event.slug || event.id}`;

  return (
    <div
      className={`event-card${hasUnread ? ' event-card--has-unread' : ''}${
        showConversationHighlight ? ' event-card--has-conversation' : ''
      }`}
    >
      {showConversationHighlight && (
        <div
          className="event-card-clarification-ribbon"
          data-testid="event-card-clarification-ribbon"
          title="Ein Admin hat den Ersteller um Änderungen gebeten. Bitte nicht erneut bearbeiten ohne Rücksprache."
        >
          <MessageCircle size={14} aria-hidden="true" />
          <span>Klärung läuft</span>
        </div>
      )}
      {editAlert && (
        <div
          className="event-card-clarification-ribbon event-card-edit-ribbon"
          data-testid="event-card-edit-ribbon"
          title={
            editAlert.kind === 'resubmitted'
              ? 'Die einreichende Person hat dieses Event erneut eingereicht.'
              : `Die einreichende Person hat dieses Event nach der Einreichung bearbeitet (${editAlert.changeCount} ${editAlert.changeCount === 1 ? 'Änderung' : 'Änderungen'}).`
          }
        >
          <Pencil size={14} aria-hidden="true" />
          <span>
            {editAlert.kind === 'resubmitted' ? 'Erneut eingereicht' : 'Vom User bearbeitet'}
          </span>
        </div>
      )}
      <Link to={eventLinkTarget} state={{ from: fromPath }} className="event-card-content">
        {eventDate ? (
          <div className="event-card-date">
            <span className="event-card-weekday">{formatWeekdayShort(eventDate)}</span>
            <span className="event-card-day">{formatDayNumber(eventDate)}</span>
            <span className="event-card-month">{formatMonthShort(eventDate)}</span>
          </div>
        ) : (
          <div className="event-card-date" />
        )}

        <div className="event-card-image-wrapper">
          <EventCoverImage
            event={event}
            fallbackSrc={fallbackImage}
            className="event-card-image"
            data-testid="event-card-image"
            alt=""
          />
        </div>

        <div className="event-card-body">
          <div className="event-card-header">
            <h3>
              {event.title}
              {hasUnread && (
                <span
                  className="event-card-unread-indicator"
                  data-testid="event-card-unread-indicator"
                  role="img"
                  aria-label={`${unreadCount} ungelesene Nachricht${unreadCount > 1 ? 'en' : ''}`}
                  title={`${unreadCount} ungelesene Nachricht${unreadCount > 1 ? 'en' : ''}`}
                />
              )}
              {showConversationHighlight && (
                <span
                  className="event-card-conversation-bubble"
                  data-testid="event-card-conversation-bubble"
                  role="img"
                  aria-label="Klärung mit dem Ersteller läuft"
                >
                  Klärung läuft
                </span>
              )}
            </h3>
            <div className="event-card-badges">
              {showStatus && <StatusBadge status={event.status} />}
              {regionLabel && (
                <span
                  className="badge badge--region"
                  data-testid={`event-card-region-badge-${event.id}`}
                  title="Region"
                >
                  {regionLabel}
                </span>
              )}
              {isRecurring && (
                <span className="badge badge--recurring" title="Wiederholende Veranstaltung">
                  <Repeat size={12} />
                  <span>Serie</span>
                </span>
              )}
              {extraBadges}
            </div>
          </div>

          <div className="event-card-meta">
            {!multiDay && event.time && (
              <span className="event-card-meta-item">{event.time} Uhr</span>
            )}
            {!multiDay && event.date && !isRecurring && (
              <span className="event-card-meta-item">{formatDate(event.date)}</span>
            )}
            {isRecurring && recurrenceLabel && (
              <span className="event-card-meta-item">{recurrenceLabel}</span>
            )}
            {locationLabel && (
              <span className="event-card-meta-item">
                <MapPin size={12} />
                {regionLabel && !event.isOnline
                  ? `${locationLabel} · ${regionLabel}`
                  : locationLabel}
              </span>
            )}
            {event.organizer && event.organizer.email && (
              <span className="event-card-meta-item event-card-meta-item--email">
                <Mail size={12} />
                {event.organizer.email}
              </span>
            )}
            {expiryHint && (
              <span className="event-card-meta-item" data-testid={`event-card-expiry-${event.id}`}>
                {expiryHint}
              </span>
            )}
            {showTrashedAt && event.trashedAt && (
              <span
                className="event-card-meta-item"
                data-testid={`trash-event-trashed-at-${event.id}`}
              >
                Gelöscht am {formatDate(event.trashedAt)}
              </span>
            )}
            {showRevisionHint && (
              <span
                className={`event-card-meta-item event-card-revision-hint${
                  event.approvedAt ? ' event-card-revision-hint--edited' : ''
                }`}
                data-testid={`event-card-revision-hint-${event.id}`}
                title={
                  event.approvedAt
                    ? 'Dieses Event war schon einmal veröffentlicht und wurde danach bearbeitet'
                    : 'Dieses Event wurde noch nie veröffentlicht'
                }
              >
                {event.approvedAt
                  ? `Bearbeitet (zuletzt genehmigt am ${formatTimestamp(event.approvedAt)})`
                  : 'Neues Event'}
              </span>
            )}
            {showSubmittedAt && event.createdAt && (
              <span
                className="event-card-meta-item"
                data-testid={`event-card-submitted-at-${event.id}`}
                title="Wurde zur Review eingereicht am"
              >
                Eingereicht am {formatTimestamp(event.createdAt)}
              </span>
            )}
            {showApprovedBy && event.approvedBy && (
              <span
                className="event-card-meta-item"
                data-testid={`event-card-approved-by-${event.id}`}
                title="Genehmigt von"
              >
                Genehmigt von {approvedByName || 'einem Admin'}
                {event.approvedAt ? ` am ${formatTimestamp(event.approvedAt)}` : ''}
              </span>
            )}
            {showInKlaerungBy && hasMessages && (
              <span
                className="event-card-meta-item"
                data-testid={`event-card-in-klaerung-by-${event.id}`}
                title="Ein Admin hat den Ersteller um Änderungen gebeten"
              >
                In Klärung mit {inKlaerungByName || 'einem Admin'}
              </span>
            )}
          </div>
        </div>
      </Link>

      <div className="event-card-actions">
        <Link
          to={eventLinkTarget}
          state={{ from: fromPath }}
          className="btn btn-secondary btn-sm event-card-action"
          aria-label="Ansehen"
          title="Ansehen"
        >
          <Eye size={16} />
        </Link>
        {!readOnly && showApprove && (
          <button
            onClick={() => onApprove?.(event.id)}
            className="btn btn-success btn-sm event-card-action"
            disabled={approving === event.id || Boolean(approveBlockedReason)}
            aria-label="Genehmigen"
            title={approveBlockedReason || (approving === event.id ? 'Genehmige...' : 'Genehmigen')}
          >
            <CheckCircle size={16} />
          </button>
        )}
        {!readOnly && showSubmit && (
          <button
            onClick={() => onSubmit?.(event)}
            className="btn btn-primary btn-sm event-card-action"
            data-testid="submit-draft-button"
            aria-label="Einreichen"
            title="Einreichen"
          >
            <Send size={16} />
          </button>
        )}
        {!readOnly && showRevert && (
          <button
            onClick={() => onRevert?.(event)}
            className="btn btn-secondary btn-sm event-card-action"
            data-testid="revert-to-draft-button"
            aria-label="Zu Entwurf"
            title="Zu Entwurf"
          >
            <FileText size={16} />
          </button>
        )}
        {!readOnly && showReject && (
          <button
            onClick={() => onReject?.(event)}
            className="btn btn-subtle-danger btn-sm event-card-action"
            data-testid={`reject-event-button-${event.id}`}
            aria-label="Ablehnen"
            title="Ablehnen"
          >
            <Ban size={16} />
          </button>
        )}
        {!readOnly && showDuplicate && (
          <button
            onClick={() => onDuplicate?.(event)}
            className="btn btn-secondary btn-sm event-card-action"
            disabled={duplicating}
            data-testid="duplicate-event-button"
            aria-label="Duplizieren"
            title={duplicating ? 'Dupliziere...' : 'Duplizieren'}
          >
            <Copy size={16} />
          </button>
        )}
        {!readOnly && onRestore && (
          <button
            onClick={() => onRestore(event)}
            className="btn btn-secondary btn-sm event-card-action"
            data-testid={`trash-restore-button-${event.id}`}
            aria-label="Wiederherstellen"
            title="Wiederherstellen"
          >
            <RefreshCw size={16} />
          </button>
        )}
        {!readOnly && !onRestore && showEdit && (
          <Link
            to={`/admin/edit/${event.id}`}
            state={{ from: fromPath }}
            className="btn btn-secondary btn-sm event-card-action"
            aria-label={isRecurring ? 'Serie bearbeiten' : 'Bearbeiten'}
            title={isRecurring ? 'Serie bearbeiten' : 'Bearbeiten'}
          >
            <Edit2 size={16} />
          </Link>
        )}
        {!readOnly && showDelete && (
          <button
            onClick={() => (onPermanentDelete ? onPermanentDelete(event) : onDeleteClick?.(event))}
            className="btn btn-subtle-danger btn-sm event-card-action"
            data-testid={
              onPermanentDelete ? `trash-permanent-delete-button-${event.id}` : undefined
            }
            aria-label={
              onPermanentDelete
                ? isRecurring
                  ? 'Serie endgültig löschen'
                  : 'Endgültig löschen'
                : isRecurring
                  ? 'Serie löschen'
                  : 'Event löschen'
            }
            title={
              onPermanentDelete
                ? isRecurring
                  ? 'Serie endgültig löschen'
                  : 'Endgültig löschen'
                : isRecurring
                  ? 'Serie löschen'
                  : 'Event löschen'
            }
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
