import { describe, expect, it } from 'vitest';
import {
  buildGoogleMapsDirectionsUrl,
  buildPhoneCallUrl,
  buildPublicFarmsQueryString,
  buildWhatsAppUrl,
  resolveMobileMediaUrl,
} from './mobile-api';

describe('mobile discovery and contact-intent helpers', () => {
  it('builds discovery filter query strings and media URLs cleanly', () => {
    expect(
      buildPublicFarmsQueryString({
        search: '  jasmine  ',
        districtId: 'dist-123',
        hasDining: true,
        hasFarmStay: false,
      })
    ).toBe('search=jasmine&districtId=dist-123&hasDining=true');

    expect(resolveMobileMediaUrl('/media/files/farms/1/a.jpg', 'https://api.ttps.test')).toBe(
      'https://api.ttps.test/media/files/farms/1/a.jpg'
    );
    expect(resolveMobileMediaUrl('https://cdn.ttps.test/x.jpg', 'https://api.ttps.test')).toBe(
      'https://cdn.ttps.test/x.jpg'
    );
  });

  it('builds tel, WhatsApp, and Google Maps directions links', () => {
    expect(buildPhoneCallUrl(' +91 9876543210 ')).toBe('tel:+91 9876543210');
    expect(buildWhatsAppUrl('+91 98765-43210')).toBe('https://wa.me/919876543210');
    expect(buildGoogleMapsDirectionsUrl(11.353, 76.7959)).toBe(
      'https://www.google.com/maps/search/?api=1&query=11.353,76.7959'
    );
  });
});
