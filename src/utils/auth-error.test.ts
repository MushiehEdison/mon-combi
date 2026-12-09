import { describe, expect, it } from 'vitest';
import { getAuthErrorKey, getSafeAuthErrorLog, isNetworkFailure } from './auth-error';

describe('getAuthErrorKey', () => {
  it.each([
    [{ name: 'AuthRetryableFetchError', status: 0, message: 'Network request failed' }, 'connection'],
    [new TypeError('Failed to fetch'), 'connection'],
    [{ code: 'phone_provider_disabled', status: 400, message: 'Phone provider disabled' }, 'phoneProviderDisabled'],
    [{ code: 'validation_failed', status: 400, message: 'Invalid phone number format' }, 'invalidPhone'],
    [{ code: 'over_sms_send_rate_limit', status: 429, message: 'Too many requests' }, 'attempts'],
    [{ code: 'signup_disabled', status: 403, message: 'Signups are disabled' }, 'signupDisabled'],
    [{ status: 401, message: 'Invalid API key' }, 'invalidApiKey'],
    [{ status: 503, message: 'Fetch service unavailable' }, 'generic'],
  ])('maps %s to %s', (error, expected) => {
    expect(getAuthErrorKey(error)).toBe(expected);
  });
});

describe('getSafeAuthErrorLog', () => {
  it('redacts API keys and JWTs while retaining diagnostic fields', () => {
    const log = getSafeAuthErrorLog({
      message: 'Invalid API key sb_publishable_abc123 eyJheader.payload.signature',
      status: 401,
      code: 'invalid_api_key',
    });

    expect(log).toEqual({
      message: 'Invalid API key [redacted] [redacted]',
      status: 401,
      code: 'invalid_api_key',
    });
  });

  describe('isNetworkFailure', () => {
    it('accepts fetch failures and rejects server responses', () => {
      expect(isNetworkFailure(new TypeError('Network request failed'))).toBe(true);
      expect(isNetworkFailure({ name: 'AuthRetryableFetchError', status: 0, message: 'fetch failed' })).toBe(true);
      expect(isNetworkFailure({ status: 503, message: 'Network error from service' })).toBe(false);
    });
  });
});
