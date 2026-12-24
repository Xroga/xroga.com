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
  remove: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/integrations/custom-api/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
