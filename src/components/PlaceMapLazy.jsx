import { Component, Suspense, lazy } from 'react';
import './PlaceMap.css';

// MapLibre and the map are their own chunk: loaded when the pop-up "Wo bist du?" opens,
// never on the calendar itself.
const PlaceMap = lazy(() => import('./PlaceMap.jsx'));

function MapPlaceholder({ children = 'Karte lädt …' }) {
  return <div className="place-map place-map-placeholder">{children}</div>;
}

// The map is an extra: if its chunk cannot be loaded, search, location and slider still work.
class MapLoadBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('Place map chunk failed to load:', error);
    }
  }

  render() {
    if (this.state.failed) {
      return <MapPlaceholder>Die Karte konnte nicht geladen werden.</MapPlaceholder>;
    }
    return this.props.children;
  }
}

/** PlaceMap (see there) behind a lazy import, with a placeholder of the same size. */
export default function PlaceMapLazy(props) {
  return (
    <MapLoadBoundary>
      <Suspense fallback={<MapPlaceholder />}>
        <PlaceMap {...props} />
      </Suspense>
    </MapLoadBoundary>
  );
}
