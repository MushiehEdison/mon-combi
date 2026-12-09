import { describe, expect, it } from 'vitest';
import { getAuthErrorKey, getSafeAuthErrorLog, isNetworkFailure } from './auth-error';

describe('getAuthErrorKey', () => {
  it.each([
    [{ name: 'AuthRetryableFetchError', status: 0, message: 'Network request failed' }, 'connection'],
    [new TypeError('Failed to fetch'), 'connection'],
    [{ code: 400, error_code: 'phone_provider_disabled', msg: 'Unsupported phone provider' }, 'phoneProviderDisabled'],
    [{ status: 400, error_code: 'sms_send_failed', message: 'Could not send SMS' }, 'phoneProviderDisabled'],
    [{ status: 429, error_code: 'over_sms_send_rate_limit', message: 'Too many requests' }, 'attempts'],
    [{ status: 429, message: 'Request rejected' }, 'attempts'],
    [{ status: 400, error_code: 'validation_failed', msg: 'Invalid phone number' }, 'invalidPhone'],
    [{ status: 400, error_code: 'invalid_phone', message: 'Invalid number' }, 'invalidPhone'],
    [{ status: 403, error_code: 'signup_disabled', message: 'Signup disabled' }, 'signupDisabled'],
    [{ code: 'phone_provider_disabled', status: 400, message: 'Phone provider disabled' }, 'phoneProviderDisabled'],
    [{ code: 'validation_failed', status: 400, message: 'Invalid phone number format' }, 'invalidPhone'],
    [{ code: 'over_sms_send_rate_limit', status: 429, message: 'Too many requests' }, 'attempts'],
    [{ code: 'signup_disabled', status: 403, message: 'Signups are disabled' }, 'signupDisabled'],
    [{ status: 400, error_code: 'otp_expired', message: 'OTP expired' }, 'expired'],
    [{ status: 400, error_code: 'invalid_otp', message: 'Incorrect code' }, 'incorrect'],
    [new Error('Network request failed'), 'generic'],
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
