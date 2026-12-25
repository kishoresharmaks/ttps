import { NextRequest, NextResponse } from 'next/server';

const REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{1,64}$/;

/**
 * Next.js 16 network-boundary proxy (defense-in-depth only; NOT sole auth layer).
 * Portal authentication, MFA, and RBAC are enforced server-side by apps/api.
 */
export function proxy(request: NextRequest) {
  // Mitigate forged internal middleware subrequest headers (CVE-2025-29927 class).
  if (request.headers.has('x-middleware-subrequest')) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  const incomingRequestId = request.headers.get('x-request-id');
  const requestId =
    incomingRequestId && REQUEST_ID_PATTERN.test(incomingRequestId)
      ? incomingRequestId
      : crypto.randomUUID();

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-id', requestId);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  response.headers.set('x-request-id', requestId);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)',
  ],
};
