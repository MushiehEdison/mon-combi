import type { Database, DocumentType } from '@/types/database';

type DriverProfile = Pick<Database['public']['Tables']['driver_profiles']['Row'], 'services' | 'verification_status'>;
type Vehicle = Pick<Database['public']['Tables']['vehicles']['Row'], 'photo_url'>;
type Document = Pick<Database['public']['Tables']['documents']['Row'], 'doc_type' | 'status'>;

export const REQUIRED_DRIVER_DOCUMENT_TYPES = [
  'permis',
  'carte_grise',
  'assurance',
  'visite_technique',
  'piece_identite',
  'photo',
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
  const vehicleComplete = Boolean(vehicle?.photo_url);
  const documentsComplete = vehicleComplete
    && REQUIRED_DRIVER_DOCUMENT_TYPES.every((type) => uploadedTypes.has(type));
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
