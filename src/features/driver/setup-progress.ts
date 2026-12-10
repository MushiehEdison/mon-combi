import type { Database, DocumentType } from '@/types/database';

type DriverProfile = Pick<Database['public']['Tables']['driver_profiles']['Row'], 'services' | 'verification_status'>;
type Vehicle = Pick<Database['public']['Tables']['vehicles']['Row'], 'photo_url' | 'year' | 'brand' | 'model' | 'seats' | 'review_status' | 'vehicle_type'>;
type Document = Pick<Database['public']['Tables']['documents']['Row'], 'doc_type' | 'status'>;

export const REQUIRED_DRIVER_DOCUMENT_TYPES = [
  'permis',
  'carte_grise',
  'assurance',
  'piece_identite',
] as const satisfies readonly DocumentType[];

export function getDriverSetupProgress(
  driver: DriverProfile | null | undefined,
  vehicle: Vehicle | null | undefined,
  documents: readonly Document[] | undefined,
) {
  const uploadedTypes = new Set(
    (documents ?? [])
      .filter((document) => document.status !== 'refuse')
      .map((document) => document.doc_type),
  );
  const vehicleComplete = Boolean(
    vehicle
      && vehicle.photo_url && vehicle.review_status !== 'refuse'
      && vehicle.year && vehicle.brand.trim() && vehicle.model.trim() && vehicle.seats > 0
      && (!driver?.services.includes('cargo') || vehicle.vehicle_type === 'pick_up' || vehicle.vehicle_type === 'camion'),
  );
  const documentsComplete = REQUIRED_DRIVER_DOCUMENT_TYPES.every((type) => uploadedTypes.has(type));
  const verificationComplete = driver?.verification_status === 'valide';
  const servicesComplete = Boolean(driver?.services.length);

  return {
    vehicleComplete,
    documentsComplete,
    verificationComplete,
    servicesComplete,
    completed: [vehicleComplete, verificationComplete, servicesComplete, documentsComplete]
      .filter(Boolean).length,
    total: 4,
  };
}
