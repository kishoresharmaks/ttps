import { describe, expect, it } from 'vitest';
import {
  mapCameraAccessError,
  mapQrApiErrorMessage,
  parseAndExplainQrPayload,
} from './qr-scanner-utils';

describe('QR scanner payload & error helpers', () => {
  it('parses scanned JSON payloads and explains incomplete QR data clearly', () => {
    const sig = '0123456789abcdef0123';
    expect(parseAndExplainQrPayload(`{"passCode":"QR-TTPS-901","signature":"${sig}"}`)).toEqual({
      ok: true,
      passCode: 'QR-TTPS-901',
      signature: sig,
    });

    const missingSig = parseAndExplainQrPayload('QR-TTPS-901');
    expect(missingSig.ok).toBe(false);
    if (!missingSig.ok) {
      expect(missingSig.error).toContain('without its Pass Verification Code');
    }

    const unknownQr = parseAndExplainQrPayload('https://example.com/unrelated');
    expect(unknownQr.ok).toBe(false);
    if (!unknownQr.ok) {
      expect(unknownQr.error).toContain('does not look like a TTPS visitor pass');
    }
  });

  it('maps API QR error codes to clear, non-technical operator guidance', () => {
    expect(mapQrApiErrorMessage({ code: 'INVALID_QR_SIGNATURE', message: 'raw' })).toContain(
      'signature does not match'
    );
    expect(mapQrApiErrorMessage({ code: 'ARRIVAL_PAYMENT_REQUIRED', message: 'raw' })).toContain(
      'Collect Cash or Farm UPI'
    );
    expect(
      mapQrApiErrorMessage({
        code: 'QR_PASS_NOT_YET_VALID',
        message: 'Guest check-in opens on 2026-12-26',
      })
    ).toContain('2026-12-26');
    expect(mapQrApiErrorMessage({ code: 'MFA_REQUIRED', message: 'raw' })).toContain(
      'Two-factor verification'
    );
    expect(mapQrApiErrorMessage({ code: 'QR_CHECKIN_FORBIDDEN', message: 'raw' })).toContain(
      'not authorized for this farm'
    );
  });

  it('maps browser camera permission and device errors to helpful fallbacks', () => {
    expect(mapCameraAccessError({ name: 'NotAllowedError' })).toContain('Camera permission was blocked');
    expect(mapCameraAccessError({ name: 'NotFoundError' })).toContain('No camera was detected');
    expect(mapCameraAccessError({ name: 'NotReadableError' })).toContain('being used by another app');
  });
});
