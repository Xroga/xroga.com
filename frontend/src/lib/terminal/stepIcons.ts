/**
 * Which picture a step in the thinking view gets. It follows what the step really is (a folder opened, a driver
 * installed, a window clicked, a page read), never a short fixed list and never chance. The worker that does the
 * step names the icon; steps that name none are picked from their kind in the component.
 */
export const STEP_ICON_KEYS = [
  'folder-open', 'folder-plus', 'folder-down', 'file-text', 'file-code', 'file-search', 'file-pen', 'image', 'video', 'music',
  'copy', 'move', 'trash', 'archive', 'unarchive', 'terminal', 'app-window', 'pointer', 'keyboard', 'clipboard', 'monitor',
  'camera', 'scan-text', 'cpu', 'activity', 'sliders', 'shield', 'shield-alert', 'download', 'upload', 'globe', 'puzzle',
  'package', 'network', 'hard-drive', 'power', 'wrench', 'git-branch', 'code', 'cog', 'search', 'database', 'plug', 'rocket', 'mail', 'calendar',
] as const;
export type StepIconKey = (typeof STEP_ICON_KEYS)[number];

const KEYS: ReadonlySet<string> = new Set(STEP_ICON_KEYS);
export const isStepIcon = (value: unknown): value is StepIconKey => typeof value === 'string' && KEYS.has(value);

const CODE = /\.(?:ts|tsx|js|jsx|mjs|py|rb|go|rs|java|cs|cpp|c|h|php|sh|ps1|bat|cmd|json|ya?ml|toml|html?|css|scss|sql|xml)$/i;
const PICTURE = /\.(?:png|jpe?g|gif|webp|bmp|svg|ico|heic)$/i;
const MOVIE = /\.(?:mp4|mov|mkv|avi|webm|wmv)$/i;
const SOUND = /\.(?:mp3|wav|flac|m4a|ogg|aac)$/i;
const PROGRAM = /\.(?:exe|msi|msix|appx|bat|cmd|lnk|app|dmg|deb|rpm)$/i;
const PACKED = /\.(?:zip|7z|rar|tar|gz|tgz)$/i;

/** A file's picture from its name: code, a picture, a film, a song, a program, a packed folder, or plain text. */
export function iconForFile(name: string): StepIconKey {
  if (PICTURE.test(name)) return 'image';
  if (MOVIE.test(name)) return 'video';
  if (SOUND.test(name)) return 'music';
  if (PACKED.test(name)) return 'archive';
  if (PROGRAM.test(name)) return 'app-window';
  if (CODE.test(name)) return 'file-code';
  return 'file-text';
}

/** What opening something means: a web page, a program, a picture, a film, a folder or a document. */
export function iconForTarget(target: string): StepIconKey {
  if (/^https?:\/\//i.test(target)) return 'globe';
  if (/^mailto:/i.test(target)) return 'mail';
  if (/^ms-settings:|^control(?:\.exe)?\b/i.test(target)) return 'cog';
  if (/[\\/]$/.test(target) || !/\.[a-z0-9]{1,5}$/i.test(target)) return /^[\w-]+$/.test(target) ? 'app-window' : 'folder-open';
  return iconForFile(target);
}

const COMMAND_ICONS: Array<[RegExp, StepIconKey]> = [
  [/\b(?:winget|choco|scoop|apt(?:-get)?|dnf|yum|brew|pacman|snap|flatpak|msiexec|pip3?\s+install|npm\s+(?:i|install)|install-package|add-appxpackage)\b/i, 'package'],
  [/\b(?:get-mp\w*|start-mpscan|mpcmdrun|defender|clamscan|windows security|get-mppreference|add-mppreference|set-mppreference|virus|malware|antivirus)\b/i, 'shield'],
  [/\b(?:pnputil|get-pnpdevice|driver|devmgmt|gpu|nvidia|amd|intel\s+graphics|get-wmiobject\s+win32_videocontroller)\b/i, 'cpu'],
  [/\b(?:ping|ipconfig|ifconfig|netsh|nslookup|tracert|traceroute|test-netconnection|get-netadapter|resolve-dnsname|nmcli|wifi|wlan)\b/i, 'network'],
  [/\b(?:curl|wget|invoke-webrequest|invoke-restmethod|iwr|irm)\b/i, 'download'],
  [/\b(?:sfc|dism|chkdsk|checkpoint-computer|restore|repair|wmic\s+recoveros|bcdedit|scannow)\b/i, 'wrench'],
  [/\b(?:get-process|tasklist|stop-process|taskkill|get-counter|typeperf|wmic\s+cpu|top|htop|ps\s+aux)\b/i, 'activity'],
  [/\b(?:get-volume|get-psdrive|get-disk|diskpart|optimize-volume|cleanmgr|df\s|du\s|diskutil|lsblk|fsutil|storage)\b/i, 'hard-drive'],
  [/\b(?:get-service|set-service|restart-service|start-service|stop-service|sc\.exe|systemctl|launchctl|schtasks|get-scheduledtask)\b/i, 'cog'],
  [/\b(?:reg\s+(?:query|add|delete)|get-itemproperty|set-itemproperty|new-itemproperty|hklm:|hkcu:|defaults\s+(?:read|write)|gsettings)\b/i, 'sliders'],
  [/\b(?:git|gh)\s/i, 'git-branch'],
  [/\b(?:python3?|node|npx?|tsc|dotnet|cargo|go\s+(?:run|build|test)|java|javac|mvn|gradle|make)\b/i, 'code'],
  [/\b(?:remove-item|rm\s|del\s|erase|rmdir|rd\s)\b/i, 'trash'],
  [/\b(?:copy-item|cp\s|xcopy|robocopy)\b/i, 'copy'],
  [/\b(?:move-item|mv\s)\b/i, 'move'],
  [/\b(?:compress-archive|expand-archive|tar\s|zip\s|unzip\s)\b/i, 'archive'],
  [/\b(?:get-childitem|dir\s|ls\s|find\s|where\.exe|get-content|cat\s|type\s)\b/i, 'folder-open'],
  [/\b(?:set-clipboard|get-clipboard|pbcopy|pbpaste|xclip)\b/i, 'clipboard'],
  [/\b(?:start-process|start\s|open\s|xdg-open|invoke-item)\b/i, 'app-window'],
];

/** A command's picture from what it does; a command that matches nothing known is simply a terminal. */
export function iconForCommand(command: string): StepIconKey {
  for (const [pattern, icon] of COMMAND_ICONS) if (pattern.test(command)) return icon;
  return 'terminal';
}
