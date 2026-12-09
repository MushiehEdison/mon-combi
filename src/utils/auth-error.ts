export type AuthErrorKey =
  | 'connection'
  | 'phoneProviderDisabled'
  | 'anonymousProviderDisabled'
  | 'invalidPhone'
  | 'attempts'
  | 'signupDisabled'
  | 'invalidApiKey'
  | 'generic';

type AuthErrorDetails = {
  message: string;
  status?: number;
  code?: string;
  name?: string;
};

function getErrorDetails(error: unknown): AuthErrorDetails {
  if (typeof error !== 'object' || error === null) {
    return { message: String(error) };
  }
  const details = error as Record<string, unknown>;
  return {
    message: typeof details.message === 'string' ? details.message : String(error),
    status: typeof details.status === 'number' ? details.status : undefined,
    code: typeof details.code === 'string' ? details.code : undefined,
    name: typeof details.name === 'string' ? details.name : undefined,
  };
}

export function isNetworkFailure(error: unknown): boolean {
  const { message, status, name } = getErrorDetails(error);
  return (
    (status === undefined || status === 0) &&
    ((name === 'AuthRetryableFetchError' && status === 0) ||
      /failed to fetch|fetch failed|network request failed|networkerror|network error|internet connection|load failed|network is unreachable/i.test(message))
  );
}

export function getAuthErrorKey(error: unknown): AuthErrorKey {
  const { message, status, code } = getErrorDetails(error);
  const normalizedCode = code?.toLowerCase() ?? '';
  const normalizedMessage = message.toLowerCase();

  if (isNetworkFailure(error)) return 'connection';
  if (
    normalizedCode === 'anonymous_provider_disabled' ||
    /anonymous.{0,30}(?:disabled|not enabled)|(?:disabled|not enabled).{0,30}anonymous/i.test(normalizedMessage)
  ) {
    return 'anonymousProviderDisabled';
  }
  if (
    normalizedCode === 'phone_provider_disabled' ||
    normalizedCode === 'provider_disabled' ||
    /phone.{0,30}(?:disabled|not enabled)|(?:disabled|not enabled).{0,30}phone|unsupported provider.{0,20}phone|sms provider.{0,20}(?:disabled|not configured)/i.test(normalizedMessage)
  ) {
    return 'phoneProviderDisabled';
  }
  if (
    normalizedCode === 'signup_disabled' ||
    /sign.?ups?.{0,30}(?:not allowed|disabled)|(?:not allowed|disabled).{0,30}sign.?ups?/i.test(normalizedMessage)
  ) {
    return 'signupDisabled';
  }
  if (
    normalizedCode === 'over_request_rate_limit' ||
    normalizedCode === 'over_sms_send_rate_limit' ||
    normalizedCode === 'over_email_send_rate_limit' ||
    status === 429 ||
    /rate limit|too many requests|too many attempts/i.test(normalizedMessage)
  ) {
    return 'attempts';
  }
  if (
    normalizedCode === 'invalid_api_key' ||
    normalizedCode === 'bad_api_key' ||
    /invalid.{0,30}api.?key|api.?key.{0,30}invalid/i.test(normalizedMessage)
  ) {
    return 'invalidApiKey';
  }
  if (
    normalizedCode === 'phone_address_invalid' ||
    normalizedCode === 'invalid_phone' ||
    /phone.{0,30}(?:invalid|format|e\.164)|(?:invalid|format).{0,30}phone/i.test(normalizedMessage)
  ) {
    return 'invalidPhone';
  }
  return 'generic';
}

function redactSecrets(value: string): string {
  return value
    .replace(/\b(?:eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b/g, '[redacted]')
    .replace(/\b(?:sb_publishable|sb_secret)_[A-Za-z0-9_-]+\b/gi, '[redacted]')
    .replace(
      /(apikey|api[_-]?key|access[_-]?token|refresh[_-]?token|authorization)\s*[:=]\s*["']?[^&\s"',;]+/gi,
      '$1=[redacted]',
    );
}

export function getSafeAuthErrorLog(error: unknown): {
  message: string;
  status: number | null;
  code: string | null;
} {
  const details = getErrorDetails(error);
  return {
    message: redactSecrets(details.message),
    status: details.status ?? null,
    code: details.code ? redactSecrets(details.code) : null,
  };
}
