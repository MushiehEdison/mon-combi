export type MapCoordinate = { latitude: number; longitude: number };

export type CombiPoint = {
  id: string;
  name: string;
  city: 'Douala' | 'Yaoundé';
  coordinate: MapCoordinate;
  muted?: boolean;
  waitingCount?: number;
};

export type MapPin = CombiPoint;
export type MapRouteStop = { coordinate: MapCoordinate; label: string; order?: number; destination?: boolean };

export type MapTheme = 'clair' | 'sombre';

export type AppMapHandle = {
  fitToCoordinates: (coordinates: MapCoordinate[], bottomPadding?: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  recenter: (coordinate: MapCoordinate, bottomPadding?: number) => void;
  follow: (coordinate: MapCoordinate, heading?: number) => void;
  resetNorth: () => void;
};

export type AppMapProps = {
  initialCenter: MapCoordinate;
  initialZoom: number;
  pins: readonly MapPin[];
  selectedPinId?: string | null;
  userLocation?: MapCoordinate | null;
  driverLocation?: MapCoordinate | null;
  driverHeading?: number | null;
  navigationActive?: boolean;
  route?: readonly MapCoordinate[];
  routeAlternatives?: readonly (readonly MapCoordinate[])[];
  completedRoute?: readonly MapCoordinate[];
  routeStops?: readonly MapRouteStop[];
  fitRoute?: boolean;
  routeFitPadding?: number;
  theme: MapTheme;
  onPinPress?: (pin: MapPin) => void;
  onMapPress?: (coordinate: MapCoordinate) => void;
};
