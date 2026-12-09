import { describe, expect, it } from 'vitest';
import { vehicleFormSchema } from './vehicle-schema';

const validVehicle = {
  brand: ' Toyota ',
  model: 'Corolla',
  color: 'Gris',
  plate: 'CE 123 AB',
  seats: '4',
  year: '2022',
  vehicle_type: 'berline' as const,
  has_ac: true,
};

describe('vehicleFormSchema', () => {
  it('trims text and converts the seat count while retaining the local-only year', () => {
    expect(vehicleFormSchema.parse(validVehicle)).toMatchObject({
      brand: 'Toyota',
      seats: 4,
      year: '2022',
    });
  });

  it('rejects missing vehicle details and invalid seat counts', () => {
    expect(vehicleFormSchema.safeParse({ ...validVehicle, brand: ' ' }).success).toBe(false);
    expect(vehicleFormSchema.safeParse({ ...validVehicle, seats: '0' }).success).toBe(false);
    expect(vehicleFormSchema.safeParse({ ...validVehicle, seats: '101' }).success).toBe(false);
    expect(vehicleFormSchema.safeParse({ ...validVehicle, seats: '4.5' }).success).toBe(false);
  });

  it('rejects years outside the supported range and unknown vehicle types', () => {
    expect(vehicleFormSchema.safeParse({ ...validVehicle, year: '1949' }).success).toBe(false);
    expect(vehicleFormSchema.safeParse({ ...validVehicle, year: 'not-a-year' }).success).toBe(false);
    expect(vehicleFormSchema.safeParse({ ...validVehicle, vehicle_type: 'motorbike' }).success).toBe(false);
  });
});
