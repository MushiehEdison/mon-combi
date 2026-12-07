export type PaymentSplit = { amount: number; commission: number; driverNet: number };

export function calculatePaymentSplit(amount: number, commissionRate: number | string): PaymentSplit {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new RangeError('amount must be a positive FCFA integer');
  if (typeof commissionRate === 'number' && (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 1)) {
    throw new RangeError('commissionRate must be between zero and one');
  }
  const rateText = typeof commissionRate === 'number' ? commissionRate.toFixed(4) : commissionRate;
  const match = /^(0|1)(?:\.(\d{1,4}))?$/.exec(rateText);
  if (!match || (match[1] === '1' && match[2] && /[1-9]/.test(match[2]))) {
    throw new RangeError('commissionRate must be between zero and one with at most four decimals');
  }
  const rateUnits = BigInt(`${match[1]}${(match[2] ?? '').padEnd(4, '0')}`);
  const commission = Number((BigInt(amount) * rateUnits + 5000n) / 10000n);
  return { amount, commission, driverNet: amount - commission };
}
