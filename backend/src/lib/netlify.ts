import crypto from 'crypto';
import { getSecret } from '../config/envSecrets.js';
import {publishingProviderRequest as fetch,PublishingUnavailable,snapshotPublishingSource} from './publishingProviderRequest.js';
import {AuthorityError} from '../security/authority/enforce.js';
import {containsCredentialSecretText} from '../security/egress/dataClassification.js';
import {pollUntil} from './pollUntil.js';

interface NetlifyDeploy {
  id: string;
  url?: string;
  ssl_url?: string;
  deploy_ssl_url?: string;
  state?: string;
  error_message?: string | null;
  required?: string[];
}

interface NetlifyFile {
  path: string;
  content: string;
}

function getNetlifyToken(): string | undefined {
  return getSecret('NETLIFY_ACCESS_TOKEN');
}

function sha1(content: string): string {
  return crypto.createHash('sha1').update(content, 'utf8').digest('hex');
}

function netlifyPath(filePath: string): string {
  return filePath.startsWith('/') ? filePath : `/${filePath}`;
}

const RETRY_MS = 10_000;

/**
 * Sends a step again when Netlify did not answer or failed on its side. Every step here is safe to repeat: a site name
 * is taken only once, and a deploy or an upload is named by the hashes of its files, so a repeat carries the same content.
 */
async function send(url: string, init: RequestInit): Promise<Response> {
  let last: Response | undefined;
  const attempt = async (): Promise<Response | undefined> => {
    try {
      last = await fetch(url, init);
      return last.status >= 500 ? undefined : last;
    } catch (error) {
      if (!(error instanceof PublishingUnavailable)) throw error;
      last = undefined;
      return undefined;
    }
  };
  // The first try is outside the time limit, so one that itself ran out of time is still repeated.
  const answer = await attempt() ?? await pollUntil(attempt, RETRY_MS) ?? last;
  if (!answer) throw new PublishingUnavailable('Netlify did not answer.');
  return answer;
}

/** Deploy static files to Netlify (SHA1 digest + required file upload). */
export async function deployToNetlify(
  siteName: string,
  files: NetlifyFile[]
): Promise<{ deployUrl: string; deployId: string }> {
  const token = getNetlifyToken();
  if (!token) throw new Error('NETLIFY_ACCESS_TOKEN not configured');
  files=snapshotPublishingSource(files);

  const slug = siteName.slice(0, 60).replace(/[^a-z0-9-]/gi, '-').toLowerCase();

  const siteRes = await send('https://api.netlify.com/api/v1/sites', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: slug,
      custom_domain: null,
    }),
  });

  let siteId: string;
  let defaultUrl: string;

  if (siteRes.ok) {
    const site = (await siteRes.json()) as { id: string; ssl_url?: string; url?: string };
    siteId = site.id;
    defaultUrl = site.ssl_url ?? site.url ?? `https://${slug}.netlify.app`;
  } else {
    if(siteRes.status===401||siteRes.status===403)throw new AuthorityError('NETLIFY_PROVIDER_AUTHORIZATION_DENIED');
    const listRes = await send(`https://api.netlify.com/api/v1/sites?filter=all&name=${slug}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!listRes.ok) throw new Error(`Netlify site lookup failed: ${listRes.status}`);
    const sites = (await listRes.json()) as Array<{ id: string; ssl_url?: string; url?: string; name?: string }>;
    const existing = sites.find((s) => s.name === slug);
    if (!existing) throw new Error('Netlify site creation failed');
    siteId = existing.id;
    defaultUrl = existing.ssl_url ?? existing.url ?? `https://${slug}.netlify.app`;
  }

  const fileHashes: Record<string, string> = {};
  const hashToContent = new Map<string, string>();

  for (const file of files) {
    const path = netlifyPath(file.path);
    const hash = sha1(file.content);
    fileHashes[path] = hash;
    hashToContent.set(hash, file.content);
  }

  const deployRes = await send(`https://api.netlify.com/api/v1/sites/${siteId}/deploys`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ files: fileHashes }),
  });

  if (!deployRes.ok) {
    const err = await deployRes.text();
    throw new Error(`Netlify deploy failed: ${deployRes.status} ${err}`);
  }

  const deploy = (await deployRes.json()) as NetlifyDeploy;

  if (deploy.required?.length) {
    const upload = async (hash: string) => {
      const content = hashToContent.get(hash);
      if (content === undefined) return;
      const uploadRes = await send(`https://api.netlify.com/api/v1/deploys/${deploy.id}/files/${hash}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/octet-stream',
        },
        body: content,
      });
      if (!uploadRes.ok) {
        throw new Error(`Netlify file upload failed: ${uploadRes.status}`);
      }
    };
    for (let at = 0; at < deploy.required.length; at += 8) await Promise.all(deploy.required.slice(at, at + 8).map(upload));
  }

  const deployUrl =
    deploy.ssl_url ??
    deploy.deploy_ssl_url ??
    deploy.url ??
    defaultUrl;

  return {
    deployUrl: deployUrl.startsWith('http') ? deployUrl : `https://${deployUrl}`,
    deployId: deploy.id,
  };
}

export async function pollNetlifyDeploy(
  deployId: string,
  fallbackUrl: string,
  maxWaitMs = 120_000
): Promise<string> {
  const token = getNetlifyToken();
  if (!token) return fallbackUrl;

  const ready = await pollUntil(async () => {
    let res: Response;
    try {
      res = await fetch(`https://api.netlify.com/api/v1/deploys/${deployId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (error) {
      if (error instanceof PublishingUnavailable) return undefined;
      throw error;
    }
    if (!res.ok) return undefined;
    const dep = (await res.json().catch(() => null)) as NetlifyDeploy | null;
    if (!dep) return undefined;
    if (dep.state === 'error') {
      const reason = (dep.error_message ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
      throw new Error(`Netlify deploy failed${reason && !containsCredentialSecretText(reason) ? `: ${reason}` : '.'}`);
    }
    if (dep.state !== 'ready' && dep.state !== 'published') return undefined;
    return dep.ssl_url ?? dep.deploy_ssl_url ?? dep.url;
  }, maxWaitMs);
  return ready ? (ready.startsWith('http') ? ready : `https://${ready}`) : fallbackUrl;
}
