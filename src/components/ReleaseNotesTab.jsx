import { AlertTriangle, ExternalLink, RefreshCw } from 'lucide-react';
import { useReleaseNotes } from '../hooks/useReleaseNotes';
import {
  EMPTY_WEEK_TEXT,
  groupItems,
  latestMailFailures,
  reportPeriodLabel,
  safeTrelloUrl,
} from '../utils/releaseNotes';
import './ReleaseNotesTab.css';

function Entry({ item }) {
  const trelloUrl = safeTrelloUrl(item.trelloUrl);
  const details = item.details ?? {};
  return (
    <details className="release-notes-entry" data-testid="release-notes-entry">
      <summary>{item.title}</summary>
      <dl className="release-notes-details">
        <dt>Was genau ist anders?</dt>
        <dd>{details.was}</dd>
        <dt>Wo finde ich das?</dt>
        <dd>
          {details.wo}
          {trelloUrl && (
            <>
              {' '}
              <a
                href={trelloUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="release-notes-trello"
                data-testid="release-notes-trello-link"
              >
                Karte in Trello öffnen
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            </>
          )}
        </dd>
        <dt>Muss ich etwas tun?</dt>
        <dd>{details.tun}</dd>
      </dl>
    </details>
  );
}

function Report({ report }) {
  const groups = groupItems(report.items);
  const empty = report.empty || groups.length === 0;
  return (
    <article className="release-notes-report" data-testid="release-notes-report">
      <header className="release-notes-report-head">
        <h2>Was ist neu? – {reportPeriodLabel(report.weekEnding)}</h2>
        {report.backfilled && (
          <span className="release-notes-badge" data-testid="release-notes-backfilled">
            Nachträglich erstellt
          </span>
        )}
      </header>
      {report.summary && report.summary !== EMPTY_WEEK_TEXT && (
        <p className="release-notes-summary">{report.summary}</p>
      )}
      {empty ? (
        <p className="release-notes-empty" data-testid="release-notes-empty-week">
          {EMPTY_WEEK_TEXT}
        </p>
      ) : (
        groups.map(({ group, items }) => (
          <section key={group} className="release-notes-group">
            <h3>{group}</h3>
            {items.map((item, i) => (
              <Entry key={`${group}-${i}`} item={item} />
            ))}
          </section>
        ))
      )}
    </article>
  );
}

// Super-Admin tab "Was ist neu?" (docs/release-notes.md): the weekly reports
// of the release-notes routine, newest on top.
export default function ReleaseNotesTab() {
  const { reports, loading, error, refresh } = useReleaseNotes();
  const failures = latestMailFailures(reports);

  return (
    <div className="release-notes-tab" data-testid="release-notes-tab">
      <div className="release-notes-toolbar">
        <p className="release-notes-intro">
          Jeden Freitag um 15 Uhr steht hier, was sich auf der Website und im Trello-Board geändert
          hat. Klick auf einen Eintrag, um mehr zu erfahren.
        </p>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={refresh}
          disabled={loading}
          data-testid="release-notes-refresh"
        >
          <RefreshCw size={16} aria-hidden="true" />
          <span>Aktualisieren</span>
        </button>
      </div>

      {failures && (
        <div className="release-notes-alert" role="alert" data-testid="release-notes-mail-failed">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>
            Die E-Mail
            {failures.backfilled ? ' mit dem Rückblick' : ` zur ${failures.period}`} konnte nicht an
            alle verschickt werden. Nicht angekommen bei: {failures.emails.join(', ')}
          </span>
        </div>
      )}

      {error && (
        <div className="release-notes-alert" role="alert" data-testid="release-notes-error">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>
            Die Berichte konnten nicht geladen werden. Bitte versuch es später noch einmal.
          </span>
        </div>
      )}

      {loading && reports.length === 0 && <p className="release-notes-empty">Lade Berichte …</p>}

      {!loading && !error && reports.length === 0 && (
        <p className="release-notes-empty" data-testid="release-notes-none">
          Noch keine Berichte. Der erste kommt am nächsten Freitag.
        </p>
      )}

      {reports.map((report) => (
        <Report key={report.id} report={report} />
      ))}
    </div>
  );
}
