/**
 * Which company or app a step used, so its own logo can sit beside it: the addresses it names, the program a
 * command runs, or the app it worked in. Display only; nothing is chosen or allowed from this.
 */
const PROGRAMS: Readonly<Record<string, string>> = {
  git: 'git-scm.com', gh: 'github.com', npm: 'npmjs.com', npx: 'npmjs.com', pnpm: 'pnpm.io', yarn: 'yarnpkg.com',
  node: 'nodejs.org', python: 'python.org', python3: 'python.org', py: 'python.org', pip: 'pypi.org', docker: 'docker.com',
  vercel: 'vercel.com', gcloud: 'cloud.google.com', supabase: 'supabase.com', wrangler: 'cloudflare.com', aws: 'aws.amazon.com',
  az: 'azure.microsoft.com', kubectl: 'kubernetes.io', cargo: 'rust-lang.org', rustc: 'rust-lang.org', go: 'go.dev',
  flutter: 'flutter.dev', composer: 'getcomposer.org', brew: 'brew.sh', winget: 'microsoft.com', claude: 'claude.ai',
};
const APPS: ReadonlyArray<readonly [RegExp, string]> = [
  [/whatsapp/i, 'whatsapp.com'], [/telegram/i, 'telegram.org'], [/discord/i, 'discord.com'], [/\bslack\b/i, 'slack.com'],
  [/youtube/i, 'youtube.com'], [/spotify/i, 'spotify.com'], [/gmail/i, 'mail.google.com'], [/\bchrome\b/i, 'google.com'],
  [/outlook|\bexcel\b|powerpoint|microsoft word|\bteams\b/i, 'microsoft.com'], [/visual studio code|vs ?code/i, 'code.visualstudio.com'],
  [/\bfigma\b/i, 'figma.com'], [/\bblender\b/i, 'blender.org'], [/\bnotion\b/i, 'notion.so'], [/\bzoom\b/i, 'zoom.us'],
  [/photoshop|adobe/i, 'adobe.com'], [/\bcanva\b/i, 'canva.com'], [/\bclaude\b/i, 'claude.ai'], [/chatgpt|openai/i, 'openai.com'],
  [/github/i, 'github.com'], [/vercel/i, 'vercel.com'], [/supabase/i, 'supabase.com'], [/cloudflare/i, 'cloudflare.com'],
];
const NAMES: Readonly<Record<string, string>> = {
  'whatsapp.com': 'WhatsApp', 'telegram.org': 'Telegram', 'discord.com': 'Discord', 'slack.com': 'Slack', 'youtube.com': 'YouTube',
  'spotify.com': 'Spotify', 'mail.google.com': 'Gmail', 'figma.com': 'Figma', 'blender.org': 'Blender', 'notion.so': 'Notion',
  'zoom.us': 'Zoom', 'canva.com': 'Canva', 'claude.ai': 'Claude', 'openai.com': 'ChatGPT', 'github.com': 'GitHub',
  'vercel.com': 'Vercel', 'supabase.com': 'Supabase', 'cloudflare.com': 'Cloudflare',
};
/** Names that only mean something on the person's own network are never sent to the logo lookup. */
const PRIVATE = /(^|\.)(localhost|local|internal|lan|home|corp|test|arpa)$/i;

/** The app a request names, written the way its maker writes it. */
export function appNamed(text: string): string | undefined {
  const found = APPS.find(([name]) => name.test(text));
  return found && NAMES[found[1]];
}

export function stepLogos(step: { text: string; command?: string; inApp?: boolean }): string[] {
  const found: string[] = [];
  const command = step.command?.trim() ?? '';
  for (const part of command.split(/&&|\|\||[;|]/)) {
    const program = part.trim().split(/\s+/)[0]?.replace(/^.*[\\/]/, '').replace(/\.(exe|cmd)$/i, '').toLowerCase();
    if (program && Object.hasOwn(PROGRAMS, program)) found.push(PROGRAMS[program]!);
  }
  for (const [, host] of `${command} ${step.text}`.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,24})/gi)) {
    if (!PRIVATE.test(host!)) found.push(host!.toLowerCase().replace(/^www\./, ''));
  }
  // A site written without "https://" still has its logo. File names are not sites, so only web endings count.
  for (const [, host] of `${command} ${step.text}`.matchAll(/(?<![\w./\\@-])((?:[a-z0-9-]+\.)+(?:com|org|net|io|ai|dev|app|co|pk|ae|uk|in|de|fr|so|us|me|tv|shop|store))(?![\w-]|\.[a-z0-9])/gi)) {
    if (!PRIVATE.test(host!)) found.push(host!.toLowerCase().replace(/^www\./, ''));
  }
  // An app name only counts on a step that worked in an app: a sentence merely mentioning one gets no logo.
  if (step.inApp) for (const [name, domain] of APPS) if (name.test(step.text)) found.push(domain);
  return [...new Set(found)].slice(0, 4);
}
