'use client';

/** The apps this person has connected, which a schedule can read from and act in. Schedules work without any. */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Plug } from 'lucide-react';
import { PluginBrandLogo } from '@/components/integrations/PluginBrandLogo';
import { api } from '@/lib/api';
import { canonicalPluginId } from '@/lib/pluginCatalog';
import { xrogaConnect } from '@/lib/xrogaConnect';
import styles from './schedules.module.css';

interface App { slug: string; name: string; logo?: string }

async function connectedApps(): Promise<App[]> {
  const [github, vercel, supabase, hub] = await Promise.allSettled([api.github.status(), api.vercel.status(), api.supabase.status(), xrogaConnect.status()]);
  const apps: App[] = [
    ...(github.status === 'fulfilled' && github.value.connected ? [{ slug: 'github', name: 'GitHub' }] : []),
    ...(vercel.status === 'fulfilled' && vercel.value.connected && vercel.value.tokenValid !== false ? [{ slug: 'vercel', name: 'Vercel' }] : []),
    ...(supabase.status === 'fulfilled' && supabase.value.connected ? [{ slug: 'supabase', name: 'Supabase' }] : []),
  ];
  if (hub.status === 'fulfilled' && hub.value.configured) {
    const session = await xrogaConnect.session();
    const { toolkits } = await xrogaConnect.toolkits(session.sessionId, { connectedOnly: true });
    for (const item of toolkits ?? []) {
      if (item.connected && !apps.some((one) => canonicalPluginId(one.slug) === canonicalPluginId(item.toolkit))) apps.push({ slug: item.toolkit, name: item.name || item.toolkit, logo: item.logo });
    }
  }
  return apps;
}

export function ConnectedApps() {
  const [apps, setApps] = useState<App[]>([]);
  useEffect(() => {
    let active = true;
    // A list that cannot be read is left out: the link to the apps page is always there.
    void connectedApps().then((found) => { if (active) setApps(found); }, () => undefined);
    return () => { active = false; };
  }, []);
  return (
    <div className={styles.apps}>
      {apps.slice(0, 6).map((app) => (
        <span key={app.slug} title={`${app.name} is connected`}>
          <PluginBrandLogo id={canonicalPluginId(app.slug)} name={app.name} toolkit={app.slug} logo={app.logo} size="micro" />
        </span>
      ))}
      {apps.length > 6 && <small>+{apps.length - 6}</small>}
      <Link href="/dashboard/integrations" className={styles.link}><Plug size={13} aria-hidden />{apps.length ? 'Apps' : 'Connect apps'}</Link>
    </div>
  );
}
