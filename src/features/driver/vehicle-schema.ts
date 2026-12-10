import { z } from 'zod';
import type { Database } from '@/types/database';

type VehicleType = Database['public']['Tables']['vehicles']['Row']['vehicle_type'];

export function createVehicleFormSchema(maxSeats: number) {
  return z.object({
  brand: z.string().trim().min(1, 'required').max(60, 'too_long'),
  model: z.string().trim().min(1, 'required').max(60, 'too_long'),
  color: z.string().trim().min(1, 'required').max(40, 'too_long'),
  plate: z.string().trim().min(1, 'required').max(20, 'too_long').transform((value) => value.toUpperCase()),
  seats: z.string().regex(/^[1-9]\d*$/, 'seats').transform(Number).pipe(z.number().int().min(1).max(maxSeats)),
  year: z.string().regex(/^\d{4}$/, 'year').refine((value) => {
    const year = Number(value);
    return year >= 1950 && year <= new Date().getFullYear() + 1;
  }, 'year'),
  vehicle_type: z.enum(['berline', 'minibus', 'pick_up', 'camion'] satisfies [VehicleType, ...VehicleType[]]),
  has_ac: z.boolean(),
  });
}

export const vehicleFormSchema = createVehicleFormSchema(100);
export type VehicleFormInput = z.input<typeof vehicleFormSchema>;
export type VehicleFormValues = z.output<typeof vehicleFormSchema>;
