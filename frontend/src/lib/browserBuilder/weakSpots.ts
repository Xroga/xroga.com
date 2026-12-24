/**
 * Weak places a build can be attacked through, which running it does not show. Xroga's own rules; the kinds come from
 * Semgrep (following a value from where a person sets it to where it does something) and Trivy (settings files), studied
 * in docs/xroga/donor-study/BATCH6-AUDIT-20261223.md. A finding sends the build back for repair, so a rule says nothing
 * unless it is sure: a value that is checked anywhere in the file is left alone.
 */
export interface WeakSpot { line: number; key: string; text: string }

const CODE = /\.(?:tsx|ts|jsx|js|mjs|cjs|py|php|vue|svelte)$/i;
/** Where a value comes from someone else. */
const GIVEN = /\b(?:req|request|ctx|c)\.(?:query|params|body|headers|cookies|args|form|values|files|GET|POST|query_params|path_params)\b|\breq\.(?:url|originalUrl)\b|\b(?:await\s+)?(?:req|request)\.(?:json|formData|text|get_json)\(|\$_(?:GET|POST|REQUEST|COOKIE)\b|\blocation\.(?:search|hash)\b|\bnew\s+URLSearchParams\(|\bsearchParams\.get\(/;
/** What makes a value harmless: turned into a number, given a fixed shape, or written so that it cannot act. */
const MADE_SAFE = /\b(?:Number|parseInt|parseFloat|Boolean|int|float|bool|encodeURIComponent|encodeURI|escapeHtml|escape_html|htmlspecialchars|htmlentities|escapeshellarg|escapeshellcmd|basename|secure_filename|sanitize\w*|clean\w*|validate\w*|verify\w*|slugify|UUID)\s*\(|DOMPurify|\.(?:parse|safeParse|parseAsync|validate|basename)\(|\bshlex\.quote\(|\.length\b/;

const without = (body: string) => body.replace(/\/\*[\s\S]*?\*\//g, (text) => text.replace(/[^\n]/g, ' ')).replace(/(^|\s)\/\/.*$/gm, '$1');
const lineAt = (body: string, at: number) => { let line = 1; for (let i = 0; i < at; i += 1) if (body.charCodeAt(i) === 10) line += 1; return line; };
const literal = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The text of a call's first argument (or all of it), from just after its opening bracket. */
function argument(body: string, from: number, all = false): string {
  let depth = 0, quote = '';
  for (let i = from; i < Math.min(body.length, from + 2_000); i += 1) {
    const letter = body[i]!;
    if (quote) { if (letter === '\\') i += 1; else if (letter === quote) quote = ''; continue; }
    if (letter === '"' || letter === "'" || letter === '`') quote = letter;
    else if ('([{'.includes(letter)) depth += 1;
    else if (')]}'.includes(letter)) { if (!depth) return body.slice(from, i); depth -= 1; }
    else if (letter === ',' && !depth && !all) return body.slice(from, i);
  }
  return '';
}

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

/** Follows values within one file, which is where a small app keeps a request and what it does with it. */
export function followedValues(raw: string): WeakSpot[] {
  if (!GIVEN.test(raw)) return [];
  const body = without(raw), out: WeakSpot[] = [], given = new Map<string, boolean>(), lines = body.split('\n');
  /** A name kept with false starts with fixed text, such as https://api.example.com/, so it cannot lead somewhere else. */
  const holds = (text: string, whole = false) => {
    // A name inside plain quotes is only a word; inside ${ } it is the value.
    const bare = text.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""').replace(/`(?:\\.|[^`\\])*`/g, (piece) => Array.from(piece.matchAll(/\$\{([^}]*)\}/g), (match) => ` ${match[1]} `).join(' '));
    // In Python an f"..." text and in PHP a "..." text hold values as well.
    const written = /\bf["']/.test(text) ? Array.from(text.matchAll(/\{([^{}]*)\}/g), (match) => match[1]).join(' ') : /\$[A-Za-z_]/.test(text) ? text : '';
    const said = `${bare} ${written}`;
    if (GIVEN.test(said)) return true;
    for (const [name, free] of given) if ((free || !whole) && new RegExp(`(?<![\\w$.])${literal(name)}(?![\\w$]|\\s*:(?!:))`).test(said)) return true;
    return false;
  };
  const safe = (name: string) => new RegExp(`(?:\\.(?:includes|has|test|indexOf|match|startsWith|hasOwnProperty)|in_array|isValid\\w*|is_valid\\w*|check\\w*|assert\\w*|allowed\\w*)\\(\\s*[^()]{0,60}${literal(name)}(?![\\w$])|(?<![\\w$.])${literal(name)}\\s+(?:not\\s+)?in\\s+|(?<![\\w$.])${literal(name)}\\.(?:startsWith|match|hostname|origin|host)\\b|(?<![\\w$.])${literal(name)}\\s*[!=]==?\\s*["']`).test(body);
  for (let pass = 0; pass < 2; pass += 1) lines.forEach((text, index) => {
    const set = /^\s*(?:export\s+)?(?:(?:const|let|var)\s+)?(\{[^=]*\}|\[[^=]*\]|\$?[A-Za-z_][\w$]*)\s*(?::\s*[\w<>[\]| ,.]+)?\s*=(?![=>])\s*(.+)$/.exec(text);
    if (!set || MADE_SAFE.test(set[2]!) || !holds(set[2]!)) return;
    const names = /^[{[]/.test(set[1]!) ? set[1]!.slice(1, -1).split(',').map((part) => part.replace(/=.*$/, '').split(':').pop()!.replace('...', '').trim()) : [set[1]!];
    for (const name of names) if (/^\$?[A-Za-z_][\w$]*$/.test(name) && !given.has(name) && !safe(name)) given.set(name, !/^["'`](?!["'`]|\$\{)/.test(set[2]!));
  });
  const look = ({ open, all, whole, also, key, text }: Sink, take: (at: number) => string) => {
    for (const match of body.matchAll(open)) {
      // The first word of a definition is not a call.
      if (/\b(?:function|def)\s+$/.test(body.slice(Math.max(0, match.index - 12), match.index))) continue;
      // A word inside a text is not a call either.
      const before = body.slice(body.lastIndexOf('\n', match.index) + 1, match.index);
      if (["'", '"'].some((quote) => before.split(quote).length % 2 === 0)) continue;
      const value = take(match.index + match[0].length).trim();
      if (!value || MADE_SAFE.test(value) || !holds(value, whole) || (also && !also.test(value))) continue;
      if (whole && !/^(?:await\s+)?(?:new\s+URL\(\s*)?(?:String\(\s*)?(?:\(\s*)?[\w$.]+[\w$.[\]'"!?()]*(?:\s*(?:\|\||\?\?)\s*["'`][^"'`]*["'`])?(?:\s+as\s+\w+)?\)*$/.test(value) && !(/^`\$\{([^}]*)\}/.test(value) && holds(/^`\$\{([^}]*)\}/.exec(value)![1]!, true))) continue;
      out.push({ line: lineAt(body, match.index), key, text });
    }
  };
  for (const sink of SINKS) look(sink, (at) => argument(body, at, sink.all));
  for (const sink of ASSIGNED) look(sink, (at) => { const end = body.slice(at, at + 1_500).search(sink.key === 'redirect' || !sink.open.source.startsWith('__') ? /;|\n(?!\s*[.+`])/ : /\}/); return end < 0 ? body.slice(at, at + 1_500) : body.slice(at, at + end); });
  // The whole of what was sent, stored as it is: a person adds a field such as role or price of their own.
  for (const match of body.matchAll(/(?<!(?:Hmac|Hash|hmac|hash|digest)(?:\([^()]*\))?\s*)\.(?:create|insert|insertOne|insertMany|update|updateOne|updateMany|upsert|findByIdAndUpdate|findOneAndUpdate|save)\(\s*(?:[^()]{0,80}[,:]\s*)?(?:\{\s*(?:data\s*:\s*|\$set\s*:\s*)?(?:\.\.\.)?)?(?:req|request)\.body\s*[,)}]/g)) {
    out.push({ line: lineAt(body, match.index), key: 'fields', text: 'stores everything a request sends, so a person could set fields that are not theirs, such as a role or a price. Take the allowed fields one by one' });
  }
  for (const match of body.matchAll(/\.(?:find|findOne|deleteOne|deleteMany|aggregate)\(\s*(?:req|request)\.(?:body|query)\s*[,)]/g)) {
    out.push({ line: lineAt(body, match.index), key: 'query', text: 'uses what a request sends as the whole database query, so a person could ask for other people’s rows. Build the query from named fields turned into text or numbers' });
  }
  return out;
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

/** What is wrong in one file, whatever kind it is. */
export function weakSpots(name: string, body: string): WeakSpot[] {
  if (body.length > 400_000) return [];
  if (/(?:^|\/)(?:[\w.-]+\.)?Dockerfile(?:\.[\w-]+)?$/i.test(name)) return dockerfile(body);
  if (/(?:^|\/)\.github\/workflows\/[^/]+\.ya?ml$/i.test(name)) return workflow(body);
  if (/\.ya?ml$/i.test(name)) return PLACES.flatMap(([re, key, text]) => { const at = body.search(re); return at < 0 ? [] : [{ line: lineAt(body, at + (/^\s*/.exec(body.slice(at))?.[0].length ?? 0)), key, text }]; });
  if (/\.tf$/i.test(name)) return terraform(body);
  if (!CODE.test(name) || /(?:^|\/)(?:tests?|__tests__)\/|\.(?:test|spec)\.|(?:^|\/)xroga-[\w-]+\.js$/i.test(name)) return [];
  const bare = without(body);
  return [...followedValues(body), ...TURNED_OFF.flatMap(([re, key, text]) => { const at = bare.search(re); return at < 0 ? [] : [{ line: lineAt(bare, at), key, text }]; })];
}

/** The weak places a change brings in; what a repository already had is not this change's doing. */
export function newWeakSpots(files: Record<string, string>, base: Record<string, string> = {}): string[] {
  const out: string[] = [];
  for (const [name, body] of Object.entries(files)) {
    if (body === base[name]) continue;
    const left = new Map<string, number>();
    if (base[name] !== undefined) for (const { key } of weakSpots(name, base[name]!)) left.set(key, (left.get(key) ?? 0) + 1);
    const said = new Set<string>();
    for (const { line, key, text } of weakSpots(name, body)) {
      if (left.get(key)) { left.set(key, left.get(key)! - 1); continue; }
      if (said.has(text)) continue;
      said.add(text);
      out.push(`${name} (line ${line}) ${text}.`);
    }
  }
  return out;
}
