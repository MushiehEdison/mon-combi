export type MapCoordinate = { latitude: number; longitude: number };

export type CombiPoint = {
  id: string;
  name: string;
  city: 'Douala' | 'Yaoundé';
  coordinate: MapCoordinate;
  muted?: boolean;
};

export type MapPin = CombiPoint;

export type MapTheme = 'clair' | 'sombre';

export type AppMapHandle = {
  fitToCoordinates: (coordinates: MapCoordinate[]) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  recenter: (coordinate: MapCoordinate) => void;
};

export type AppMapProps = {
  initialCenter: MapCoordinate;
  initialZoom: number;
  pins: readonly MapPin[];
  selectedPinId?: string | null;
  userLocation?: MapCoordinate | null;
  driverLocation?: MapCoordinate | null;
  route?: readonly MapCoordinate[];
  theme: MapTheme;
  onPinPress?: (pin: MapPin) => void;
  onMapPress?: (coordinate: MapCoordinate) => void;
};
