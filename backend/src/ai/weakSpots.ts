/**
 * Weak places a build can be attacked through, which running it does not show. Xroga's own rules; the kinds come from
 * Semgrep (following a value from where a person sets it to where it does something) and Trivy (settings files), studied
 * in docs/xroga/donor-study/BATCH6-AUDIT-20261223.md. A finding sends the build back for repair, so a rule says nothing
 * unless it is sure: a value that is checked anywhere in the file is left alone.
 */
import { languageOf, serverHelpers, serverWeakSpots, takesIn, type ServerHelper } from './weakSpotsServer.js';
import { nativeFile, nativeWeakSpots } from './weakSpotsNative.js';
import { cloudWeakSpots } from './weakSpotsCloud.js';
import { argument, lineAt, literal, parts } from './weakSpotsText.js';

export interface WeakSpot { line: number; key: string; text: string }

const CODE = /\.(?:tsx|ts|jsx|js|mjs|cjs|py|php|vue|svelte)$/i;
/** Where a value comes from someone else. */
const GIVEN = /\b(?:req|request|ctx|c)\.(?:query|params|body|headers|cookies|args|form|values|files|GET|POST|query_params|path_params)\b|\breq\.(?:url|originalUrl)\b|\b(?:await\s+)?(?:req|request)\.(?:json|formData|text|get_json)\(|\$_(?:GET|POST|REQUEST|COOKIE)\b|\blocation\.(?:search|hash)\b|\bnew\s+URLSearchParams\(|\bsearchParams\.get\(/;
/** What makes a value harmless: turned into a number, given a fixed shape, or written so that it cannot act. */
const MADE_SAFE = /\b(?:Number|parseInt|parseFloat|Boolean|int|float|bool|encodeURIComponent|encodeURI|escapeHtml|escape_html|htmlspecialchars|htmlentities|escapeshellarg|escapeshellcmd|basename|secure_filename|sanitize\w*|clean\w*|validate\w*|verify\w*|slugify|UUID)\s*\(|DOMPurify|\.(?:parse|safeParse|parseAsync|validate|basename)\(|\bshlex\.quote\(|\.length\b/;

/** What is left of a line without the parts already made harmless, so that one safe part does not excuse its neighbour. */
const rest = (text: string) => text.replace(/\b(?:Number|parseInt|parseFloat|int|float|encodeURIComponent|escapeHtml|escape_html|htmlspecialchars|escapeshellarg|(?:path\.)?basename|(?:shlex\.)?quote|secure_filename)\((?:[^()]|\([^()]*\))*\)/g, '0');
const without = (body: string) => body.replace(/\/\*[\s\S]*?\*\//g, (text) => text.replace(/[^\n]/g, ' ')).replace(/(^|\s)\/\/.*$/gm, '$1');

interface Sink { open: RegExp; all?: boolean; /** Harmful only when the whole value is given, not a part of a fixed address or page. */ whole?: boolean; also?: RegExp; key: string; text: string }
const SINKS: readonly Sink[] = [
  { open: /(?:(?<![\w$.\])/])exec|\b(?:child_process|cp)\.exec|\bexecSync|\bos\.system|\bos\.popen|\bshell_exec|\bpassthru|\bproc_open)\s*\(/g, key: 'command', text: 'runs a command that holds a value a person sends, so anyone could run their own commands. Call the program with its arguments as a separate list and no shell, and accept only values from a fixed list' },
  { open: /\b(?:subprocess\.\w+|spawn|spawnSync|execFile)\s*\(/g, all: true, also: /shell\s*[:=]\s*(?:true|True)/, key: 'command', text: 'runs a command that holds a value a person sends, so anyone could run their own commands. Call the program with its arguments as a separate list and no shell, and accept only values from a fixed list' },
  { open: /(?<![\w.])(?:eval|new\s+Function|setTimeout)\s*\(|\bvm\.runIn\w+\s*\(/g, whole: true, key: 'code', text: 'runs a value a person sends as code. Read it as data (JSON.parse, a small parser) instead' },
  { open: /\b(?:readFile|readFileSync|writeFile|writeFileSync|appendFile|createReadStream|createWriteStream|unlink|unlinkSync|rm|rmSync|readdir|readdirSync|sendFile|send_file|res\.download|file_get_contents|include|require_once)\s*\(|(?<![\w.])open\s*\(/g, key: 'path', text: 'opens a file whose path holds a value a person sends, so “../” could reach any file. Look the file up by its id, or keep only the base name and check that the full path stays inside its folder' },
  { open: /(?<![\w.])fetch\s*\(|\b(?:axios(?:\.\w+)?|requests\.\w+|httpx\.\w+|https?\.(?:get|request)|got|urlopen|curl_init)\s*\(/g, whole: true, key: 'address', text: 'fetches an address a person sends, which could reach private services behind the server. Allow only named hosts over https, and refuse private addresses and redirects' },
  { open: /\b(?:res\.redirect|redirect|RedirectResponse|location\.(?:assign|replace))\s*\(/g, whole: true, key: 'redirect', text: 'sends people to an address taken from the request, which others can use for false links. Accept only a path on this site: it starts with one “/” and not with “//”' },
  { open: /\b(?:document\.write(?:ln)?|insertAdjacentHTML|render_template_string|Markup)\s*\(/g, all: true, key: 'markup', text: 'puts a value a person sends into the page as markup, so it could run its own script there. Show it as text (textContent, or {value} in React), or clean it with DOMPurify when markup is really needed' },
];
const ASSIGNED: readonly Sink[] = [
  { open: /\.(?:innerHTML|outerHTML)\s*\+?=(?!=)\s*/g, key: 'markup', text: SINKS[6]!.text },
  { open: /__html\s*:\s*/g, key: 'markup', text: SINKS[6]!.text },
  { open: /\blocation(?:\.href)?\s*=(?!=)\s*/g, whole: true, key: 'redirect', text: SINKS[5]!.text },
];

/** A function that does harm with one of its values: which one, and what it does. */
interface Helper { name: string; at: number; file: string; key: string; text: string; whole: boolean }
const WHOLE = new Set(['code', 'address', 'redirect']);

/** The functions of a file with the names of their values and what stands in them. */
function functionsOf(body: string, python: boolean): Array<{ name: string; takes: string[][]; body: string }> {
  const out: Array<{ name: string; takes: string[][]; body: string }> = [];
  const START = python ? /^([ \t]*)(?:async[ \t]+)?def[ \t]+(\w+)[ \t]*\(/gm
    : /()(?:\bfunction\s*\*?\s*|\b(?:const|let|var)\s+|\bexports\.|^[ \t]*(?:(?:async|static|public|private|protected)\s+)*)([A-Za-z_$][\w$]*)\s*(?:=\s*(?:async\s*)?(?:function\s*\w*\s*)?)?\(/gm;
  for (const match of body.matchAll(START)) {
    const name = match[2]!, from = match.index + match[0].length, given = argument(body, from, true), after = from + given.length + 1;
    if (out.length >= 200 || !given.trim() || /^(?:if|for|while|switch|catch|return|with|function|await|super)$/.test(name)) continue;
    let inside = '';
    if (python) {
      const open = body.indexOf('\n', after), lines = body.slice(open + 1).split('\n'), end = lines.findIndex((line) => line.trim() && /^[ \t]*/.exec(line)![0].length <= match[1]!.length);
      inside = lines.slice(0, end < 0 ? lines.length : end).join('\n');
    } else {
      const next = /^\s*(?::\s*[\w<>[\]|., ]+?)?\s*(?:=>\s*(\{)?|(\{))/.exec(body.slice(after, after + 200));
      if (!next) continue;
      inside = next[1] || next[2] ? argument(body, after + next[0].length, true, 40_000) : body.slice(after + next[0].length, after + next[0].length + 600).split(/;|\n\s*\n/)[0]!;
    }
    const takes = parts(given).filter((one) => !/^(?:self|cls)$/.test(one)).slice(0, 6).map((one) => (one.startsWith('{') ? one.slice(1, one.lastIndexOf('}')).split(',').map((part) => part.replace(/=.*$/, '').split(':').pop()!.trim()) : [one.replace(/[?:=][\s\S]*$/, '').replace(/^\.\.\.|^\*+/, '').trim()]).filter((word) => /^\$?[A-Za-z_][\w$]*$/.test(word)));
    out.push({ name, takes, body: inside });
  }
  return out;
}

/**
 * Follows values from where they arrive to where they act. helpers are functions already known to do harm with a value; seed
 * asks another question: what happens to these names, whoever filled them.
 */
function followedValues(raw: string, helpers: readonly Helper[] = [], seed?: readonly string[]): WeakSpot[] {
  if (!seed && !GIVEN.test(raw)) return [];
  const body = without(raw), out: WeakSpot[] = [], given = new Map<string, boolean>(), lines = body.split('\n');
  /** A name kept with false starts with fixed text, such as https://api.example.com/, so it cannot lead somewhere else. */
  const holds = (text: string, whole = false) => {
    // A name inside plain quotes is only a word; inside ${ } it is the value.
    const bare = text.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""').replace(/`(?:\\.|[^`\\])*`/g, (piece) => Array.from(piece.matchAll(/\$\{([^}]*)\}/g), (match) => ` ${match[1]} `).join(' '));
    // In Python an f"..." text and in PHP a "..." text hold values as well.
    const written = /\bf["']/.test(text) ? Array.from(text.matchAll(/\{([^{}]*)\}/g), (match) => match[1]).join(' ') : /\$[A-Za-z_]/.test(text) ? text : '';
    const said = `${bare} ${written}`;
    if (!seed && GIVEN.test(said)) return true;
    for (const [name, free] of given) if ((free || !whole) && new RegExp(`(?<![\\w$.])${literal(name)}(?![\\w$]|\\s*:(?!:))`).test(said)) return true;
    return false;
  };
  const safe = (name: string) => new RegExp(`(?:\\.(?:includes|has|test|indexOf|match|startsWith|hasOwnProperty)|in_array|isValid\\w*|is_valid\\w*|check\\w*|assert\\w*|allowed\\w*)\\(\\s*[^()]{0,60}${literal(name)}(?![\\w$])|(?<![\\w$.])${literal(name)}\\s+(?:not\\s+)?in\\s+|(?<![\\w$.])${literal(name)}\\.(?:startsWith|match|hostname|origin|host)\\b|(?<![\\w$.])${literal(name)}\\s*[!=]==?\\s*["']`).test(body);
  for (const name of seed ?? []) if (!safe(name)) given.set(name, true);
  if (seed && !given.size) return [];
  for (let pass = 0; pass < 2; pass += 1) lines.forEach((text, index) => {
    const set = /^\s*(?:export\s+)?(?:(?:const|let|var)\s+)?(\{[^=]*\}|\[[^=]*\]|\$?[A-Za-z_][\w$]*)\s*(?::\s*[\w<>[\]| ,.]+)?\s*=(?![=>])\s*(.+)$/.exec(text);
    const kept = set && rest(set[2]!);
    if (!set || !kept || MADE_SAFE.test(kept) || !holds(kept)) return;
    const names = /^[{[]/.test(set[1]!) ? set[1]!.slice(1, -1).split(',').map((part) => part.replace(/=.*$/, '').split(':').pop()!.replace('...', '').trim()) : [set[1]!];
    for (const name of names) if (/^\$?[A-Za-z_][\w$]*$/.test(name) && !given.has(name) && !safe(name)) given.set(name, !/^["'`](?!["'`]|\$\{)/.test(set[2]!));
  });
  const harmful = (value: string, whole?: boolean) => !!value && !MADE_SAFE.test(rest(value)) && holds(rest(value), whole)
    && (!whole || /^(?:await\s+)?(?:new\s+URL\(\s*)?(?:String\(\s*)?(?:\(\s*)?[\w$.]+[\w$.[\]'"!?()]*(?:\s*(?:\|\||\?\?)\s*["'`][^"'`]*["'`])?(?:\s+as\s+\w+)?\)*$/.test(value) || (/^`\$\{([^}]*)\}/.test(value) && holds(/^`\$\{([^}]*)\}/.exec(value)![1]!, true)));
  const look = ({ open, all, whole, also, key, text }: Sink, take: (at: number) => string) => {
    for (const match of body.matchAll(open)) {
      // The first word of a definition is not a call.
      if (/\b(?:function|def)\s+$/.test(body.slice(Math.max(0, match.index - 12), match.index))) continue;
      // A word inside a text is not a call either.
      const before = body.slice(body.lastIndexOf('\n', match.index) + 1, match.index);
      if (["'", '"'].some((quote) => before.split(quote).length % 2 === 0)) continue;
      const value = take(match.index + match[0].length).trim();
      if ((also && !also.test(value)) || !harmful(value, whole)) continue;
      out.push({ line: lineAt(body, match.index), key, text });
    }
  };
  for (const sink of SINKS) look(sink, (at) => argument(body, at, sink.all));
  for (const sink of ASSIGNED) look(sink, (at) => { const end = body.slice(at, at + 1_500).search(sink.key === 'redirect' || !sink.open.source.startsWith('__') ? /;|\n(?!\s*[.+`])/ : /\}/); return end < 0 ? body.slice(at, at + 1_500) : body.slice(at, at + end); });
  for (const helper of helpers) {
    // The word must be the call itself, on its own or on what was brought in from that file.
    for (const match of body.matchAll(new RegExp(`(?<![\\w$.])${literal(helper.name).replace('\\.', '\\s*\\.\\s*')}\\s*\\(`, 'g'))) {
      const start = match.index + match[0].length, before = body.slice(body.lastIndexOf('\n', match.index) + 1, match.index);
      if (/\b(?:function|def)\s+$/.test(before) || ["'", '"'].some((quote) => before.split(quote).length % 2 === 0)) continue;
      const value = parts(argument(body, start, true))[helper.at];
      if (value && harmful(value, helper.whole)) out.push({ line: lineAt(body, match.index), key: helper.key, text: `hands a value a person sends to ${helper.name.split('.').pop()}${helper.file ? ` in ${helper.file}` : ''}, which ${helper.text}` });
    }
  }
  if (seed) return out;
  // The whole of what was sent, stored as it is: a person adds a field such as role or price of their own.
  for (const match of body.matchAll(/(?<!(?:Hmac|Hash|hmac|hash|digest)(?:\([^()]*\))?\s*)\.(?:create|insert|insertOne|insertMany|update|updateOne|updateMany|upsert|findByIdAndUpdate|findOneAndUpdate|save)\(\s*(?:[^()]{0,80}[,:]\s*)?(?:\{\s*(?:data\s*:\s*|\$set\s*:\s*)?(?:\.\.\.)?)?(?:req|request)\.body\s*[,)}]/g)) {
    out.push({ line: lineAt(body, match.index), key: 'fields', text: 'stores everything a request sends, so a person could set fields that are not theirs, such as a role or a price. Take the allowed fields one by one' });
  }
  for (const match of body.matchAll(/\.(?:find|findOne|deleteOne|deleteMany|aggregate)\(\s*(?:req|request)\.(?:body|query)\s*[,)]/g)) {
    out.push({ line: lineAt(body, match.index), key: 'query', text: 'uses what a request sends as the whole database query, so a person could ask for other people’s rows. Build the query from named fields turned into text or numbers' });
  }
  return out;
}

const ACTS = new RegExp([...SINKS, ...ASSIGNED].map(({ open }) => open.source).join('|'));
/** Paths without their endings, so that what a file brings in can be found. */
const stem = (name: string) => name.replace(/^\.\//, '').replace(/\.(?:tsx|ts|jsx|js|mjs|cjs|py)$/i, '').replace(/\/(?:index|__init__)$/, '');

/** Finds the functions behind a file, also in the files it brings in, that do harm with a value handed to them. */
function helperFinder(files: Record<string, string>) {
  let stems: Map<string, string> | undefined;
  const known = new Map<string, Helper[]>();
  const find = (from: string, address: string, python: boolean): string | undefined => {
    if (!stems) { stems = new Map(); for (const name of Object.keys(files)) if (CODE.test(name)) stems.set(stem(name), name); }
    if (python) { const path = address.replace(/^\.+/, '').replace(/\./g, '/'), near = from.split('/').slice(0, -1).concat(path).join('/'); return stems.get(near) ?? stems.get(path) ?? stems.get(`src/${path}`); }
    if (/^[@~]\//.test(address)) { const path = stem(address.slice(2)); return stems.get(`src/${path}`) ?? stems.get(path) ?? stems.get(`app/${path}`); }
    if (!address.startsWith('.')) return undefined;
    const path = from.split('/').slice(0, -1);
    for (const part of address.split('/')) if (part === '..') path.pop(); else if (part !== '.') path.push(part);
    return stems.get(stem(path.join('/')));
  };
  const own = (name: string, depth: number): Helper[] => {
    const key = `${depth}|${name}`, had = known.get(key);
    if (had) return had;
    known.set(key, []);
    const raw = files[name] ?? '';
    if (raw.length > 400_000) return [];
    const near = depth > 0 ? brought(name, depth - 1) : [];
    if (!ACTS.test(raw) && !near.length) return [];
    const list = functionsOf(without(raw), /\.py$/i.test(name));
    let found: Helper[] = [];
    // The second time round it also knows the functions of the file itself.
    for (let pass = 0; pass < 2; pass += 1) {
      const all = [...near, ...found], next: Helper[] = [];
      for (const one of list) {
        if (!ACTS.test(one.body) && !all.some((helper) => one.body.includes(helper.name))) continue;
        one.takes.forEach((names, at) => {
          const spot = names.length ? followedValues(one.body, all.filter((helper) => helper.name !== one.name), names)[0] : undefined;
          if (spot) next.push({ name: one.name, at, file: name, key: spot.key, text: spot.text.replace(/^hands .*?, which /, ''), whole: WHOLE.has(spot.key) });
        });
      }
      found = next;
      if (!found.length) break;
    }
    known.set(key, found);
    return found;
  };
  /** PHP finds its classes by itself, so nothing says which file a function comes from: a name only one file has is taken as that one. */
  let php: Helper[] | undefined;
  const phpHelpers = (): Helper[] => {
    if (php) return php;
    php = [];
    const times = new Map<string, number>(), all = Object.keys(files).filter((name) => /\.php$/i.test(name) && !/(?:^|\/)(?:vendor|tests?)\//.test(name) && files[name]!.length <= 400_000).slice(0, 2_000);
    for (const name of all) for (const match of files[name]!.matchAll(/\bfunction\s+(\w+)\s*\(/g)) times.set(match[1]!, (times.get(match[1]!) ?? 0) + 1);
    return (php = all.flatMap((name) => own(name, 0)).filter((helper) => times.get(helper.name) === 1));
  };
  const brought = (name: string, depth: number): Helper[] => {
    const raw = files[name] ?? '', python = /\.py$/i.test(name), out: Helper[] = [];
    if (/\.php$/i.test(name)) return depth > 0 ? phpHelpers().filter((helper) => helper.file !== name && raw.includes(helper.name)) : [];
    const LINES = python ? /^[ \t]*(?:from[ \t]+([\w.]+)[ \t]+import[ \t]+([^\n]+)|import[ \t]+([\w.]+)(?:[ \t]+as[ \t]+(\w+))?)/gm : /\bimport\s+([^'";]*?)\s+from\s*['"]([^'"]+)['"]|\b(?:const|let|var)\s+(\{[^}]*\}|[\w$]+)\s*=\s*(?:await\s+import|require)\(\s*['"]([^'"]+)['"]/g;
    for (const match of raw.matchAll(LINES)) {
      const address = python ? match[1] ?? match[3]! : match[2] ?? match[4]!, words = python ? match[2] ?? '' : match[1] ?? match[3]!;
      const file = find(name, address, python);
      if (!file || file === name) continue;
      const braces = python ? words.replace(/[()]/g, '') : /\{([\s\S]*)\}/.exec(words)?.[1] ?? '', rest = python ? match[4] ?? match[3] ?? '' : words.replace(/\{[\s\S]*\}/, '').replace(/\*\s*as\s*/, '').replace(/,/g, '').trim();
      const called = new Map(braces.split(',').map((one) => one.replace(/^\s*type\s/, '').trim().split(/\s+as\s+|\s*:\s*/)).filter(([first]) => first).map(([first, second]) => [first!, second ?? first!]));
      for (const helper of own(file, depth)) {
        const as = called.get(helper.name);
        if (as) out.push({ ...helper, name: as });
        else if (rest) out.push({ ...helper, name: `${rest}.${helper.name}` }, ...(new RegExp(`export\\s+default\\s+(?:async\\s+)?(?:function\\s+)?${literal(helper.name)}\\b|module\\.exports\\s*=\\s*${literal(helper.name)}\\b`).test(files[file]!) ? [{ ...helper, name: rest }] : []));
      }
    }
    return out;
  };
  return (name: string): Helper[] => (CODE.test(name) && GIVEN.test(files[name] ?? '') ? [...brought(name, 1), ...own(name, 1).map((helper) => ({ ...helper, file: '' }))] : []);
}

/** Settings in code that turn a protection off. */
const TURNED_OFF: ReadonlyArray<[RegExp, string, string]> = [
  [/\bcors\(\s*\{(?=[^}]*credentials\s*:\s*true)(?=[^}]*origin\s*:\s*(?:true|['"]\*['"]))/, 'cors', 'lets every website act as the signed-in person (any origin, with credentials). Name the origins that may call it'],
  [/(?<!ssl\s*:\s*\{\s*)rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED['"\]]*\s*=\s*['"]?0|\bverify\s*=\s*False\b|CURLOPT_SSL_VERIFYPEER\s*,\s*(?:false|0)/, 'tls', 'does not check who it is connected to, so others could read or change what is sent. Leave certificate checks on'],
  [/algorithms?\s*[:=]\s*\[?\s*['"]none['"]/i, 'token', 'accepts sign-in tokens that nobody signed. Name the one algorithm used'],
  [/\b(?:jwt|jsonwebtoken)\.sign\([^;]{0,200}?,\s*(?:process\.env\.\w+\s*(?:\|\||\?\?)\s*)?['"][^'"]{1,60}['"]/, 'token', 'signs sign-in tokens with a text written in the code, so anyone who sees the code can sign in as anyone. Read the secret from a setting and stop at the start when it is missing'],
  [/(?:token(?!s)|secret|password|passcode|otp|session_?id|reset_?code|api_?key)\w*\s*[:=][^;\n]{0,80}Math\.random\(\)/i, 'random', 'makes a secret from Math.random(), which can be guessed. Use crypto.getRandomValues or crypto.randomUUID'],
  [/(?:createHash\(\s*['"](?:md5|sha1|sha256)['"]\s*\)|hashlib\.(?:md5|sha1|sha256)\(|\b(?:md5|sha1)\()[^;\n]{0,60}pass(?:word|wd)/i, 'hash', 'keeps passwords with a quick hash, which can be tried out by the billion. Use bcrypt, scrypt or argon2'],
  [/\bapp\.run\([^)]*debug\s*=\s*True/, 'debug', 'starts with the debugger open, which lets anyone run code on the server. Take debug from a setting that is off by default'],
  [/\bpickle\.loads?\(\s*(?:request|data|body|payload|file)|\byaml\.load\((?![^)]*Safe)/, 'load', 'reads data in a way that can run code hidden in it. Use JSON, or yaml.safe_load'],
  [/httpOnly\s*:\s*false/, 'cookie', 'lets any script on the page read the sign-in cookie. Set httpOnly to true'],
];

function dockerfile(body: string): WeakSpot[] {
  const out: WeakSpot[] = [], lines = body.split(/\r?\n/), stages = new Set<string>();
  let user = '', last = 0;
  lines.forEach((text, index) => {
    const line = index + 1, from = /^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+(\S+))?/i.exec(text);
    if (from) {
      user = ''; last = line;
      const image = from[1]!;
      if (!stages.has(image.toLowerCase()) && image !== 'scratch' && !image.includes('$') && !image.includes('@') && !/:(?!latest$)[^/]+$/.test(image)) out.push({ line, key: 'version', text: `starts from ${image} with no fixed version, so a later build can differ or break. Name the version` });
      if (from[2]) stages.add(from[2].toLowerCase());
      if (/distroless.*nonroot|:nonroot/.test(image)) user = 'nonroot';
    }
    const who = /^\s*USER\s+(\S+)/i.exec(text);
    if (who) user = who[1]!;
    if (/^\s*(?:ENV|ARG)\s+\w*(?:SECRET|PASSWORD|PRIVATE_KEY|API_KEY|ACCESS_TOKEN)\w*\s*[= ]\s*["']?(?!["']?\s*$|\$)[^\s"']{4,}/i.test(text)) out.push({ line, key: 'secret', text: 'writes a secret into the image, where everyone who gets the image can read it. Give it when the container starts, or as a build secret' });
    if (/^\s*(?:COPY|ADD)\s+(?:--\S+\s+)*\.env(?:\s|$)/i.test(text)) out.push({ line, key: 'secret', text: 'copies the .env file into the image. Leave it out and add it to .dockerignore' });
    if (/^\s*ADD\s+(?:--(?!checksum)\S+\s+)*https?:/i.test(text)) out.push({ line, key: 'download', text: 'downloads a file without checking it. Download it in a RUN step and compare its checksum' });
  });
  if (last && (!user || /^(?:root|0)(?::|$)/.test(user))) out.push({ line: last, key: 'root', text: 'runs the app as the root user. Add a USER line with an ordinary user before the command' });
  return out;
}

function workflow(body: string): WeakSpot[] {
  const out: WeakSpot[] = [];
  let run = -1;
  body.split(/\r?\n/).forEach((text, index) => {
    const line = index + 1, start = /^(\s*)(?:-\s+)?run\s*:/.exec(text), depth = /^\s*/.exec(text)![0].length;
    if (start) run = start[1]!.length; else if (text.trim() && depth <= run) run = -1;
    if (run >= 0 && /\$\{\{\s*github\.(?:event\.(?:issue|pull_request|comment|review|discussion|head_commit|commits)[\w.[\]*]*\.(?:title|body|message|name|email|ref|label)|head_ref)\s*\}\}/.test(text)) out.push({ line, key: 'command', text: 'puts text that anyone can write (a title, a comment, a branch name) straight into a command. Pass it through env and use "$NAME" in the command' });
  });
  if (/pull_request_target/.test(body) && /ref\s*:\s*\$\{\{\s*github\.(?:event\.pull_request\.head|head_ref)/.test(body)) out.push({ line: lineAt(body, body.search(/pull_request_target/)), key: 'trust', text: 'runs code from a stranger’s pull request with this repository’s secrets. Use pull_request instead' });
  const wide = body.search(/^\s*permissions\s*:\s*write-all/m);
  if (wide >= 0) out.push({ line: lineAt(body, wide) , key: 'rights', text: 'gives the workflow every right. Name only the ones it needs, such as contents: read' });
  return out;
}

const PLACES: ReadonlyArray<[RegExp, string, string]> = [
  [/^\s*(?:-\s+)?privileged\s*:\s*true/m, 'rights', 'gives a container full control of the machine it runs on (privileged). Take that out'],
  [/\/var\/run\/docker\.sock/, 'rights', 'hands the machine’s Docker control to a container, which is the same as full control. Take that mount out'],
  [/^\s*(?:hostNetwork|hostPID)\s*:\s*true/m, 'rights', 'shares the machine’s own network or processes with a container. Take that out'],
  [/^\s*-?\s*["']?(?:0\.0\.0\.0:)?(?:5432|3306|27017|6379|9200):(?:5432|3306|27017|6379|9200)["']?\s*$/m, 'port', 'opens the database to every network the machine is on. Bind it to 127.0.0.1, or drop the ports line since the other services reach it by name'],
];
function terraform(body: string): WeakSpot[] {
  const out: WeakSpot[] = [];
  for (const match of body.matchAll(/(?:ingress\s*\{|aws_security_group_rule"[^{]*\{)([^{}]*)\}/g)) if (/0\.0\.0\.0\/0|::\/0/.test(match[1]!) && /(?:from_port\s*=\s*(?:0|22|3389|3306|5432|6379|27017)\b)/.test(match[1]!)) out.push({ line: lineAt(body, match.index), key: 'port', text: 'opens a private port (remote control or a database) to the whole internet. Name the addresses that may use it' });
  const open = body.search(/\bacl\s*=\s*"public-read(?:-write)?"/);
  if (open >= 0) out.push({ line: lineAt(body, open), key: 'public', text: 'lets everyone read the storage bucket. Keep it private and give out signed links' });
  return out;
}

/**
 * A search pattern that can take minutes on a short text made for it: a group that repeats, and whose inside is one repeating part with nothing else that must be there
 * ((\w+)*, ([a-z]+\s?)+). The same text then fits in more ways than can be tried. Said only where a person's values arrive and the pattern must reach an end.
 */
export function slowPatterns(body: string): WeakSpot[] {
  if (!GIVEN.test(body)) return [];
  const out: WeakSpot[] = [], ATOM = /(\\[wWdDsS.\-]|\[(?:\\.|[^\]\\])+\]|\.|\\?[\w\s@-])([+*?]|\{\d+(?:,\d*)?\})?/y;
  for (const match of body.matchAll(/(?:[=(,:!&|?;{}[]\s*|\breturn\s+|^\s*)\/((?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+)\/[a-z]*|(?:\bRegExp\(\s*|\bre\.\w+\(\s*r?)(["'`])((?:\\.|(?!\2)[^\\\n])+)\2/gm)) {
    const pattern = match[1] ?? match[3]!;
    for (const group of pattern.matchAll(/\((?:\?:|\?<\w+>)?((?:\\.|\[(?:\\.|[^\]\\])*\]|[^()\\[|])+)\)(?:[+*]|\{\d+,\})([\s\S]*)/g)) {
      const after = group[2]!.replace(/^\)+/, '');
      if (!after || /^(?:\.\*|\[\\s\\S\]\*)\$?$/.test(after)) continue;
      const inside = group[1]!; let many = 0, needed = 0; ATOM.lastIndex = 0;
      while (ATOM.lastIndex < inside.length) { const one = ATOM.exec(inside); if (!one) { needed = 9; break; } if (/^(?:[+*]|\{\d+,\})/.test(one[2] ?? '')) many += 1; else if (!/^[?]|^\{0/.test(one[2] ?? '')) needed += 1; }
      if (many === 1 && !needed) { out.push({ line: lineAt(body, match.index + match[0].length - 1), key: 'pattern', text: 'uses a search pattern that can take minutes on a short text written for it, so one person could stop the server (a repeated group whose inside repeats too). Repeat only once, or give the parts a fixed separator, and limit the length of the text first' }); break; }
    }
  }
  return out;
}

/** What is wrong in one file, whatever kind it is. */
export function weakSpots(name: string, body: string, helpers: readonly Helper[] = [], server: readonly ServerHelper[] = []): WeakSpot[] {
  if (body.length > 400_000) return [];
  if (languageOf(name)) return serverWeakSpots(name, body, server);
  if (nativeFile(name)) return nativeWeakSpots(name, body);
  if (/(?:^|\/)(?:[\w.-]+\.)?Dockerfile(?:\.[\w-]+)?$/i.test(name)) return dockerfile(body);
  if (/(?:^|\/)\.github\/workflows\/[^/]+\.ya?ml$/i.test(name)) return workflow(body);
  if (/\.ya?ml$/i.test(name)) return [...cloudWeakSpots(name, body), ...PLACES.flatMap(([re, key, text]) => { const at = body.search(re); return at < 0 ? [] : [{ line: lineAt(body, at + (/^\s*/.exec(body.slice(at))?.[0].length ?? 0)), key, text }]; })];
  if (/\.tf$/i.test(name)) return [...terraform(body), ...cloudWeakSpots(name, body)];
  if (/\.(?:json|template|bicep)$/i.test(name)) return cloudWeakSpots(name, body);
  if (!CODE.test(name) || /(?:^|\/)(?:tests?|__tests__)\/|\.(?:test|spec)\.|(?:^|\/)xroga-[\w-]+\.js$/i.test(name)) return [];
  const bare = without(body);
  return [...followedValues(body, helpers), ...slowPatterns(bare), ...TURNED_OFF.flatMap(([re, key, text]) => { const at = bare.search(re); return at < 0 ? [] : [{ line: lineAt(bare, at), key, text }]; })];
}

/** The weak places a change brings in; what a repository already had is not this change's doing. */
export function newWeakSpots(files: Record<string, string>, base: Record<string, string> = {}): string[] {
  const out: string[] = [], now = helperFinder({ ...base, ...files }), then = helperFinder(base);
  // The other languages find the functions of the whole project by name, once for each language that changed.
  const known = new Map<unknown, ServerHelper[]>(), all = { ...base, ...files };
  const server = (name: string) => { const language = languageOf(name); if (!language || !takesIn(language, files[name] ?? base[name] ?? '')) return []; if (!known.has(language)) known.set(language, serverHelpers(all, language)); return known.get(language)!; };
  for (const [name, body] of Object.entries(files)) {
    if (body === base[name]) continue;
    const left = new Map<string, number>();
    if (base[name] !== undefined) for (const { key } of weakSpots(name, base[name]!, then(name), server(name))) left.set(key, (left.get(key) ?? 0) + 1);
    const said = new Set<string>();
    for (const { line, key, text } of weakSpots(name, body, now(name), server(name))) {
      if (left.get(key)) { left.set(key, left.get(key)! - 1); continue; }
      if (said.has(text)) continue;
      said.add(text);
      out.push(`${name} (line ${line}) ${text}.`);
    }
  }
  return out;
}

/** A database call whose statement is written right there, in any of the three quoting styles. */
const SQL_CALL = /(?:\.|->|::|\b)(?:query|execute|executemany|exec|prepare|raw|rawQuery|all|get|run|\$queryRawUnsafe|\$executeRawUnsafe|mysqli_query|pg_query)\s*\(\s*(?:\$\w+\s*,\s*)?(f?)(`|"|')((?:\\.|(?!\2)[\s\S])*)\2(\s*[+.]\s*(?=[$\w]))?/g;
const STATEMENT = /^\s*(?:select|insert\s+into|update|delete\s+from|with)\b/i;

/**
 * A value pasted into a SQL statement instead of passed beside it, which lets anyone who types into a form read or
 * change the database (Appsmith generates its queries this way; a built app must not). Only a value position counts:
 * inside quotes, or straight after a comparison. Placeholders, lists of placeholders and tagged sql templates are fine.
 */
export function pastedIntoSql(body: string): number {
  let count = 0;
  for (const [, python, quote, text = '', joined] of body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').matchAll(SQL_CALL)) {
    if (!STATEMENT.test(text)) continue;
    const value = quote === '`' ? /(?:'%?|=|<|>|\blike)\s*\$\{/i
      : python ? /(?:'%?|=|<|>|\blike)\s*\{(?!\{)/i
        : quote === '"' ? /(?:'%?|=|<|>|\blike)\s*\{?\$[A-Za-z_]/i : undefined;
    if (value?.test(text) || (joined && /(?:'%?|=|<|>|\blike)\s*$/i.test(text))) count += 1;
  }
  return count;
}
/** Files in which a change pastes a value into a SQL statement. */
export const newPastedSql = (files: Record<string, string>, base: Record<string, string> = {}): string[] => Object.entries(files).flatMap(([name, body]) => (body !== base[name] && /\.(?:tsx|ts|jsx|js|mjs|py|php)$/i.test(name) && pastedIntoSql(body) > pastedIntoSql(base[name] ?? '')
  ? [`${name} builds a SQL statement by pasting a value into the text, so anyone could change the query. Pass values as query parameters (placeholders), and choose column or table names from a fixed list.`] : []));
