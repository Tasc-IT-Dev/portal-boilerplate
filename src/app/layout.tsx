import type { Metadata } from 'next';
import { getServerSession } from 'next-auth';
import './globals.css';
import { Providers } from './providers';
import { assertRequiredServerEnv } from '@/lib/config/serverEnv';
import { authOptions } from '@/app/api/auth/[...nextauth]/options';

assertRequiredServerEnv();

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000'),
  title: {
    default: 'Customer Portal',
    template: '%s | Customer Portal',
  },
  description: 'TASC customer portal',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);

  return (
    <html lang="en">
      <body>
        <Providers session={session}>{children}</Providers>
      </body>
    </html>
  );
}
