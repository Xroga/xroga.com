import PreviewModels from '@/components/terminal/PreviewModels';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { AppShell } from '@/components/layout/AppShell';
import { AppProviders } from '@/components/providers/AppProviders';
import { UserCacheScopeBootstrap } from '@/components/bootstrap/UserCacheScopeBootstrap';
import { WorkspaceIdentityProvider } from '@/components/layout/WorkspaceIdentityContext';
import { resolveUserDisplayName } from '@/lib/userDisplayName';
import { SIGN_IN_FOR_WORKSPACE, visitorMustSignIn } from '@/lib/workspaceAccess';
import { WorkspaceBrowserOperator } from '@/components/browser/WorkspaceBrowserOperator';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (visitorMustSignIn(Boolean(user), process.env.VERCEL_ENV)) redirect(SIGN_IN_FOR_WORKSPACE);

  const setup = user ? await supabase.rpc('read_current_profile_setup') : { data: null, error: null };
  // Signing in opens the Workspace at once: no setup step. A profile that cannot be read only costs the display name.
  const profile = !setup.error && setup.data?.id === user?.id ? setup.data : null;

  const displayName = resolveUserDisplayName(user, profile?.display_name, 'Guest');
  const status = user ? 'authenticated' : 'guest';
  const extensionId = process.env.XROGA_CHROME_EXTENSION_ID;

  return (
    <>
      {/*
        Guest and account caches must never share an owner. This also prevents a
        signed-out visitor on a previously used browser from seeing the last user's
        local terminal/project data. Phase 4 can migrate guest data before ownership
        changes after signup.
      */}
      <UserCacheScopeBootstrap userId={user?.id ?? 'guest'} />
      <WorkspaceIdentityProvider
        status={status}
        userId={user?.id}
        displayName={displayName}
        email={user?.email ?? undefined}
      >
        <AppProviders>
          <WorkspaceBrowserOperator extensionId={extensionId && /^[a-p]{32}$/.test(extensionId) ? extensionId : undefined}>
          <AppShell
            displayName={user ? displayName : undefined}
            email={user?.email ?? undefined}
          >
            {children}
          </AppShell>
          <PreviewModels />
          </WorkspaceBrowserOperator>
        </AppProviders>
      </WorkspaceIdentityProvider>
    </>
  );
}
