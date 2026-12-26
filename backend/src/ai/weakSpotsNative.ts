/**
 * Weak places in C and C++, smart contracts (Solidity) and shell scripts. They go wrong in their own ways, such as memory used after it
 * was given back or money sent before it is written down, so they have rules of their own beside weakSpotsServer.ts. Xroga's own
 * rules, and as there: nothing is said unless it is sure.
 */
import type { WeakSpot } from './weakSpots.js';
import { argument, lineAt, literal, parts } from './weakSpotsText.js';

const C = /\.(?:c|h|cc|cpp|cxx|hpp|hh)$/i, CONTRACT = /\.sol$/i, SHELL = /\.(?:sh|bash)$/i;
export const nativeFile = (name: string) => C.test(name) || CONTRACT.test(name) || SHELL.test(name);

const blank = (text: string) => text.replace(/[^\n]/g, ' ');
const bare = (body: string) => body.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|\s)\/\/.*$/gm, (text, lead: string) => lead + blank(text.slice(lead.length)));
const words = (text: string) => text.replace(/"(?:\\.|[^"\\\n])*"/g, '""');
/** What stands between a place and the end of the block it is in. */
const blockFrom = (body: string, at: number) => { let depth = 0; for (let i = at; i < Math.min(body.length, at + 20_000); i += 1) { if (body[i] === '{') depth += 1; else if (body[i] === '}') { if (!depth) return body.slice(at, i); depth -= 1; } } return body.slice(at, at + 20_000); };

function cProgram(body: string): WeakSpot[] {
  const out: WeakSpot[] = [], given = new Set<string>(), say = (at: number, key: string, text: string) => { out.push({ line: lineAt(body, at), key, text }); };
  // The same program with its texts emptied, each sign in its place.
  const plain = body.replace(/"(?:\\.|[^"\\\n])*"/g, (text) => `"${' '.repeat(text.length - 2)}"`);
  const NUMBER = /\b(?:atoi|atol|atoll|atof|strto\w+|std::sto\w+|sto[ildf]\w*|strlen|sizeof|strcmp|strncmp|mysql_real_escape_string|PQescape\w+)\s*\((?:[^()]|\([^()]*\))*\)/g;
  const holds = (text: string) => { const said = words(text).replace(NUMBER, '0'); if (/\bargv\s*\[|\bgetenv\s*\(/.test(said)) return true; for (const name of given) if (new RegExp(`(?<![\\w.>])${literal(name)}(?!\\w|\\.(?:size|length|empty)\\()`).test(said)) return true; return false; };
  const checked = (name: string) => new RegExp(`(?:strn?cmp|regex_match|regexec|std::find|isalnum|isalpha|isdigit|\\w*(?:valid|allowed|sanitize|escape)\\w*)\\s*\\([^;\\n]{0,80}(?<!\\w)${literal(name)}(?!\\w)`, 'i').test(body);
  const keep = (text?: string) => { const name = /^\s*(?:&|\*)?\s*([A-Za-z_]\w*)/.exec(text ?? '')?.[1]; if (name && !checked(name)) given.add(name); };
  for (const match of body.matchAll(/\b(?:(fgets|gets|std::getline|getline|getdelim)|(recv|read|recvfrom)|(f?scanf|sscanf))\s*\(/g)) {
    const all = parts(argument(body, match.index + match[0].length, true));
    if (match[1]) keep(/getline$/.test(match[1]) && /cin|stream|\bin\b/.test(all[0] ?? '') ? all[1] : all[0]); else if (match[2]) keep(all[1]); else if (match[3] !== 'sscanf') all.slice(match[3] === 'fscanf' ? 2 : 1).forEach((one, i) => { const kinds = (all[match[3] === 'fscanf' ? 1 : 0] ?? '').match(/%(?!\*|%)[\d.]*[a-zA-Z[]+/g) ?? []; if (/[s[]/.test(kinds[i]?.replace(/^%[\d.]*[lhjzt]*/, '')[0] ?? '')) keep(one); });
  }
  for (const match of body.matchAll(/\bcin\s*((?:>>\s*\w+\s*)+)/g)) for (const one of match[1]!.split('>>')) if (new RegExp(`\\bstring\\s+(?:\\w+\\s*,\\s*)*${literal(one.trim() || '-')}\\b|\\bchar\\s+${literal(one.trim() || '-')}\\s*\\[`).test(body)) keep(one);
  // Nothing comes from outside: the rules that follow a value have nothing to follow.
  const follows = given.size > 0 || /\bargv\s*\[|\bgetenv\s*\(/.test(body);
  for (let pass = 0; follows && pass < 2; pass += 1) {
    for (const match of body.matchAll(/^[ \t]*(?:(?:const|static|auto|char|std::string|string|unsigned)\b[ \t*&]*){0,4}([A-Za-z_]\w*)[ \t]*(?:\[[^\]\n]*\][ \t]*)?\+?=(?!=)([^;\n]{1,400})/gm)) if (holds(match[2]!)) keep(match[1]);
    for (const match of body.matchAll(/\b(?:v?sn?printf|strn?cpy|strn?cat|strlcpy|strlcat|memcpy)\s*\(/g)) { const all = parts(argument(body, match.index + match[0].length, true)); if (all.slice(1).some(holds)) keep(all[0]); }
  }
  const call = (open: RegExp, at: number, key: string, text: string, only?: (value: string) => boolean) => { if (follows) for (const match of body.matchAll(open)) { const value = parts(argument(body, match.index + match[0].length, true))[at]?.trim() ?? ''; if (value && holds(value) && (!only || only(value))) say(match.index, key, text); } };
  call(/(?<![\w.>])(?:std::)?(?:system|popen|_popen)\s*\(/g, 0, 'command', 'runs a command that holds a value from outside the program, so whoever gives it could run their own commands. Start the program itself with its arguments as a list (execv, posix_spawn) and accept only values from a fixed list');
  const SQL = 'builds a SQL statement by pasting a value from outside into the text, so whoever gives it could read or change the database. Prepare the statement and bind the value';
  call(/\bsqlite3_(?:exec|prepare\w*)\s*\(/g, 1, 'sql', SQL); call(/\b(?:mysql_query|mysql_real_query|PQexec)\s*\(/g, 1, 'sql', SQL);
  const FORMAT = 'uses a value from outside as the format of a text, so a “%n” or “%s” in it reads or changes memory. Write printf("%s", value)';
  const name = (value: string) => /^\w+(?:\[[^\]]*\])?$/.test(value);
  call(/(?<!\w)printf\s*\(/g, 0, 'format', FORMAT, name); call(/(?<!\w)(?:fprintf|syslog)\s*\(/g, 1, 'format', FORMAT, name); call(/(?<!\w)snprintf\s*\(/g, 2, 'format', FORMAT, name);
  for (const match of plain.matchAll(/(?<![\w.>:])gets\s*\(/g)) say(match.index, 'memory', 'reads a line with gets, which writes past the end of its memory when the line is long. Use fgets with the size');
  for (const match of body.matchAll(/(?<!\w)(?:f|s)?scanf\s*\([^;]*?"(?:[^"\\]|\\.)*%(?:s|\[)[^"]*"/g)) say(match.index, 'memory', 'reads a word of any length into memory of a fixed size. Give the longest length in the format, such as "%63s" for 64 places');
  if (follows) for (const match of body.matchAll(/(?<!\w)(strcpy|strcat|sprintf)\s*\(/g)) {
    const all = parts(argument(body, match.index + match[0].length, true)), to = all[0]?.trim() ?? '', from = match[1] === 'sprintf' ? (/%s/.test(all[1] ?? '') ? all.slice(2) : []) : all.slice(1);
    if (/^\w+$/.test(to) && new RegExp(`\\bchar\\s+(?:[^;()]*,\\s*)?${literal(to)}\\s*\\[`).test(body) && from.some(holds) && !/\bstrlen\s*\(/.test(body)) say(match.index, 'memory', `copies a value of any length into ${to}, which has a fixed size, so a long one overwrites other memory. Use snprintf with sizeof(${to})`);
  }
  for (const match of plain.matchAll(/(?<!\w)(?:free\s*\(\s*(\w+)\s*\)|delete\s*(?:\[\s*\])?\s*(\w+))\s*;/g)) {
    const held = match[1] ?? match[2]!, from = match.index + match[0].length, after = blockFrom(plain, from), use = new RegExp(`(?<![\\w.>])${literal(held)}(?!\\w)`).exec(after);
    if (!use || /(?:^|[;{}\s])(?:return|break|continue|goto|exit|_exit|abort|throw|case|default|else)\b/.test(after.slice(0, use.index).replace(/\{[^{}]*\}/g, ''))) { if (!use || !/\breturn\s*\*?\s*$/.test(after.slice(0, use.index)) || /;/.test(after.slice(0, use.index))) continue; }
    const next = after.slice(use.index + held.length), before = after.slice(0, use.index);
    if (/^\s*(?:->|\[)/.test(next) || /\*\s*$/.test(before) && !/\w\s*\*\s*$/.test(before) || /(?:\bfree\s*\(\s*|\bdelete\s*(?:\[\s*\])?\s*)$/.test(before)) say(from + use.index, 'memory', `uses ${held} after its memory was given back in line ${lineAt(body, match.index)}. Use it first, and set it to NULL when it is freed`);
  }
  for (const match of plain.matchAll(/(?<![\w.>:])(?:tmpnam|mktemp|tempnam)\s*\(/g)) say(match.index, 'file', 'picks the name of a temporary file before it is made, so another program can put its own file there. Use mkstemp');
  for (const match of body.matchAll(/CURLOPT_SSL_VERIFY(?:PEER|HOST)\s*,\s*(?:0L?|false)\b|SSL_CTX_set_verify\s*\([^,]+,\s*SSL_VERIFY_NONE/g)) say(match.index, 'tls', 'does not check who it is connected to, so others could read or change what is sent. Leave certificate checks on');
  for (const match of body.matchAll(/\b\w*(?:token|secret|password|session_?id|otp|api_?key)\w*(?:\[[^\]]*\])?\s*=[^;\n]{0,60}(?<!\w)s?rand\s*\(/gi)) say(match.index, 'random', 'makes a secret from rand(), which can be guessed. Use getrandom, arc4random or the system’s random device');
  return out;
}

function contract(body: string): WeakSpot[] {
  const out: WeakSpot[] = [], say = (at: number, key: string, text: string) => { out.push({ line: lineAt(body, at), key, text }); };
  const maps = Array.from(body.matchAll(/\bmapping\s*\([^;]*?\)\s*(?:(?:public|private|internal)\s+)?(\w+)\s*;/g), (match) => match[1]!);
  const safeMath = /\bSafeMath\b/.test(body), old = /pragma\s+solidity\s*[^;]*?0\.([4-7])\./.test(body) && !/pragma\s+solidity\s*[^;]*?0\.8/.test(body);
  for (const match of body.matchAll(/\b(function\s*\w*|constructor|receive|fallback)\s*\(([^)]*)\)([^{;]*)\{/g)) {
    const start = match.index + match[0].length, inside = blockFrom(body, start), head = match[3]!, open = (/\b(?:public|external)\b/.test(head) || (old && !/\b(?:internal|private)\b/.test(head))) && !/constructor/.test(match[1]!) && !new RegExp(`\\bcontract\\s+${literal(/function\s*(\w*)/.exec(match[1]!)?.[1] || '-')}\\b`).test(body);
    const guarded = /\b(?:only\w+|auth\w*|initializer|reinitializer|restricted|requires\w*|governance\w*)\b/i.test(head) || /\bmsg\.sender\b|_msgSender\(\)|\b_?(?:check|only|authorize|enforce|require)[A-Z]\w*\(|\bhasRole\(/.test(inside.replace(/msg\.sender\.\w+|\b_?owner\s*=\s*(?:payable\s*\(\s*)?msg\.sender|\b(?:transfer|send|value|selfdestruct|suicide)\s*\(\s*(?:payable\s*\(\s*)?msg\.sender/g, ''));
    const takes = match[2]!.split(',').map((one) => one.trim().split(/\s+/).pop() ?? '').filter((one) => /^\w+$/.test(one));
    const pay = /\.call\s*(?:\{[^}]*\bvalue\s*:|\.value\s*\()/.exec(inside);
    if (pay && !/\b(?:nonReentrant|noReentr\w*|lock|mutex)\b/i.test(head)) {
      const before = inside.slice(0, pay.index), after = inside.slice(pay.index);
      // A piece of a list held under a name of its own changes the list as well.
      const near = Array.from(before.matchAll(/\b(?:var|\w+\s+storage)\s+(\w+)\s*=\s*(\w+)\s*\[/g)).find((one) => maps.includes(one[2]!) && !new RegExp(`\\b${one[1]!}\\.\\w+\\s*(?:-=|=(?!=))`).test(before) && new RegExp(`\\b${one[1]!}\\.\\w+\\s*(?:-=|=(?!=))`).test(after));
      const late = near?.[2] ?? maps.find((name) => new RegExp(`\\b${name}\\s*\\[`).test(before) && !new RegExp(`\\b${name}\\s*(?:\\[[^\\]]*\\])+\\s*(?:[-+]?=(?!=)|--)|\\bdelete\\s+${name}\\b`).test(before) && new RegExp(`\\b${name}\\s*(?:\\[[^\\]]*\\])+\\s*(?:[-+]?=(?!=)|--)|\\bdelete\\s+${name}\\b`).test(after));
      if (late) say(start + pay.index, 'reentry', `sends money before ${late} is changed, so the receiver can call again and be paid again and again. Change ${late} first, then send, and add a nonReentrant guard`);
    }
    if (open && !guarded) {
      const end = /\b(?:selfdestruct|suicide)\s*\(/.exec(inside); if (end) say(start + end.index, 'rights', 'lets anyone destroy the contract and take what it holds. Allow it to the owner only');
      const own = /(?<![\w.])_?owner\s*=(?!=)/.exec(inside); if (own) say(start + own.index, 'rights', 'lets anyone make themselves the owner. Allow it to the present owner only');
      const other = /(\w+)\.delegatecall\s*\(/.exec(inside); if (other && takes.includes(other[1]!)) say(start + other.index, 'rights', 'runs code of an address anyone may give, with everything this contract holds. Call only a fixed address');
      const drain = /(?<!\w)(\w+)\.transfer\s*\(\s*address\(this\)\.balance\s*\)|payable\s*\(\s*(\w+)\s*\)\.transfer\s*\(\s*address\(this\)\.balance/.exec(inside); if (drain && takes.includes(drain[1] ?? drain[2]!)) say(start + drain.index, 'rights', 'lets anyone send all the contract holds to themselves. Allow it to the owner only');
      const taken = /(?<!\bsuper)\.(?:safeT|t)ransferFrom\s*\(\s*(?:\w+\s*,\s*)?(\w+)\s*,/.exec(inside); if (taken && takes.includes(taken[1]!)) say(start + taken.index, 'rights', 'moves tokens from any address the caller names, so whoever once allowed this contract can be emptied. Take them from msg.sender');
    }
    const signed = /\becrecover\s*\(/.exec(inside); if (signed && !/address\s*\(\s*0(?:x0+)?\s*\)/.test(inside)) say(start + signed.index, 'signature', 'does not notice a broken signature: ecrecover then gives the zero address, which matches an empty owner. Refuse address(0), or use OpenZeppelin’s ECDSA');
  }
  for (const match of body.matchAll(/\b(?:require|if|assert)\s*\([^;{]*?\btx\.origin\b[^;{]*/g)) if (!/tx\.origin\s*[!=]=\s*(?:msg\.sender|_msgSender)|msg\.sender\s*[!=]=\s*tx\.origin/.test(match[0])) say(match.index, 'origin', 'decides who is allowed by tx.origin, so any contract the owner is led to can act as the owner. Compare msg.sender');
  const INNER = String.raw`(?:[^()]|\((?:[^()]|\([^()]*\))*\))*`;
  for (const match of body.matchAll(new RegExp(String.raw`(?:^|[{};)]|\belse\b)[ \t]*((?:payable|address)\s*\(${INNER}\)|[\w.]+(?:\[[^\]]*\])*(?:\.\w+)*)\.(?:(?:call|delegatecall|callcode)\s*(?:\{[^}]*\}|\.(?:value|gas)\s*\(${INNER}\))*|send)\s*\(${INNER}\)\s*;`, 'gm'))) if (!/\b(?:require|assert|return|if|while)\s*\($|=\s*$/.test(match[0].slice(0, -match[1]!.length))) say(match.index + match[0].indexOf(match[1]!), 'unchecked', 'does not look whether the call worked, so money that never arrived counts as sent. Keep the answer and require it: (bool ok, ) = …; require(ok)');
  const CHANCE = 'draws a chance from the block, which the one who makes the block can choose and others can work out first. Use a verifiable random source such as Chainlink VRF';
  // Statement by statement: one search over the whole text would start again at every letter.
  for (const match of body.matchAll(/[^;{}]+/g)) {
    const said = match[0];
    if (!/\b(?:block\.(?:timestamp|number|difficulty|prevrandao|coinbase|basefee|blockhash)|blockhash\s*\(|now\b)/.test(said)) continue;
    const hashed = /\b(?:keccak256|sha3|sha256)\s*\(/.test(said), deep = /\bblock\.(?:difficulty|prevrandao|coinbase|blockhash)|\bblockhash\s*\(/.test(said);
    // Time counted in days also uses %, so a chance needs a hash or a value only the block's maker knows.
    if (((hashed || deep) && /\)\s*[%&]\s*[\w(]|\)\s*\/\s*\w|\w\s*%\s*\w/.test(said)) || ((hashed || deep) && /rand|lucky|winner|seed|answer|guess/i.test(said))) say(match.index + said.search(/\S/), 'random', CHANCE);
  }
  if (old && !safeMath) {
    const counts = [...maps, ...Array.from(body.matchAll(/^[ \t]*uint\w*\s+(?:(?:public|private|internal)\s+)*(\w+)\s*(?:=[^;]*)?;/gm), (match) => match[1]!)], at = [...new Set(counts)].map((name) => body.search(new RegExp(`(?<![\\w.])${name}\\s*(?:\\[[^\\]]*\\])*\\s*[-+*]=(?!=)`))).filter((one) => one >= 0).sort((x, y) => x - y)[0] ?? body.search(/\buint\w*\s+\w+\s*=\s*[\w().]+\s*\*\s*[\w().]+\s*;/);
    if (at >= 0) say(at + /^\s*/.exec(body.slice(at))![0].length, 'overflow', 'counts in a Solidity version that does not notice when a number runs over, so a balance can jump from 0 to the largest number. Use version 0.8 or later');
  }
  return out;
}

function shellScript(raw: string): WeakSpot[] {
  const body = raw.replace(/^(\s*)#(?!!).*$/gm, '$1').replace(/(\s)#[^"'\n]*$/gm, '$1'), out: WeakSpot[] = [], say = (at: number, key: string, text: string) => { out.push({ line: lineAt(body, at), key, text }); };
  const given = new Set(['1', '2', '3', '@', '*', 'REPLY', 'QUERY_STRING']);
  for (const match of body.matchAll(/\bread\s+((?:-\w+\s+(?:"[^"]*"\s+|'[^']*'\s+)?)*)([A-Za-z_]\w*)/g)) given.add(match[2]!);
  for (const match of body.matchAll(/^\s*(?:local\s+|export\s+)?([A-Za-z_]\w*)="?\$\{?([\w@*]+)\}?"?\s*$/gm)) if (given.has(match[2]!)) given.add(match[1]!);
  const holds = (text: string) => Array.from(text.replace(/'[^']*'/g, '').matchAll(/\$\{?([\w@*]+)\}?/g)).some((match) => given.has(match[1]!) && !new RegExp(`case\\s+"?\\$\\{?${literal(match[1]!)}\\}?"?\\s+in|\\[\\[\\s*"?\\$\\{?${literal(match[1]!)}\\}?"?\\s*(?:=~|==)`).test(body));
  for (const match of body.matchAll(/(?:^|[;&|]\s*|\bthen\s+|\bdo\s+|\bsudo\s+)[ \t]*(?:eval\s+|(?:ba|z)?sh\s+-c\s+)([^\n;]+)/gm)) if (holds(match[1]!)) say(match.index + match[0].search(/\S/), 'command', 'runs a text that holds a value from outside as a command, so whoever gives it could run their own commands. Call the program directly with "$value" as one argument');
  if (!/^\s*set\s+-[a-z]*u|set\s+-o\s+nounset/m.test(body)) for (const match of body.matchAll(/\brm\s+(?:-[a-zA-Z]+\s+)*-[a-zA-Z]*[rR][a-zA-Z]*\s+(?:-[a-zA-Z]+\s+)*"?\$\{?([A-Za-z_]\w*|\d)\}?"?\/(?:\*|"|\s|$)/gm)) {
    const name = match[1]!, set = new RegExp(`(?:^|[\\s;])${name}=(?!["']?(?:\\$\\{?[\\w@]+\\}?["']?)?\\s*$)\\S`, 'm').test(body), looked = new RegExp(`(?:-n|-z|-d)\\s+"?\\$\\{?${name}\\}?|\\$\\{${name}:[?-]`).test(body);
    if (!set && !looked) say(match.index, 'delete', `deletes everything on the machine when ${name} is empty. Write "\${${name}:?}/", which stops the script then`);
  }
  for (const match of body.matchAll(/\b(?:curl|wget)\b[^\n|;]*\bhttp:\/\/(?!localhost|127\.)[^\n|;]*\|\s*(?:sudo\s+)?(?:ba|z)?sh\b/g)) say(match.index, 'download', 'runs a script that comes over an open line, which anyone on the way can change. Use https, and compare its checksum');
  return out;
}

export function nativeWeakSpots(name: string, raw: string): WeakSpot[] {
  if (/(?:^|\/)(?:tests?|spec|third_party|vendor|node_modules)\//i.test(name) || /\.t\.sol$/i.test(name)) return [];
  if (SHELL.test(name)) return shellScript(raw);
  const body = bare(raw);
  return CONTRACT.test(name) ? contract(body) : cProgram(body);
}
