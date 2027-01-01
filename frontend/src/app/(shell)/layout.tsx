import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { AppShell } from '@/components/layout/AppShell';
import { AppProviders } from '@/components/providers/AppProviders';
import type { Metadata } from 'next';
import { UserCacheScopeBootstrap } from '@/components/bootstrap/UserCacheScopeBootstrap';
import { ChatDeviceSync } from '@/components/bootstrap/ChatDeviceSync';
import { WorkspaceIdentityProvider } from '@/components/layout/WorkspaceIdentityContext';
import { resolveUserDisplayName } from '@/lib/userDisplayName';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // Signing in opens the app at once: no setup step stands between an account and its work. A profile that cannot be
  // read only costs the display name, never the way in.
  const setup = user ? await supabase.rpc('read_current_profile_setup') : { data: null, error: null };
  const profile = !setup.error && setup.data?.id === user?.id ? setup.data : null;

  const displayName = resolveUserDisplayName(user, profile?.display_name, 'Guest');
  const status = user ? 'authenticated' : 'guest';

  return (
    <>
      <UserCacheScopeBootstrap userId={user?.id ?? 'guest'} />
      {user && <ChatDeviceSync userId={user.id} />}
      <WorkspaceIdentityProvider
        status={status}
        userId={user?.id}
        displayName={displayName}
        email={user?.email ?? undefined}
      >
        <AppProviders>
          <AppShell
            displayName={user ? displayName : undefined}
            email={user?.email ?? undefined}
          >
            {children}
          </AppShell>
        </AppProviders>
      </WorkspaceIdentityProvider>
    </>
  );
}
