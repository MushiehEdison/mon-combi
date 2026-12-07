/** Validates a Cameroon mobile number and returns its E.164 form. */
export function normalizeCameroonPhone(input: string): string | null {
  const compact = input.trim().replace(/[\s().-]/g, '');
  const local = compact.startsWith('+237') ? compact.slice(4) : compact.startsWith('237') ? compact.slice(3) : compact;
  return /^6\d{8}$/.test(local) ? `+237${local}` : null;
}
