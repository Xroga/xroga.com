import { redirect } from 'next/navigation';

/**
 * Old address of the app-connection callback. Connections now return to /dashboard/integrations/connect/callback,
 * which shows Xroga's own name; an authorization started before that change is sent on there with its query intact.
 */
export default async function LegacyConnectionCallbackPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, item);
  }
  const rest = query.toString();
  redirect(`/dashboard/integrations/connect/callback${rest ? `?${rest}` : ''}`);
}
