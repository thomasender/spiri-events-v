import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import CustomDateTimeInputs from '../../src/components/CustomDateTimeInputs';
import { parseTimeText } from '../../src/components/TimeTextInput';

describe('parseTimeText', () => {
  it('reads the usual ways of typing a time', () => {
    expect(parseTimeText('19:30')).toBe('19:30');
    expect(parseTimeText('19.30')).toBe('19:30');
    expect(parseTimeText('1930')).toBe('19:30');
    expect(parseTimeText('930')).toBe('09:30');
    expect(parseTimeText('9')).toBe('09:00');
    expect(parseTimeText(' 7:05 ')).toBe('07:05');
  });

  it('gives no time for empty or impossible input', () => {
    expect(parseTimeText('')).toBe('');
    expect(parseTimeText('24:00')).toBe('');
    expect(parseTimeText('12:60')).toBe('');
    expect(parseTimeText('abc')).toBe('');
  });
});

describe('CustomDateTimeInputs — end time of one date (5q0XZ7dJ)', () => {
  it('can be emptied in the field and does not snap back to a value', () => {
    const onChange = vi.fn();
    const { getByTestId, queryByText, rerender } = render(
      <CustomDateTimeInputs
        index={0}
        date="2030-05-08"
        customTimes={{ '2030-05-08': { endTime: '20:00' } }}
        defaults={{ time: '10:00', endTime: '12:00' }}
        onChange={onChange}
      />
    );
    const input = getByTestId('custom-end-time-input-0') as HTMLInputElement;
    expect(input.type).toBe('text');
    expect(queryByText('Entfernen')).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith('2030-05-08', 'endTime', '');

    rerender(
      <CustomDateTimeInputs
        index={0}
        date="2030-05-08"
        customTimes={{ '2030-05-08': { endTime: '' } }}
        defaults={{ time: '10:00', endTime: '12:00' }}
        onChange={onChange}
      />
    );
    fireEvent.blur(input);
    expect(input.value).toBe('');
  });
});
