import { z } from 'zod';

export const DRIVER_SERVICE_DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;

const scheduleSchema = z.object({
  pickupPointIds: z.array(z.string()).min(1, 'pickup_required'),
  days: z.array(z.enum(DRIVER_SERVICE_DAYS)).min(1, 'days_required'),
  departureTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time_invalid'),
  seats: z.string().regex(/^[1-9]\d*$/, 'seats_invalid')
    .transform(Number)
    .pipe(z.number().int().min(1)),
});

export function createDriverServicePreferencesSchema(
  minPrice: number,
  maxPrice: number,
  maxSeats: number,
  minProSeats = 1,
  minPartageSeats = 1,
) {
  return z.object({
    pro: scheduleSchema.extend({
      seats: z.string().regex(/^[1-9]\d*$/, 'seats_invalid')
        .transform(Number)
        .pipe(z.number().int().min(minProSeats, 'seats_min').max(maxSeats, 'seats_vehicle')),
    }),
    partage: scheduleSchema.extend({
      price: z.string()
        .regex(/^\d+$/, 'price_invalid')
        .refine((value) => Number(value) >= minPrice, 'price_min')
        .refine((value) => Number(value) <= maxPrice, 'price_max'),
      seats: z.string()
        .regex(/^\d+$/, 'seats_invalid')
        .refine((value) => Number(value) >= minPartageSeats, 'seats_min')
        .refine((value) => Number(value) <= maxSeats, 'seats_vehicle')
        .transform(Number),
    }),
  });
}

export type DriverServicePreferencesInput = z.input<ReturnType<typeof createDriverServicePreferencesSchema>>;
export type DriverServicePreferencesValues = z.output<ReturnType<typeof createDriverServicePreferencesSchema>>;
