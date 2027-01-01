// frontend/src/lib/computer/detachedMain.ts
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// frontend/src/lib/computer/finish.ts
var DELIVERS = ["open", "window", "see", "read", "list", "copy", "move", "zip", "save_build", "save_attached", "transfer", "github", "skill", "pdf", "media", "model", "share", "clipboard", "app", "browser", "output", "kill", "info"];
var words = (text2) => new Set(text2.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
var alike = (a, b) => {
  const x = words(a), y = words(b);
  if (!x.size || !y.size) return a.trim() === b.trim();
  let both = 0;
  for (const word of x) if (y.has(word)) both += 1;
  return both / Math.min(x.size, y.size) >= 0.8;
};
var Results = class {
  constructor(began) {
    this.began = began;
    this.needs = [];
    /** Files seen on the disk, made or changed since the task began. */
    this.there = /* @__PURE__ */ new Map();
    this.wrong = [];
    this.rounds = 0;
    this.held = false;
    this.told = false;
    this.absent = /* @__PURE__ */ new Set();
  }
  want(needs) {
    if (!needs?.length || JSON.stringify(needs) === JSON.stringify(this.needs)) return;
    this.needs = needs;
    this.held = this.told = false;
  }
  /** Every file the person will receive. */
  paths() {
    return this.needs.flatMap((need) => need.path ?? []);
  }
  /** Files still to be looked for on the disk. */
  missing() {
    return this.needs.flatMap((need) => need.path && !this.there.has(need.path) ? [need.path] : []);
  }
  /** What the computer said about a file. One from before this task proves nothing about it. */
  found(path, file2) {
    if (file2?.done && file2.size !== void 0 && file2.size !== 0 && (file2.changed ?? 0) >= this.began - 2e3) this.there.set(path, file2.changed ?? 0);
    if (file2?.done) this.absent.delete(path);
    else this.absent.add(path);
  }
  /** Files that are not on the disk at all. An older file with that name is not one of them: the task may only have been to find it. */
  notThere() {
    return this.missing().filter((path) => this.absent.has(path));
  }
  /** Said once, when the last of the files appears and there is no picture to judge. */
  arrived() {
    if (this.told || !this.ready()) return "";
    this.told = true;
    return `
[Everything the person receives is now on the computer: ${this.names()}. If it is all they asked for and as good as a professional would hand over, finish in your next reply.]`;
  }
  names() {
    return this.needs.map((need) => need.path ?? need.what).join(", ");
  }
  /** Every file the person will receive is on the disk. Without a named file nothing can be said by code. */
  ready() {
    return this.needs.some((need) => need.path) && !this.missing().length;
  }
  /** What is shown with a picture once everything exists, so that the next reply decides instead of drifting on. */
  ask() {
    if (!this.ready()) return "";
    this.told = true;
    const named = this.wrong.length ? ` Last time you named as wrong: ${this.wrong.map((item) => `"${item}"`).join("; ")}. Say whether each is gone.` : "";
    return `
[Everything the person receives is on the computer: ${this.names()}.${named} Begin your reply with "check": {"right": true} when what they asked for is there, in order and as good as a professional would hand over, and finish in that same reply; or {"right": false, "wrong": ["..."]} with what is missing, faulty or below that standard, and go on.]`;
  }
  /** Takes in the model's judgement. Gives what to tell it when its next action does not follow from that judgement. */
  judge(check, tools) {
    if (!check) return void 0;
    if (!check.right) {
      const again = (check.wrong ?? []).filter((item) => this.wrong.some((old) => alike(old, item)));
      this.wrong = check.wrong ?? [];
      this.rounds += 1;
      this.held = false;
      return again.length && this.rounds > 1 ? `Still wrong after a correction: ${again.join("; ")}. The last way did not reach it. Measure or print the exact values behind it first, then change those.` : void 0;
    }
    this.wrong = [];
    if (!this.ready() || this.held || tools.every((tool) => DELIVERS.includes(tool))) return void 0;
    this.held = true;
    return `You said the result is right, and ${this.names()} ${this.needs.length > 1 ? "are" : "is"} on the computer. What you sent after that is being done. Go on only for something that makes the result better for the person; otherwise give the answer.`;
  }
};

// frontend/src/lib/computer/program.ts
var NAME = /\{\{\s*([\p{L}\p{N}_$.-]+)\s*\}\}/gu;
var printed = (value) => value !== null && typeof value === "object" && "exitCode" in value && typeof value.output === "string";
var text = (result) => result.output.replace(/[\r\n]+$/, "");
function look(path, known) {
  let value = known;
  for (const part of path.split(".")) {
    if (printed(value)) {
      if (part === "output") {
        value = text(value);
        continue;
      }
      if (!Object.hasOwn(value, part)) value = text(value);
    }
    if (typeof value === "string") try {
      value = JSON.parse(value);
    } catch {
    }
    if (value === null || typeof value !== "object" || !Object.hasOwn(value, part)) throw new Error(`"${path}" is not in the earlier results`);
    value = value[part];
  }
  return printed(value) ? text(value) : value;
}
function fill(value, known) {
  if (typeof value === "string") {
    const [whole] = value.matchAll(NAME);
    const ours = (path) => Object.hasOwn(known, path.split(".")[0]);
    if (whole && whole[0] === value.trim() && ours(whole[1])) return look(whole[1], known);
    return value.replace(NAME, (text2, path) => {
      if (!ours(path)) return text2;
      const found = look(path, known);
      return typeof found === "string" ? found : JSON.stringify(found);
    });
  }
  if (Array.isArray(value)) return value.map((item) => fill(item, known));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item, known)]));
  return value;
}
function quoting(before, posix) {
  if (/[#`\u2018-\u201f]|[@$]['"]|<<|\$[({]|--%/.test(before)) return "unknown";
  let quote = "";
  for (let at = 0; at < before.length; at += 1) {
    const char = before[at];
    if (posix && char === "\\" && quote !== "'") at += 1;
    else if (quote) {
      if (char === quote) quote = "";
    } else if (char === "'" || char === '"') quote = char;
  }
  return quote ? "inside" : "outside";
}
var PLAIN = /^[\p{L}\p{N} ._:\\/@+=,~-]*$/u;
var ONE = /^[\p{L}\p{N}_./\\][\p{L}\p{N}._:\\/+-]*$/u;
function fillCall(tool, args, known, posix = false) {
  if (tool !== "run" || typeof args.command !== "string") return fill(args, known);
  const { command, ...rest } = args;
  let text2 = "", last = 0;
  for (const match of command.matchAll(NAME)) {
    const path = match[1];
    if (!Object.hasOwn(known, path.split(".")[0])) continue;
    const found = look(path, known), value = typeof found === "string" ? found : JSON.stringify(found);
    let from = match.index, to = from + match[0].length;
    if (/['"]/.test(command[from - 1] ?? "") && command[to] === command[from - 1]) {
      from -= 1;
      to += 1;
    }
    const state = quoting(command.slice(0, from), posix);
    if (state === "outside" && /^[\s=(,]?$/.test(command[from - 1] ?? "") && /^[\s),;|]?$/.test(command[to] ?? "")) {
      if (args.on && /['\u2018-\u201b]/.test(value)) throw new Error(`"${path}" has a quote in it and cannot be used in a command on another computer; use a file action`);
      text2 += `${command.slice(last, from)}'${posix ? value.replace(/'/g, "'\\''") : value.replace(/['\u2018-\u201b]/g, "$&$&")}'`;
    } else {
      if (posix && value.includes("\\") || !(quoting(command.slice(0, match.index), posix) === "inside" ? PLAIN : ONE).test(value)) throw new Error(`"${path}" has characters that would change the command; use {{${path}}} as an argument of its own, outside quotes, and it is quoted for you`);
      text2 += `${command.slice(last, from)}${command.slice(from, match.index)}${value}${command.slice(match.index + match[0].length, to)}`;
    }
    last = to;
  }
  return { ...fill(rest, known), command: text2 + command.slice(last) };
}
function listed(value) {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      value = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    }
  }
  if (Array.isArray(value)) return value;
  const lists = value !== null && typeof value === "object" ? Object.values(value).filter(Array.isArray) : [];
  if (lists.length > 1) throw new Error('"each" was given a result with several lists: name the one to use, as in {{name.entries}}');
  return lists[0] ?? (value === void 0 || value === null ? [] : [value]);
}
function advance(lines, results, posix = false) {
  let rest = [...lines];
  while (rest.length) {
    const line = rest.shift();
    const known = { ...results, ...line.keep };
    if (!("each" in line)) return { call: { ...line, args: fillCall(line.tool, line.args ?? {}, known, posix) }, rest };
    const list = listed(fill(line.each, known));
    if (line.as) results[line.as] = [];
    rest = [...list.flatMap((item, index) => {
      const keep = { ...line.keep, item, index };
      return line.do.map((step, at) => ({ ...step, keep, ...line.as && at === line.do.length - 1 ? { into: line.as } : {} }));
    }), ...rest];
  }
  return { rest };
}

// frontend/src/lib/computer/sketch.ts
var looksSame = (before, after) => before.length === after.length && before.every((value, at) => Math.abs(value - after[at]) <= 6);

// frontend/src/lib/computer/fileLock.ts
var SENDS = /\b(git\s+push|deploy|publish|promote|update-traffic)\b/i;
function changedPaths(tool, args) {
  const named = tool === "write" || tool === "edit" || tool === "delete" ? [args.path] : tool === "move" ? [args.path, args.to] : tool === "copy" || tool === "zip" || tool === "unzip" ? [args.to] : [];
  if (tool === "run" && SENDS.test(String(args.command ?? ""))) named.push(`release:${String(args.cwd ?? "")}`);
  return [...new Set(named.flatMap((path) => typeof path === "string" && path ? [path.replace(/\\/g, "/").toLowerCase()] : []))].sort();
}
var browserLocks = () => typeof navigator === "undefined" ? void 0 : navigator.locks;
async function whileHolding(paths, signal, waiting, run, locks = browserLocks()) {
  const [path, ...rest] = paths;
  if (!path || !locks) return run();
  const name = "xroga-file:" + path;
  const next = () => whileHolding(rest, signal, waiting, run, locks);
  const now = await locks.request(name, { ifAvailable: true }, async (lock) => lock ? { value: await next() } : null);
  if (now) return now.value;
  waiting();
  return locks.request(name, { signal }, next);
}

// frontend/src/lib/terminal/stepLogos.ts
var APPS = [
  [/whatsapp/i, "whatsapp.com"],
  [/telegram/i, "telegram.org"],
  [/discord/i, "discord.com"],
  [/\bslack\b/i, "slack.com"],
  [/youtube/i, "youtube.com"],
  [/spotify/i, "spotify.com"],
  [/gmail/i, "mail.google.com"],
  [/\bchrome\b/i, "google.com"],
  [/outlook|\bexcel\b|powerpoint|microsoft word|\bteams\b/i, "microsoft.com"],
  [/visual studio code|vs ?code/i, "code.visualstudio.com"],
  [/\bfigma\b/i, "figma.com"],
  [/\bblender\b/i, "blender.org"],
  [/\bnotion\b/i, "notion.so"],
  [/\bzoom\b/i, "zoom.us"],
  [/photoshop|adobe/i, "adobe.com"],
  [/\bcanva\b/i, "canva.com"],
  [/\bclaude\b/i, "claude.ai"],
  [/chatgpt|openai/i, "openai.com"],
  [/github/i, "github.com"],
  [/vercel/i, "vercel.com"],
  [/supabase/i, "supabase.com"],
  [/cloudflare/i, "cloudflare.com"]
];
var NAMES = {
  "whatsapp.com": "WhatsApp",
  "telegram.org": "Telegram",
  "discord.com": "Discord",
  "slack.com": "Slack",
  "youtube.com": "YouTube",
  "spotify.com": "Spotify",
  "mail.google.com": "Gmail",
  "figma.com": "Figma",
  "blender.org": "Blender",
  "notion.so": "Notion",
  "zoom.us": "Zoom",
  "canva.com": "Canva",
  "claude.ai": "Claude",
  "openai.com": "ChatGPT",
  "github.com": "GitHub",
  "vercel.com": "Vercel",
  "supabase.com": "Supabase",
  "cloudflare.com": "Cloudflare"
};
function appNamed(text2) {
  const found = APPS.find(([name]) => name.test(text2));
  return found && NAMES[found[1]];
}

// frontend/src/lib/browserBuilder/lineChanges.ts
function lineChanges(before, now, around = 2) {
  const a = before.split("\n"), b = now.split("\n");
  let start = 0, end = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const x = a.slice(start, a.length - end), y = b.slice(start, b.length - end);
  const middle = [];
  if (x.length * y.length <= 4e6) {
    const width = y.length + 1, table = new Uint32Array((x.length + 1) * width);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) {
      table[i * width + j] = x[i] === y[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
    for (let i = 0, j = 0; i < x.length || j < y.length; ) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        middle.push({ mark: " ", text: x[i] });
        i++;
        j++;
      } else if (i < x.length && (j >= y.length || table[(i + 1) * width + j] >= table[i * width + j + 1])) middle.push({ mark: "-", text: x[i++] });
      else middle.push({ mark: "+", text: y[j++] });
    }
  } else middle.push(...x.map((text2) => ({ mark: "-", text: text2 })), ...y.map((text2) => ({ mark: "+", text: text2 })));
  const same = (text2) => ({ mark: " ", text: text2 });
  const all = [...a.slice(Math.max(0, start - around), start).map(same), ...middle, ...a.slice(a.length - end, a.length - end + around).map(same)];
  const near = all.map((_, index) => all.slice(Math.max(0, index - around), index + around + 1).some((line) => line.mark !== " "));
  const lines = all.flatMap((line, index) => near[index] ? [line] : near[index - 1] ? [same("\u2026")] : []);
  return { added: middle.filter((line) => line.mark === "+").length, removed: middle.filter((line) => line.mark === "-").length, lines };
}

// frontend/src/lib/terminal/stepIcons.ts
var STEP_ICON_KEYS = [
  "folder-open",
  "folder-plus",
  "folder-down",
  "file-text",
  "file-code",
  "file-search",
  "file-pen",
  "image",
  "video",
  "music",
  "copy",
  "move",
  "trash",
  "archive",
  "unarchive",
  "terminal",
  "app-window",
  "pointer",
  "keyboard",
  "clipboard",
  "monitor",
  "camera",
  "scan-text",
  "cpu",
  "activity",
  "sliders",
  "shield",
  "shield-alert",
  "download",
  "upload",
  "globe",
  "puzzle",
  "package",
  "network",
  "hard-drive",
  "power",
  "wrench",
  "git-branch",
  "code",
  "cog",
  "search",
  "database",
  "plug",
  "rocket",
  "mail",
  "calendar"
];
var KEYS = new Set(STEP_ICON_KEYS);
var CODE = /\.(?:ts|tsx|js|jsx|mjs|py|rb|go|rs|java|cs|cpp|c|h|php|sh|ps1|bat|cmd|json|ya?ml|toml|html?|css|scss|sql|xml)$/i;
var PICTURE = /\.(?:png|jpe?g|gif|webp|bmp|svg|ico|heic)$/i;
var MOVIE = /\.(?:mp4|mov|mkv|avi|webm|wmv)$/i;
var SOUND = /\.(?:mp3|wav|flac|m4a|ogg|aac)$/i;
var PROGRAM = /\.(?:exe|msi|msix|appx|bat|cmd|lnk|app|dmg|deb|rpm)$/i;
var PACKED = /\.(?:zip|7z|rar|tar|gz|tgz)$/i;
function iconForFile(name) {
  if (PICTURE.test(name)) return "image";
  if (MOVIE.test(name)) return "video";
  if (SOUND.test(name)) return "music";
  if (PACKED.test(name)) return "archive";
  if (PROGRAM.test(name)) return "app-window";
  if (CODE.test(name)) return "file-code";
  return "file-text";
}
function iconForTarget(target) {
  if (/^https?:\/\//i.test(target)) return "globe";
  if (/^mailto:/i.test(target)) return "mail";
  if (/^ms-settings:|^control(?:\.exe)?\b/i.test(target)) return "cog";
  if (/[\\/]$/.test(target) || !/\.[a-z0-9]{1,5}$/i.test(target)) return /^[\w-]+$/.test(target) ? "app-window" : "folder-open";
  return iconForFile(target);
}
var COMMAND_ICONS = [
  [/\b(?:winget|choco|scoop|apt(?:-get)?|dnf|yum|brew|pacman|snap|flatpak|msiexec|pip3?\s+install|npm\s+(?:i|install)|install-package|add-appxpackage)\b/i, "package"],
  [/\b(?:get-mp\w*|start-mpscan|mpcmdrun|defender|clamscan|windows security|get-mppreference|add-mppreference|set-mppreference|virus|malware|antivirus)\b/i, "shield"],
  [/\b(?:pnputil|get-pnpdevice|driver|devmgmt|gpu|nvidia|amd|intel\s+graphics|get-wmiobject\s+win32_videocontroller)\b/i, "cpu"],
  [/\b(?:ping|ipconfig|ifconfig|netsh|nslookup|tracert|traceroute|test-netconnection|get-netadapter|resolve-dnsname|nmcli|wifi|wlan)\b/i, "network"],
  [/\b(?:curl|wget|invoke-webrequest|invoke-restmethod|iwr|irm)\b/i, "download"],
  [/\b(?:sfc|dism|chkdsk|checkpoint-computer|restore|repair|wmic\s+recoveros|bcdedit|scannow)\b/i, "wrench"],
  [/\b(?:get-process|tasklist|stop-process|taskkill|get-counter|typeperf|wmic\s+cpu|top|htop|ps\s+aux)\b/i, "activity"],
  [/\b(?:get-volume|get-psdrive|get-disk|diskpart|optimize-volume|cleanmgr|df\s|du\s|diskutil|lsblk|fsutil|storage)\b/i, "hard-drive"],
  [/\b(?:get-service|set-service|restart-service|start-service|stop-service|sc\.exe|systemctl|launchctl|schtasks|get-scheduledtask)\b/i, "cog"],
  [/\b(?:reg\s+(?:query|add|delete)|get-itemproperty|set-itemproperty|new-itemproperty|hklm:|hkcu:|defaults\s+(?:read|write)|gsettings)\b/i, "sliders"],
  [/\b(?:git|gh)\s/i, "git-branch"],
  [/\b(?:python3?|node|npx?|tsc|dotnet|cargo|go\s+(?:run|build|test)|java|javac|mvn|gradle|make)\b/i, "code"],
  [/\b(?:remove-item|rm\s|del\s|erase|rmdir|rd\s)\b/i, "trash"],
  [/\b(?:copy-item|cp\s|xcopy|robocopy)\b/i, "copy"],
  [/\b(?:move-item|mv\s)\b/i, "move"],
  [/\b(?:compress-archive|expand-archive|tar\s|zip\s|unzip\s)\b/i, "archive"],
  [/\b(?:get-childitem|dir\s|ls\s|find\s|where\.exe|get-content|cat\s|type\s)\b/i, "folder-open"],
  [/\b(?:set-clipboard|get-clipboard|pbcopy|pbpaste|xclip)\b/i, "clipboard"],
  [/\b(?:start-process|start\s|open\s|xdg-open|invoke-item)\b/i, "app-window"]
];
function iconForCommand(command) {
  for (const [pattern, icon] of COMMAND_ICONS) if (pattern.test(command)) return icon;
  return "terminal";
}

// frontend/src/lib/computer/narration.ts
var added = (text2, mark) => String(text2 ?? "").replace(/\n$/, "").split("\n").map((line) => mark + line).join("\n");
function stepEvidence(tool, args, result, error) {
  const got = result && typeof result === "object" ? result : {};
  if (tool === "run" || tool === "output" || tool === "input") {
    const output = error ?? (typeof result === "string" ? result : typeof got.output === "string" ? got.output : "");
    const command = tool === "run" ? String(args.command ?? "") : tool === "input" ? String(args.text ?? "") : "";
    return { command: command.slice(0, 1e3) || void 0, output: output.slice(-6e3) || void 0, exitCode: typeof got.exitCode === "number" ? got.exitCode : void 0 };
  }
  if (error) return { output: error.slice(-2e3) };
  const file2 = String(args.path ?? "").slice(0, 400);
  if (tool === "write") return { file: file2, diff: added(args.text, "+").slice(0, 4e3), added: String(args.text ?? "").replace(/\n$/, "").split("\n").length, removed: 0 };
  if (tool === "edit") {
    const change = lineChanges(String(args.old ?? ""), String(args.new ?? ""));
    return { file: file2, diff: change.lines.map((line) => line.mark + line.text).join("\n").slice(0, 4e3), added: change.added, removed: change.removed };
  }
  return void 0;
}
var base = (value) => {
  const text2 = String(value ?? "").replace(/[\\/]+$/, "");
  const last = text2.split(/[\\/]/).pop() ?? "";
  return (last || text2 || "this folder").slice(0, 60);
};
var clip = (text2, length) => {
  const flat = text2.replace(/\s+/g, " ").trim();
  return flat.length > length ? `${flat.slice(0, length - 1).trimEnd()}\u2026` : flat;
};
function stepLabel(tool, args, say) {
  const target = base(args.path ?? args.target);
  let label;
  switch (tool) {
    case "computers":
      label = { doing: "Checking your computers", did: "Checked your computers", kind: "read", icon: "hard-drive" };
      break;
    case "list":
      label = { doing: `Opening ${target}`, did: `Looked in ${target}`, kind: "read", icon: "folder-open" };
      break;
    case "read":
      label = { doing: `Reading ${target}`, did: `Read ${target}`, kind: "read", icon: iconForFile(String(args.path ?? "")) };
      break;
    case "search":
      label = { doing: `Searching ${target}`, did: `Searched ${target}`, kind: "read", icon: "file-search" };
      break;
    case "largest":
      label = { doing: `Measuring ${target}`, did: `Measured ${target}`, kind: "read", icon: "hard-drive" };
      break;
    case "duplicates":
      label = { doing: `Looking for duplicates in ${target}`, did: `Checked ${target} for duplicates`, kind: "read", icon: "copy" };
      break;
    case "info":
    case "selfcheck":
    case "processes":
    case "registry":
    case "displays":
      label = { doing: "Checking this computer", did: "Checked this computer", kind: "check", icon: tool === "processes" ? "activity" : tool === "registry" ? "sliders" : tool === "displays" ? "monitor" : tool === "selfcheck" ? "shield" : "cpu" };
      break;
    case "run": {
      const command = clip(String(args.command ?? ""), 48);
      label = { doing: command ? `Running ${command}` : "Running a command", did: command ? `Ran ${command}` : "Ran a command", kind: "command", icon: iconForCommand(String(args.command ?? "")) };
      break;
    }
    case "open":
      label = { doing: `Opening ${target}`, did: `Opened ${target}`, kind: "command", icon: iconForTarget(String(args.target ?? "")) };
      break;
    case "endprocess":
      label = { doing: `Stopping ${clip(String(args.name ?? "a program"), 40)}`, did: `Stopped ${clip(String(args.name ?? "a program"), 40)}`, kind: "command", icon: "power" };
      break;
    case "write":
    case "edit":
      label = { doing: `Writing ${target}`, did: `Wrote ${target}`, kind: "change", icon: "file-pen" };
      break;
    case "mkdir":
      label = { doing: `Making the folder ${target}`, did: `Made the folder ${target}`, kind: "change", icon: "folder-plus" };
      break;
    case "copy":
      label = { doing: `Copying ${target}`, did: `Copied ${target}`, kind: "change", icon: "copy" };
      break;
    case "move":
      label = { doing: `Moving ${target}`, did: `Moved ${target}`, kind: "change", icon: "move" };
      break;
    case "zip":
      label = { doing: `Zipping ${target}`, did: `Zipped ${target}`, kind: "change", icon: "archive" };
      break;
    case "unzip":
      label = { doing: `Unzipping ${target}`, did: `Unzipped ${target}`, kind: "change", icon: "unarchive" };
      break;
    case "delete":
      label = { doing: `Deleting ${target}`, did: `Deleted ${target}`, kind: "change", icon: "trash" };
      break;
    case "undo":
      label = { doing: "Putting a change back", did: "Put a change back", kind: "change", icon: "file-pen" };
      break;
    case "cover":
      label = { doing: "Covering part of the screen", did: "Covered part of the screen", kind: "change", icon: "cog" };
      break;
    case "share":
      label = { doing: "Sharing to your other device", did: "Shared to your other device", kind: "change", icon: "cog" };
      break;
    case "transfer": {
      const receiving = args.send === void 0;
      label = { doing: receiving ? "Getting a file sent from your other computer" : "Sending a file to your other computer", did: receiving ? "Checked files sent from your other computer" : "Sent a file to your other computer", kind: "change", icon: "cog" };
      break;
    }
    case "layout":
      label = { doing: "Arranging windows", did: "Arranged windows", kind: "drive", icon: "cog" };
      break;
    case "save_attached": {
      const file2 = base(args.name);
      label = { doing: `Putting ${file2} on this computer`, did: `Put ${file2} on this computer`, kind: "change", icon: "folder-down" };
      break;
    }
    case "see":
    case "table":
    case "screen":
    case "windows":
    case "ocr":
    case "look":
    case "record":
      label = { doing: "Looking at the screen", did: "Looked at the screen", kind: "look", icon: tool === "ocr" || tool === "look" ? "scan-text" : tool === "record" ? "video" : tool === "see" ? "camera" : tool === "windows" ? "app-window" : "monitor" };
      break;
    case "click":
    case "type":
    case "keys":
    case "mouse":
    case "window":
    case "clipboard":
    case "input":
    case "wait":
      label = { doing: "Working in the window", did: "Worked in the window", kind: "drive", icon: tool === "type" || tool === "keys" || tool === "input" ? "keyboard" : tool === "clipboard" ? "clipboard" : tool === "window" || tool === "wait" ? "app-window" : "pointer" };
      break;
    case "browser":
      label = { doing: "Handing a web job to the browser", did: "Browser did the web job", kind: "browser", icon: "globe" };
      break;
    case "app": {
      const named = appNamed(String(args.task ?? "")) ?? "your apps";
      label = { doing: `Using ${named}`, did: `Used ${named}`, kind: "app", icon: "plug" };
      break;
    }
    case "build":
      label = { doing: "Building it", did: "Built it", kind: "make", icon: "code" };
      break;
    case "skill":
      label = [args.ask].flat().some((line) => /^\s*web\s*:/i.test(String(line ?? ""))) ? { doing: "Searching the web", did: "Searched the web", kind: "read", icon: "search" } : args.ask ? { doing: "Looking up current documentation", did: "Looked up current documentation", kind: "read", icon: "file-text" } : { doing: "Reading a published method", did: "Read a published method", kind: "read", icon: "file-text" };
      break;
    case "pdf":
      label = { doing: "Working on the PDF", did: "Worked on the PDF", kind: "change", icon: "file-text" };
      break;
    case "media":
      label = Array.isArray(args.jobs) && args.jobs.length ? { doing: "Editing the video, sound or pictures", did: "Edited the video, sound or pictures", kind: "change", icon: "video" } : { doing: "Watching the video", did: "Watched the video", kind: "look", icon: "video" };
      break;
    case "model":
      label = args.name || args.keep ? { doing: "Working on the 3D model", did: "Worked on the 3D model", kind: "change", icon: "cog" } : { doing: "Measuring the 3D model", did: "Measured the 3D model", kind: "read", icon: "cog" };
      break;
    case "github": {
      const project = base(args.from);
      label = { doing: `Preparing ${project} for your GitHub`, did: `Prepared ${project} for your GitHub`, kind: "build", icon: "folder-down" };
      break;
    }
    case "save_build":
      label = { doing: "Saving the project on this computer", did: "Saved the project on this computer", kind: "build", icon: "folder-down" };
      break;
    case "output":
      label = { doing: "Waiting for the command to finish", did: "Read the command output", kind: "command", icon: "cog" };
      break;
    default:
      label = { doing: `Working (${tool})`, did: `Worked (${tool})`, kind: "other", icon: "cog" };
  }
  if (tool === "see" && args.path) label = { doing: `Looking at ${target}`, did: `Looked at ${target}`, kind: "look", icon: "camera" };
  const spoken = (say ?? "").replace(/\s+/g, " ").trim().replace(/[.:]$/, "");
  return spoken && spoken.length <= 80 ? { ...label, doing: spoken } : label;
}

// frontend/src/lib/computer/measure.ts
var PLACES = 12;
var ROOM = 4e3;
function placesOf(named) {
  const found = /* @__PURE__ */ new Set();
  for (const text2 of named) {
    if (typeof text2 !== "string") continue;
    const whole = /^(?:[a-z]:[\\/]|\/)[^\r\n'"<>|]*$/i.test(text2) && !/[;&]/.test(text2) ? [text2] : [...text2.matchAll(/(['"])((?:[a-z]:[\\/]|\/)(?:(?!\1)[^\r\n]|\1\1)*)\1|(?:^|[\s=(,])((?:[a-z]:[\\/]|\/(?=\w))[^\s'"<>|;,)]+)/gi)].map((match) => match[2]?.replaceAll(match[1].repeat(2), match[1]) ?? match[3]);
    for (const path of whole) {
      const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
      found.add(/\.\w{1,6}$/.test(path.slice(cut + 1)) ? path.slice(0, Math.max(cut, path[1] === ":" ? 3 : 1)) : path);
    }
  }
  return [...found].slice(0, PLACES);
}
function linesOf(output) {
  const lines = output.split(/\r?\n/).filter((line) => line.startsWith("CHECK "));
  const last = lines.findLast((line) => line.startsWith("CHECK RESULT "));
  return last && `${lines.filter((line) => line !== last).join("\n").slice(0, ROOM)}
${last}`.trim();
}
var faultsIn = (lines) => /^CHECK RESULT .+: \d+ open/m.test(lines);

// frontend/src/lib/computer/history.ts
function plainStep(tool, args) {
  if (tool === "run") return "Ran a command";
  if (tool === "endprocess") return "Stopped a program";
  if (tool === "open" && /^[a-z][\w+.-]*:\/\//i.test(String(args.target ?? ""))) return "Opened a web page";
  return stepLabel(tool, args).did.replace(/\s+/g, " ").slice(0, 200);
}

// frontend/src/lib/computer/proof.ts
var CHANGES = ["write", "edit", "mkdir", "move", "copy", "zip", "unzip", "delete", "record", "save_build", "undo"];
var MAY_CHANGE = ["run", "input", "kill", "open", "click", "type", "keys", "mouse", "window", "clipboard", "endprocess", "browser"];
var ONLY_READ = ["info", "list", "read", "search", "largest", "duplicates", "output", "windows", "screen", "look", "see", "ocr", "displays", "selfcheck", "registry", "document", "processes", "wait"];
var PATH = /(?:\b[A-Za-z]:\\|~[\\/])[^\s`'"<>|*?,;()]+/g;
var done = (turns) => turns.filter((turn) => !turn.result.startsWith("Failed:")).map((turn) => turn.tool === "table" ? { ...turn, tool: turn.args.row === void 0 ? "screen" : "type" } : turn);
var plain = (text2) => text2.toLowerCase().replace(/\\+/g, "/");
function unproven(answer, turns) {
  const seen = plain(done(turns).map((turn) => `${JSON.stringify(turn.args)} ${turn.result}`).join(" "));
  return [...new Set(answer.match(PATH) ?? [])].map((path) => path.replace(/[.:!\\/]+$/, "")).filter((path) => {
    const name = plain(path).split("/").pop();
    return name.length > 1 && !seen.includes(name);
  });
}
function unchanged(turns, answer = "") {
  const ran = done(turns);
  return !ran.some((turn) => CHANGES.includes(turn.tool) || MAY_CHANGE.includes(turn.tool)) && (ran.some((turn) => !ONLY_READ.includes(turn.tool)) || answer.search(PATH) >= 0);
}
function unread(turns) {
  const ran = turns.filter((turn) => !turn.result.startsWith("Failed:"));
  const entry = ran.findLastIndex((turn) => (turn.tool === "type" || turn.tool === "table" && turn.args.row !== void 0) && !turn.result.includes('"verified":true'));
  return entry >= 0 && !ran.slice(entry + 1).some((turn) => ["screen", "look", "see", "ocr", "read", "search", "document", "browser", "app"].includes(turn.tool) || turn.tool === "table" && turn.args.row === void 0);
}
function unsettled(turns) {
  const last = /* @__PURE__ */ new Map();
  for (const turn of turns) {
    if (turn.tool === "info") continue;
    for (const [, name, count] of turn.result.matchAll(/CHECK RESULT ([^\n\r"]{1,200}?): (\d+|nothing) open/g)) {
      if (/\.blend$/i.test(name)) last.delete("scene");
      last.set(name, Number(count) || 0);
    }
  }
  return [...last].filter(([, count]) => count > 0).map(([name, count]) => `${name} (${count})`);
}
var SAYS_SO = [...CHANGES, "run", "output", "open", "info", "list", "read", "search", "largest", "duplicates", "processes"];
var PRINTED_ERROR = /FullyQualifiedErrorId|CategoryInfo\s*:|Traceback \(most recent call last\)/;
function provenAhead(answer, steps, made) {
  const ran = steps.filter((turn) => turn.tool !== "info" || !turn.result.startsWith("Failed:"));
  return ran.length === steps.length && ran.every((turn) => SAYS_SO.includes(turn.tool) && !turn.result.startsWith("Failed:") && !PRINTED_ERROR.test(turn.result) && !/"exit(?:Code)?":\s*(?:-?[1-9]|null)|"running":true|"verified":false|"changed":\[\]|"alreadyDone"/.test(turn.result)) && ran.some((turn) => CHANGES.includes(turn.tool) || turn.tool === "run") && (made || !ran.some((turn) => turn.tool === "run" || turn.tool === "output")) && !/\{\{[^{}]*\}\}/.test(answer);
}
var NOTHING_CHANGED = "{shield} Xroga\u2019s own record: No file was saved or changed on your computer in this task.";

// frontend/src/lib/computer/agent.ts
var MORE_PICTURES = 5;
var EARLIER_LOOKS = 3;
var STEP_WAITS = [1e3, 3e3, 8e3, 15e3, 3e4];
var FINAL_STATUS = [400, 401, 402, 403, 404, 413, 422];
var BADGES = { complete: "{=\u2713 Completed green}", partial: "{=Partly done orange}", blocked: "{=Blocked red}" };
var MAY_REPEAT = ["output", "wait"];
var STUCK_WARN = 6;
var STUCK_REPORT = 10;
var STUCK_END = 16;
var baseName = (path) => path.split(/[\\/]/).pop() || path;
var FILE_CHANGES = ["write", "edit", "move", "copy", "delete", "undo", "unzip"];
var SAME_PICTURE = "This picture looks the same as the last time";
var LOOKS = /^(info|list|read|search|largest|duplicates|processes|displays)$/;
var FIRST_WAIT_MS = 6e4;
var LONGEST_WAIT_MS = 6e5;
var QUICK_MS = 25e3;
var PARTS_MS = 8e3;
var STANDS_MS = 2e3;
var unheld = (name, args) => name === "run" ? { ...args, waitMs: 500 } : name === "output" ? { ...args, waitMs: 0 } : name === "wait" ? { ...args, seconds: 1 } : args;
var ASKS = /(\?|\[[yYnNaA](\/[yYnNaA])+\]|(password|continue|choice|name)\s*:)\s*$/i;
var SPECIALISTS = ["build", "app", "browser"];
var sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal.aborted) return reject(signal.reason);
  const stop = () => {
    clearTimeout(timer);
    reject(signal.reason);
  };
  const timer = setTimeout(() => {
    signal.removeEventListener("abort", stop);
    resolve();
  }, ms);
  signal.addEventListener("abort", stop, { once: true });
});
var UNUSABLE = 'Your last replies could not be read, so nothing in them was done. Send the next step alone, as one short JSON object: {"tool": ..., "args": ...}. A long text goes into a file in parts (write, then write with "append": true).';
var STEP_MS = 12e5;
async function askStep(deps, turns, signal, picture, limit = STEP_MS, clock, others) {
  let unusable = 0, unfunded = 0, broken = 0;
  for (let attempt = 0; ; attempt += 1) {
    const own = new AbortController();
    const stop = () => own.abort(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      own.abort();
    }, limit);
    try {
      return await deps.step(trimHistory(unusable >= 2 ? [...turns, { tool: "info", args: {}, result: UNUSABLE }] : turns), own.signal, picture, clock, others, broken);
    } catch (caught) {
      signal.throwIfAborted();
      const error = late ? Object.assign(new Error("The step took too long to answer."), { status: 504 }) : caught;
      const status = error.status ?? 0;
      if (FINAL_STATUS.includes(status) && !(status === 402 && (unfunded += 1) <= 2)) throw error;
      if (/nothing usable/i.test(error instanceof Error ? error.message : "") && (unusable += 1) >= 8) throw error;
      if (status >= 500 && !/nothing usable/i.test(error instanceof Error ? error.message : "")) broken += 1;
      const wait = status === 402 ? unfunded * 5e3 : STEP_WAITS[Math.min(attempt, STEP_WAITS.length - 1)];
      deps.onProgress?.({ phase: "waiting", what: "connection" });
      await (deps.pause ?? sleep)(wait, signal);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }
  }
}
var KEPT_TURNS = 300;
var RESULT_CHARS = 59e3;
var HISTORY_CHARS = 16e4;
function describeCall(name, args) {
  if (args.again === true) {
    const { again, ...rest } = args;
    return `${describeCall(name, rest)} (this was already done once in this task)`;
  }
  const path = String(args.path ?? "");
  if (name === "computers") return args.action === "remove" ? `Stop reaching "${String(args.name ?? "")}" over the internet` : `Let your Xroga account reach this computer over the internet as "${String(args.name ?? "")}"`;
  if (typeof args.on === "string" && args.on) {
    const { on, ...rest } = args;
    return `On ${on}: ${describeCall(name, rest)}`;
  }
  if (name === "edit" && Number(args.changes) > 1) return `Edit ${path} (${Number(args.changes)} changes)`;
  if (name === "open") return `Open: ${String(args.target ?? "")}${args.args ? ` with arguments: ${String(args.args)}` : ""}`;
  if (name === "run") return `${args.admin === true ? "Run as administrator" : "Run"}: ${String(args.command ?? "")}${args.download ? ` (this downloads ${String(args.download)})` : ""}`;
  if (name === "type") return `Type into ${String(args.window ?? "")}: ${String(args.text ?? "")}`;
  if (name === "keys") return `Press ${String(args.keys ?? "")} in ${String(args.window ?? "")}`;
  if (name === "click") {
    const where = args.window ? ` in ${String(args.window)}` : "";
    if (Array.isArray(args.names)) return `Click ${args.names.map((one) => `"${String(one)}"`).join(", ")}${where}`;
    if (args.menu) return `Choose the menu ${String(args.menu)}${where}`;
    const state = args.state ? ` to ${String(args.state)}` : "";
    return args.id !== void 0 ? `Click "${String(args.name ?? "")}" (control ${String(args.id)})${state}` : `${state ? "Set" : "Click"} "${String(args.name ?? "")}"${state}${where}`;
  }
  if (name === "table") return args.row === void 0 ? `Read the table in ${String(args.window ?? "")}` : `Set row ${String(args.row)}, column ${String(args.column ?? "")} to "${String(args.text ?? "")}" in ${String(args.window ?? "")}`;
  if (name === "screen") return `Look at the window ${String(args.window ?? "")}`;
  if (name === "windows") return "Look at the open windows";
  if (name === "mouse") return `Mouse ${String(args.action ?? "click")} in ${String(args.window ?? "")} at ${args.id !== void 0 ? `control ${String(args.id)}` : `${String(args.x ?? args.px)}, ${String(args.y ?? args.py)}`}${args.action === "drag" ? Array.isArray(args.path) ? ` through ${args.path.length} places` : ` to ${args.toId !== void 0 ? `control ${String(args.toId)}` : `${String(args.toX ?? args.toPx)}, ${String(args.toY ?? args.toPy)}`}` : ""}`;
  if (name === "look") return `Read what the window ${String(args.window ?? "")} shows (fetches the Pointframe reader, 54 MB, the first time)`;
  if (name === "input") return `Answer the running command: ${String(args.text ?? "")}`;
  if (name === "record") return `Record the screen for ${String(args.seconds ?? "?")} seconds${args.path ? ` into ${String(args.path)}` : " (saved in Videos)"}`;
  if (name === "ocr") return args.window ? `Read the text in the window ${String(args.window)}` : "Read the text on the screen";
  if (name === "displays") return "Look at the attached screens";
  if (name === "selfcheck") return "Check what this computer can do";
  if (name === "browser") return `Hand to the browser: ${String(args.task ?? "").slice(0, 400)}${typeof args.url === "string" ? ` (${args.url.slice(0, 200)})` : ""}`;
  if (name === "skill" && args.ask) return `Look up ${[args.ask].flat().map(String).join("; ")}`;
  if (name === "skill") return `Look up a published method${args.find ? `: ${String(args.find)}` : ""}`;
  if (name === "media") {
    const files = Object.values(args.files && typeof args.files === "object" ? args.files : {}).map(String).join(", "), jobs = Array.isArray(args.jobs) ? args.jobs.length : 0;
    return jobs ? `Make ${jobs === 1 ? "a new file" : `${jobs} new files`}${files ? ` from ${files}` : ""}` : `Look at ${files || "a video"}`;
  }
  if (name === "model") return `${args.name || args.keep ? "Make a new GLB from" : "Measure the 3D model"} ${path}`;
  if (name === "pdf") return `Make new files from ${Object.values(args.files && typeof args.files === "object" ? args.files : {}).map(String).join(", ") || "a PDF"}`;
  if (name === "github") return `Prepare ${String(args.from ?? "the project")} for your GitHub`;
  if (name === "app") return `Use your apps: ${String(args.task ?? "").slice(0, 400)}`;
  if (name === "build") return `Build: ${String(args.task ?? "").slice(0, 400)}`;
  if (name === "save_build") return `Save the built project to ${String(args.to ?? "a folder")}`;
  if (name === "registry") return `Read the registry key ${String(args.path ?? "")}`;
  if (name === "save_attached") return `Save the attached file ${String(args.name ?? "")} to ${String(args.to ?? "Downloads")}`;
  if (name === "see" && args.path) return `Look at the picture ${path}`;
  if (name === "see") return args.window ? `Take a picture of the window ${String(args.window)}` : "Take a picture of the screen";
  if (name === "copy") return `Copy ${path} to ${String(args.to ?? "")}`;
  if (name === "zip") return `Zip ${path} into ${String(args.to ?? "")}`;
  if (name === "unzip") return `Unzip ${path} into ${String(args.to ?? "")}`;
  if (name === "processes") return "Look at the running programs";
  if (name === "endprocess") return `Force "${String(args.name ?? "")}" to stop (unsaved work in it is lost)`;
  if (name === "clipboard") return args.text === void 0 ? "Read the clipboard" : `Put on the clipboard: ${String(args.text)}`;
  if (name === "undo") return args.list ? "List the changes that can be undone" : `Undo the last ${Number(args.count) > 1 ? `${Number(args.count)} file changes` : "file change"}`;
  if (name === "cover") return args.off ? "Remove the screen covers" : args.window ? `Cover the window ${String(args.window)}` : args.width ? "Cover part of the screen" : "Cover the whole screen";
  if (name === "share") return args.off ? "Stop sharing files on the network" : `Share ${String(args.path ?? "")} with other devices on your network`;
  if (name === "transfer") return args.send !== void 0 ? `Send ${String(args.send)} over the internet to your other computers` : args.get !== void 0 ? `Get ${String(args.get)} sent from your other computer` : args.remove !== void 0 ? `Remove the sent file ${String(args.remove)}` : "List the files waiting to be fetched";
  if (name === "layout") return args.save ? `Remember where the windows are as ${String(args.save)}` : args.apply ? `Put the windows back as in ${String(args.apply)}` : args.forget ? `Forget the window layout ${String(args.forget)}` : "List the saved window layouts";
  if (name === "window") return `${String(args.action ?? "")} the window ${String(args.window ?? "")}`;
  if (name === "wait") return `Wait for ${args.usb ? "the USB drive" : String(args.window ?? args.process ?? args.path ?? "")}`;
  if (name === "move") return `Move ${path} to ${String(args.to ?? "")}`;
  const verbs = { info: "Look at this computer", list: "Open", read: "Read", search: "Search", largest: "Measure", duplicates: "Find duplicates in", write: "Write", edit: "Edit", mkdir: "Create folder", document: "Read", delete: "Delete (to Recycle Bin)", output: "Check the running command", kill: "Stop the running command" };
  return `${verbs[name] ?? name} ${path}`.trim();
}
var handles = (args) => Object.fromEntries(["path", "to", "command", "window", "name", "id", "target", "url", "find", "from"].filter((key) => args[key] !== void 0).map((key) => [key, typeof args[key] === "string" ? args[key].slice(0, 200) : args[key]]));
var LEDGER = "Earlier steps, done and left out of this list to fit:";
var isLedger = (turn) => turn.tool === "info" && turn.result.startsWith(LEDGER);
var LEDGER_LINES = 400;
var SAME_AS_ABOVE = "[The same result as the last time this was done, above.]";
function spareCopies(turns) {
  const known = /* @__PURE__ */ new Map();
  const found = [];
  for (const turn of turns) {
    if (FILE_CHANGES.includes(turn.tool)) {
      known.clear();
      continue;
    }
    if (turn.result.length < 400 || turn.tool === "see" || turn.tool === "info" || SPECIALISTS.includes(turn.tool) || /^Failed:|"exit(?:Code)?":\s*-?[1-9]/.test(turn.result)) continue;
    const call = JSON.stringify([turn.tool, turn.args]), plain2 = turn.result.replace(/\n\[(?:This exact call|The same call|Many steps have|Xroga has pointed)[^\]]*\]/g, "");
    const before = known.get(call);
    if (!before || before.result !== plain2) {
      const one = { first: turn, newest: turn, result: plain2 };
      known.set(call, one);
      continue;
    }
    if (before.newest === before.first) found.push(before);
    before.newest = turn;
    turn.result = SAME_AS_ABOVE + turn.result.slice(plain2.length);
  }
  return found;
}
function trimHistory(turns, limit = HISTORY_CHARS) {
  const earlier = turns.find(isLedger)?.result.split("\n").slice(1) ?? [];
  const body = turns.filter((turn) => !isLedger(turn));
  const out = body.slice(0, Math.max(0, body.length - KEPT_TURNS));
  const noted = [...earlier, ...out.map((turn) => `${turn.tool} ${JSON.stringify(handles(turn.args)).slice(0, 160)} ${/^Failed:/.test(turn.result) ? "failed" : "ok"}`)];
  const lines = noted.slice(-LEDGER_LINES);
  const kept = body.slice(-KEPT_TURNS).map((turn) => ({ ...turn }));
  const whole = spareCopies(kept);
  const size = (turn) => turn.result.length + JSON.stringify(turn.args).length;
  const total = kept.reduce((sum, turn) => sum + size(turn), 0);
  const spare = Math.max(1, Math.round(limit * 0.3));
  let cut = total > limit ? Math.ceil((total - limit) / spare) * spare : 0;
  const shortened = /* @__PURE__ */ new Set();
  for (let i = 0; i < kept.length - 2 && cut > 0; i += 1) {
    const turn = kept[i];
    const before = size(turn), told = turn.result;
    turn.result = turn.result.length <= 900 ? turn.result : `${turn.result.slice(0, 400)}
[middle left out; run the tool again if you need it]
${turn.result.slice(-400)}`;
    if (JSON.stringify(turn.args).length > 600) turn.args = { ...handles(turn.args), note: "arguments shortened" };
    if (turn.result !== told) shortened.add(turn);
    cut -= before - size(turn);
  }
  for (const { first, newest, result } of whole) if (shortened.has(first)) newest.result = result;
  if (!lines.length) return kept;
  const more = noted.length - lines.length;
  return [{ tool: "info", args: {}, result: `${LEDGER}
${more > 0 ? `(${more} still earlier steps not listed)
` : ""}${lines.join("\n")}` }, ...kept];
}
var sameStep = (name, args = {}) => JSON.stringify([name, Object.keys(args).filter((key) => key !== "say").sort().map((key) => [key, args[key]])]);
function receiptsFrom(turns) {
  const found = /* @__PURE__ */ new Map();
  for (const turn of turns) {
    if (!SPECIALISTS.includes(turn.tool) || turn.result.startsWith("Failed:")) continue;
    if (turn.args.note === "arguments shortened") continue;
    let result = turn.result;
    try {
      result = JSON.parse(turn.result);
    } catch {
    }
    found.set(JSON.stringify([turn.tool, turn.args]), result);
  }
  return found;
}
var RECEIVES = "What the person will receive: ";
async function runTask(deps, signal) {
  const turns = [...deps.resume ?? []];
  if (turns.length) turns.push({ tool: "info", args: {}, result: "The page was closed or reloaded here, or the connection was lost. The steps above are done and verified by their own results: do not repeat them. An action that was under way may or may not have happened, so look before doing it again, then carry on from the last finished step. Commands this task started keep running on the computer unless it was restarted: ask output with no id to list them, then follow the one you were waiting for instead of starting it again." });
  const now = deps.now ?? Date.now;
  const began = now();
  const clock = { total: 0, model: 0, tools: 0, person: 0, steps: 0, asks: 0 };
  const results = new Results(deps.resume?.length ? 0 : began);
  const receives = turns.findLast((turn) => turn.tool === "info" && turn.result.startsWith(RECEIVES));
  if (receives) try {
    results.want(JSON.parse(receives.result.slice(RECEIVES.length)));
  } catch {
  }
  const lookFor = async () => {
    await Promise.all(results.missing().map(async (path) => {
      const answer = await deps.tool("wait", { path, seconds: 1, now: true }, false, signal).catch(() => void 0);
      if (answer?.ok) results.found(path, answer.result);
    }));
    signal.throwIfAborted();
    if (results.ready()) clock.ready ??= now() - began;
  };
  const named = {};
  const seen = /* @__PURE__ */ new Map();
  const receipts = receiptsFrom(turns);
  const finals = new Set(turns.filter((turn) => turn.args?.final === true && !/refused/.test(turn.result)).map((turn) => sameStep(turn.tool, turn.args)));
  const written = /* @__PURE__ */ new Map();
  let queue = [...deps.routine ?? []];
  let replaying = queue.length > 0;
  if (replaying) deps.onStep("Repeating the steps that worked last time");
  let picture;
  let others = [];
  let unsaid = [];
  const album = /* @__PURE__ */ new Map();
  const looked = /* @__PURE__ */ new Map();
  let planAt = 0;
  let stepId = 0;
  let failures = 0;
  const failed = /* @__PURE__ */ new Map();
  const known = /* @__PURE__ */ new Set();
  let stale = 0;
  let challenged = false;
  let measured = false;
  let ahead, proven;
  let asking = Promise.resolve();
  let answered;
  const approve = (name, args) => {
    const answer = asking.then(async () => {
      const what = describeCall(name, args);
      if (name === "edit" && answered?.what === what && answered.left > 0) {
        answered.left -= 1;
        return answered.allowed;
      }
      const more = name === "edit" ? queue.filter((line) => "tool" in line && line.tool === "edit" && describeCall("edit", line.args ?? {}) === what).length : 0;
      const from = now();
      try {
        const allowed = await deps.approve(name, more ? { ...args, changes: more + 1 } : args, signal);
        answered = { what, left: more, allowed };
        return allowed;
      } finally {
        clock.person += now() - from;
        deps.trace?.("approval.wait", plainStep(name, args), signal.aborted ? "stopped" : "done", from);
      }
    });
    asking = answer.catch(() => void 0);
    return answer;
  };
  let said = "";
  const jobs = /* @__PURE__ */ new Map();
  const measuring = /* @__PURE__ */ new Map();
  let cannotMeasure = !deps.measure;
  let unmeasured = 0;
  const measure = async (command, folders) => {
    if (cannotMeasure || !folders.length) return void 0;
    const got = await (!measuring.has(command) ? deps.measure({ id: command, folders }, signal) : deps.tool("output", { id: measuring.get(command) }, true, signal)).catch(() => void 0);
    signal.throwIfAborted();
    const job2 = got?.result ?? {};
    if (got?.ok && job2.running) measuring.set(command, Number(job2.id));
    else measuring.delete(command);
    if (!got?.ok) {
      unmeasured += 1;
      cannotMeasure = unmeasured >= 3 || /unknown tool/i.test(String(got?.error ?? ""));
      return `CHECK NOT RUN: the files this command saved could not be measured${cannotMeasure ? ", and measuring is off for the rest of this task" : ""}. This is not a pass: look at the result yourself before calling it right.`;
    }
    return got?.ok && !job2.none && !job2.running ? linesOf(String(job2.output ?? "")) : void 0;
  };
  let tight = false;
  const follow = async (name, args, first, part) => {
    const told = [];
    const id = Number(first.result?.id ?? args.id);
    const theirs = !args.on && !args.sandbox && !args.find && (name === "run" || name === "output") && Number.isFinite(id);
    const folders = theirs ? placesOf([args.command ?? commands.get(id)?.command, args.cwd, ...results.paths(), ...turns.slice(-12).reverse().map((turn) => turn.args.path)]) : [];
    const answer = await wait(name, args, first, folders, told, part);
    const job2 = answer.result ?? {};
    if (answer.ok && theirs && typeof job2.output === "string" && !job2.running && !job2.exitCode) {
      for (const until = now() + QUICK_MS; now() < until; ) {
        const found = await measure(id, folders);
        if (found) told.push(found);
        else if (!measuring.has(id)) break;
        else await (deps.pause ?? sleep)(500, signal);
      }
    }
    if (!answer.ok || !told.length) return answer;
    const measured2 = told.join("\n");
    return { ok: true, result: { measured: measured2, ...job2, ...job2.running && faultsIn(measured2) ? { note: "Xroga measured the file as soon as it was saved; the command still runs. What is open is in the file, so whatever the command goes on to make from it (a render, an export) shows it too. If it needs correcting, kill this command now, correct the cause and run it again." } : {} } };
  };
  const wait = async (name, args, first, folders, told, part) => {
    let answer = first;
    let job2 = answer.result ?? {};
    const id = Number(job2.id ?? args.id);
    if (!answer.ok || !Number.isFinite(id) || name !== "run" && name !== "output" || typeof job2.output !== "string") return answer;
    if (!job2.running) {
      jobs.delete(id);
      tight = false;
      return answer;
    }
    const began2 = now();
    const seen2 = jobs.get(id) ?? { since: began2, spoke: began2, worked: began2, tail: "", wait: FIRST_WAIT_MS };
    jobs.set(id, seen2);
    const hear = () => {
      tight = Boolean(job2.tight);
      const tail = String(job2.output ?? "").slice(-600);
      if (tail !== seen2.tail) {
        seen2.tail = tail;
        seen2.spoke = now();
      }
      if (job2.working) seen2.worked = now();
    };
    hear();
    if (args.find || name !== "run" && name !== "output") return answer;
    const there = args.on ? { on: args.on } : {};
    if (args.on) jobs.set(id, Object.assign(seen2, { on: args.on }));
    const again = name === "output" || seen2.since < began2;
    const window = again ? seen2.wait : QUICK_MS;
    const following = part ? part.next : queue[0] && "tool" in queue[0] ? queue[0] : void 0;
    const quiet = () => job2.stands ? STANDS_MS : seen2.tail && following?.tool !== "see" ? FIRST_WAIT_MS : LONGEST_WAIT_MS;
    const needed = () => (Boolean(part) || queue.length > 0) && following?.tool !== "output" && now() - Math.max(seen2.spoke, seen2.worked) < quiet();
    const busy = () => again && !job2.stands && now() - began2 < LONGEST_WAIT_MS && now() - Math.max(seen2.spoke, seen2.worked) < STANDS_MS * 5;
    const up = () => name === "run" && !again && Boolean(job2.stands) && now() - seen2.spoke >= STANDS_MS;
    let lookAt = now() + 2e3;
    for (let slice = 0; job2.running && !ASKS.test(seen2.tail) && (now() - began2 < window && slice < window / 150 && !up() || needed() || busy() || measuring.has(id) && now() - began2 < window + FIRST_WAIT_MS); slice += 1) {
      signal.throwIfAborted();
      await (deps.pause ?? sleep)(Math.min(2e3, 150 + 50 * slice), signal);
      const next = await deps.tool("output", { id, ...there }, true, signal);
      if (!next.ok) return next;
      answer = next;
      job2 = next.result ?? {};
      hear();
      if (now() < lookAt) continue;
      const found = await measure(id, folders);
      lookAt = now() + (measuring.has(id) ? 1e3 : 4e3);
      if (found) told.push(found);
      if (found && faultsIn(found)) break;
    }
    if (!job2.running) {
      jobs.delete(id);
      tight = false;
      return answer;
    }
    if (again) seen2.wait = Math.min(seen2.wait * 2, LONGEST_WAIT_MS);
    const minutes = (from) => Math.round((now() - from) / 6e4);
    const idle = !job2.stands && !job2.working && now() - Math.max(seen2.spoke, seen2.worked) >= LONGEST_WAIT_MS;
    return { ok: true, result: { ...job2, runningForMinutes: minutes(seen2.since), nothingNewForMinutes: minutes(seen2.spoke), note: idle ? "Idle: no output and no processor or data use for ten minutes or more. It is stuck or waiting for input, and waiting longer will not change that: stop it with kill and do the job another way." : job2.stands ? `Started: it ${job2.stands} and keeps running until it is stopped. That is not unfinished work: go on and use it.` : job2.working ? "Still running and busy: it is using the processor or moving data, so silence is normal. Ask output again to go on waiting; do not start it a second time." : "Still running. Xroga waits for it without your help: ask output again only to go on waiting. If it has said nothing for far longer than this job should take, stop it with kill and do it another way, or tell the person." } };
  };
  const waits = /* @__PURE__ */ new Map();
  const waitOut = async (args, first) => {
    const { seconds, ...what } = args;
    const thing = JSON.stringify(what);
    const least = what.path || what.process || what.usb ? FIRST_WAIT_MS : 0;
    const window = Math.min(LONGEST_WAIT_MS, Math.max((Number(seconds) || 20) * 1e3, least, (waits.get(thing) ?? 0) * 2));
    const began2 = now();
    let answer = first;
    const notYet = () => answer.ok && answer.result?.done === false;
    for (let slice = 0; notYet() && now() - began2 < window && slice < window / 1e3; slice += 1) {
      await (deps.pause ?? sleep)(1e3, signal);
      answer = await deps.tool("wait", unheld("wait", args), true, signal);
    }
    if (notYet()) waits.set(thing, window);
    else waits.delete(thing);
    return answer;
  };
  const endJobs = () => {
    for (const [id, job2] of jobs) void deps.tool("kill", { id, ...job2.on ? { on: job2.on } : {} }, true, new AbortController().signal).catch(() => void 0);
  };
  signal.addEventListener("abort", endJobs, { once: true });
  const commands = /* @__PURE__ */ new Map();
  const perform = async (name, args, say, part) => {
    const watched = name === "output" ? commands.get(args.id) : void 0;
    const id = watched?.id ?? ++stepId;
    const line = say?.replace(/\s+/g, " ").trim() ?? "";
    if (line && line !== said) {
      said = line;
      deps.onProgress?.({ phase: "say", text: line.slice(0, 400) });
    }
    const label = watched?.label ?? stepLabel(name, args);
    deps.onProgress?.({ phase: "doing", id, ...label });
    deps.onStep(say ? `${say} \u2014 ${describeCall(name, args)}` : describeCall(name, args));
    const job2 = SPECIALISTS.includes(name) ? JSON.stringify([name, args]) : "";
    let answer;
    const since = now();
    const orStopped = () => {
      if (signal.aborted) deps.trace?.(`tool.${name}`, plainStep(name, args), "stopped", since);
      signal.throwIfAborted();
    };
    if (job2 && receipts.has(job2)) {
      answer = { ok: true, result: { alreadyDone: "This was already done earlier in this task and was not run again. Use its result.", result: receipts.get(job2) } };
    } else {
      try {
        answer = await whileHolding(changedPaths(name, args), signal, () => deps.onProgress?.({ phase: "say", text: "Another conversation is changing this file. Waiting for it to finish first." }), async () => {
          const sent = unheld(name, args);
          const send = async (approved) => {
            for (let asked = false; ; asked = true) {
              const got = await deps.tool(name, sent, approved, signal);
              if (!got.needsScreen) return got;
              if (!asked) deps.onProgress?.({ phase: "say", text: `I need your screen for a moment${args.window ? ` to work in ${String(args.window).replace(/\s*\(window \d+\)$/, "")}` : ""}. Please take your hands off the mouse and keyboard; I give it back straight after.` });
              const from = now();
              await (deps.pause ?? sleep)(2e3, signal);
              clock.person += now() - from;
            }
          };
          if (args.final === true) {
            const key = sameStep(name, args), again = finals.has(key);
            if (again && !await approve(name, { ...args, again: true })) return { ok: false, error: "This was already done once in this task and the person did not want it done again. Check what it did." };
            finals.add(key);
            const got = again ? await send(true) : await send(false);
            const last = got.needsApproval ? await approve(name, args) ? await send(true) : { ok: false, error: "The person refused this action." } : got;
            if (!last.ok && /refused/.test(last.error ?? "")) finals.delete(key);
            return last;
          }
          const first = await send(false);
          if (!first.needsApproval) return first;
          return await approve(name, { ...args, download: first.why ?? void 0 }) ? send(true) : { ok: false, error: "The person refused this action." };
        });
        answer = await follow(name, args, answer, part);
        if (name === "wait") answer = await waitOut(args, answer);
      } catch (error) {
        orStopped();
        await waitForComputer(deps, signal);
        answer = { ok: false, error: `No answer from the computer (${error instanceof Error ? error.message : "unknown reason"}). It may or may not have happened: check before doing it again.` };
      }
      if (job2 && answer.ok) receipts.set(job2, answer.result);
    }
    orStopped();
    deps.trace?.(`tool.${name}`, plainStep(name, args), answer.ok && !answer.result?.exitCode ? "done" : "failed", since);
    const seenNow = stepEvidence(name, args, answer.result, answer.ok ? void 0 : answer.error ?? "unknown reason");
    const evidence = seenNow && watched?.command ? { ...seenNow, command: watched.command } : seenNow;
    const started = answer.result?.id;
    if (name === "run" && started !== void 0) commands.set(started, { id, label, command: seenNow?.command });
    deps.onProgress?.({ phase: "did", ok: answer.ok, id, ...label, ...evidence ? { evidence } : {} });
    return { name, args, answer };
  };
  const noteSeen = (say) => {
    const look3 = (picture || unsaid.length) && say?.trim() ? turns.findLast((turn) => turn.tool === "see") : void 0;
    if (look3) look3.result += `
[What you said on seeing it: ${say.replace(/\s+/g, " ").trim().slice(0, 600)}]`;
  };
  const stillShown = () => {
    const look3 = picture || !unsaid.length ? -1 : turns.findLastIndex((turn) => turn.tool === "see");
    return look3 < 0 ? turns : turns.map((turn, index) => index === look3 ? { ...turn, result: `${turn.result}
[This is the picture attached below. You have not said yet what it shows: put that in "say", with what follows from it. It need not be taken again.]` } : turn);
  };
  const record = async (call, { name, args, answer }, replayed = false, beside = false) => {
    const { image, ...rest } = answer.result ?? {};
    if (typeof image === "string") {
      unsaid = [];
      if (picture) others = [...others, picture].slice(-MORE_PICTURES);
      picture = image;
    }
    const { as, into, keep } = call;
    let same = false;
    if (answer.ok && FILE_CHANGES.includes(name)) {
      const path = String(args.path ?? ""), whole = name === "write" && typeof args.text === "string" && !args.append;
      same = whole && written.get(path) === args.text;
      if (whole) written.set(path, String(args.text));
      else if (args.path !== void 0) written.delete(path);
      if (!same) seen.clear();
    }
    if (answer.ok && as) named[as] = typeof answer.result === "string" ? answer.result : rest;
    if (answer.ok && into) named[into].push(typeof answer.result === "string" ? answer.result : rest);
    let result = answer.ok ? JSON.stringify(typeof answer.result === "string" ? answer.result : rest) : `Failed: ${answer.error ?? "unknown reason"}`;
    if (result.length > RESULT_CHARS) result = `${result.slice(0, RESULT_CHARS)}
[cut here, there is more: ask for a smaller part of it]`;
    if (same) result += "\n[This is letter for letter the text you gave this file last time: nothing you wrote changed, so whatever uses it will come out as before. Find what in it causes the fault, and send only that change as edits.]";
    if (name === "see" && typeof image === "string") {
      const what = JSON.stringify(args), before = looked.get(what);
      const sketch = await deps.sketch?.(image).catch(() => void 0);
      const acted = before && turns.slice(before.at).some((turn) => turn.tool !== "see" && !LOOKS.test(turn.tool));
      if (acted && sketch && looksSame(before.sketch, sketch)) result += `
[${SAME_PICTURE}: what was changed since then had no visible effect. The cause is somewhere else. Name what is wrong in the picture, find the exact lines or settings that make it so, and change those.]`;
      if (sketch) looked.set(what, { sketch, at: turns.length + 1 });
      if (args.path && !args.region) {
        const path = String(args.path);
        album.delete(path);
        const room = Math.max(0, Math.min(EARLIER_LOOKS, MORE_PICTURES - others.length));
        const again = room ? [...album].filter(([, look3]) => !others.includes(look3.image)).slice(-room) : [];
        if (again.length) {
          others = [...again.map(([, look3]) => look3.image), ...others];
          const since = (at) => [...new Set(turns.slice(at).filter((turn) => FILE_CHANGES.includes(turn.tool) && turn.args.path).map((turn) => baseName(String(turn.args.path))))];
          result += `
[Shown again with it, so you can judge them together: ${again.map(([file2, look3]) => {
            const later = since(look3.at);
            return `${baseName(file2)}${later.length ? ` (looked at before you changed ${later.join(", ")})` : ""}`;
          }).join(", ")}. Look again only at what you have changed.]`;
        }
        album.set(path, { image, at: turns.length + 1 });
      }
    }
    if (beside) {
    } else if (typeof image === "string" || faultsIn(String(answer.result?.measured ?? ""))) queue = [];
    else if (!answer.ok || /"exit(?:Code)?":\s*-?[1-9]/.test(result)) queue = keep ? queue.filter((line) => line.keep !== keep) : [];
    const empty = answer.ok && /"output":""/.test(result) && /\b(Get-Content|Select-String|findstr|grep|sed|cat|type)\b/i.test(JSON.stringify(args));
    if (empty) result += "\n[It returned nothing: there is nothing at that place. Do not read further along; read the whole file or search it for the words you need, or go back to the task.]";
    const key = JSON.stringify([name, empty ? JSON.stringify(args).replace(/\d+/g, "#") : args, result.replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?Z?|\b\d\d:\d\d:\d\d(\.\d+)?\b|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "#")]);
    const times = MAY_REPEAT.includes(name) ? 1 : (seen.get(key) ?? 0) + 1;
    seen.set(key, times);
    const news = !answer.ok || /"exit(?:Code)?":\s*-?[1-9]/.test(result) ? result.replace(/\d+/g, "#") : empty ? "nothing there" : LOOKS.test(name) ? result : key;
    if (!MAY_REPEAT.includes(name)) {
      stale = known.has(news) ? stale + 1 : 0;
      known.add(news);
    }
    failures = answer.ok ? 0 : failures + 1;
    const exact = JSON.stringify([name, args]);
    if (!answer.ok) failed.set(exact, (failed.get(exact) ?? 0) + 1);
    if (times >= 5) result += "\n[This exact call has now given the same result many times and it will not change. Read the error or output closely, then use a completely different method: another tool, path, window, program or command.]";
    else if (times >= 3) result += "\n[The same call has given the same result several times. Do something different.]";
    else if (!answer.ok && failed.get(exact) >= 3) result += `
[This same action has failed ${failed.get(exact)} times. Do not send it again; use a different method.]`;
    else if (failures >= 3) result += `
[${failures} steps in a row have failed. Stop trying variations of the same way: use a different method or another worker.]`;
    if (stale >= STUCK_END) result += "\n[Xroga has pointed this out many times and nothing new has come in. Do not take another step of the same kind. List the ways not tried yet (another program, its files, its command line, the web, a small script of your own) and take the most direct one. Only something the person alone can give is a reason to ask them.]";
    else if (stale >= STUCK_REPORT) result += "\n[Many steps have found nothing new. Change the way of working completely: another program, source or route, or look up how it is done.]";
    else if (stale >= STUCK_WARN) result += "\n[The same call has given nothing new for several steps. Step back: state the goal, then reach it a different way (another tool, program, source or order of work), not another variation of this one.]";
    if (replayed) {
      if (!answer.ok || /"exit(?:Code)?":\s*-?[1-9]|"verified":false|"changed":\[\]|"running":true/.test(result)) {
        queue = [];
        replaying = false;
        deps.routineFailed?.();
        result += "\n[This step was repeated from an earlier successful run and did not work this time. Look at how things are now and finish the task another way.]";
      } else if (!queue.length) {
        replaying = false;
        result += "\n[These steps were repeated from an earlier successful run of the same request. Check the result shows it worked before saying so.]";
      }
    }
    turns.push({ tool: name, args, result });
  };
  const parts = [];
  let asks = 0;
  const underWay = () => parts.map((part) => part.what);
  const save2 = (starting = []) => {
    const open = [...underWay(), ...starting];
    deps.keep?.(open.length ? [...turns, { tool: "info", args: {}, result: `Started and never confirmed, so it may or may not have happened: ${open.join("; ")}` }] : turns);
  };
  const begin = (head, say) => {
    const before = parts.slice();
    const left = [head, ...head.after ?? []], own = {};
    const part = { what: describeCall(head.tool, head.args ?? {}).slice(0, 300), from: asks, ended: false, done: [], left, run: Promise.resolve() };
    part.run = (async () => {
      while (left.length) {
        const call = left[0];
        while (tight && (call.tool === "run" || call.args?.command) && before.some((part2) => !part2.ended)) await Promise.race(before.filter((part2) => !part2.ended).map((part2) => part2.run));
        signal.throwIfAborted();
        let outcome;
        try {
          const args = call === head ? call.args ?? {} : fillCall(call.tool, call.args ?? {}, { ...named, ...own }, deps.posix);
          outcome = await perform(call.tool, args, call === head ? say : void 0, { next: left[1] });
        } catch (error) {
          signal.throwIfAborted();
          outcome = { name: call.tool, args: call.args ?? {}, answer: { ok: false, error: error instanceof Error ? error.message : "unknown reason" } };
        }
        left.shift();
        part.done.push([call, outcome]);
        const result = outcome.answer.result ?? {};
        if (call.as && outcome.answer.ok) own[call.as] = outcome.answer.result;
        if (!outcome.answer.ok || result.exitCode || faultsIn(String(result.measured ?? ""))) return;
        const shown = left.length ? void 0 : await look2(outcome);
        if (shown) part.done.push(shown);
      }
    })().catch(() => void 0).finally(() => {
      part.ended = true;
    });
    parts.push(part);
  };
  const settle = async (until) => {
    const from = now();
    for (let slice = 0; parts.some((part) => !part.ended); slice += 1) {
      if (until === "next" && parts.some((part) => part.ended)) break;
      const open = parts.filter((part) => !part.ended).map((part) => part.run);
      if (typeof until === "number") {
        const left = until - (now() - from);
        if (left <= 0 || slice >= until / 1e3) break;
        await Promise.race([...open, (deps.pause ?? sleep)(Math.min(1e3, left), signal)]);
      } else await Promise.race(open);
      signal.throwIfAborted();
    }
    signal.throwIfAborted();
    for (const part of parts.filter((one) => one.ended)) {
      parts.splice(parts.indexOf(part), 1);
      for (const [call, outcome] of part.done) await record(call, outcome, false, part.from !== asks);
      if (part.left.length) turns.at(-1).result += `
[Because of this the rest of this part was not done: ${part.left.map((call) => describeCall(call.tool, call.args ?? {}).slice(0, 200)).join("; ")}]`;
    }
  };
  const look2 = async (outcome) => {
    const film = /^CHECK LOOK (.+)$/m.exec(String(outcome.answer.result?.measured ?? ""))?.[1]?.trim();
    const made = film ?? pictureMade(outcome, commands.get(outcome.args.id)?.command);
    if (!made) return void 0;
    const args = { path: made, ...outcome.args.on ? { on: outcome.args.on } : {} };
    const answer = await deps.tool("see", args, false, signal).catch(() => {
      signal.throwIfAborted();
      return void 0;
    });
    return answer?.ok && typeof answer.result?.image === "string" ? [{ tool: "see", args }, { name: "see", args, answer }] : void 0;
  };
  let addedCount = 0;
  const work = async () => {
    for (; ; ) {
      const more = deps.added?.take() ?? [];
      if (more.length) {
        queue = [];
        proven = void 0;
        ahead = void 0;
        for (const words2 of more) {
          deps.added?.told?.(words2);
          addedCount += 1;
          turns.push({ tool: "info", args: {}, result: `The person added this while you were working: "${words2.slice(0, 4e3)}". Carry on with the task from where it is, including this. Do not start over or repeat finished steps. Drop earlier work only where their words say to.` });
        }
      }
      let queued;
      if (queue.length) {
        try {
          ({ call: queued, rest: queue } = advance(queue, named, deps.posix));
        } catch (error) {
          queue = [];
          turns.push({ tool: "info", args: {}, result: `Failed: the next step could not be prepared, so it and those after it were not done: ${error instanceof Error ? error.message : "unknown reason"}. The steps before it are done.` });
        }
      }
      const early = queued ? void 0 : proven;
      proven = void 0;
      if (!queued && !early) deps.onProgress?.({ phase: "thinking" });
      if (!queued && !early && parts.length) await settle(0);
      const asked = now();
      const writing = queued || early ? void 0 : setTimeout(() => deps.onProgress?.({ phase: "thinking", writing: true }), 15e3);
      const reply = queued ?? early ?? await askStep(deps, parts.length ? [...turns, { tool: "info", args: {}, result: `Under way side by side, each reported to you by itself as it ends: ${underWay().join("; ")}. Do not start them again and do not ask for their output. Go on with anything that does not need them. When nothing is left to do until one ends, reply {"tool":"wait","args":{"parts":true}}.` }] : stillShown(), signal, picture ?? unsaid.at(-1), void 0, { ...clock, total: asked - began }, picture ? others : unsaid.slice(0, -1)).finally(() => clearTimeout(writing));
      if (!queued && !early) {
        deps.trace?.(asks ? "agent.decision" : "agent.first_decision", "", "done", asked);
        clock.asks += 1;
        asks += 1;
        clock.model += now() - asked;
        noteSeen(reply.say);
        unsaid = reply.say?.trim() ? [] : picture ? [...others, picture] : unsaid;
        picture = void 0;
        others = [];
      }
      signal.throwIfAborted();
      if (reply.tool === "wait" && reply.args?.parts && !queued) {
        if (parts.length) await settle("next");
        else turns.push({ tool: "info", args: {}, result: "Nothing is under way: every part has ended and its result is above. Go on, or answer." });
        continue;
      }
      if (reply.done && parts.length) {
        await settle("all");
        turns.push({ tool: "info", args: {}, result: "Parts of the work were still under way when you wrote your answer. They have ended now and their results are above: act on them, or answer." });
        continue;
      }
      if (reply.workspace && turns.length === addedCount) return null;
      if (reply.needs?.length && !queued) {
        results.want(reply.needs);
        if (reply.tool) turns.push({ tool: "info", args: {}, result: `${RECEIVES}${JSON.stringify(reply.needs)}` });
      }
      if (reply.done && deps.added?.waiting()) continue;
      if (reply.done) {
        const ended = reply.status === "complete" || !reply.status && turns.length > 0;
        if (ended && results.missing().length) {
          await lookFor();
          const gone = results.notThere();
          if (gone.length && !challenged) {
            challenged = true;
            turns.push({ tool: "info", args: {}, result: `Failed: you said the person receives ${gone.join(", ")}, and it is not on the computer. ${jobs.size ? `Command ${[...jobs.keys()].join(", ")} is still running and may be making it: ask output with that id and let it finish; do not start it again. If that is not what makes it, make it now, yourself.` : "Make it now, yourself, in the place they expect it, then answer. If it was saved somewhere else, copy it there."}` });
            continue;
          }
          if (gone.length) reply.status = "partial";
        }
        const open = ended && !measured ? unsettled(turns) : [];
        if (open.length) {
          measured = true;
          turns.push({ tool: "info", args: {}, result: `Failed: the last measurement still names places to put right in ${open.join(", ")}. Correct the cause of each CHECK line and measure again in the same command. One that is meant to be so (a lamp that hangs free) stays: say it in the answer.` });
          continue;
        }
        const claimed = reply.status === "question" ? [] : unproven(reply.done, turns);
        if (ended && !challenged && unread(turns)) {
          challenged = true;
          turns.push({ tool: "info", args: {}, result: "Failed: Xroga\u2019s record shows something was typed in and never read back. Read it again from the program (screen, table, look, or reopen the record), then answer." });
          continue;
        }
        if (claimed.length && !challenged && turns.length) {
          challenged = true;
          turns.push({ tool: "info", args: {}, result: `Failed: Xroga checked your answer and no successful step shows ${claimed.join(", ")}. Do that step now, or answer again without claiming it.` });
          continue;
        }
        if (claimed.length && ended) reply.status = "partial";
        if (reply.status === "complete" || reply.status === "partial") {
          for (const turn of turns) {
            if (turn.tool !== "open" || turn.args.show || turn.result.startsWith("Failed:")) continue;
            const [, number] = /"number":(\d+)/.exec(turn.result) ?? [];
            if (number && /"wasOpen":false/.test(turn.result)) await deps.tool("window", { window: `(window ${number})`, action: "close", ...turn.args.on ? { on: turn.args.on } : {} }, false, signal).catch(() => void 0);
          }
        }
        deps.onProgress?.({ phase: "planEnd", complete: reply.status === "complete" });
        deps.finish?.(reply);
        if (reply.status === "complete" || ended && !reply.status && !unsettled(turns).length) deps.learn?.(turns, { ms: now() - began - clock.person, asks: clock.asks }, reply.status === "complete");
        const badge = reply.status && BADGES[reply.status];
        const record2 = reply.status !== "question" && unchanged(turns.filter((turn) => turn.tool !== "info"), reply.done) ? `

${NOTHING_CHANGED}` : "";
        return `${badge ? `${badge}

` : ""}${reply.done}${record2}`;
      }
      if (!reply.tool) throw new Error("Xroga did not say what to do next.");
      if (!queued) {
        queue = [...reply.next ?? []];
        answered = void 0;
        ahead = reply.then && !replaying ? { text: reply.then, from: turns.length } : void 0;
      }
      if (reply.check && !queued) {
        if (reply.check.right && results.missing().length) await lookFor();
        const note = results.judge(reply.check, [reply, ...reply.also ?? [], ...queue].flatMap(function tools(line) {
          return "each" in line ? line.do.flatMap(tools) : [String(line.tool)];
        }));
        if (note && (measured || !unsettled(turns).length)) turns.push({ tool: "info", args: {}, result: note });
      }
      const replayed = replaying && Boolean(queued);
      if (reply.plan?.length) deps.onProgress?.({ phase: "plan", items: reply.plan });
      if (reply.step && reply.step !== planAt) {
        planAt = reply.step;
        deps.onProgress?.({ phase: "planStep", index: reply.step });
      }
      const calls = [{ tool: reply.tool, args: reply.args, as: reply.as, into: queued?.into, keep: queued?.keep, ...reply.after?.length ? { after: reply.after } : {} }, ...reply.also ?? []];
      try {
        if (!queued) for (const call of calls) call.args = fillCall(call.tool, call.args ?? {}, named, deps.posix);
      } catch (error) {
        queue = [];
        turns.push({ tool: "info", args: {}, result: `Failed: nothing was done: ${error instanceof Error ? error.message : "unknown reason"}.` });
        continue;
      }
      save2(calls.map((call) => describeCall(call.tool, call.args ?? {}).slice(0, 300)));
      const doing = now(), waited = clock.person;
      const outcomes = [];
      clock.steps += calls.length;
      if (calls.length > 1 || calls[0].after) {
        calls.forEach((call, at) => begin(call, at ? void 0 : reply.say));
        await settle(queue.length || ahead ? "all" : PARTS_MS);
      } else {
        outcomes.push(await perform(reply.tool, calls[0].args ?? {}, reply.say));
        const shown = queue.length ? void 0 : await look2(outcomes[0]);
        if (shown) {
          calls.push(shown[0]);
          outcomes.push(shown[1]);
        }
      }
      clock.tools += Math.max(0, now() - doing - (clock.person - waited));
      for (const [at, outcome] of outcomes.entries()) await record(calls[at], outcome, replayed);
      if (!queue.length) {
        if (results.missing().length) await lookFor();
        const note = picture ? results.ask() : results.arrived();
        if (note) turns.at(-1).result += note;
        if (ahead && !picture && !jobs.size && !results.missing().length) {
          try {
            const text2 = String(fill(ahead.text, named));
            if (provenAhead(text2, turns.slice(ahead.from), results.ready()) && !unsettled(turns).length && !unread(turns) && !unproven(text2, turns).length) proven = { done: text2, status: "complete" };
          } catch {
          }
        }
        ahead = void 0;
      }
      save2();
    }
  };
  try {
    return await work();
  } finally {
    deps.timed?.({ ...clock, total: now() - began });
  }
}
function pictureMade({ name, args, answer }, started) {
  const result = answer.result ?? {};
  if (!answer.ok || name !== "run" && name !== "output" || result.exitCode !== 0 || result.running) return void 0;
  const command = String(name === "run" ? args.command ?? "" : started ?? "");
  const named = [...command.matchAll(/(['"])([^'"\r\n]+?\.(?:png|jpe?g|webp|bmp))\1|([^\s'"]+\.(?:png|jpe?g|webp|bmp))(?=[\s;,)]|$)/gi)].map((match) => match[2] ?? match[3]);
  const path = named[0];
  if (!path || named.some((other) => other !== path) || /[*?$%]/.test(path)) return void 0;
  const whole = /^(?:[a-z]:[\\/]|\/)/i;
  if (whole.test(path)) return path;
  const folder2 = command.match(/^\s*(?:cd|Set-Location)\s+(?:-LiteralPath\s+)?(?:'([^']+)'|"([^"$]+)"|([^\s;&'"$]+))\s*(?:;|&&)/i);
  const at = folder2?.[1] ?? folder2?.[2] ?? folder2?.[3] ?? (name === "run" && typeof args.cwd === "string" ? args.cwd : "");
  return whole.test(at) ? `${at.replace(/[\\/]+$/, "")}${at.includes("\\") ? "\\" : "/"}${path.replace(/^\.[\\/]/, "")}` : void 0;
}
async function waitForComputer(deps, signal) {
  for (let attempt = 0; ; attempt += 1) {
    deps.onProgress?.({ phase: "waiting", what: "computer" });
    await (deps.pause ?? sleep)(STEP_WAITS[Math.min(attempt, STEP_WAITS.length - 1)], signal);
    signal.throwIfAborted();
    try {
      await deps.tool("info", {}, false, signal);
      return;
    } catch (error) {
      if (error.final) throw error;
    }
  }
}

// frontend/src/lib/computer/detached.ts
var NEEDS_PAGE = /* @__PURE__ */ new Set(["browser", "app", "build", "computers", "save_attached", "save_build", "skill", "pdf", "media", "model", "github", "transfer"]);
async function runDetached(deps, signal) {
  const job2 = { ...deps.store.load(), state: "running", answer: void 0, waitingFor: void 0 };
  deps.store.save(job2);
  const halt = new AbortController();
  const both = AbortSignal.any([signal, halt.signal]);
  let paused;
  const pause = (state, waitingFor) => {
    paused = state;
    job2.waitingFor = waitingFor;
    halt.abort();
    throw halt.signal.reason;
  };
  try {
    const answer = await runTask({
      resume: job2.turns,
      posix: deps.posix,
      step: deps.step,
      tool: async (name, args, approved, toolSignal) => {
        toolSignal.throwIfAborted();
        return NEEDS_PAGE.has(name) ? pause("needs_workspace", name) : deps.tool(name, args, approved, toolSignal);
      },
      approve: async (name) => pause("needs_approval", name),
      onStep: () => void 0,
      keep: (turns) => {
        job2.turns = turns;
        deps.store.save(job2);
      }
    }, both);
    job2.state = paused ?? "done";
    if (!paused) job2.answer = answer ?? "";
  } catch (error) {
    const status = error.status;
    const passing = error instanceof TypeError ? /fetch|network|connection|terminated/i.test(error.message) : status === 429 || (status ?? 0) >= 500;
    job2.state = paused ?? (signal.aborted ? "stopped" : status === 401 ? "signed_out" : passing ? "waiting" : "failed");
  }
  deps.store.save(job2);
  return job2;
}

// frontend/src/lib/computer/detachedMain.ts
var folder = process.argv[2];
var file = join(folder, "job.json");
var secrets = JSON.parse(readFileSync(0, "utf8"));
var job = JSON.parse(readFileSync(file, "utf8"));
var save = (next) => {
  job = { ...job, ...next, answer: next.answer, waitingFor: next.waitingFor };
  writeFileSync(`${file}.part`, JSON.stringify(job));
  renameSync(`${file}.part`, file);
};
async function post(url, headers, body, signal) {
  const response = await fetch(url, { method: "POST", signal, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  if (!response.ok) throw Object.assign(new Error(`Request failed (${response.status})`), { status: response.status });
  return await response.json();
}
var trusted = (address) => {
  const to = new URL(address);
  return secrets.origins.some((origin) => {
    const site = new URL(origin);
    return to.origin === site.origin || to.protocol === "https:" && to.hostname === `api.${site.hostname.replace(/^www\./, "")}`;
  });
};
if (!trusted(job.api)) {
  save({ ...job, state: "failed", waitingFor: "a trusted address" });
  process.exit(0);
}
for (let pause = 2e3; ; pause = Math.min(pause * 2, 3e4)) {
  const before = job.turns.length;
  const ended = await runDetached({
    store: { load: () => job, save },
    posix: job.posix,
    step: async (turns, signal, picture, clock, others, broken) => {
      const reply = await post(`${job.api}/api/computer/step`, { authorization: `Bearer ${secrets.token}` }, {
        ...job.body,
        attempt: crypto.randomUUID(),
        turns,
        picture,
        ...others?.length ? { others } : {},
        ...clock ? { clock } : {},
        ...broken ? { broken } : {}
      }, signal);
      if (reply.about) job.body = { ...job.body, about: reply.about };
      return reply;
    },
    tool: (name, args, approved, signal) => post(
      `http://127.0.0.1:${job.port}/tool`,
      { authorization: `Bearer ${secrets.key}`, origin: job.origin },
      { tool: name, args, approved },
      signal
    )
  }, new AbortController().signal);
  if (ended.state !== "waiting") break;
  if (job.turns.length > before) pause = 2e3;
  await new Promise((done2) => setTimeout(done2, pause));
}
