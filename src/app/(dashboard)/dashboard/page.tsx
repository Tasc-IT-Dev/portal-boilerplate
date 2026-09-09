import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/app/api/auth/[...nextauth]/options';

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    redirect('/login');
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-3xl font-semibold">Dashboard</h1>
      <p className="mt-2 text-gray-400">
        Signed in as {session.user.firstName} {session.user.lastName} ({session.user.email})
      </p>
      <p className="mt-6 text-sm text-gray-500">
        Add estimates, orders, shop, and my-account routes here. See docs/TENANT_CUSTOMIZATION.md.
      </p>
    </main>
  );
}
