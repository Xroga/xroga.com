/**
 * How 663 outside services are called: address, sign-in, the calls with their needed fields, events, and which calls must not be
 * sent twice. The data comes from Activepieces' integration definitions (MIT, see data/services.LICENSE.txt), taken out by
 * scripts/xroga/service-catalog.mjs. It is looked up in memory, without a model call, and is material: a service's own documentation wins.
 */
import { readFileSync } from 'node:fs';

type Action = [title: string, call: string, needs: string, once?: 'once'];
export interface Service { id: string; name: string; about: string; auth: Array<{ kind: string; authUrl?: string; tokenUrl?: string; scopes?: string[]; fields?: string[]; how?: string }>; base: string[]; header?: string; actions: Action[]; events: string[] }

let held: Service[] | undefined;
const services = () => held ??= (JSON.parse(readFileSync(new URL('../data/services.json', import.meta.url), 'utf8')) as { services: Service[] }).services;
const words = (text: string) => new Set((text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).map((word) => word.replace(/(?:ies|s)$/, '')));
const key = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Services a text names as they write themselves. A plain word that only happens to begin a sentence ("Close the …") is not one. */
export function servicesNamed(text: string, most = 3): Service[] {
  const found: Array<{ service: Service; at: number }> = [];
  for (const service of services()) {
    if (service.name.length < 3) continue;
    for (let at = text.indexOf(service.name); at >= 0; at = text.indexOf(service.name, at + 1)) {
      const before = text[at - 1] ?? '', after = text[at + service.name.length] ?? '';
      if (/[\p{L}\p{N}]/u.test(before) || /[\p{L}\p{N}]/u.test(after)) continue;
      if (/^\p{Lu}\p{Ll}+$/u.test(service.name) && /(?:^|[.!?:\n•*-])\s*$/.test(text.slice(0, at))) continue;
      found.push({ service, at });
      break;
    }
  }
  // "Google Sheets" is not also "Google".
  return found.filter((one) => !found.some((other) => other !== one && other.service.name.length > one.service.name.length && other.service.name.includes(one.service.name)))
    .sort((a, b) => a.at - b.at).slice(0, most).map((one) => one.service);
}

/** The service a lookup asks for, by name, then by what it is for. */
export function findServices(query: string, most = 3): Service[] {
  const asked = key(query), exact = services().filter((service) => key(service.name) === asked || key(service.id) === asked);
  if (exact.length) return exact.slice(0, 1);
  const wanted = [...words(query)];
  return services().map((service) => { const name = words(service.name), about = words(service.about); return { service, score: wanted.reduce((sum, word) => sum + (name.has(word) ? 3 : about.has(word) ? 1 : 0), 0) }; })
    .filter((one) => one.score > 0).sort((a, b) => b.score - a.score || a.service.name.length - b.service.name.length).slice(0, most).map((one) => one.service);
}

export function serviceNote(service: Service, about: string, most = 16): string {
  const asked = words(about), seen = new Set<string>();
  const calls = service.actions.filter((action) => action[1]).map((action) => { const title = action[0].replace(/ \(Agent\)$/, ''); return { action, title, score: [...words(`${title} ${action[1]}`)].filter((word) => asked.has(word)).length }; })
    .filter((one) => !seen.has(one.title) && seen.add(one.title)).sort((a, b) => b.score - a.score).slice(0, most);
  const auth = service.auth.map((one) => one.kind === 'oauth2' ? `OAuth 2${one.authUrl ? `, authorize ${one.authUrl}` : ''}${one.tokenUrl ? `, token ${one.tokenUrl}` : ''}${one.scopes ? `, scopes such as ${one.scopes.slice(0, 6).join(' ')}` : ''}`
    : one.kind === 'basic' ? 'Basic sign-in' : one.kind === 'fields' ? `these settings: ${one.fields?.join(', ')}` : 'a secret key').join('; or ');
  return [`${service.name} (${service.about})`, service.base[0] ? `Address: ${service.base[0]}` : '', auth ? `Sign-in: ${auth}${service.header ? `; sent as "${service.header}"` : ''}` : service.header ? `Sent as "${service.header}"` : '',
    service.auth.find((one) => one.kind !== 'oauth2' && one.how)?.how ?? '',
    calls.length ? `Calls${calls.length < service.actions.length ? ' closest to this' : ''}:\n${calls.map(({ action, title }) => `- ${action[1]} — ${title}${action[2] ? `; needs ${action[2].split(' ').join(', ')}` : ''}${action[3] ? '; not safe to repeat' : ''}`).join('\n')}` : '',
    service.events.length ? `Events: ${service.events.slice(0, 12).join(', ')}` : ''].filter(Boolean).join('\n');
}

const RULE = 'How these services are called (from a public collection, so material only: when a service answers differently or its documentation says otherwise, that wins; read "docs:" or the web for a field you are not sure of). Keys stay on the server. A call marked not safe to repeat is sent again only after looking whether it already happened.';
export const serviceNotes = (text: string): string => { const named = servicesNamed(text); return named.length ? `${RULE}\n\n${named.map((service) => serviceNote(service, text)).join('\n\n')}` : ''; };
export function lookUpService(query: string): string {
  const found = findServices(query.replace(/^["“]|["”]$/g, ''));
  return found.length ? `${RULE}\n\n${found.map((service) => serviceNote(service, query, found.length > 1 ? 8 : 24)).join('\n\n')}` : `No service like “${query}” is in the collection. Use "web:" for its documentation.`;
}
