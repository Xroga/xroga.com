/**
 * Optional, off unless the operator sets the keys: copies finished model calls to PostHog and/or Langfuse.
 *
 * Runs after the fact from stored usage records, so it adds nothing to the time of any user request. Sends the
 * internal user id, model route, token counts, cost, timing and outcome. Never an email, prompt, answer or file.
 */
export interface ExportRow {
  id: string; userId: string; at: string; route: string; feature: string; status: string; errorCategory: string | null;
  inputTokens: number; outputTokens: number; costUsd: number; durationMs: number | null;
}
export type ExportTarget = 'posthog' | 'langfuse';

const https = (value: string): string => {
  const url = new URL(value);
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('Export host must use https');
  return url.origin + url.pathname.replace(/\/$/, '');
};

export function configuredTargets(env: NodeJS.ProcessEnv = process.env): ExportTarget[] {
  const targets: ExportTarget[] = [];
  if (env.ADMIN_POSTHOG_PROJECT_KEY) targets.push('posthog');
  if (env.ADMIN_LANGFUSE_PUBLIC_KEY && env.ADMIN_LANGFUSE_SECRET_KEY) targets.push('langfuse');
  return targets;
}

export function posthogRequest(rows: ExportRow[], env: NodeJS.ProcessEnv) {
  return {
    url: `${https(env.ADMIN_POSTHOG_HOST || 'https://us.i.posthog.com')}/batch/`,
    headers: { 'content-type': 'application/json' },
    body: {
      api_key: env.ADMIN_POSTHOG_PROJECT_KEY,
      batch: rows.map((row) => ({
        event: 'xroga_model_call', distinct_id: row.userId, uuid: row.id, timestamp: new Date(row.at).toISOString(),
        properties: {
          model_route: row.route, feature: row.feature, outcome: row.status, error_category: row.errorCategory,
          input_tokens: Number(row.inputTokens), output_tokens: Number(row.outputTokens),
          metered_cost_usd: Number(row.costUsd), duration_ms: row.durationMs === null ? null : Number(row.durationMs),
        },
      })),
    },
  };
}

/** Langfuse takes OpenTelemetry spans; its earlier ingestion endpoint was withdrawn from Langfuse Cloud. */
export function langfuseRequest(rows: ExportRow[], env: NodeJS.ProcessEnv) {
  const text = (key: string, value: string) => ({ key, value: { stringValue: value } });
  const nanos = (ms: number) => `${Math.trunc(ms)}000000`;
  const spans = rows.map((row) => {
    // Derived from the record id, so sending a record again updates it instead of adding a second one.
    const hex = row.id.replaceAll('-', '');
    const start = Date.parse(row.at);
    return {
      traceId: hex, spanId: hex.slice(0, 16), name: `${row.feature} call`, kind: 3,
      startTimeUnixNano: nanos(start), endTimeUnixNano: nanos(start + Number(row.durationMs ?? 0)),
      attributes: [
        text('langfuse.observation.type', 'generation'),
        text('langfuse.observation.model.name', row.route),
        text('langfuse.user.id', row.userId),
        text('langfuse.observation.usage_details', JSON.stringify({ input: Number(row.inputTokens), output: Number(row.outputTokens) })),
        text('langfuse.observation.cost_details', JSON.stringify({ total: Number(row.costUsd) })),
        text('langfuse.observation.metadata.feature', row.feature),
        text('langfuse.observation.metadata.outcome', row.status),
        ...(row.errorCategory ? [text('langfuse.observation.metadata.error_category', row.errorCategory)] : []),
      ],
      status: { code: row.status === 'failed' ? 2 : 1 },
    };
  });
  const auth = Buffer.from(`${env.ADMIN_LANGFUSE_PUBLIC_KEY}:${env.ADMIN_LANGFUSE_SECRET_KEY}`).toString('base64');
  return {
    url: `${https(env.ADMIN_LANGFUSE_HOST || 'https://cloud.langfuse.com')}/api/public/otel/v1/traces`,
    headers: { 'content-type': 'application/json', authorization: `Basic ${auth}`, 'x-langfuse-ingestion-version': '4' },
    body: { resourceSpans: [{ resource: { attributes: [text('service.name', 'xroga-api')] }, scopeSpans: [{ scope: { name: 'xroga.admin-export' }, spans }] }] },
  };
}

export interface ExportStore {
  cursor(target: ExportTarget): Promise<{ at: string; id: string }>;
  batch(after: { at: string; id: string }): Promise<ExportRow[]>;
  advance(target: ExportTarget, to: { at: string; id: string }): Promise<void>;
}

/** The cursor only moves after the receiver accepts a batch, so a failed send is retried and never skipped. */
export async function runExport(target: ExportTarget, store: ExportStore, env: NodeJS.ProcessEnv = process.env, send: typeof fetch = fetch,
  maximumBatches = 20): Promise<{ sent: number; more: boolean; error?: string }> {
  let after = await store.cursor(target), sent = 0;
  for (let round = 0; round < maximumBatches; round += 1) {
    const rows = await store.batch(after);
    if (!rows.length) return { sent, more: false };
    const request = target === 'posthog' ? posthogRequest(rows, env) : langfuseRequest(rows, env);
    let response: Response;
    try {
      response = await send(request.url, { method: 'POST', headers: request.headers, body: JSON.stringify(request.body), redirect: 'error', signal: AbortSignal.timeout(20_000) });
    } catch {
      return { sent, more: true, error: 'The receiver could not be reached' };
    }
    if (!response.ok) return { sent, more: true, error: `The receiver answered ${response.status}` };
    const last = rows[rows.length - 1]!;
    after = { at: last.at, id: last.id };
    await store.advance(target, after);
    sent += rows.length;
  }
  return { sent, more: true };
}
