import { isPortalPublicPath } from '@tasc-dev/portal-shared';
import { withAuth } from 'next-auth/middleware';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export default withAuth(
  function middleware(request: NextRequest) {
    const array = new Uint8Array(16);
    crypto.getRandomValues(array);
    const binaryString = Array.from(array, (byte) => String.fromCharCode(byte)).join('');
    const nonce = btoa(binaryString);

    const response = NextResponse.next();
    const isEstimatePdfRoute = /^\/api\/estimates\/[^/]+\/estimate-pdf$/.test(
      request.nextUrl.pathname
    );

    response.headers.set('X-Frame-Options', isEstimatePdfRoute ? 'SAMEORIGIN' : 'DENY');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Referrer-Policy', 'origin-when-cross-origin');
    response.headers.set('X-XSS-Protection', '1; mode=block');
    response.headers.set('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');

    if (process.env.NODE_ENV === 'production') {
      response.headers.set(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains; preload'
      );
    }

    const isDevelopment = process.env.NODE_ENV !== 'production';
    const scriptSrc = [
      "'self'",
      "'unsafe-inline'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      'https://js.stripe.com',
    ];
    if (isDevelopment) {
      scriptSrc.push("'unsafe-eval'");
    }

    const frameAncestors = isEstimatePdfRoute ? "'self'" : "'none'";
    const frameSrc = ["'self'", 'https://js.stripe.com', 'https://hooks.stripe.com'];
    const vercelEnv = process.env.VERCEL_ENV;
    if (isDevelopment || vercelEnv === 'preview' || vercelEnv === 'development') {
      frameSrc.push('https://vercel.live');
    }

    const csp = [
      "default-src 'self'",
      `script-src ${scriptSrc.join(' ')}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https: blob:",
      "font-src 'self' data:",
      "connect-src 'self' https:",
      "media-src 'self' data: https:",
      "worker-src 'self' data: blob:",
      "child-src 'self' data: blob:",
      `frame-src ${frameSrc.join(' ')}`,
      `frame-ancestors ${frameAncestors}`,
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
      "upgrade-insecure-requests",
    ].join('; ');

    response.headers.set('Content-Security-Policy', csp);
    response.headers.set('x-nonce', nonce);

    return response;
  },
  {
    pages: {
      signIn: '/login',
    },
    callbacks: {
      authorized: ({ token, req }) => {
        const pathname = req.nextUrl.pathname;
        if (
          isPortalPublicPath(pathname, {
            extraPublicRoutes: ['/book', '/forgot-password', '/reset-password'],
            extraPublicApiPrefixes: [
              '/api/public/booking',
              '/api/stripe/webhook',
            ],
          })
        ) {
          return true;
        }
        return !!token;
      },
    },
  }
);

export const config = {
  matcher: [
    '/((?!api/auth|_next/static|_next/image|favicon.ico|sitemap\\.xml|robots\\.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|xml|pdf)$).*)',
  ],
};
