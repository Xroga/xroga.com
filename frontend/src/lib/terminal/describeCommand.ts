/**
 * What a command is for, in plain words, so a list of steps reads as the work ("Installed git", "Edited
 * app.tsx", "Ran the tests") and not as the same line again and again. Display only: the whole command and its
 * output stay in the step's details.
 */
import type { StepIconKey } from './stepIcons';

export interface CommandStory {
  did: string;
  doing: string;
  failed: string;
  icon: StepIconKey;
  /** How one of these, and several, are counted in a folded group. */
  one: string;
  many: string;
}

/** A file, folder or package name from one argument; nothing for a variable, a switch or a pattern. */
function named(argument: string | undefined): string | undefined {
  const bare = (argument ?? '').replace(/^['"`]+|['"`;,)]+$/g, '').replace(/[\\/]+\*?$/, '');
  const last = bare.split(/[?#]/)[0]!.split(/[\\/]/).pop() ?? '';
  if (!last || /^[-$({*&|<>.]/.test(last) || /[$*{}]/.test(last)) return undefined;
  return last.length > 48 ? `${last.slice(0, 47)}…` : last;
}

const WORDS = /"[^"]*"|'[^']*'|[^\s]+/g;

/** The first real name after the program, skipping switches and their settings' names. */
function objectOf(part: string, after: RegExp): string | undefined {
  const found = after.exec(part);
  if (!found) return undefined;
  const words = part.slice(found.index + found[0].length).match(WORDS) ?? [];
  const byName = words.findIndex(word => /^-(?:LiteralPath|Path|Uri|OutFile|FilePath|Id|Name|Destination)$/i.test(word));
  if (byName >= 0) return named(words[byName + 1]);
  return named(words.find(word => !word.startsWith('-') && !/^(?:\/[a-z]{1,3}|install|add|get|clone)$/i.test(word)));
}

type Verb = [did: string, doing: string, plain: string];

interface Rule {
  test: RegExp;
  verb: Verb;
  icon: StepIconKey;
  one: string;
  many: string;
  /** Where the thing's name is found, and what to say when there is none. */
  after?: RegExp;
  nothing?: string;
}

// Ordered by how much a step matters: a line that installs after looking around is an install.
const RULES: readonly Rule[] = [
  { test: /\b(?:winget|choco|scoop)\s+(?:install|upgrade)\b|\bapt(?:-get)?\s+install\b|\bbrew\s+install\b|\bpip3?\s+install\b|\b(?:npm|pnpm|yarn)\s+(?:i|install|add|ci)\b|\bmsiexec\b|\bInstall-(?:Module|Package)\b/i,
    verb: ['Installed', 'Installing', 'Install'], icon: 'package', after: /\b(?:winget|choco|scoop|apt(?:-get)?|brew|pip3?|npm|pnpm|yarn|msiexec|Install-Module|Install-Package)\b(?:\s+(?:install|upgrade|add|i|ci))?/i, nothing: 'the packages', one: 'installed a package', many: 'installed packages' },
  { test: /\b(?:pnputil\s+\/add-driver|Add-WindowsDriver)\b|\/Add-Driver\b/i, verb: ['Added', 'Adding', 'Add'], icon: 'cpu', nothing: 'drivers', one: 'added drivers', many: 'added drivers' },
  { test: /\bsfc\b|\/RestoreHealth|\bchkdsk\b.*\/[fr]\b|\bRepair-\w+|\bbcdboot\b|\bbootrec\b/i, verb: ['Repaired', 'Repairing', 'Repair'], icon: 'wrench', nothing: 'Windows', one: 'ran a repair', many: 'ran repairs' },
  { test: /\b(?:Format-Volume|Clear-Disk|diskpart|New-Partition|mkfs\S*)\b|\bformat\s+[a-z]:/i, verb: ['Prepared', 'Preparing', 'Prepare'], icon: 'hard-drive', nothing: 'the drive', one: 'prepared a drive', many: 'prepared drives' },
  { test: /\b(?:npm|pnpm|yarn)\s+(?:run\s+)?test\b|\bpytest\b|\bvitest\b|\bjest\b|\b(?:cargo|go|dotnet)\s+test\b|--test\b/i, verb: ['Ran', 'Running', 'Run'], icon: 'shield', nothing: 'the tests', one: 'ran the tests', many: 'ran the tests' },
  { test: /\b(?:npm|pnpm|yarn)\s+(?:run\s+)?build\b|\b(?:cargo|go|dotnet)\s+build\b|\bmsbuild\b|\bgradlew?\b.*\bbuild\b|\btsc\b|\bnext\s+build\b|\boscdimg\b/i, verb: ['Built', 'Building', 'Build'], icon: 'code', nothing: 'the project', one: 'built the project', many: 'built the project' },
  { test: /\bgit\s+(?:commit|add)\b/i, verb: ['Saved', 'Saving', 'Save'], icon: 'git-branch', nothing: 'the changes to Git', one: 'saved changes to Git', many: 'saved changes to Git' },
  { test: /\bgit\s+push\b|\bvercel\b.*(?:deploy|--prod)|\bwrangler\s+deploy\b|\bgcloud\b.*\bdeploy\b/i, verb: ['Published', 'Publishing', 'Publish'], icon: 'rocket', nothing: 'the changes', one: 'published', many: 'published' },
  { test: /\bgit\s+(?:clone|pull|fetch)\b/i, verb: ['Fetched', 'Fetching', 'Fetch'], icon: 'git-branch', after: /\bclone\b/i, nothing: 'the repository', one: 'fetched a repository', many: 'fetched repositories' },
  { test: /\b(?:Invoke-WebRequest|iwr|wget|curl(?:\.exe)?)\b[^\n;|]*(?:-OutFile|\s-o\s|\s-O\b)|\bStart-BitsTransfer\b|\bDownloadFile\(/i, verb: ['Downloaded', 'Downloading', 'Download'], icon: 'download', after: /(?:-OutFile|\s-o(?=\s))/i, nothing: 'a file', one: 'downloaded a file', many: 'downloaded files' },
  { test: /\b(?:Set-Content|Add-Content|Out-File)\b|\bsed\s+-i\b|\bapply_patch\b|\.Replace\([^)]*\)[^;]*Set-Content/i, verb: ['Edited', 'Editing', 'Edit'], icon: 'file-pen', after: /\b(?:Set-Content|Add-Content|Out-File|sed\s+-i(?:\s+(?:'[^']*'|"[^"]*"))?)/i, nothing: 'a file', one: 'edited a file', many: 'edited files' },
  { test: /\bNew-Item\b[^\n;|]*-(?:ItemType|Type)\s+Directory|\bmkdir\b|\bmd\s/i, verb: ['Created', 'Creating', 'Create'], icon: 'folder-plus', after: /\b(?:New-Item|mkdir|md)\b(?:\s+-(?:ItemType|Type)\s+Directory|\s+-Force|\s+-p)*/i, nothing: 'a folder', one: 'created a folder', many: 'created folders' },
  { test: /\bNew-Item\b|\btouch\s/i, verb: ['Created', 'Creating', 'Create'], icon: 'file-pen', after: /\b(?:New-Item|touch)\b/i, nothing: 'a file', one: 'created a file', many: 'created files' },
  { test: /\bExpand-Archive\b|\bunzip\b|\btar\s+-\S*x|\b7z\s+x\b|\/Apply-Image\b|\bMount-DiskImage\b/i, verb: ['Unpacked', 'Unpacking', 'Unpack'], icon: 'unarchive', after: /\b(?:Expand-Archive|unzip|Mount-DiskImage|7z\s+x)\b|\btar\s+\S+/i, nothing: 'an archive', one: 'unpacked an archive', many: 'unpacked archives' },
  { test: /\bCompress-Archive\b|\bzip\s+-r\b|\b7z\s+a\b/i, verb: ['Packed', 'Packing', 'Pack'], icon: 'archive', nothing: 'files', one: 'packed files', many: 'packed files' },
  { test: /\b(?:Copy-Item|robocopy|xcopy)\b|\bcp\s/i, verb: ['Copied', 'Copying', 'Copy'], icon: 'copy', after: /\b(?:Copy-Item|robocopy|xcopy|cp)\b/i, nothing: 'files', one: 'copied files', many: 'copied files' },
  { test: /\b(?:Move-Item|Rename-Item)\b|\bmv\s/i, verb: ['Moved', 'Moving', 'Move'], icon: 'move', after: /\b(?:Move-Item|Rename-Item|mv)\b/i, nothing: 'files', one: 'moved files', many: 'moved files' },
  { test: /\bRemove-Item\b|\brm\s|\bdel\s|\brmdir\b/i, verb: ['Removed', 'Removing', 'Remove'], icon: 'trash', after: /\b(?:Remove-Item|rm|del|rmdir)\b/i, nothing: 'files', one: 'removed files', many: 'removed files' },
  { test: /\b(?:Select-String|findstr|grep|rg)\b/i, verb: ['Searched', 'Searching', 'Search'], icon: 'search', after: /-(?:Literal)?Path\b/i, nothing: 'the files', one: 'searched files', many: 'searched files' },
  { test: /\b(?:Invoke-WebRequest|Invoke-RestMethod|iwr|irm|curl(?:\.exe)?|wget)\b/i, verb: ['Read', 'Reading', 'Read'], icon: 'globe', nothing: 'a web page', one: 'read a web page', many: 'read web pages' },
  { test: /\bGet-(?:Disk|Volume|Partition|PSDrive)\b|\blsblk\b|\bdf\s/i, verb: ['Checked', 'Checking', 'Check'], icon: 'hard-drive', nothing: 'the drives', one: 'checked the drives', many: 'checked the drives' },
  { test: /\bGet-PnpDevice\b|\bpnputil\b|Win32_PnPSignedDriver|\bdriverquery\b/i, verb: ['Checked', 'Checking', 'Check'], icon: 'cpu', nothing: 'the drivers', one: 'checked the drivers', many: 'checked the drivers' },
  { test: /\b(?:ping|ipconfig|ifconfig|netsh|nslookup|tracert|Test-NetConnection|Get-NetAdapter|Resolve-DnsName)\b/i, verb: ['Checked', 'Checking', 'Check'], icon: 'network', nothing: 'the network', one: 'checked the network', many: 'checked the network' },
  { test: /\b(?:Stop-Process|taskkill)\b|\bkill\s/i, verb: ['Closed', 'Closing', 'Close'], icon: 'power', after: /-Name\b/i, nothing: 'a program', one: 'closed a program', many: 'closed programs' },
  { test: /\bStart-Sleep\b|\bWait-(?:Process|Job)\b|^\s*sleep\s/i, verb: ['Waited', 'Waiting', 'Wait'], icon: 'activity', nothing: 'for it to finish', one: 'waited', many: 'waited' },
  { test: /\b(?:Get-CimInstance|Get-WmiObject|Get-ComputerInfo|systeminfo|Get-ItemProperty|Get-Process|Get-Service|tasklist|reg\s+query|uname)\b|--version\b|\bwhere(?:\.exe)?\s|\bGet-Command\b/i, verb: ['Checked', 'Checking', 'Check'], icon: 'cpu', nothing: 'the computer', one: 'checked the computer', many: 'checked the computer' },
  { test: /\bStart-Process\b|\bInvoke-Item\b|\bxdg-open\b|^\s*start\s/i, verb: ['Opened', 'Opening', 'Open'], icon: 'app-window', after: /\b(?:Start-Process|Invoke-Item|xdg-open|start)\b/i, nothing: 'a program', one: 'opened a program', many: 'opened programs' },
  { test: /\b(?:Get-Content|cat|type|head|tail|Get-FileHash)\b/i, verb: ['Read', 'Reading', 'Read'], icon: 'file-text', after: /\b(?:Get-Content|cat|type|head|tail|Get-FileHash)\b/i, nothing: 'a file', one: 'read a file', many: 'read files' },
  { test: /\b(?:Get-ChildItem|Get-Item|Test-Path|ls|dir|find|tree)\b/i, verb: ['Looked in', 'Looking in', 'Look in'], icon: 'folder-open', after: /\b(?:Get-ChildItem|Get-Item|Test-Path|ls|dir|find|tree)\b/i, nothing: 'the folders', one: 'looked in a folder', many: 'looked in folders' },
  { test: /\bgit\s+(?:status|diff|log|show)\b/i, verb: ['Reviewed', 'Reviewing', 'Review'], icon: 'git-branch', nothing: 'the changes', one: 'reviewed changes', many: 'reviewed changes' },
];

/** A command named "Verb-Noun" already says what it does, whatever it is: "Get-AudioDevice" checks the audio device. */
const VERBS: Readonly<Record<string, Verb>> = {
  get: ['Checked', 'Checking', 'Check'], test: ['Tested', 'Testing', 'Test'], set: ['Changed', 'Changing', 'Change'], update: ['Updated', 'Updating', 'Update'],
  new: ['Created', 'Creating', 'Create'], add: ['Added', 'Adding', 'Add'], remove: ['Removed', 'Removing', 'Remove'], enable: ['Turned on', 'Turning on', 'Turn on'],
  disable: ['Turned off', 'Turning off', 'Turn off'], start: ['Started', 'Starting', 'Start'], stop: ['Stopped', 'Stopping', 'Stop'], restart: ['Restarted', 'Restarting', 'Restart'],
  install: ['Installed', 'Installing', 'Install'], export: ['Exported', 'Exporting', 'Export'], import: ['Imported', 'Importing', 'Import'], convert: ['Converted', 'Converting', 'Convert'],
  send: ['Sent', 'Sending', 'Send'], save: ['Saved', 'Saving', 'Save'], search: ['Searched', 'Searching', 'Search'], measure: ['Measured', 'Measuring', 'Measure'],
  register: ['Set up', 'Setting up', 'Set up'], mount: ['Opened', 'Opening', 'Open'], dismount: ['Closed', 'Closing', 'Close'], clear: ['Cleared', 'Clearing', 'Clear'],
};

function cmdletStory(part: string): CommandStory | undefined {
  const found = /^([A-Za-z]+)-([A-Za-z]{3,})\b/.exec(part);
  const verb = found && VERBS[found[1]!.toLowerCase()];
  if (!verb) return undefined;
  const thing = found![2]!.replace(/^(?:Net|Win|Mp|Appx|Cim|Wmi)(?=[A-Z])/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  const phrase = `${verb[0].toLowerCase()} the ${thing}`;
  return story(verb, `the ${thing}`, 'terminal', phrase, phrase);
}

const story = ([did, doing, plain]: Verb, thing: string, icon: StepIconKey, one: string, many: string): CommandStory =>
  ({ did: `${did} ${thing}`, doing: `${doing} ${thing}`, failed: `${plain} ${thing} did not work`, icon, one, many });

export function describeCommand(command: string): CommandStory {
  const parts = command.split(/&&|\|\||[;\n|]/).map(part => part.trim()).filter(Boolean);
  // A script run with a named action says what it is doing by that name: "-Mode GetDrivers".
  const script = /(?:^|[\s\\/'"])([\w.-]+)\.(?:ps1|sh|py|mjs|js|bat|cmd)['"]?\s+[^;|\n]*?-{1,2}(?:Mode|Action|Task)\s+['"]?([A-Za-z]{3,30})\b/.exec(command);
  if (script) {
    const [, name, action] = script;
    const words = action!.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    return { did: `Ran ${name}: ${words}`, doing: `Running ${name}: ${words}`, failed: `${name}: ${words} did not work`, icon: 'wrench', one: `ran ${name}`, many: `ran ${name}` };
  }
  for (const rule of RULES) {
    const part = parts.find(value => rule.test.test(value)) ?? (rule.test.test(command) ? command : undefined);
    if (!part) continue;
    const thing = (rule.after ? objectOf(part, rule.after) : undefined) ?? rule.nothing ?? 'it';
    return story(rule.verb, thing, rule.icon, rule.one, rule.many);
  }
  for (const part of parts) { const told = cmdletStory(part); if (told) return told; }
  // Otherwise the program's own name, which still tells one step from another.
  const program = parts.map(part => named(part.match(WORDS)?.[0])).find(Boolean)?.replace(/\.(?:exe|cmd)$/i, '') ?? 'a script';
  return { did: `Ran ${program}`, doing: `Running ${program}`, failed: `${program} did not work`, icon: 'terminal', one: `ran ${program}`, many: `ran ${program}` };
}
