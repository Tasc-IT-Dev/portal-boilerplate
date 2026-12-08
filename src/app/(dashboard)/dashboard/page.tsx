import { getServerSession } from 'next-auth';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { authOptions } from '@/app/api/auth/[...nextauth]/options';

const moduleLinks = [
  {
    href: '/my-account',
    title: 'My account',
    description: 'Contact info and password.',
  },
  {
    href: '/booking',
    title: 'Booking',
    description: 'Schedule appointments (module.booking).',
  },
  {
    href: '/membership',
    title: 'Membership',
    description: 'Status, benefits, and facility check-in (module.memberships).',
  },
  {
    href: '/billing',
    title: 'Billing',
    description: 'Recurring plans and subscriptions (module.recurring_billing).',
  },
] as const;

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    redirect('/login');
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-3xl font-semibold">Dashboard</h1>
      <p className="mt-2 text-gray-400">
        Signed in as {session.user.firstName} {session.user.lastName} (
        {session.user.email})
      </p>

      <nav className="mt-10 space-y-3">
        {moduleLinks.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="block rounded-lg border border-gray-800 bg-gray-900/40 px-4 py-3 hover:border-gray-600"
          >
            <div className="font-medium text-gray-100">{item.title}</div>
            <div className="text-sm text-gray-500">{item.description}</div>
          </Link>
        ))}
      </nav>

      <p className="mt-8 text-sm text-gray-500">
        Module pages no-op when the tenant feature is off. Enable modules in emp
        platform console. See docs/TENANT_CUSTOMIZATION.md.
      </p>
    </main>
  );
}
