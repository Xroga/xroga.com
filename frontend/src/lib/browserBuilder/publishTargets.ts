export interface PublishTarget { name: string; domain: string; how: string; url: string }
export interface PublishPlan { kind: string; targets: PublishTarget[] }

/** Places that take most projects, offered beside the ones that suit this one, so the choice is never narrowed. */
export const ELSEWHERE: readonly PublishTarget[] = [
  { name: 'GitLab', domain: 'gitlab.com', url: 'https://gitlab.com/projects/new', how: 'Create a project and add the files.' },
  { name: 'Vercel', domain: 'vercel.com', url: 'https://vercel.com/new', how: 'Import a repository.' },
  { name: 'Netlify', domain: 'netlify.com', url: 'https://app.netlify.com/drop', how: 'Drop the unzipped folder.' },
  { name: 'Cloudflare', domain: 'cloudflare.com', url: 'https://dash.cloudflare.com', how: 'Pages or Workers.' },
  { name: 'Render', domain: 'render.com', url: 'https://dashboard.render.com', how: 'Sites and servers.' },
  { name: 'Railway', domain: 'railway.app', url: 'https://railway.app/new', how: 'Servers and databases.' },
  { name: 'Hostinger', domain: 'hostinger.com', url: 'https://hpanel.hostinger.com', how: 'Upload to your hosting.' },
];

const target = (name: string, domain: string, url: string, how: string): PublishTarget => ({ name, domain, url, how });

/** Where a project like this one is usually put online, read from its files. The reader always chooses. */
export function publishTargets(files: Readonly<Record<string, string>>): PublishPlan {
  const names = Object.keys(files);
  const base = (name: string) => name.split('/').pop()!;
  const find = (file: string) => names.filter((name) => base(name) === file).map((name) => files[name]!);
  const packages = find('package.json').join('\n');
  if (find('manifest.json').some((text) => /"manifest_version"/.test(text))) return { kind: 'Browser extension', targets: [
    target('Chrome Web Store', 'chromewebstore.google.com', 'https://chrome.google.com/webstore/devconsole', 'Upload the ZIP in the developer dashboard.'),
    target('Edge Add-ons', 'microsoftedge.microsoft.com', 'https://partner.microsoft.com/dashboard/microsoftedge', 'Upload the same ZIP.'),
    target('Firefox Add-ons', 'addons.mozilla.org', 'https://addons.mozilla.org/developers/', 'Submit the ZIP for signing.'),
  ] };
  if (names.some((name) => name.endsWith('.php') || base(name) === 'style.css') && names.some((name) => /^\s*\*?\s*(Theme Name|Plugin Name):/m.test(files[name]!))) return { kind: 'WordPress', targets: [
    target('Your WordPress site', 'wordpress.org', 'https://wordpress.org/documentation/article/appearance-themes-screen/', 'In wp-admin, upload the ZIP under Appearance or Plugins, then Add New.'),
    target('WordPress.com', 'wordpress.com', 'https://wordpress.com/start', 'Upload the ZIP on a plan that allows custom themes and plugins.'),
    target('Hostinger', 'hostinger.com', 'https://hpanel.hostinger.com', 'Install WordPress there, then upload the ZIP.'),
  ] };
  if (/"(expo|react-native)"\s*:/.test(packages) || names.some((name) => /(^|\/)(pubspec\.yaml|build\.gradle(\.kts)?|AndroidManifest\.xml)$|\.xcodeproj|\.swift$/.test(name))) return { kind: 'Mobile app', targets: [
    target('Google Play', 'play.google.com', 'https://play.google.com/console', 'Build a signed app bundle, then upload it in Play Console.'),
    target('Apple App Store', 'apple.com', 'https://appstoreconnect.apple.com', 'Build with Xcode or EAS, then submit in App Store Connect.'),
    target('Expo EAS', 'expo.dev', 'https://expo.dev', 'Cloud builds and store submission for Expo projects.'),
  ] };
  if (/"(express|fastify|koa|@nestjs\/core|hono)"\s*:/.test(packages) || names.some((name) => /(^|\/)(Dockerfile|requirements\.txt|go\.mod|Cargo\.toml)$/.test(name))) return { kind: 'Server or API', targets: [
    target('Render', 'render.com', 'https://dashboard.render.com/select-repo?type=web', 'Connect the saved repository.'),
    target('Railway', 'railway.app', 'https://railway.app/new', 'Deploy from the saved repository.'),
    target('Fly.io', 'fly.io', 'https://fly.io/docs/launch/', 'Run fly launch in the project folder.'),
    target('Google Cloud Run', 'cloud.google.com', 'https://console.cloud.google.com/run', 'Deploy a container from the repository.'),
  ] };
  return { kind: packages ? 'Web app' : 'Website', targets: [
    target('Vercel', 'vercel.com', 'https://vercel.com/new', 'Import the saved repository.'),
    target('Netlify', 'netlify.com', packages ? 'https://app.netlify.com/start' : 'https://app.netlify.com/drop', packages ? 'Import the saved repository.' : 'Drop the unzipped folder. No GitHub needed.'),
    target('Cloudflare Pages', 'cloudflare.com', 'https://dash.cloudflare.com/?to=/:account/pages/new', packages ? 'Connect the repository.' : 'Upload the files directly.'),
    ...(packages ? [] : [target('Your own hosting', 'cpanel.net', 'https://docs.cpanel.net/cpanel/files/file-manager/', 'Upload the files to public_html.')]),
  ] };
}
