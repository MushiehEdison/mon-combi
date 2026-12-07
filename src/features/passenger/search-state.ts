import { create } from 'zustand';
import type { MapCoordinate } from '@/features/map/types';
export type City = 'Douala' | 'Yaoundé';
type State = {
  origin: MapCoordinate | null;
  originLabel: string | null;
  originCity: City | null;
  destinationCity: City | null;
  destinationLabel: string | null;
  destinationCoordinate: MapCoordinate | null;
  dayOffset: number;
  seats: number;
  selectingOrigin: boolean;
  setOrigin: (coordinate: MapCoordinate, label: string, city: City) => void;
  setDestination: (city: City, label?: string, coordinate?: MapCoordinate | null) => void;
  setDayOffset: (offset: number) => void;
  setSeats: (seats: number) => void;
  setSelectingOrigin: (value: boolean) => void;
};
export const usePassengerSearch = create<State>((set) => ({
  origin: null, originLabel: null, originCity: null, destinationCity: null, destinationLabel: null, destinationCoordinate: null, dayOffset: 0, seats: 1, selectingOrigin: false,
  setOrigin: (origin, originLabel, originCity) => set({ origin, originLabel, originCity }),
  setDestination: (destinationCity, destinationLabel = destinationCity, destinationCoordinate: MapCoordinate | null = null) => set({ destinationCity, destinationLabel, destinationCoordinate }),
  setDayOffset: (dayOffset) => set({ dayOffset }), setSeats: (seats) => set({ seats: Math.min(10, Math.max(1, seats)) }), setSelectingOrigin: (selectingOrigin) => set({ selectingOrigin }),
}));
