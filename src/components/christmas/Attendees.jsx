import AvatarImage from '../AvatarImage';

// "Wir sind schon N": total head count (anonymous registrations included) plus the faces
// of people who opted in. Round photos (or an initial), name on hover, focus and tap.
export default function Attendees({ attendees, hasMore, persons = 0 }) {
  if (!attendees.length && !(persons > 0)) return null;
  return (
    <section className="xmas-section xmas-attendees" data-testid="xmas-attendees">
      <h2 data-testid="xmas-attendees-count">
        {persons === 1
          ? 'Wir sind schon 1 Mensch'
          : persons > 1
            ? `Wir sind schon ${persons} Menschen`
            : 'Wer kommt'}
      </h2>
      {attendees.length > 0 && (
        <p className="xmas-body">
          Diese Menschen freuen sich schon{hasMore ? ' – und weitere auch' : ''}.
        </p>
      )}
      <ul className="xmas-faces">
        {attendees.map((a, i) => (
          <li key={`${i}-${a.name}`}>
            <button type="button" className="xmas-face" data-name={a.name} aria-label={a.name}>
              {a.photoURL ? (
                <AvatarImage
                  src={a.photoURL}
                  alt=""
                  className="xmas-face-img"
                  focalPoint={a.photoFocalPoint}
                  zoom={a.photoZoom}
                />
              ) : (
                <span className="xmas-face-initial" aria-hidden="true">
                  {a.name.charAt(0).toUpperCase()}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
