import { describe, expect, it } from 'vitest';
import { getDriverSetupProgress, REQUIRED_DRIVER_DOCUMENT_TYPES } from './setup-progress';

const uploadedDocuments = REQUIRED_DRIVER_DOCUMENT_TYPES.map((doc_type) => ({ doc_type, status: 'valide' as const }));
const vehicle = { photo_url: 'vehicle-photo', year: 2018, brand: 'Toyota', model: 'Corolla', seats: 4, review_status: 'valide' as const, vehicle_type: 'berline' as const };

describe('getDriverSetupProgress', () => {
  it('counts completed setup shortcuts from existing driver data', () => {
    const driver = {
      services: ['pro', 'partage'],
      verification_status: 'valide',
    } satisfies NonNullable<Parameters<typeof getDriverSetupProgress>[0]>;
    expect(getDriverSetupProgress(driver, vehicle, uploadedDocuments)).toMatchObject({
      vehicleComplete: true,
      documentsComplete: true,
      verificationComplete: true,
      servicesComplete: true,
      completed: 4,
      total: 4,
    });
  });

  it('keeps rejected or missing documents incomplete', () => {
    const documents = uploadedDocuments.map((document) => document.doc_type === 'assurance'
      ? { ...document, status: 'refuse' as const }
      : document);

    expect(getDriverSetupProgress(
      { services: ['pro'], verification_status: 'en_verification' },
      vehicle,
      documents,
    ).documentsComplete).toBe(false);
  });

  it('requires an appropriate vehicle for the cargo service', () => {
    expect(getDriverSetupProgress(
      { services: ['cargo'], verification_status: 'non_soumis' },
      vehicle,
      uploadedDocuments,
    ).vehicleComplete).toBe(false);
  });
});
