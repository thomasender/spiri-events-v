import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import PlacePicker from '../../src/components/PlacePicker';

vi.mock('../../src/hooks/useRegion', () => ({
  useRegion: () => ({ allRegions: [], placeSelection: null }),
}));
vi.mock('../../src/hooks/usePlaceIndexOnDemand', () => ({
  usePlaceIndexOnDemand: () => ({ index: null, failed: false, request: () => {} }),
}));
// A tiny place list for taps on the map (the real one is pinned in placeSearch.spec.ts).
vi.mock('../../src/lib/placeData', async () => {
  const search = await import('../../src/utils/placeSearch');
  const raw = {
    states: [['vorarlberg', 47.25, 9.9]],
    districts: [['AT|Bregenz', 47.5, 9.75]],
    places: [
      ['Bregenz', 47.503, 9.747, 0, 0],
      ['Dornbirn', 47.413, 9.744, 0, -1],
    ],
  };
  return {
    buildRegionEntries: search.buildRegionEntries,
    loadPlaceIndex: () => Promise.resolve(search.preparePlaceIndex(raw)),
    loadGeoShapes: () => Promise.reject(new Error('not needed')),
  };
});
vi.mock('../../src/components/PlaceSearch', () => ({
  default: ({
    onChoose,
    fieldAction,
  }: {
    onChoose: (e: unknown) => void;
    fieldAction?: ReactNode;
  }) => (
    <div data-testid="place-field">
      <button onClick={() => onChoose({ name: 'Bregenz', lat: 47.5, lon: 9.7 })}>pick</button>
      {fieldAction}
    </div>
  ),
}));
vi.mock('../../src/components/LocateRegionButton', () => ({
  default: ({ showTrigger = true }: { showTrigger?: boolean }) =>
    showTrigger ? <button type="button">Meinen Standort verwenden</button> : null,
  LocateTrigger: () => (
    <button type="button" aria-label="Meinen Standort verwenden" data-testid="locate-icon" />
  ),
  useLocateRegion: () => ({}),
}));
// MapLibre (WebGL) does not run in jsdom: the map is a stand-in that reports a tap / a radius change.
const mapMock = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));
vi.mock('../../src/components/PlaceMapLazy', () => ({
  default: (props: Record<string, unknown>) => {
    mapMock.props = props;
    return <div data-testid="place-map" />;
  },
}));

describe('PlacePicker progressive', () => {
  it('shows Umkreis and the apply button as soon as a place is chosen', () => {
    render(<PlacePicker progressive onApply={() => {}} afterApply={<p>Danach</p>} />);
    expect(screen.queryByText('Umkreis')).toBeNull();
    expect(screen.queryByTestId('place-picker-apply')).toBeNull();
    fireEvent.click(screen.getByText('pick'));
    expect(screen.getByText('Umkreis')).toBeInTheDocument();
    expect(screen.getByTestId('place-picker-apply')).toBeEnabled();
    expect(screen.getByText('Danach')).toBeInTheDocument();
  });

  it('applies 20 km when no radius was picked, else the picked one', () => {
    const onApply = vi.fn();
    render(<PlacePicker progressive onApply={onApply} />);
    fireEvent.click(screen.getByText('pick'));
    fireEvent.click(screen.getByTestId('place-picker-apply'));
    expect(onApply).toHaveBeenLastCalledWith(expect.objectContaining({ radiusKm: 20 }));
    fireEvent.change(screen.getByRole('slider', { name: 'Umkreis' }), { target: { value: '10' } });
    fireEvent.click(screen.getByTestId('place-picker-apply'));
    expect(onApply).toHaveBeenLastCalledWith(expect.objectContaining({ radiusKm: 10 }));
  });
});

describe('PlacePicker radius slider and location button', () => {
  it('has "Meinen Standort verwenden" in the row of the place field', () => {
    render(<PlacePicker onApply={() => {}} />);
    const button = screen.getByRole('button', { name: 'Meinen Standort verwenden' });
    expect(button.closest('.place-picker-place-row')).not.toBeNull();
    expect(screen.getByText('pick').closest('.place-picker-place-row')).toBe(
      button.closest('.place-picker-place-row')
    );
  });

  it('is a slider from 0 to 50 km in steps of 1, 25 km by default, disabled without a place', () => {
    render(<PlacePicker onApply={() => {}} />);
    const slider = screen.getByRole('slider', { name: 'Umkreis' });
    expect(slider).toHaveAttribute('min', '0');
    expect(slider).toHaveAttribute('max', '50');
    expect(slider).toHaveAttribute('step', '1');
    expect(slider).toHaveValue('25');
    expect(slider).toBeDisabled();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    fireEvent.click(screen.getByText('pick'));
    expect(slider).toBeEnabled();
  });

  it('applies any whole number of km, and 0 km as "nur <Ort>"', () => {
    const onApply = vi.fn();
    render(<PlacePicker onApply={onApply} />);
    fireEvent.click(screen.getByText('pick'));
    const slider = screen.getByRole('slider', { name: 'Umkreis' });
    fireEvent.change(slider, { target: { value: '37' } });
    expect(screen.getByTestId('place-picker-radius-value')).toHaveTextContent('37 km');
    fireEvent.click(screen.getByTestId('place-picker-apply'));
    expect(onApply).toHaveBeenLastCalledWith(expect.objectContaining({ radiusKm: 37 }));
    fireEvent.change(slider, { target: { value: '0' } });
    expect(screen.getByTestId('place-picker-radius-value')).toHaveTextContent('nur Bregenz');
    expect(slider).toHaveAttribute('aria-valuetext', 'nur Bregenz');
    fireEvent.click(screen.getByTestId('place-picker-apply'));
    expect(onApply).toHaveBeenLastCalledWith(expect.objectContaining({ radiusKm: 0 }));
  });

  it('shows no map unless asked for (withMap, only the pop-up "Wo bist du?")', () => {
    render(<PlacePicker onApply={() => {}} />);
    expect(screen.queryByTestId('place-map')).toBeNull();
  });

  it('with the map: circle radius and slider share one value', () => {
    const onApply = vi.fn();
    render(<PlacePicker withMap onApply={onApply} />);
    expect(screen.getByTestId('place-map')).toBeInTheDocument();
    expect(mapMock.props?.centre).toBeNull();
    fireEvent.click(screen.getByText('pick'));
    expect(mapMock.props?.centre).toEqual({ lat: 47.5, lon: 9.7 });
    expect(mapMock.props?.radiusKm).toBe(25);
    // The handle / two fingers on the map ...
    act(() => (mapMock.props?.onRadiusChange as (km: number) => void)(12));
    expect(screen.getByRole('slider', { name: 'Umkreis' })).toHaveValue('12');
    // ... and the slider move the same circle.
    fireEvent.change(screen.getByRole('slider', { name: 'Umkreis' }), { target: { value: '40' } });
    expect(mapMock.props?.radiusKm).toBe(40);
    fireEvent.click(screen.getByTestId('place-picker-apply'));
    expect(onApply).toHaveBeenLastCalledWith(expect.objectContaining({ radiusKm: 40 }));
  });

  it('a tap on the map chooses the nearest place of the list (source "search")', async () => {
    const onApply = vi.fn();
    render(<PlacePicker withMap onApply={onApply} />);
    const onPick = mapMock.props?.onPick as (lat: number, lon: number) => Promise<void>;
    await act(() => onPick(47.43, 9.76));
    expect(mapMock.props?.centre).toEqual({ lat: 47.413, lon: 9.744 });
    fireEvent.click(screen.getByTestId('place-picker-apply'));
    expect(onApply).toHaveBeenLastCalledWith(
      expect.objectContaining({ label: 'Dornbirn', lat: 47.413, lon: 9.744, source: 'search' })
    );
  });

  it('a tap far from every place keeps the choice and says so', async () => {
    render(<PlacePicker withMap onApply={() => {}} />);
    const onPick = mapMock.props?.onPick as (lat: number, lon: number) => Promise<void>;
    await act(() => onPick(40, 0));
    expect(mapMock.props?.centre).toBeNull();
    expect(screen.getByTestId('place-picker-apply')).toBeDisabled();
    expect(screen.getByText(/keinen Ort in unserer Liste/)).toBeInTheDocument();
  });
});

describe('PlacePicker: chosen place and location button', () => {
  const phone = (matches: boolean) => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: matches && query.includes('max-width'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  };

  it('without the map the chosen place is shown as text', () => {
    render(<PlacePicker onApply={() => {}} />);
    fireEvent.click(screen.getByText('pick'));
    expect(screen.getByTestId('place-picker-chosen')).toHaveTextContent('Bregenz');
  });

  it('with the map the chosen place is not repeated as text (the map shows it)', () => {
    render(<PlacePicker withMap onApply={() => {}} />);
    fireEvent.click(screen.getByText('pick'));
    expect(mapMock.props?.centre).toEqual({ lat: 47.5, lon: 9.7 });
    expect(screen.queryByTestId('place-picker-chosen')).toBeNull();
    expect(screen.queryByText('Bregenz')).toBeNull();
  });

  it('on a phone, with the map, the location button is only a symbol inside the place field', () => {
    phone(true);
    render(<PlacePicker withMap onApply={() => {}} />);
    const buttons = screen.getAllByRole('button', { name: 'Meinen Standort verwenden' });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveTextContent('');
    expect(screen.getByTestId('place-field')).toContainElement(buttons[0]);
  });

  it('on a wide screen, or without the map, it stays the labelled button next to the field', () => {
    phone(false);
    const { unmount } = render(<PlacePicker withMap onApply={() => {}} />);
    expect(screen.queryByTestId('locate-icon')).toBeNull();
    expect(screen.getByText('Meinen Standort verwenden')).toBeInTheDocument();
    unmount();
    phone(true);
    render(<PlacePicker onApply={() => {}} />);
    expect(screen.queryByTestId('locate-icon')).toBeNull();
    expect(screen.getByText('Meinen Standort verwenden')).toBeInTheDocument();
  });
});
