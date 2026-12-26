import { apiFetch } from '@/lib/api';
import type { CustomApiInput, SafeCustomApi } from './customApiText';

export * from './customApiText';

export const customApi = {
  list: () => apiFetch<{ ok: boolean; enabled: boolean; items: SafeCustomApi[] }>('/api/integrations/custom-api'),
  create: (input: CustomApiInput) =>
    apiFetch<{ ok: boolean; api: SafeCustomApi }>('/api/integrations/custom-api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  /** A page of the service to sign in on again. */
  signIn: (id: string) =>
    apiFetch<{ ok: boolean; signInUrl: string }>(`/api/integrations/custom-api/${encodeURIComponent(id)}/sign-in`, { method: 'POST' }),
  finishSignIn: (input: { state: string; code: string; issuer?: string }) =>
    apiFetch<{ ok: boolean; api: SafeCustomApi }>('/api/integrations/custom-api/sign-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  remove: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/integrations/custom-api/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
