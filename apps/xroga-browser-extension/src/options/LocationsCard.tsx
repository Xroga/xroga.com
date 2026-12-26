// Settings > Permissions > Locations: the person's own proxy or VPN servers, one per line with its country, a test that shows the country the internet sees, and the sites
// that are always opened from one of them. The password stays on this device and is never shown again or given to the model.
import { useState } from 'react';
import { countryCode, countryName, parseServer, siteOfInput } from '@src/agent/site-location';
import type { Exit, Route } from '@src/agent/site-location';
import { createStorage } from '@src/store/storage';
import { Button, Input, Notice, Select } from '@src/ui/components';
import { useStorage } from '@src/ui/hooks';
import { TrashIcon } from '@src/ui/icons';
import { SettingsCard } from './SettingsCard';

const exitsStorage = createStorage<Exit[]>('xroga_locations_v1', [], { liveUpdate: true });
const routesStorage = createStorage<Route[]>('xroga_location_routes_v1', [], { liveUpdate: true });
const NO_EXITS: Exit[] = [];
const NO_ROUTES: Route[] = [];

type Tested = { ok: true; country: string; ms: number } | { ok: false; reason: string };

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="rounded-md p-1.5 text-nb-muted hover:bg-nb-surface hover:text-nb-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-nb-accent"
      onClick={onClick}>
      <TrashIcon size={16} />
    </button>
  );
}

export function LocationsCard() {
  const exits = useStorage(exitsStorage, NO_EXITS);
  const routes = useStorage(routesStorage, NO_ROUTES);
  const [country, setCountry] = useState('');
  const [server, setServer] = useState('');
  const [site, setSite] = useState('');
  const [from, setFrom] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState('');
  const [results, setResults] = useState<Record<string, Tested>>({});
  const countries = [...new Set(exits.map(e => e.country))];
  const always = routes.filter(r => !r.run);

  const test = async (id: string) => {
    setBusy(id);
    const r = (await chrome.runtime.sendMessage({ type: 'xroga:location-test', id }).catch(() => undefined)) as Tested | undefined;
    setResults(old => ({ ...old, [id]: r ?? { ok: false, reason: 'the test did not run; try again' } }));
    setBusy('');
  };
  const said = (e: Exit) => {
    const r = results[e.id];
    if (busy === e.id) return 'Testing…';
    if (r && !r.ok) return `Not working: ${r.reason}`;
    const t = r?.ok ? r : e.tested;
    if (!t) return 'Not tested yet';
    return t.country === e.country ? `Works: seen from ${countryName(t.country)}, ${t.ms} ms` : `Works, but it is seen from ${countryName(t.country)}, not ${countryName(e.country)}`;
  };

  return (
    <SettingsCard
      title="Locations"
      description="You do not need to set anything up. When a page is closed to your country, Xroga reads that page from the United States by itself. This part is optional: if you have your own proxy or VPN server, add it here and Xroga can also click, fill in and sign in on such a site through it. Other sites keep your normal connection."
      className="flex flex-col gap-5">
      {exits.length ? (
        <ul className="flex flex-col">
          {exits.map(e => (
            <li key={e.id} className="flex items-center justify-between gap-4 border-t border-nb-border py-3">
              <div className="min-w-0">
                <div className="truncate">
                  {countryName(e.country)} <span className="font-mono text-xs text-nb-muted">{e.scheme}://{e.host}:{e.port}</span>
                </div>
                <div className="text-sm text-nb-muted" role="status">{said(e)}</div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button disabled={!!busy} onClick={() => void test(e.id)}>Test</Button>
                <Remove label={`Remove the ${countryName(e.country)} server`} onClick={() => void exitsStorage.set(l => l.filter(x => x.id !== e.id))} />
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={ev => {
          ev.preventDefault();
          const code = countryCode(country);
          const parsed = parseServer(server);
          if (!code) return setProblem('Write a country, such as United States or US.');
          if ('error' in parsed) return setProblem(parsed.error);
          setProblem('');
          const exit: Exit = { id: crypto.randomUUID(), country: code, ...parsed };
          void exitsStorage.set(l => [...l.filter(x => !(x.host === exit.host && x.port === exit.port && x.country === code)), exit]).then(() => test(exit.id));
          setCountry('');
          setServer('');
        }}>
        <Input aria-label="Country" placeholder="Country, e.g. US" value={country} onChange={e => setCountry(e.target.value)} className="w-36" />
        <Input aria-label="Server" type="password" autoComplete="off" placeholder="host:port:user:password" value={server} onChange={e => setServer(e.target.value)} className="w-72" />
        <Button type="submit" variant="primary">Add and test</Button>
      </form>
      {problem ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{problem}</p> : null}
      <Notice>Your proxy or VPN service gives you this address (look for “HTTP proxy”). Its owner can see which sites you open through it, so do not use free public proxies.</Notice>
      {countries.length ? (
        <div className="flex flex-col gap-3">
          <h4 className="font-medium">Always open from a country</h4>
          {always.map(r => (
            <div key={r.site} className="flex items-center justify-between gap-4 text-sm">
              <span><span className="font-mono">{r.site}</span> from {countryName(r.country)}</span>
              <Remove label={`Remove ${r.site}`} onClick={() => void routesStorage.set(l => l.filter(x => x.run || x.site !== r.site))} />
            </div>
          ))}
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={ev => {
              ev.preventDefault();
              const key = siteOfInput(site);
              if (!key) return setProblem('Write a site, such as example.com.');
              setProblem('');
              void routesStorage.set(l => [...l.filter(x => x.run || x.site !== key), { site: key, country: from || countries[0]! }]);
              setSite('');
            }}>
            <Input aria-label="Site" placeholder="example.com" value={site} onChange={e => setSite(e.target.value)} className="w-64" />
            <Select aria-label="Country for this site" value={from || countries[0]} onChange={e => setFrom(e.target.value)}>
              {countries.map(c => <option key={c} value={c}>{countryName(c)}</option>)}
            </Select>
            <Button type="submit">Add</Button>
          </form>
        </div>
      ) : null}
    </SettingsCard>
  );
}
