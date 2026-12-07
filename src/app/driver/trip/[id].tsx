import { useLocalSearchParams } from 'expo-router';
import { TripOperations } from '@/features/driver/TripOperations';
export default function DriverTripDetailRoute() { const { id }=useLocalSearchParams<{id:string}>(); return <TripOperations tripId={id}/>; }
