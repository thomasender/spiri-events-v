import { Link, useNavigate } from 'react-router-dom';
import { useEvents } from '../hooks/useEvents';
import { useEventsWithMessages } from '../hooks/useEventsWithMessages';
import { useAdminIdentity } from '../hooks/useViewAs';
import { PlusCircle, Calendar } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import RecurringDeleteDialog from './RecurringDeleteDialog';
import OccurrencePickerDialog from './OccurrencePickerDialog';
import SuccessDialog from './SuccessDialog';
import EventAdminListRow from './EventAdminListRow';
import { useRegionLabels } from '../hooks/useRegionLabels';
import { useState, useMemo } from 'react';
import { arrayUnion } from 'firebase/firestore';
import { getEventLastDate } from '../utils/eventExpiry';
import { getNextUpcomingOccurrence } from '../utils/eventOccurrences';
import {
  buildCustomDeleteOccurrenceUpdate,
  buildCustomDeleteFromDateUpdate,
} from '../utils/customSeriesUpdates';
import './EventList.css';

const STATUS_FILTERS = [
  { value: 'all', label: 'Alle' },
  { value: 'draft', label: 'Entwürfe' },
  { value: 'pending', label: 'Ausstehend' },
  { value: 'approved', label: 'Genehmigt' },
  { value: 'trashed', label: 'Papierkorb' },
];

export default function EventList() {
  const { labelFor: regionLabelFor } = useRegionLabels();
  const navigate = useNavigate();
  // Inside "Ansicht als …" the member's events, read only (docs/view-as-member.md).
  const { user, role, readOnly } = useAdminIdentity();
  const {
    events,
    loading,
    deleteEvent,
    updateEvent,
    submitForReview,
    revertToDraft,
    duplicateEvent,
  } = useEvents(user);
  const { unreadCountByEvent } = useEventsWithMessages();
  const [deleteId, setDeleteId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [recurringDeleteTarget, setRecurringDeleteTarget] = useState(null);
  const [pendingRecurringDelete, setPendingRecurringDelete] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [statusActionTarget, setStatusActionTarget] = useState(null);
  const [duplicatingId, setDuplicatingId] = useState(null);
  const [duplicateSuccess, setDuplicateSuccess] = useState(null);

  const isAdmin = role === 'Admin';

  const filteredEvents = useMemo(() => {
    let list = events.filter((e) => e.status !== 'trashed');
    if (isAdmin) {
      list = list.filter((e) => e.status !== 'draft' && e.status !== 'pending');
    }
    if (statusFilter !== 'all') {
      list = list.filter((e) => e.status === statusFilter);
    }
    return list;
  }, [events, statusFilter, isAdmin]);

  const sortedEvents = useMemo(() => {
    return [...filteredEvents].sort((a, b) => {
      const order = { pending: 0, draft: 1, approved: 2 };
      const aOrder = order[a.status] ?? 3;
      const bOrder = order[b.status] ?? 3;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.date > b.date ? 1 : -1;
    });
  }, [filteredEvents]);

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      await deleteEvent(deleteId);
      setDeleteId(null);
    } catch (err) {
      console.error('Delete failed:', err);
    } finally {
      setDeleting(false);
    }
  };

  const handleSubmitForReview = async () => {
    if (!statusActionTarget) return;
    try {
      await submitForReview(statusActionTarget.id);
    } catch (err) {
      console.error('Submit for review failed:', err);
    } finally {
      setStatusActionTarget(null);
    }
  };

  const handleRevertToDraft = async () => {
    if (!statusActionTarget) return;
    try {
      await revertToDraft(statusActionTarget.id);
    } catch (err) {
      console.error('Revert to draft failed:', err);
    } finally {
      setStatusActionTarget(null);
    }
  };

  const handleDuplicate = async (event) => {
    setDuplicatingId(event.id);
    try {
      await duplicateEvent(event.id);
      setDuplicateSuccess({ eventTitle: event.title });
    } catch (err) {
      console.error('Duplicate event failed:', err);
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleDuplicateSuccessConfirm = () => {
    setDuplicateSuccess(null);
    navigate('/admin?tab=drafts');
  };

  const handleDeleteRecurringThis = async () => {
    if (!recurringDeleteTarget) return;
    const { id, occurrenceDate, event: targetEvent } = recurringDeleteTarget;
    setDeleting(true);
    try {
      if (targetEvent?.recurrence === 'custom') {
        await updateEvent(id, buildCustomDeleteOccurrenceUpdate(targetEvent, occurrenceDate));
      } else {
        await updateEvent(id, {
          exceptionDates: arrayUnion(occurrenceDate),
        });
      }
      setRecurringDeleteTarget(null);
    } catch (err) {
      console.error('Delete recurring this failed:', err);
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteRecurringThisAndFuture = async () => {
    if (!recurringDeleteTarget) return;
    const { id, occurrenceDate, event: targetEvent } = recurringDeleteTarget;
    setDeleting(true);
    try {
      if (targetEvent?.recurrence === 'custom') {
        await updateEvent(id, buildCustomDeleteFromDateUpdate(targetEvent, occurrenceDate));
      } else {
        const [year, month, day] = occurrenceDate.split('-');
        const prevDate = new Date(year, month - 1, day);
        prevDate.setDate(prevDate.getDate() - 1);
        const prevDateStr = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}-${String(prevDate.getDate()).padStart(2, '0')}`;
        await updateEvent(id, {
          recurrenceEndDate: prevDateStr,
        });
      }
      setRecurringDeleteTarget(null);
    } catch (err) {
      console.error('Delete recurring this and future failed:', err);
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteRecurringAll = async () => {
    if (!recurringDeleteTarget) return;
    const { id } = recurringDeleteTarget;
    setDeleting(true);
    try {
      await deleteEvent(id);
      setRecurringDeleteTarget(null);
    } catch (err) {
      console.error('Delete recurring all failed:', err);
    } finally {
      setDeleting(false);
    }
  };

  const openRecurringDelete = (event) => {
    const nextOccurrence = getNextUpcomingOccurrence(event);
    setPendingRecurringDelete({
      id: event.id,
      event,
      initialOccurrenceDate: nextOccurrence || event.date,
    });
  };

  const handleOccurrenceConfirmed = (selectedDate) => {
    if (!pendingRecurringDelete) return;
    setRecurringDeleteTarget({
      id: pendingRecurringDelete.id,
      occurrenceDate: selectedDate,
      eventTitle: pendingRecurringDelete.event.title,
      event: pendingRecurringDelete.event,
    });
    setPendingRecurringDelete(null);
  };

  const handleRecurringDeleteChangeOccurrence = () => {
    if (!recurringDeleteTarget?.event) return;
    setPendingRecurringDelete({
      id: recurringDeleteTarget.id,
      event: recurringDeleteTarget.event,
      initialOccurrenceDate: recurringDeleteTarget.occurrenceDate,
    });
    setRecurringDeleteTarget(null);
  };

  if (loading) {
    return <div className="loading-spinner"></div>;
  }

  const renderCard = (event, showStatus = false) => {
    const isRecurring = event.recurrence && event.recurrence !== 'none';
    const onDeleteClick = (evt) => {
      if (isRecurring) {
        setPendingRecurringDelete({
          id: evt.id,
          event: evt,
          initialOccurrenceDate: evt.date,
        });
      } else {
        setDeleteId(evt.id);
      }
    };
    return (
      <EventAdminListRow
        event={event}
        regionLabel={regionLabelFor(event)}
        showStatus={showStatus}
        showSubmit={event.status === 'draft'}
        showRevert={event.status === 'pending'}
        showDuplicate={event.status !== 'draft'}
        duplicating={duplicatingId === event.id}
        unreadCount={unreadCountByEvent[event.id] || 0}
        isAdmin={isAdmin}
        onSubmit={(evt) => setStatusActionTarget({ id: evt.id, action: 'submit' })}
        onRevert={(evt) => setStatusActionTarget({ id: evt.id, action: 'revert' })}
        onDuplicate={handleDuplicate}
        onDeleteClick={onDeleteClick}
      />
    );
  };

  const renderEventsList = (eventsList, showStatus) => (
    <div className="event-list-rows">
      {eventsList.map((event) => (
        <div key={event.id}>{renderCard(event, showStatus)}</div>
      ))}
    </div>
  );

  const renderEventSections = (eventsList) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const isPast = (e) => {
      const last = getEventLastDate(e);
      return Boolean(last) && last < todayIso;
    };
    const drafts = eventsList.filter((e) => e.status === 'draft');
    const rest = eventsList.filter((e) => e.status !== 'draft');
    const nextDate = (e) => getNextUpcomingOccurrence(e) || e.date || '';
    const active = rest
      .filter((e) => !isPast(e))
      .sort((a, b) => nextDate(a).localeCompare(nextDate(b)));
    const past = rest
      .filter(isPast)
      .sort((a, b) => getEventLastDate(b).localeCompare(getEventLastDate(a)));
    const retentionNote = (
      <p className="event-list-retention-note" data-testid="event-retention-note">
        Vergangene Events werden 30 Tage nach dem Termin gelöscht. Serien werden 30 Tage nach dem
        letzten Termin gelöscht.
      </p>
    );
    return (
      <>
        {active.length > 0 && (
          <details className="event-list-accordion" open data-testid="active-events-section">
            <summary>Aktive Events ({active.length})</summary>
            {renderEventsList(active, true)}
          </details>
        )}
        {drafts.length > 0 && (
          <details className="event-list-accordion" open data-testid="draft-events-section">
            <summary>Entwürfe ({drafts.length})</summary>
            {drafts.some(isPast) && retentionNote}
            {renderEventsList(drafts, true)}
          </details>
        )}
        {past.length > 0 && (
          <details className="event-list-accordion" data-testid="past-events-section">
            <summary>Vergangene Events ({past.length})</summary>
            {retentionNote}
            {renderEventsList(past, true)}
          </details>
        )}
      </>
    );
  };

  const renderEmptyState = (title, message, showCreateButton = true) => (
    <div className="event-list-empty">
      <div className="empty-icon">
        <Calendar size={48} />
      </div>
      <h2>{title}</h2>
      <p>{message}</p>
      {showCreateButton && !readOnly && (
        <Link to="/admin/new" className="btn btn-primary">
          <PlusCircle size={18} />
          <span>Event erstellen</span>
        </Link>
      )}
    </div>
  );

  // Trashed events never appear in this list — they live in the separate
  // Papierkorb tab. Without this hint the "Papierkorb" filter option was a
  // dead end that always said "Keine Events mit diesem Status", even when
  // the user's freshly deleted event was sitting in the trash.
  const renderFilteredEmptyState = () => {
    if (statusFilter !== 'trashed') {
      return (
        <div className="event-list-empty-small">
          <p>Keine Events mit diesem Status</p>
        </div>
      );
    }
    const hasTrashed = events.some((e) => e.status === 'trashed');
    return (
      <div className="event-list-empty-small" data-testid="trash-filter-hint">
        {hasTrashed ? (
          <>
            <p>
              Gelöschte Events findest du im Papierkorb. Dort kannst du sie innerhalb von 30 Tagen
              wiederherstellen.
            </p>
            {!readOnly && (
              <Link to="/admin?tab=trash" className="btn btn-secondary">
                Zum Papierkorb
              </Link>
            )}
          </>
        ) : (
          <p>Dein Papierkorb ist leer.</p>
        )}
      </div>
    );
  };

  const renderStatusFilter = () => (
    <div className="event-list-filters">
      <label htmlFor="status-filter" className="event-list-filter-label">
        Status:
      </label>
      <select
        id="status-filter"
        value={statusFilter}
        onChange={(e) => setStatusFilter(e.target.value)}
        className="event-list-filter-select"
        data-testid="status-filter"
      >
        {STATUS_FILTERS.filter((f) => {
          if (isAdmin && (f.value === 'draft' || f.value === 'pending')) return false;
          return true;
        }).map((f) => (
          <option key={f.value} value={f.value}>
            {f.label}
          </option>
        ))}
      </select>
    </div>
  );

  if (isAdmin) {
    return (
      <div className="event-list-page">
        <div className="event-list-header">
          <div>
            <h1>Event-Verwaltung</h1>
            <p>Verwalte deine Events und Genehmigungen</p>
          </div>
          {!readOnly && (
            <Link to="/admin/new" className="btn btn-primary">
              <PlusCircle size={18} />
              <span>Neues Event</span>
            </Link>
          )}
        </div>

        <section className="event-list-section">
          <div className="event-list-section-header">
            <h2>Meine Events</h2>
            {renderStatusFilter()}
          </div>
          {sortedEvents.length === 0
            ? statusFilter === 'all'
              ? renderEmptyState(
                  'Noch keine Events',
                  'Erstelle dein erstes Event und teile es mit der Community.'
                )
              : renderFilteredEmptyState()
            : renderEventSections(sortedEvents)}
        </section>

        <ConfirmDialog
          isOpen={Boolean(deleteId)}
          title="In Papierkorb verschieben"
          message="Das Event wird in den Papierkorb verschoben und nach 30 Tagen endgültig gelöscht. Du kannst es innerhalb dieser 30 Tage im Papierkorb wiederherstellen."
          confirmLabel="In Papierkorb"
          cancelLabel="Abbrechen"
          onConfirm={handleDelete}
          onCancel={() => setDeleteId(null)}
          loading={deleting}
        />

        <ConfirmDialog
          isOpen={Boolean(statusActionTarget)}
          title={
            statusActionTarget?.action === 'submit'
              ? 'Event einreichen'
              : 'Event zu Entwurf zurückziehen'
          }
          message={
            statusActionTarget?.action === 'submit'
              ? 'Das Event wird zur Genehmigung eingereicht.'
              : 'Das Event wird auf "Entwurf" zurückgesetzt und ist nicht mehr öffentlich sichtbar. Du kannst es später erneut einreichen.'
          }
          confirmLabel={statusActionTarget?.action === 'submit' ? 'Einreichen' : 'Zu Entwurf'}
          cancelLabel="Abbrechen"
          onConfirm={
            statusActionTarget?.action === 'submit' ? handleSubmitForReview : handleRevertToDraft
          }
          onCancel={() => setStatusActionTarget(null)}
          loading={false}
        />

        <RecurringDeleteDialog
          isOpen={Boolean(recurringDeleteTarget)}
          eventTitle={recurringDeleteTarget?.eventTitle}
          occurrenceDate={recurringDeleteTarget?.occurrenceDate}
          onDeleteThisOnly={handleDeleteRecurringThis}
          onDeleteThisAndFuture={handleDeleteRecurringThisAndFuture}
          onDeleteAll={handleDeleteRecurringAll}
          onCancel={() => setRecurringDeleteTarget(null)}
          onChangeOccurrence={handleRecurringDeleteChangeOccurrence}
          loading={deleting}
        />

        <OccurrencePickerDialog
          isOpen={Boolean(pendingRecurringDelete)}
          event={pendingRecurringDelete?.event}
          initialOccurrenceDate={pendingRecurringDelete?.initialOccurrenceDate}
          onConfirm={handleOccurrenceConfirmed}
          onCancel={() => setPendingRecurringDelete(null)}
        />

        <SuccessDialog
          isOpen={Boolean(duplicateSuccess)}
          title="Duplikat erstellt"
          message={
            duplicateSuccess
              ? `Dein Event „${duplicateSuccess.eventTitle}” wurde erfolgreich dupliziert.`
              : ''
          }
          details="Du findest das Duplikat in deinen Entwürfen und kannst es dort weiter bearbeiten oder einreichen."
          confirmLabel="Zu den Entwürfen"
          onConfirm={handleDuplicateSuccessConfirm}
        />
      </div>
    );
  }

  return (
    <div className="event-list-page">
      <div className="event-list-header">
        <div>
          <h1>Meine Events</h1>
          <p>Verwalte deine Events</p>
        </div>
        {!readOnly && (
          <Link to="/admin/new" className="btn btn-primary">
            <PlusCircle size={18} />
            <span>Neues Event</span>
          </Link>
        )}
      </div>

      <section className="event-list-section">
        <div className="event-list-section-header">
          <h2>Events</h2>
          {renderStatusFilter()}
        </div>
        {sortedEvents.length === 0
          ? statusFilter === 'all'
            ? renderEmptyState(
                'Noch keine Events',
                'Erstelle dein erstes Event und teile es mit der Community.'
              )
            : renderFilteredEmptyState()
          : renderEventSections(sortedEvents)}
      </section>

      <ConfirmDialog
        isOpen={Boolean(deleteId)}
        title="In Papierkorb verschieben"
        message="Das Event wird in den Papierkorb verschoben und nach 30 Tagen endgültig gelöscht. Du kannst es innerhalb dieser 30 Tage im Papierkorb wiederherstellen."
        confirmLabel="In Papierkorb"
        cancelLabel="Abbrechen"
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
        loading={deleting}
      />

      <ConfirmDialog
        isOpen={Boolean(statusActionTarget)}
        title={
          statusActionTarget?.action === 'submit'
            ? 'Event einreichen'
            : 'Event zu Entwurf zurückziehen'
        }
        message={
          statusActionTarget?.action === 'submit'
            ? 'Das Event wird zur Genehmigung eingereicht. Nach der Einreichung kann es nicht mehr bearbeitet werden, bis ein Admin es bearbeitet.'
            : 'Das Event wird auf "Entwurf" zurückgesetzt und ist nicht mehr öffentlich sichtbar. Du kannst es später erneut einreichen.'
        }
        confirmLabel={statusActionTarget?.action === 'submit' ? 'Einreichen' : 'Zu Entwurf'}
        cancelLabel="Abbrechen"
        onConfirm={
          statusActionTarget?.action === 'submit' ? handleSubmitForReview : handleRevertToDraft
        }
        onCancel={() => setStatusActionTarget(null)}
        loading={false}
      />

      <RecurringDeleteDialog
        isOpen={Boolean(recurringDeleteTarget)}
        eventTitle={recurringDeleteTarget?.eventTitle}
        occurrenceDate={recurringDeleteTarget?.occurrenceDate}
        onDeleteThisOnly={handleDeleteRecurringThis}
        onDeleteThisAndFuture={handleDeleteRecurringThisAndFuture}
        onDeleteAll={handleDeleteRecurringAll}
        onCancel={() => setRecurringDeleteTarget(null)}
        onChangeOccurrence={handleRecurringDeleteChangeOccurrence}
        loading={deleting}
      />

      <OccurrencePickerDialog
        isOpen={Boolean(pendingRecurringDelete)}
        event={pendingRecurringDelete?.event}
        initialOccurrenceDate={pendingRecurringDelete?.initialOccurrenceDate}
        onConfirm={handleOccurrenceConfirmed}
        onCancel={() => setPendingRecurringDelete(null)}
      />

      <SuccessDialog
        isOpen={Boolean(duplicateSuccess)}
        title="Duplikat erstellt"
        message={
          duplicateSuccess
            ? `Dein Event „${duplicateSuccess.eventTitle}” wurde erfolgreich dupliziert.`
            : ''
        }
        details="Du findest das Duplikat in deinen Entwürfen und kannst es dort weiter bearbeiten oder einreichen."
        confirmLabel="Zu den Entwürfen"
        onConfirm={handleDuplicateSuccessConfirm}
      />
    </div>
  );
}
