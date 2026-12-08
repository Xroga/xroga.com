import { NextResponse } from 'next/server';
import {imageProxyHeaders} from '@/lib/untrustedProxyResponse';
import {boundedPublicGet} from '@/lib/server/publicEgress';
import {iconAddresses,MAX_ICON_BYTES,isIconDomain,sniffRasterImage} from '@/lib/siteIcon';
export const runtime='nodejs';

/**
 * Site logo for a cited source or a named company. The search provider's icon host is asked first, then a second public
 * icon host. This route only ever connects to those two fixed hosts with a validated hostname, so a caller
 * cannot choose where the server connects. The reply is used only when the bytes really are a small raster image, and
 * is cached because a site's logo is public and the same for every user.
 */
export async function GET(request: Request) {
  const domain = (new URL(request.url).searchParams.get('d') ?? '').trim().toLowerCase();
  if (!isIconDomain(domain)) return NextResponse.json({ error: 'Invalid domain' }, { status: 400, headers: imageProxyHeaders });
  for (const address of iconAddresses(domain)) {
    try {
      const res = await boundedPublicGet(address, { maxBytes: MAX_ICON_BYTES, timeoutMs: 4_000, maxRedirects: 0 });
      const bytes = new Uint8Array(res.bytes);
      const type = sniffRasterImage(bytes);
      if (type) return new NextResponse(bytes, { headers: { ...imageProxyHeaders, 'Content-Type': type, 'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400' } });
    } catch { /* The next fixed host is tried. */ }
  }
  return NextResponse.json({ error: 'No icon' }, { status: 404, headers: imageProxyHeaders });
}
