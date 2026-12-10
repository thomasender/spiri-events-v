import { describe, expect, it } from 'vitest';
import {
  COUNTRY_VIEWS,
  MIN_HANDLE_PX,
  MIN_VIEW_KM,
  circleBounds,
  circlePolygon,
  clampDragKm,
  handlePosition,
  metresPerPixel,
  pinchRadius,
  pixelsToKm,
  radiusFromHandle,
  touchDistance,
} from '../../src/utils/mapRadius';
import { haversineKm } from '../../src/utils/placeSearch';

const BREGENZ = { lat: 47.503, lon: 9.747 };

describe('clampDragKm', () => {
  it.each([
    [0, 0],
    [12.4, 12],
    [12.6, 13],
    [37, 37],
    [50, 50],
    [100, 50],
    [-5, 0],
    [NaN, 0],
    ['x', 0],
  ])('%s km -> %s km', (km, expected) => {
    expect(clampDragKm(km)).toBe(expected);
  });
});

describe('pixels and km (Web Mercator)', () => {
  it('one pixel at the equator on zoom 0 is about 156 km, halving with every zoom step', () => {
    expect(metresPerPixel(0, 0)).toBeCloseTo(156543, 0);
    expect(metresPerPixel(0, 1)).toBeCloseTo(156543 / 2, 0);
    expect(metresPerPixel(60, 0)).toBeCloseTo(156543 / 2, 0);
  });

  it('converts pixels to km at the latitude of the place', () => {
    // Zoom 10 near Bregenz: about 103 m per pixel.
    expect(pixelsToKm(100, BREGENZ.lat, 10)).toBeCloseTo(10.3, 1);
    expect(pixelsToKm(100, BREGENZ.lat, 11)).toBeCloseTo(5.15, 1);
  });
});

describe('two-finger gesture', () => {
  it('measures the distance between the fingers', () => {
    expect(touchDistance({ x: 0, y: 0 }, { x: 30, y: 40 })).toBe(50);
  });

  it('grows and shrinks the radius with the finger distance, within 0 to 50 km', () => {
    expect(pinchRadius(20, 100, 150)).toBe(30);
    expect(pinchRadius(20, 100, 50)).toBe(10);
    expect(pinchRadius(20, 100, 1000)).toBe(50);
    expect(pinchRadius(20, 100, 1)).toBe(0);
  });

  it('starts from 1 km at 0 km, so spreading the fingers still helps', () => {
    expect(pinchRadius(0, 100, 500)).toBe(5);
  });

  it('keeps the radius for a broken measurement', () => {
    expect(pinchRadius(20, 0, 100)).toBe(20);
    expect(pinchRadius(20, 100, 0)).toBe(20);
  });
});

describe('handle on the circle', () => {
  it('sits due east of the centre, at the radius', () => {
    const h = handlePosition(BREGENZ.lat, BREGENZ.lon, 25);
    expect(h.lat).toBe(BREGENZ.lat);
    expect(h.lon).toBeGreaterThan(BREGENZ.lon);
    expect(haversineKm(BREGENZ.lat, BREGENZ.lon, h.lat, h.lon)).toBeCloseTo(25, 0);
  });

  it('keeps a grabbable distance from the centre for a tiny circle', () => {
    const h = handlePosition(BREGENZ.lat, BREGENZ.lon, 0, 12);
    const km = haversineKm(BREGENZ.lat, BREGENZ.lon, h.lat, h.lon);
    expect(km).toBeCloseTo(pixelsToKm(MIN_HANDLE_PX, BREGENZ.lat, 12), 1);
    expect(km).toBeGreaterThan(0);
    // A big circle is not moved.
    const big = handlePosition(BREGENZ.lat, BREGENZ.lon, 30, 12);
    expect(haversineKm(BREGENZ.lat, BREGENZ.lon, big.lat, big.lon)).toBeCloseTo(30, 0);
  });

  it('a dragged handle gives the radius back: distance to the centre, clamped', () => {
    const h = handlePosition(BREGENZ.lat, BREGENZ.lon, 17);
    expect(radiusFromHandle(BREGENZ, h.lat, h.lon)).toBe(17);
    expect(radiusFromHandle(BREGENZ, BREGENZ.lat, BREGENZ.lon)).toBe(0);
    expect(radiusFromHandle(BREGENZ, 48.5, BREGENZ.lon)).toBe(50);
  });
});

describe('circleBounds', () => {
  it('is the square around the circle', () => {
    const [[s, w], [n, e]] = circleBounds(BREGENZ.lat, BREGENZ.lon, 25);
    expect(haversineKm(BREGENZ.lat, BREGENZ.lon, n, BREGENZ.lon)).toBeCloseTo(25, 0);
    expect(haversineKm(BREGENZ.lat, BREGENZ.lon, s, BREGENZ.lon)).toBeCloseTo(25, 0);
    expect(haversineKm(BREGENZ.lat, BREGENZ.lon, BREGENZ.lat, e)).toBeCloseTo(25, 0);
    expect(haversineKm(BREGENZ.lat, BREGENZ.lon, BREGENZ.lat, w)).toBeCloseTo(25, 0);
  });

  it('shows some surroundings for 0 km', () => {
    const [[s], [n]] = circleBounds(BREGENZ.lat, BREGENZ.lon, 0);
    expect(haversineKm(s, BREGENZ.lon, n, BREGENZ.lon)).toBeCloseTo(2 * MIN_VIEW_KM, 0);
  });
});

describe('COUNTRY_VIEWS', () => {
  it('has a first view for every country of the domains', () => {
    expect(Object.keys(COUNTRY_VIEWS).sort()).toEqual(['AT', 'CH', 'DE']);
  });
});

describe('circlePolygon (the radius circle drawn on the map)', () => {
  it('is a closed ring of [lon, lat] points, all the radius away from the centre', () => {
    const ring = circlePolygon(BREGENZ.lat, BREGENZ.lon, 25, 32);
    expect(ring).toHaveLength(33);
    expect(ring[32]).toEqual(ring[0]);
    for (const [lon, lat] of ring) {
      expect(haversineKm(BREGENZ.lat, BREGENZ.lon, lat, lon)).toBeCloseTo(25, 0);
    }
  });

  it('shrinks to the centre at 0 km', () => {
    for (const [lon, lat] of circlePolygon(BREGENZ.lat, BREGENZ.lon, 0, 8)) {
      expect(lat).toBeCloseTo(BREGENZ.lat, 9);
      expect(lon).toBeCloseTo(BREGENZ.lon, 9);
    }
  });
});
