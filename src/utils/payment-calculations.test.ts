import { describe, expect, it } from 'vitest';
import { calculatePaymentSplit } from '../../supabase/functions/_shared/payment-calculations';

describe('server payment split rounding', () => {
  it.each([
    [1000, 0.1, 100, 900],
    [125, 0.1, 13, 112],
    [250, 0.05, 13, 237],
    [987654321, 0.1234, 121876543, 865777778],
    [999, 0, 0, 999],
  ])('splits %i FCFA at %s', (amount, rate, commission, driverNet) => {
    expect(calculatePaymentSplit(amount, rate)).toEqual({ amount, commission, driverNet });
  });

  it('rejects non-integer amounts and invalid commission rates', () => {
    expect(() => calculatePaymentSplit(100.5, 0.1)).toThrow(RangeError);
    expect(() => calculatePaymentSplit(100, 1.1)).toThrow(RangeError);
  });
});
