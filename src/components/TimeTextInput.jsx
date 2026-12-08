import { useEffect, useRef, useState } from 'react';

// Optional time ("Bis", Trello 5q0XZ7dJ) as a plain text field instead of
// <input type="time">. The native pickers of iOS Safari and Android fill in a
// time as soon as they are tapped and offer no way to empty the field again;
// a text field can simply be deleted with the keyboard. Accepts "19:30",
// "19.30", "1930", "930" or "19"; emits "HH:MM", or '' while empty or unreadable.
export function parseTimeText(text) {
  const match = String(text ?? '')
    .trim()
    .match(/^(\d{1,2})(?:\s*[:.h]?\s*(\d{2}))?$/i);
  if (!match) return '';
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  if (hours > 23 || minutes > 59) return '';
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export default function TimeTextInput({ value, onChange, name, className = '', ...rest }) {
  const [text, setText] = useState(value || '');
  const emitted = useRef(value || '');

  // A value set from outside (loaded event, time from above) replaces the text.
  useEffect(() => {
    if ((value || '') !== emitted.current) {
      emitted.current = value || '';
      setText(value || '');
    }
  }, [value]);

  const emit = (next) => {
    if (next === emitted.current) return;
    emitted.current = next;
    onChange({ target: { name, value: next } });
  };

  return (
    <input
      {...rest}
      name={name}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder="hh:mm"
      maxLength={5}
      className={`time-text-input ${className}`.trim()}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        emit(parseTimeText(e.target.value));
      }}
      onBlur={() => setText(emitted.current)}
    />
  );
}
