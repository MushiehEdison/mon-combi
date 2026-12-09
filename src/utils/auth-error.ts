export type AuthErrorKey =
  | 'connection'
  | 'anonymousProviderDisabled'
  | 'invalidPhone'
  | 'attempts'
  | 'signupDisabled'
  | 'invalidApiKey'
  | 'phoneNotConfirmed'
  | 'invalidCredentials'
  | 'userAlreadyExists'
  | 'weakPassword'
  | 'generic';

type AuthErrorDetails = {
  message: string;
  status?: number;
  code?: string;
  errorCode?: string;
  name?: string;
};

function getErrorDetails(error: unknown): AuthErrorDetails {
  if (typeof error !== 'object' || error === null) {
    return { message: String(error) };
  }
  const details = error as Record<string, unknown>;
  const numericCode = typeof details.code === 'number' ? details.code : undefined;
  return {
    message: typeof details.message === 'string'
      ? details.message
      : typeof details.msg === 'string'
        ? details.msg
        : String(error),
    status: typeof details.status === 'number' ? details.status : numericCode,
    code: typeof details.code === 'string' ? details.code : undefined,
    errorCode: typeof details.error_code === 'string' ? details.error_code : undefined,
    name: typeof details.name === 'string' ? details.name : undefined,
  };
}

export function isNetworkFailure(error: unknown): boolean {
  const { message, status, name } = getErrorDetails(error);
  if (status !== undefined && status !== 0) return false;
  if (name === 'AuthRetryableFetchError') return true;

  const fetchFailureMessage =
    /failed to fetch|fetch failed|network request failed|networkerror|network error|internet connection|load failed|network is unreachable/i.test(message);
  return fetchFailureMessage && (name === 'TypeError' || name === 'NetworkError' || status === 0);
}

export function getAuthErrorKey(error: unknown): AuthErrorKey {
  const { message, status, code, errorCode } = getErrorDetails(error);
  const normalizedCode = (errorCode ?? code)?.toLowerCase() ?? '';
  const normalizedMessage = message.toLowerCase();

  if (
    normalizedCode === 'over_request_rate_limit' ||
    normalizedCode === 'over_sms_send_rate_limit' ||
    normalizedCode === 'over_email_send_rate_limit' ||
    status === 429 ||
    /rate limit|too many requests|too many attempts/i.test(normalizedMessage)
  ) {
    return 'attempts';
  }
  if (isNetworkFailure(error)) return 'connection';
  if (
    normalizedCode === 'anonymous_provider_disabled' ||
    /anonymous.{0,30}(?:disabled|not enabled)|(?:disabled|not enabled).{0,30}anonymous/i.test(normalizedMessage)
  ) {
    return 'anonymousProviderDisabled';
  }
  if (
    normalizedCode === 'signup_disabled' ||
    /sign.?ups?.{0,30}(?:not allowed|disabled)|(?:not allowed|disabled).{0,30}sign.?ups?/i.test(normalizedMessage)
  ) {
    return 'signupDisabled';
  }
  if (
    normalizedCode === 'phone_not_confirmed' ||
    /phone.{0,30}not confirmed|not confirmed.{0,30}phone/i.test(normalizedMessage)
  ) {
    return 'phoneNotConfirmed';
  }
  if (
    normalizedCode === 'invalid_credentials' ||
    normalizedCode === 'invalid_login_credentials' ||
    /invalid credentials|incorrect (?:phone|password)|wrong password/i.test(normalizedMessage)
  ) {
    return 'invalidCredentials';
  }
  if (
    normalizedCode === 'user_already_exists' ||
    normalizedCode === 'user_already_registered' ||
    normalizedCode === 'phone_exists' ||
    normalizedCode === 'phone_already_exists' ||
    /user already (?:exists|registered)|(?:phone|number).{0,30}already (?:registered|exists|in use)|already registered.{0,30}(?:phone|number)/i.test(normalizedMessage)
  ) {
    return 'userAlreadyExists';
  }
  if (
    normalizedCode === 'weak_password' ||
    /weak password|password.{0,30}(?:too short|minimum|at least 6)/i.test(normalizedMessage)
  ) {
    return 'weakPassword';
  }
  if (
    normalizedCode === 'invalid_api_key' ||
    normalizedCode === 'bad_api_key' ||
    /invalid.{0,30}api.?key|api.?key.{0,30}invalid/i.test(normalizedMessage)
  ) {
    return 'invalidApiKey';
  }
  if (
    normalizedCode === 'validation_failed' ||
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
