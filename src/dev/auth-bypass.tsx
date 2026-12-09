import { create } from 'zustand';
import { router } from 'expo-router';
import { AppText, Button, Card } from '@/components/base';
import type {
  Database,
  DriverEarnings,
  DriverRequestFeedItem,
  DriverTripItem,
  DriverTripPassenger,
  PassengerPaymentDetails,
  PaymentContext,
  RequestHistoryItem,
} from '@/types/database';
import type { ActiveRole } from '@/features/auth/active-role';
import { useActiveRole } from '@/features/auth/active-role';
import { isDevBypassEnabled } from './auth-bypass-guard';

// DEV-BYPASS: remove before launch
export const DEV_AUTH_BYPASS_ENABLED = isDevBypassEnabled(
  __DEV__,
  process.env.EXPO_PUBLIC_DEV_BYPASS_AUTH,
);

type Profile = Database['public']['Tables']['profiles']['Row'];
type DriverProfile = Database['public']['Tables']['driver_profiles']['Row'];
type Vehicle = Database['public']['Tables']['vehicles']['Row'];
type Document = Database['public']['Tables']['documents']['Row'];
type Request = Database['public']['Tables']['requests']['Row'];
type DemoNearestResult = Database['public']['Functions']['nearest_points']['Returns'][number] & {
  landmark: string | null;
  service: 'pro' | 'partage' | 'cargo';
  total_amount: number;
};
type DevBypassMode = 'passenger' | 'driver' | 'verified-driver';
export type DevBypassSession = {
  mode: DevBypassMode;
  role: ActiveRole;
  profile: Profile;
  driverProfile: DriverProfile;
};
type State = {
  session: DevBypassSession | null;
  request: Request;
  payment: PassengerPaymentDetails;
  driverTrips: DriverTripItem[];
  driverRequests: DriverRequestFeedItem[];
  tripPassengers: DriverTripPassenger[];
  setSession: (session: DevBypassSession | null) => void;
  updateDriverProfile: (patch: Partial<DriverProfile>) => void;
  updateProfile: (patch: Partial<Profile>) => void;
  setRequest: (request: Request) => void;
  setPayment: (payment: PassengerPaymentDetails) => void;
  setDriverTrips: (trips: DriverTripItem[]) => void;
  setDriverRequests: (requests: DriverRequestFeedItem[]) => void;
  setTripPassengers: (passengers: DriverTripPassenger[]) => void;
};

const now = new Date();
const nowIso = now.toISOString();
const demoRequestId = 'dev-demo-request';
const demoTripId = 'dev-demo-trip';
const demoPointId = 'douala-akwa';
const initialDemoRequest: Request = {
  id: demoRequestId,
  passenger_id: 'dev-demo-user',
  origin_point_id: demoPointId,
  destination_city: 'Yaoundé',
  depart_at: new Date(now.getTime() + 2 * 60 * 60_000).toISOString(),
  seats: 1,
  status: 'confirmee',
  trip_id: demoTripId,
  note: null,
  destination_label: 'Centre-ville',
  created_at: nowIso,
  updated_at: nowIso,
  price_per_seat: 5000,
};
const initialDemoPayment: PassengerPaymentDetails = {
  payment_id: 'dev-demo-payment',
  status: 'en_attente',
  amount: 5000,
  method: 'mtn_momo',
  provider_reference: 'SIMULE',
  paid_at: null,
  created_at: nowIso,
  boarding_code: '123456',
  origin_point: 'Akwa',
  origin_city: 'Douala',
  destination_city: 'Yaoundé',
  destination_label: 'Centre-ville',
  seats: 1,
  depart_at: initialDemoRequest.depart_at,
};

export const useDevBypassStore = create<State>((set) => ({
  session: null,
  request: initialDemoRequest,
  payment: initialDemoPayment,
  driverTrips: [],
  driverRequests: [],
  tripPassengers: [],
  setSession: (session) => set({
    session,
    request: initialDemoRequest,
    payment: initialDemoPayment,
    driverTrips: [...DEMO_DRIVER_TRIPS],
    driverRequests: [...DEMO_DRIVER_REQUESTS],
    tripPassengers: [...DEMO_TRIP_PASSENGERS],
  }),
  setRequest: (request) => set({ request }),
  setPayment: (payment) => set({ payment }),
  setDriverTrips: (driverTrips) => set({ driverTrips }),
  setDriverRequests: (driverRequests) => set({ driverRequests }),
  setTripPassengers: (tripPassengers) => set({ tripPassengers }),
  updateDriverProfile: (patch) => set((state) => state.session
    ? { session: { ...state.session, driverProfile: { ...state.session.driverProfile, ...patch } } }
    : state),
  updateProfile: (patch) => set((state) => state.session
    ? { session: { ...state.session, profile: { ...state.session.profile, ...patch } } }
    : state),
}));

export function isDevBypassActive(): boolean {
  return DEV_AUTH_BYPASS_ENABLED && Boolean(useDevBypassStore.getState().session);
}

export function getDevBypassSession(): DevBypassSession | null {
  return isDevBypassActive() ? useDevBypassStore.getState().session : null;
}

function createDevSession(mode: DevBypassMode): DevBypassSession {
  const isDriver = mode !== 'passenger';
  const verified = mode === 'verified-driver';
  const id = `dev-${mode}`;
  const profile: Profile = {
    id,
    full_name: mode === 'passenger' ? 'Camille Démo' : 'Alex Démo',
    phone: '+237612345678',
    email: null,
    avatar_url: null,
    is_passenger: true,
    is_driver: isDriver,
    is_admin: false,
    created_at: nowIso,
    updated_at: nowIso,
  };
  const driverProfile: DriverProfile = {
    id: `dev-driver-profile-${mode}`,
    user_id: id,
    services: ['pro', 'partage'],
    verification_status: verified ? 'valide' : isDriver ? 'en_verification' : 'non_soumis',
    rejection_reason: null,
    rating_avg: 4.8,
    rating_count: 12,
    is_online: verified,
    created_at: nowIso,
    updated_at: nowIso,
  };
  return { mode, role: isDriver ? 'driver' : 'passenger', profile, driverProfile };
}

export function enterDevBypass(mode: DevBypassMode): boolean {
  if (!DEV_AUTH_BYPASS_ENABLED) return false;
  useDevBypassStore.getState().setSession(createDevSession(mode));
  useActiveRole.getState().setActiveRole(mode === 'passenger' ? 'passenger' : 'driver');
  return true;
}

export function switchDevBypassRole(role: ActiveRole): void {
  const current = getDevBypassSession();
  if (!current) return;
  useDevBypassStore.getState().setSession(createDevSession(
    role === 'passenger' ? 'passenger' : current.mode === 'verified-driver' ? 'verified-driver' : 'driver',
  ));
  useActiveRole.getState().setActiveRole(role);
}

export function clearDevBypass(): void {
  useDevBypassStore.getState().setSession(null);
  useActiveRole.getState().clear();
}

export function updateDevDriverProfile(patch: Partial<DriverProfile>): void {
  if (!isDevBypassActive()) return;
  useDevBypassStore.getState().updateDriverProfile(patch);
}

// DEV-BYPASS: remove before launch
export function updateDevProfile(patch: Partial<Profile>): void {
  if (!isDevBypassActive()) return;
  useDevBypassStore.getState().updateProfile(patch);
}

export function getDemoRequest(): Request {
  return useDevBypassStore.getState().request;
}

export function getDemoPayment(): PassengerPaymentDetails {
  return useDevBypassStore.getState().payment;
}

export function updateDemoRequestStatus(status: Request['status']): Request {
  const request = { ...getDemoRequest(), status, updated_at: new Date().toISOString() };
  useDevBypassStore.getState().setRequest(request);
  return request;
}

export function simulateDemoPayment(): PassengerPaymentDetails {
  const current = getDemoPayment();
  const payment = { ...current, status: 'paye' as const, paid_at: new Date().toISOString() };
  useDevBypassStore.getState().setPayment(payment);
  useDevBypassStore.getState().setRequest({ ...getDemoRequest(), status: 'payee', updated_at: payment.paid_at! });
  return payment;
}

// DEV-BYPASS: remove before launch
export function getDemoDriverTrips(): DriverTripItem[] {
  return useDevBypassStore.getState().driverTrips;
}

// DEV-BYPASS: remove before launch
export function getDemoDriverRequests(): DriverRequestFeedItem[] {
  return useDevBypassStore.getState().driverRequests;
}

// DEV-BYPASS: remove before launch
export function getDemoTripPassengers(): DriverTripPassenger[] {
  return useDevBypassStore.getState().tripPassengers;
}

// DEV-BYPASS: remove before launch
export function addDemoDriverTrip(input: {
  service: DriverTripItem['service'];
  originPointId: string;
  destinationCity: string;
  departAt: string;
  seats: number;
  price: number;
}): DriverTripItem {
  const point = DEMO_PICKUP_POINTS.find(({ id }) => id === input.originPointId);
  const trip: DriverTripItem = {
    id: `dev-trip-${Date.now()}`,
    service: input.service,
    origin_point_id: input.originPointId,
    point_name: point?.name ?? 'Akwa',
    city: point?.city ?? 'Douala',
    destination_city: input.destinationCity,
    depart_at: input.departAt,
    seats_total: input.seats,
    seats_taken: 0,
    price_per_seat: input.price,
    status: 'ouvert',
    cancellation_reason: null,
    passenger_count: 0,
    driver_arrived_at: null,
  };
  useDevBypassStore.getState().setDriverTrips([trip, ...getDemoDriverTrips()]);
  return trip;
}

// DEV-BYPASS: remove before launch
export function updateDemoDriverTrip(
  tripId: string,
  patch: Partial<DriverTripItem>,
): DriverTripItem | null {
  let updated: DriverTripItem | null = null;
  const trips = getDemoDriverTrips().map((trip) => {
    if (trip.id !== tripId) return trip;
    updated = { ...trip, ...patch };
    return updated;
  });
  useDevBypassStore.getState().setDriverTrips(trips);
  return updated;
}

export const DEMO_PICKUP_POINTS: (Database['public']['Tables']['pickup_points']['Row'] & {
  coordinate: { latitude: number; longitude: number };
})[] = [
  { id: 'douala-akwa', city: 'Douala', name: 'Akwa', landmark: 'Boulevard de la Liberté', location: { type: 'Point', coordinates: [9.694, 4.049] }, active: true, created_at: nowIso, updated_at: nowIso, coordinate: { latitude: 4.049, longitude: 9.694 } },
  { id: 'douala-yassa', city: 'Douala', name: 'Yassa', landmark: 'Entrée Yassa', location: { type: 'Point', coordinates: [9.766, 4.006] }, active: true, created_at: nowIso, updated_at: nowIso, coordinate: { latitude: 4.006, longitude: 9.766 } },
  { id: 'yaounde-poste-centrale', city: 'Yaoundé', name: 'Poste Centrale', landmark: 'Centre-ville', location: { type: 'Point', coordinates: [11.518, 3.866] }, active: true, created_at: nowIso, updated_at: nowIso, coordinate: { latitude: 3.866, longitude: 11.518 } },
];

export const DEMO_CONFIG = {
  partage_price_min: 3000,
  partage_price_max: 6000,
  price_per_seat_pro: 5000,
  whatsapp_number: '+237612345678',
};

export function getDemoNearestPoints(destinationCity: string | null): DemoNearestResult[] {
  const results: DemoNearestResult[] = [
    { point_id: 'douala-akwa', point_name: 'Akwa', city: 'Douala', latitude: 4.049, longitude: 9.694, distance_meters: 1250, next_departure_at: new Date(now.getTime() + 2 * 60 * 60_000).toISOString(), seats_left: 3, price_per_seat: 5000, trip_id: demoTripId, landmark: 'Boulevard de la Liberté', service: 'partage' as const, total_amount: 5000 },
    { point_id: 'douala-yassa', point_name: 'Yassa', city: 'Douala', latitude: 4.006, longitude: 9.766, distance_meters: 7200, next_departure_at: new Date(now.getTime() + 4 * 60 * 60_000).toISOString(), seats_left: 2, price_per_seat: 6000, trip_id: 'dev-demo-trip-2', landmark: 'Entrée Yassa', service: 'pro' as const, total_amount: 6000 },
  ];
  return results.filter((result) => !destinationCity || destinationCity === 'Yaoundé');
}

export const DEMO_DRIVER_VEHICLE: Vehicle = {
  id: 'dev-demo-vehicle',
  driver_id: 'dev-driver-verified-driver',
  brand: 'Toyota',
  model: 'Corolla',
  color: 'Gris',
  plate: 'SIM-001',
  seats: 4,
  has_ac: true,
  photo_url: null,
  vehicle_type: 'berline',
  created_at: nowIso,
  updated_at: nowIso,
};

export const DEMO_DRIVER_DOCUMENTS: Document[] = [
  'permis', 'carte_grise', 'assurance', 'visite_technique', 'piece_identite', 'photo',
].map((doc_type) => ({
  id: `dev-document-${doc_type}`,
  driver_id: 'dev-driver-verified-driver',
  doc_type: doc_type as Document['doc_type'],
  storage_path: `demo/${doc_type}`,
  status: 'valide',
  reviewed_by: null,
  reviewed_at: nowIso,
  rejection_reason: null,
  created_at: nowIso,
  updated_at: nowIso,
}));

export const DEMO_DRIVER_TRIPS: DriverTripItem[] = [
  { id: demoTripId, service: 'partage', origin_point_id: demoPointId, point_name: 'Akwa', city: 'Douala', destination_city: 'Yaoundé', depart_at: initialDemoRequest.depart_at, seats_total: 4, seats_taken: 1, price_per_seat: 5000, status: 'confirme', cancellation_reason: null, passenger_count: 1, driver_arrived_at: null },
  { id: 'dev-demo-trip-2', service: 'pro', origin_point_id: 'douala-yassa', point_name: 'Yassa', city: 'Douala', destination_city: 'Yaoundé', depart_at: new Date(now.getTime() + 4 * 60 * 60_000).toISOString(), seats_total: 3, seats_taken: 0, price_per_seat: 6000, status: 'ouvert', cancellation_reason: null, passenger_count: 0, driver_arrived_at: null },
];

export const DEMO_DRIVER_REQUESTS: DriverRequestFeedItem[] = [
  { request_id: demoRequestId, passenger_first_name: 'Camille', point_id: demoPointId, point_name: 'Akwa', city: 'Douala', latitude: 4.049, longitude: 9.694, destination_city: 'Yaoundé', seats: 1, depart_at: initialDemoRequest.depart_at, distance_meters: 1250, trip_id: demoTripId, price_per_seat: 5000 },
  { request_id: 'dev-demo-near-request', passenger_first_name: 'Mireille', point_id: 'douala-yassa', point_name: 'Yassa', city: 'Douala', latitude: 4.006, longitude: 9.766, destination_city: 'Yaoundé', seats: 2, depart_at: new Date(now.getTime() + 4 * 60 * 60_000).toISOString(), distance_meters: 7200, trip_id: null, price_per_seat: 6000 },
];

export const DEMO_TRIP_PASSENGERS: DriverTripPassenger[] = [
  { request_id: demoRequestId, passenger_first_name: 'Camille', seats: 1, request_status: 'confirmee', paid: true, boarded: false, phone: '+237612345678' },
];

export const DEMO_REQUEST_HISTORY: RequestHistoryItem[] = [{
  id: demoRequestId,
  passenger_id: 'dev-demo-user',
  origin_point_id: demoPointId,
  destination_city: 'Yaoundé',
  destination_label: 'Centre-ville',
  depart_at: initialDemoRequest.depart_at,
  seats: 1,
  status: 'confirmee',
  trip_id: demoTripId,
  price_per_seat: 5000,
  total_amount: 5000,
  created_at: nowIso,
  point_name: 'Akwa',
  landmark: 'Boulevard de la Liberté',
  driver_name: 'Alex Démo',
  rating_avg: 4.8,
  rating_count: 12,
  vehicle_label: 'Toyota Corolla',
  payment_paid: false,
}];

export const DEMO_PAYMENT_CONTEXT: PaymentContext = {
  request_id: demoRequestId,
  request_status: 'confirmee',
  trip_id: demoTripId,
  trip_status: 'confirme',
  origin_point: 'Akwa',
  origin_city: 'Douala',
  destination_city: 'Yaoundé',
  destination_label: 'Centre-ville',
  seats: 1,
  price_per_seat: 5000,
  depart_at: initialDemoRequest.depart_at,
  payment_eligible: true,
  amount: 5000,
};

export const DEMO_DRIVER_EARNINGS: DriverEarnings = {
  amount_due: 4500,
  amount_paid: 15000,
  payments: [{
    payment_id: 'dev-demo-payment',
    trip_id: demoTripId,
    depart_at: initialDemoRequest.depart_at,
    point_name: 'Akwa',
    destination_city: 'Yaoundé',
    seats: 1,
    passenger_name: 'Camille',
    gross: 5000,
    commission: 500,
    net: 4500,
    payout_status: 'a_verser',
    payout_reference: null,
    paid_at: null,
  }],
  payouts: [{
    id: 'dev-demo-payout',
    amount: 15000,
    status: 'verse',
    method: 'Mobile Money',
    reference: 'SIMULE',
    paid_at: nowIso,
    created_at: nowIso,
  }],
};

export function createDemoRequest(input: {
  originPointId: string;
  destinationCity: string;
  departAt: string;
  seats: number;
  tripId?: string | null;
  destinationLabel?: string | null;
}): Request {
  const timestamp = new Date().toISOString();
  const request: Request = {
    ...getDemoRequest(),
    id: `dev-request-${Date.now()}`,
    origin_point_id: input.originPointId,
    destination_city: input.destinationCity as Request['destination_city'],
    depart_at: input.departAt,
    seats: input.seats,
    trip_id: input.tripId ?? null,
    destination_label: input.destinationLabel ?? null,
    status: 'en_attente',
    created_at: timestamp,
    updated_at: timestamp,
  };
  useDevBypassStore.getState().setRequest(request);
  return request;
}

export function createDemoHistoryItem(): RequestHistoryItem {
  const request = getDemoRequest();
  return {
    ...DEMO_REQUEST_HISTORY[0],
    id: request.id,
    passenger_id: request.passenger_id,
    origin_point_id: request.origin_point_id,
    destination_city: request.destination_city,
    destination_label: request.destination_label,
    depart_at: request.depart_at,
    seats: request.seats,
    status: request.status,
    trip_id: request.trip_id,
    price_per_seat: request.price_per_seat,
    created_at: request.created_at,
  };
}

export function getDemoPaymentContext(): PaymentContext {
  const request = getDemoRequest();
  return {
    ...DEMO_PAYMENT_CONTEXT,
    request_id: request.id,
    request_status: request.status,
    trip_id: request.trip_id ?? demoTripId,
    origin_point: DEMO_PICKUP_POINTS.find((point) => point.id === request.origin_point_id)?.name ?? 'Akwa',
    origin_city: DEMO_PICKUP_POINTS.find((point) => point.id === request.origin_point_id)?.city ?? 'Douala',
    destination_city: request.destination_city,
    destination_label: request.destination_label,
    seats: request.seats,
    price_per_seat: request.price_per_seat ?? DEMO_PAYMENT_CONTEXT.price_per_seat,
    depart_at: request.depart_at,
    payment_eligible: request.status === 'confirmee',
    amount: (request.price_per_seat ?? DEMO_PAYMENT_CONTEXT.price_per_seat) * request.seats,
  };
}

export function DevBypassCard() {
  if (!DEV_AUTH_BYPASS_ENABLED) return null;
  const enter = (mode: DevBypassMode) => {
    if (!enterDevBypass(mode)) return;
    router.replace(mode === 'passenger' ? '/passenger' : '/driver');
  };
  return (
    <Card>
      <AppText variant="label">Mode test (développement)</AppText>
      <Button variant="secondary" onPress={() => enter('passenger')}>Entrer comme passager</Button>
      <Button variant="secondary" onPress={() => enter('driver')}>Entrer comme conducteur</Button>
      <Button variant="secondary" onPress={() => enter('verified-driver')}>Entrer comme conducteur vérifié</Button>
    </Card>
  );
}

export function DevBypassBadge() {
  const session = useDevBypassStore((state) => state.session);
  if (!DEV_AUTH_BYPASS_ENABLED || !session) return null;
  return (
    <AppText
      accessibilityRole="text"
      style={{ backgroundColor: '#FFF1E6', color: '#A33B00', textAlign: 'center', fontSize: 11, lineHeight: 18 }}
    >
      MODE TEST · données et actions (simulé)
    </AppText>
  );
}

export function DevBypassExitButton({ onExit }: { onExit: () => void }) {
  const session = useDevBypassStore((state) => state.session);
  if (!DEV_AUTH_BYPASS_ENABLED || !session) return null;
  return <Button variant="secondary" onPress={onExit}>Quitter le mode test</Button>;
}
