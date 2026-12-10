/**
 * Initial schema typings for Mon Combi.
 * Regenerate canonical Supabase CLI output after applying the local migrations;
 * see the command in the project setup notes.
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type ServiceType = 'pro' | 'partage' | 'cargo';
export type VerificationStatus = 'non_soumis' | 'en_verification' | 'valide' | 'refuse';
export type DocumentType = 'permis' | 'carte_grise' | 'assurance' | 'visite_technique' | 'piece_identite' | 'photo';
export type TripStatus = 'ouvert' | 'confirme' | 'en_cours' | 'termine' | 'annule';
export type RequestStatus = 'en_attente' | 'confirmee' | 'payee' | 'en_cours' | 'terminee' | 'annulee';
export type PaymentStatus = 'en_attente' | 'paye' | 'echoue' | 'rembourse';
export type PaymentMethod = 'mtn_momo' | 'orange_money';

type Table<Row> = { Row: Row; Insert: Partial<Row>; Update: Partial<Row>; Relationships: [] };

type Profile = {
  id: string; full_name: string; phone: string | null; email: string | null; avatar_url: string | null;
  is_passenger: boolean; is_driver: boolean; is_admin: boolean; created_at: string; updated_at: string;
};
type DriverProfile = {
  id: string; user_id: string; services: ServiceType[]; verification_status: VerificationStatus;
  rejection_reason: string | null; rating_avg: number; rating_count: number; is_online: boolean;
  created_at: string; updated_at: string;
};
type Vehicle = {
  id: string; driver_id: string; brand: string; model: string; color: string; plate: string;
  seats: number; year: number | null; has_ac: boolean; photo_url: string | null;
  review_status: VerificationStatus; review_rejection_reason: string | null;
  vehicle_type: 'berline' | 'minibus' | 'pick_up' | 'camion'; created_at: string; updated_at: string;
};
type DriverServicePreference = {
  driver_id: string; service: 'pro' | 'partage'; pickup_point_ids: string[]; days: string[];
  departure_time: string; seats: number; price_per_seat: number | null; updated_at: string;
};
type DriverVerificationAudit = {
  id: string; driver_id: string; reviewer_id: string; decision: 'valide' | 'refuse';
  reason: string | null; created_at: string;
};
type Document = {
  id: string; driver_id: string; doc_type: DocumentType; storage_path: string; status: VerificationStatus;
  reviewed_by: string | null; reviewed_at: string | null; rejection_reason: string | null; created_at: string; updated_at: string;
};
type PickupPoint = {
  id: string; city: 'Douala' | 'Yaoundé'; name: string; landmark: string | null;
  location: unknown; active: boolean; created_at: string; updated_at: string;
};
type Trip = {
  id: string; driver_id: string; vehicle_id: string; service: ServiceType; origin_point_id: string;
  destination_city: 'Douala' | 'Yaoundé'; depart_at: string; seats_total: number; seats_taken: number;
  price_per_seat: number; status: TripStatus; driver_arrived_at: string | null; cancellation_reason: string | null; created_at: string; updated_at: string;
};
type Request = {
  id: string; passenger_id: string; origin_point_id: string; destination_city: 'Douala' | 'Yaoundé';
  depart_at: string; seats: number; status: RequestStatus; trip_id: string | null; note: string | null; destination_label: string | null;
  created_at: string; updated_at: string; price_per_seat: number | null;
};
type Report = { id: string; user_id: string; request_id: string; type: 'probleme' | 'objet_perdu'; message: string; status: 'nouveau' | 'en_cours' | 'traite'; created_at: string };
type DataDeletionRequest = { id: string; user_id: string; status: 'requested' | 'in_progress' | 'completed' | 'rejected'; requested_at: string; processed_at: string | null; team_notes: string | null };
export type RequestHistoryItem = { id: string; passenger_id: string; origin_point_id: string; destination_city: string; destination_label: string | null; depart_at: string; seats: number; status: RequestStatus; trip_id: string | null; price_per_seat: number | null; total_amount: number | null; created_at: string; point_name: string; landmark: string | null; driver_name: string | null; rating_avg: number | null; rating_count: number | null; vehicle_label: string | null; payment_paid: boolean };
type Payment = {
  id: string; request_id: string; amount: number; commission_rate: number; commission_amount: number;
  driver_net: number; method: PaymentMethod; status: PaymentStatus; provider_reference: string | null;
  payer_phone: string | null; payout_id: string | null; paid_at: string | null; created_at: string; updated_at: string;
};
type PaymentEvent = { id: string; payment_id: string; event_type: string; payload: Json; provider_reference: string | null; created_at: string };
type Payout = { id: string; driver_id: string; amount: number; status: 'a_verser' | 'verse'; method: string; reference: string | null; paid_at: string | null; created_by: string | null; created_at: string };
export type PaymentContext = {
  request_id: string; request_status: RequestStatus; trip_id: string; trip_status: TripStatus;
  origin_point: string; origin_city: string; destination_city: string; destination_label: string | null;
  seats: number; price_per_seat: number; depart_at: string; payment_eligible: boolean; amount: number;
};
export type PassengerPaymentDetails = {
  payment_id: string; status: PaymentStatus; amount: number; method: PaymentMethod;
  provider_reference: string | null; paid_at: string | null; created_at: string; boarding_code: string | null;
  origin_point: string; origin_city: string; destination_city: string; destination_label: string | null;
  seats: number; depart_at: string;
};
export type DriverEarning = {
  payment_id: string; trip_id: string; depart_at: string; point_name: string; destination_city: string;
  seats: number; passenger_name: string; gross: number; commission: number; net: number;
  payout_status: 'a_verser' | 'verse'; payout_reference: string | null; paid_at: string | null;
};
export type DriverPayout = { id: string; amount: number; status: 'a_verser' | 'verse'; method: string; reference: string | null; paid_at: string | null; created_at: string };
export type DriverEarnings = { amount_due: number; amount_paid: number; payments: DriverEarning[]; payouts: DriverPayout[] };
type BoardingCode = {
  id: string; request_id: string; trip_id: string; code: string; validated_at: string | null;
  validated_by: string | null; created_at: string; updated_at: string;
};
type Rating = {
  id: string; request_id: string | null; trip_id: string; from_user_id: string; to_user_id: string; stars: number;
  tags: string[]; comment: string | null; created_at: string;
};
type DriverLocation = {
  id: string; driver_id: string; trip_id: string; location: unknown; created_at: string; updated_at: string;
};
type Notification = {
  id: string; user_id: string; title: string; body: string; data: Json; read_at: string | null;
  created_at: string; updated_at: string;
};
type PushToken = {
  id: string; user_id: string; token: string; platform: 'ios' | 'android' | 'web';
  created_at: string; updated_at: string;
};
type NotificationPreferences = {
  user_id: string; requests: boolean; trips: boolean; payments: boolean; news: boolean; updated_at: string;
};
type Config = { key: string; value: Json; created_at: string; updated_at: string };

export interface Database {
  public: {
    Tables: {
      profiles: Table<Profile>;
      driver_profiles: Table<DriverProfile>;
      vehicles: Table<Vehicle>;
      driver_service_preferences: Table<DriverServicePreference>;
      driver_verification_audit: Table<DriverVerificationAudit>;
      documents: Table<Document>;
      pickup_points: Table<PickupPoint>;
      trips: Table<Trip>;
      requests: Table<Request>;
      reports: Table<Report>;
      data_deletion_requests: Table<DataDeletionRequest>;
      payments: Table<Payment>;
      payment_events: Table<PaymentEvent>;
      payouts: Table<Payout>;
      boarding_codes: Table<BoardingCode>;
      ratings: Table<Rating>;
      driver_locations: Table<DriverLocation>;
      notifications: Table<Notification>;
      push_tokens: Table<PushToken>;
      notification_preferences: Table<NotificationPreferences>;
      config: Table<Config>;
    };
    Views: Record<string, never>;
    Functions: {
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      become_driver: { Args: Record<PropertyKey, never>; Returns: string };
      get_contact: { Args: { p_request_id: string }; Returns: string | null };
      create_request: { Args: { p_origin_point_id: string; p_destination_city: string; p_depart_at: string; p_seats: number; p_trip_id?: string | null; p_destination_label?: string | null }; Returns: Request };
      cancel_request: { Args: { p_request_id: string }; Returns: Request };
      get_my_request_history: { Args: { p_limit?: number; p_offset?: number }; Returns: RequestHistoryItem[] };
      submit_verification: { Args: Record<PropertyKey, never>; Returns: DriverProfile };
      save_driver_vehicle: {
        Args: {
          p_brand: string; p_model: string; p_color: string; p_plate: string; p_seats: number;
          p_year: number; p_has_ac: boolean; p_photo_url: string; p_vehicle_type: Vehicle['vehicle_type'];
        };
        Returns: Vehicle;
      };
      change_driver_service: { Args: { p_service: 'pro' | 'partage' }; Returns: DriverProfile };
      save_driver_service_preferences: {
        Args: {
          p_service: 'pro' | 'partage'; p_pickup_point_ids: string[]; p_days: string[];
          p_departure_time: string; p_seats: number; p_price_per_seat: number;
        };
        Returns: DriverServicePreference;
      };
      review_driver_verification: {
        Args: { p_driver_id: string; p_decision: 'valide' | 'refuse'; p_reason?: string | null };
        Returns: DriverProfile;
      };
      nearest_points: {
        Args: {
          p_lat: number; p_lng: number; p_destination_city: string;
          p_from_time: string; p_to_time: string; p_seats: number;
        };
        Returns: {
          point_id: string; point_name: string; city: string; latitude: number; longitude: number;
          distance_meters: number; next_departure_at: string; seats_left: number; price_per_seat: number; trip_id: string;
        }[];
      };
      open_requests_for_driver: {
        Args: { p_driver_lat: number; p_driver_lng: number; p_radius_meters: number };
        Returns: {
          request_id: string; passenger_first_name: string; point_id: string; point_name: string; city: string;
          latitude: number; longitude: number; destination_city: string; seats: number; depart_at: string; distance_meters: number;
        }[];
      };
      driver_publish_trip: { Args: { p_service: ServiceType; p_origin_point_id: string; p_destination_city: string; p_depart_at: string; p_seats_offered: number; p_price: number }; Returns: Trip };
      accept_request: { Args: { p_request_id: string; p_trip_id: string }; Returns: Request };
      decline_request: { Args: { p_request_id: string }; Returns: Request };
      driver_arrived: { Args: { p_trip_id: string }; Returns: undefined };
      validate_boarding: { Args: { p_trip_id: string; p_code: string }; Returns: { passenger_first_name: string; seats: number }[] };
      start_trip: { Args: { p_trip_id: string }; Returns: Trip };
      complete_trip: { Args: { p_trip_id: string }; Returns: Trip };
      cancel_trip: { Args: { p_trip_id: string }; Returns: Trip };
      cancel_unfilled_trips: { Args: Record<PropertyKey, never>; Returns: number };
      driver_requests_feed: { Args: { p_driver_lat: number; p_driver_lng: number; p_radius_meters: number }; Returns: DriverRequestFeedItem[] };
      get_driver_trips: { Args: { p_past?: boolean }; Returns: DriverTripItem[] };
      get_driver_trip_passengers: { Args: { p_trip_id: string }; Returns: DriverTripPassenger[] };
      passenger_trip_state: { Args: { p_request_id: string }; Returns: { trip_status: TripStatus; cancellation_reason: string | null }[] };
      start_driver_tracking: { Args: { p_trip_id: string }; Returns: string };
      publish_driver_location: { Args: { p_trip_id: string; p_latitude: number; p_longitude: number }; Returns: undefined };
      get_paid_trip_driver_info: { Args: { p_request_id: string }; Returns: { driver_id: string; driver_name: string; rating_avg: number; rating_count: number; vehicle_model: string | null; vehicle_color: string | null; vehicle_plate: string | null; driver_arrived_at: string | null; trip_status: TripStatus }[] };
      get_paid_driver_location: { Args: { p_trip_id: string }; Returns: { latitude: number; longitude: number; updated_at: string }[] };
      start_payment: { Args: { p_request_id: string; p_method: PaymentMethod; p_phone: string }; Returns: Payment };
      get_my_payment_context: { Args: { p_request_id: string }; Returns: PaymentContext[] };
      get_trip_price_totals: { Args: { p_trip_ids: string[]; p_seats: number }; Returns: { trip_id: string; total_amount: number }[] };
      get_my_request_totals: { Args: { p_request_ids: string[] }; Returns: { request_id: string; total_amount: number }[] };
      get_my_payment_details: { Args: { p_request_id: string }; Returns: PassengerPaymentDetails[] };
      get_my_payment_instructions: { Args: { p_payment_id: string }; Returns: { payment_id: string; amount: number; method: PaymentMethod; payer_phone: string | null }[] };
      get_my_payment_receipt: { Args: { p_payment_id: string }; Returns: Omit<PassengerPaymentDetails, 'boarding_code'>[] };
      get_my_payment_state: { Args: { p_payment_id: string }; Returns: { status: PaymentStatus; created_at: string; expires_at: string; provider_reference: string | null }[] };
      cancel_pending_payment: { Args: { p_payment_id: string }; Returns: PaymentStatus };
      mark_payment_paid: { Args: { p_payment_id: string }; Returns: Payment };
      fail_payment: { Args: { p_payment_id: string; p_reason: string }; Returns: PaymentStatus };
      set_payment_provider_reference: { Args: { p_payment_id: string; p_reference: string }; Returns: undefined };
      expire_pending_payments: { Args: Record<PropertyKey, never>; Returns: number };
      create_driver_payout: { Args: { p_driver_id: string; p_payment_ids: string[]; p_method: string; p_reference?: string | null }; Returns: Payout };
      mark_payout_paid: { Args: { p_payout_id: string }; Returns: Payout };
      get_driver_earnings: { Args: { p_period?: string }; Returns: DriverEarnings };
      mark_notification_read: { Args: { p_notification_id: string }; Returns: undefined };
      mark_all_notifications_read: { Args: Record<PropertyKey, never>; Returns: number };
      get_my_rating_targets: { Args: Record<PropertyKey, never>; Returns: { request_id: string; trip_id: string; to_user_id: string; display_name: string }[] };
      get_my_rating_for_request: { Args: { p_request_id: string }; Returns: { request_id: string; trip_id: string; to_user_id: string; display_name: string; my_stars: number | null; my_tags: string[]; my_comment: string | null }[] };
      submit_rating: { Args: { p_request_id: string; p_stars: number; p_tags: string[]; p_comment?: string | null }; Returns: Rating };
      get_driver_reviews: { Args: Record<PropertyKey, never>; Returns: { review_id: string; average_rating: number; review_count: number; stars: number; star_count: number; passenger_first_name: string; passenger_last_initial: string; tags: string[]; comment: string | null; created_at: string }[] };
      get_public_trip_ratings: { Args: { p_trip_ids: string[] }; Returns: { trip_id: string; rating_avg: number; rating_count: number }[] };
      set_driver_presence: { Args: { p_latitude: number; p_longitude: number }; Returns: undefined };
      clear_driver_presence: { Args: Record<PropertyKey, never>; Returns: undefined };
    };
    Enums: {
      service_type: ServiceType;
      verification_status: VerificationStatus;
      doc_type: DocumentType;
      trip_status: TripStatus;
      request_status: RequestStatus;
      payment_status: PaymentStatus;
      payment_method: PaymentMethod;
    };
    CompositeTypes: Record<string, never>;
  };
}

export type DriverRequestFeedItem = { request_id: string; passenger_first_name: string; point_id: string; point_name: string; city: string; latitude: number; longitude: number; destination_city: string; seats: number; depart_at: string; distance_meters: number; trip_id: string | null; price_per_seat: number | null };
export type DriverTripItem = { id: string; service: ServiceType; origin_point_id: string; point_name: string; city: string; destination_city: string; depart_at: string; seats_total: number; seats_taken: number; price_per_seat: number; status: TripStatus; cancellation_reason: string | null; passenger_count: number; driver_arrived_at: string | null };
export type DriverTripPassenger = { request_id: string; passenger_first_name: string; seats: number; request_status: RequestStatus; paid: boolean; boarded: boolean; phone: string | null };
