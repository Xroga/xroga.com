/**
 * Settings that leave a cloud account open, in the files that describe it: CloudFormation, Azure (ARM and Bicep), Terraform, Kubernetes and Helm, Ansible.
 * The kinds of faults come from trivy (Apache-2.0); no rule text or code of it is in here.
 */
export type CloudSpot = { line: number; key: string; text: string };

/** Remote control, databases and everything at once. */
const PRIVATE = '(?:0|22|3389|3306|5432|1433|1521|6379|27017|9200|11211)';
const EVERYONE = String.raw`(?:0\.0\.0\.0/0|::/0)`;
const OPEN = 'opens a private port (remote control or a database) to the whole internet. Name the addresses that may use it';
const RIGHTS = 'gives every right on everything. Name the actions and the resources that are needed';
const lineOf = (body: string, at: number) => body.slice(0, at).split('\n').length;

/** Settings that are wrong wherever they stand in one of these files. */
const SINGLE: ReadonlyArray<[RegExp, string, string]> = [
  [/["']?\bAccessControl["']?\s*:\s*["']?PublicRead(?:Write)?\b/, 'public', 'lets everyone read the storage bucket. Keep it private and give out signed links'],
  [/["']?\b(?:allowBlobPublicAccess|allow_blob_public_access|allow_nested_items_to_be_public)["']?\s*[:=]\s*["']?true\b/, 'public', 'lets a storage container be opened to everyone. Set it to false and give out signed links'],
  [/["']?\b(?:PubliclyAccessible|publicly_accessible)["']?\s*[:=]\s*["']?true\b/, 'port', 'gives the database an address on the open internet. Set it to false and reach it from inside the network'],
  [/^\s*(?:-\s+)?allowPrivilegeEscalation\s*:\s*true\b/m, 'rights', 'lets a program in the container gain more rights than it was started with. Set it to false'],
  [/^\s*(?:-\s+)?hostPath\s*:\s*(?:\{\s*path\s*:\s*["']?\/["']?\s*\}|\r?\n\s+path\s*:\s*["']?\/["']?\s*$)/m, 'rights', 'gives a container the whole disk of the machine it runs on. Mount only the folder it needs'],
  [/^\s*(?:-\s+)?validate_certs\s*:\s*(?:false|no)\b/m, 'tls', 'no longer checks who it is talking to (validate_certs). Take that out'],
  [/^\s*(?:-\s+)?mode\s*:\s*["']?0?o?(?:777|666)["']?\s*$/m, 'rights', 'lets every user of the machine change the file. Use 0644, or 0755 for a program'],
];

/** The entry a line of indented settings belongs to: its neighbours down to the next entry, and the name above it. */
function entryAround(lines: readonly string[], at: number): { text: string; above: string } {
  const depth = (line: string) => /^\s*(?:-\s+)?/.exec(line)![0].length, own = depth(lines[at]!);
  let from = at, to = at;
  const starts = (line: string) => /^\s*-\s/.test(line) && depth(line) === own;
  while (from > 0 && !starts(lines[from]!) && (!lines[from - 1]!.trim() || depth(lines[from - 1]!) >= own) && at - from < 40) from -= 1;
  while (to + 1 < lines.length && !starts(lines[to + 1]!) && (!lines[to + 1]!.trim() || depth(lines[to + 1]!) >= own) && to - at < 40) to += 1;
  let up = from - 1, least = /^\s*/.exec(lines[from]!)![0].length, above = '';
  for (; up >= 0 && from - up < 60; up -= 1) { const line = lines[up]!, deep = /^\s*/.exec(line)![0].length; if (line.trim() && (deep < least || (deep === least && !/^\s*-/.test(line)))) { above += `${line}\n`; least = deep; if (above.split('\n').length > 3) break; } }
  return { text: lines.slice(from, to + 1).join('\n'), above };
}

/** A range that covers a private port: From 0 to 65535 as well as 22 to 22. */
const coversPrivate = (text: string) => {
  const one = (name: string) => { const got = new RegExp(`["']?\\b${name}["']?\\s*[:=]\\s*["']?(-?\\d+)`).exec(text); return got ? Number(got[1]) : undefined; }, from = one('FromPort'), to = one('ToPort') ?? from;
  if (from === undefined) return /["']?\bIpProtocol["']?\s*:\s*["']?-1\b/.test(text);
  return from <= 0 || [22, 3389, 3306, 5432, 1433, 1521, 6379, 27017, 9200, 11211].some((port) => port >= from && port <= to!);
};

function yaml(body: string): CloudSpot[] {
  const out: CloudSpot[] = [], lines = body.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (new RegExp(`\\bCidrIp(?:v6)?\\s*:\\s*["']?${EVERYONE}`).test(line)) { const { text, above } = entryAround(lines, i); if (!/Egress/.test(above) && coversPrivate(text)) out.push({ line: i + 1, key: 'port', text: OPEN }); }
    if (/^\s*(?:-\s+)?Action\s*:\s*(?:\[\s*)?["']\*["']/.test(line)) { const { text } = entryAround(lines, i); if (/\bEffect\s*:\s*["']?Allow/.test(text) && /\bResource\s*:\s*(?:\[\s*)?["']\*["']/.test(text)) out.push({ line: i + 1, key: 'rights', text: RIGHTS }); }
    if (/^\s*(?:-\s+)?verbs\s*:\s*\[\s*["']\*["']\s*\]/.test(line)) { const { text } = entryAround(lines, i); if (/\bresources\s*:\s*\[\s*["']\*["']\s*\]/.test(text)) out.push({ line: i + 1, key: 'rights', text: RIGHTS }); }
  });
  return out;
}

/** Blocks between braces that hold no other block, each with what stands before it. */
function* blocks(body: string): Generator<{ text: string; at: number; before: string }> {
  for (const match of body.matchAll(/\{[^{}]{1,4000}\}/g)) yield { text: match[0], at: match.index, before: body.slice(Math.max(0, match.index - 400), match.index) };
}

function braces(body: string): CloudSpot[] {
  const out: CloudSpot[] = [], add = (at: number, key: string, text: string) => out.push({ line: lineOf(body, at), key, text });
  for (const { text, at, before } of blocks(body)) {
    // A Terraform plan saved as JSON.
    if (new RegExp(`"cidr_blocks"\\s*:\\s*\\[[^\\]]*"${EVERYONE}"`).test(text) && /"from_port"/.test(text) && coversPrivate(text.replace(/"from_port"/g, '"FromPort"').replace(/"to_port"/g, '"ToPort"')) && !/"egress"\s*:\s*\[\s*$/.test(before) && !/"type"\s*:\s*"egress"/.test(text)) add(at, 'port', OPEN);
    // CloudFormation written as JSON.
    if (new RegExp(`"CidrIp(?:v6)?"\\s*:\\s*"${EVERYONE}"`).test(text) && coversPrivate(text) && before.lastIndexOf('Egress') <= before.lastIndexOf('Ingress')) add(at, 'port', OPEN);
    if (/"Effect"\s*:\s*"Allow"/.test(text) && /"Action"\s*:\s*(?:\[\s*)?"\*"/.test(text) && /"Resource"\s*:\s*(?:\[\s*)?"\*"/.test(text)) add(at, 'rights', RIGHTS);
    // Azure, as ARM or Bicep and as Terraform.
    if (/\b(?:sourceAddressPrefix|source_address_prefix)["']?\s*[:=]\s*["'](?:\*|Internet|0\.0\.0\.0\/0)["']/i.test(text) && new RegExp(`\\b(?:destinationPortRange|destination_port_range)["']?\\s*[:=]\\s*["'](?:\\*|${PRIVATE})["']`).test(text) && /\baccess["']?\s*[:=]\s*["']Allow/i.test(text) && /\bdirection["']?\s*[:=]\s*["']Inbound/i.test(text)) add(at, 'port', OPEN);
  }
  return out;
}

/** The body of each named block of Terraform, however deep it goes. */
function resources(body: string, kinds: RegExp): Array<{ text: string; at: number }> {
  const out: Array<{ text: string; at: number }> = [];
  for (const match of body.matchAll(/^[ \t]*(?:resource|data)\s+"(\w+)"\s+"[^"]*"\s*\{/gm)) {
    if (!kinds.test(match[1]!)) continue;
    let deep = 1, i = match.index + match[0].length;
    for (; i < body.length && deep; i += 1) { if (body[i] === '{') deep += 1; else if (body[i] === '}') deep -= 1; }
    out.push({ text: body.slice(match.index, i), at: match.index });
  }
  return out;
}

function terraform(body: string): CloudSpot[] {
  const out: CloudSpot[] = [], add = (at: number, key: string, text: string) => out.push({ line: lineOf(body, at), key, text });
  for (const { text, at } of resources(body, /^google_compute_firewall$/)) if (new RegExp(`source_ranges\\s*=\\s*\\[[^\\]]*"${EVERYONE}"`).test(text) && (new RegExp(`ports\\s*=\\s*\\[[^\\]]*"${PRIVATE}"`).test(text) || /protocol\s*=\s*"all"/.test(text)) && !/direction\s*=\s*"EGRESS"/.test(text)) add(at, 'port', OPEN);
  for (const { text, at } of resources(body, /^google_storage_bucket_iam_(?:member|binding)$/)) if (/"allUsers"|"allAuthenticatedUsers"/.test(text)) add(at, 'public', 'lets everyone read the storage bucket. Keep it private and give out signed links');
  for (const match of body.matchAll(/\bstatement\s*\{([^{}]*)\}/g)) if (/\bactions\s*=\s*\[\s*"\*"\s*\]/.test(match[1]!) && /\bresources\s*=\s*\[\s*"\*"\s*\]/.test(match[1]!) && !/effect\s*=\s*"Deny"/.test(match[1]!)) add(match.index, 'rights', RIGHTS);
  for (const match of body.matchAll(/\{([^{}]*)\}/g)) if (/\bAction\s*=\s*(?:\[\s*)?"\*"/.test(match[1]!) && /\bResource\s*=\s*(?:\[\s*)?"\*"/.test(match[1]!) && /\bEffect\s*=\s*"Allow"/.test(match[1]!)) add(match.index, 'rights', RIGHTS);
  return out;
}

/** What is open in one settings file. JSON is read only when it says that it describes a cloud account. */
export function cloudWeakSpots(name: string, body: string): CloudSpot[] {
  const indented = /\.ya?ml$/i.test(name), described = /\.(?:json|template)$/i.test(name) && /"(?:AWSTemplateFormatVersion|\$schema"\s*:\s*"[^"]*deploymentTemplate|Statement|AWS::|planned_values"|resource_changes")/.test(body), bicep = /\.bicep$/i.test(name), tf = /\.tf$/i.test(name);
  if (!indented && !described && !bicep && !tf) return [];
  // Remarks are blanked out, the lines stay where they are.
  const bare = described ? body : body.replace(bicep ? /\/\/[^\n]*/g : /(^|\s)#[^\n]*/g, (whole) => whole.replace(/[^\n]/g, " "));
  const single = SINGLE.flatMap(([re, key, text]) => { const at = bare.search(re); return at < 0 ? [] : [{ line: lineOf(bare, at + (/^\s*/.exec(bare.slice(at))?.[0].length ?? 0)), key, text }]; });
  return [...single, ...(indented ? yaml(bare) : braces(bare)), ...(tf ? terraform(bare) : [])];
}
