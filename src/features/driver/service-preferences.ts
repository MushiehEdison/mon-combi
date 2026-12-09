import { z } from 'zod';

export const DRIVER_SERVICE_DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;

const scheduleSchema = z.object({
  pickupPointIds: z.array(z.string()).min(1, 'pickup_required'),
  days: z.array(z.enum(DRIVER_SERVICE_DAYS)).min(1, 'days_required'),
  departureTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time_invalid'),
});

export function createDriverServicePreferencesSchema(minPrice: number, maxPrice: number, maxSeats: number) {
  return z.object({
    pro: scheduleSchema,
    partage: scheduleSchema.extend({
      price: z.string()
        .regex(/^\d+$/, 'price_invalid')
        .refine((value) => Number(value) >= minPrice, 'price_min')
        .refine((value) => Number(value) <= maxPrice, 'price_max'),
      seats: z.string()
        .regex(/^\d+$/, 'seats_invalid')
        .refine((value) => Number(value) >= 1, 'seats_invalid')
        .refine((value) => Number(value) <= maxSeats, 'seats_vehicle'),
    }),
  });
}

export type DriverServicePreferencesInput = z.input<ReturnType<typeof createDriverServicePreferencesSchema>>;
