/** Validates a Cameroon mobile number and returns its E.164 form. */
export function normalizeCameroonPhone(input: string): string | null {
  const compact = input.trim().replace(/[\s().-]/g, '');
  const local = compact.startsWith('+237') ? compact.slice(4) : compact.startsWith('237') ? compact.slice(3) : compact;
  return /^6\d{8}$/.test(local) ? `+237${local}` : null;
}

/** Formats the editable Cameroon number as one leading digit followed by pairs. */
export function formatCameroonPhoneInput(input: string): string {
  const digits = input.replace(/\D/g, '');
  const local = digits.length > 9 && digits.startsWith('00237')
    ? digits.slice(5)
    : digits.length > 9 && digits.startsWith('237')
      ? digits.slice(3)
      : digits;
  const number = local.slice(0, 9);
  if (number.length < 2) return number;
  return [number[0], number.slice(1, 3), number.slice(3, 5), number.slice(5, 7), number.slice(7, 9)]
    .filter(Boolean)
    .join(' ');
}
