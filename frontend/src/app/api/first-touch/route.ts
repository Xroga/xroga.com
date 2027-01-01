import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const text = (value: unknown, maximum: number) => (typeof value === 'string' ? value.slice(0, maximum) : '');

/** Location comes from the hosting edge. The address it was derived from is neither read nor stored. */
function location(headers: Headers, name: string): string {
  const value = headers.get(name) ?? '';
  try { return decodeURIComponent(value).slice(0, 80); } catch { return value.slice(0, 80); }
}

export async function POST(request: NextRequest) {
  const done = () => new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== request.headers.get('host')) return new NextResponse(null, { status: 403 });
  const raw = await request.text();
  if (raw.length > 2_000) return new NextResponse(null, { status: 413 });
  let body: Record<string, unknown>;
  try { body = (JSON.parse(raw) ?? {}) as Record<string, unknown>; } catch { return new NextResponse(null, { status: 400 }); }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  // The function writes only the caller's own row. A failure is not the visitor's problem.
  await supabase.rpc('record_visit', {
    p_referrer: text(body.referrer, 120), p_utm_source: text(body.utmSource, 80), p_utm_medium: text(body.utmMedium, 80),
    p_utm_campaign: text(body.utmCampaign, 120), p_landing: text(body.landing, 200),
    p_country: location(request.headers, 'x-vercel-ip-country'), p_region: location(request.headers, 'x-vercel-ip-country-region'),
    p_city: location(request.headers, 'x-vercel-ip-city'),
  });
  return done();
}
