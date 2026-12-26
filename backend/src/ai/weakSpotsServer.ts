/**
 * The same question as weakSpots.ts asks of JavaScript and Python, for the other languages servers are written in: Go, Java,
 * Kotlin, C#, Ruby and Rust. Does a value a person sends reach a command, a query, a file, an address or a page? Xroga's own rules.
 * A value that is checked, or turned into a number or a fixed form, is left alone.
 */
import type { WeakSpot } from './weakSpots.js';
import { argument, lineAt, literal, parts } from './weakSpotsText.js';

interface Sink { open: RegExp; key: string; /** Which value does the harm; all of them when not said. */ at?: number; /** Harmful only when the value stands at the front. */ whole?: boolean; also?: RegExp }
interface Language {
  file: RegExp;
  /** Where a value comes from someone else. */
  given: RegExp;
  /** Values that arrive as a function's own parameter; the last group is the name. */
  taken?: RegExp;
  set: RegExp;
  safe: RegExp;
  /** Texts that hold values: what stands between these signs. */
  filled?: RegExp;
  /** Those signs count in every text, without a sign in front of them. */
  inline?: boolean;
  sinks: readonly Sink[];
  start: RegExp;
  /** The name of a parameter in a function's list. */
  names: (one: string) => string;
  off: ReadonlyArray<[RegExp, string]>;
}

const SAYS: Record<string, string> = {
  command: 'runs a command that holds a value a person sends, so anyone could run their own commands. Call the program with its arguments as a separate list and no shell, and accept only values from a fixed list',
  sql: 'builds a SQL statement by pasting a value a person sends into the text, so anyone could read or change the database. Pass it beside the statement as a parameter, and choose column or table names from a fixed list',
  path: 'opens a file whose path holds a value a person sends, so “../” could reach any file. Look the file up by its id, or keep only the base name and check that the full path stays inside its folder',
  address: 'fetches an address a person sends, which could reach private services behind the server. Allow only named hosts over https, and refuse private addresses and redirects',
  redirect: 'sends people to an address taken from the request, which others can use for false links. Accept only a path on this site: it starts with one “/” and not with “//”',
  markup: 'puts a value a person sends into the page as markup, so it could run its own script there. Let the template write it as text',
  code: 'runs a value a person sends as code. Choose what to run from a fixed list instead',
  load: 'reads objects a person sends in a way that can run code hidden in them. Use JSON with a fixed form',
  fields: 'stores everything a request sends, so a person could set fields that are not theirs, such as a role or a price. Name the allowed fields one by one',
  tls: 'does not check who it is connected to, so others could read or change what is sent. Leave certificate checks on',
  hash: 'keeps passwords with a quick hash, which can be tried out by the billion. Use bcrypt, scrypt or argon2',
  random: 'makes a secret from a plain random number, which can be guessed. Use the language’s cryptographic random source',
};
const last = (one: string) => one.replace(/=.*$/s, '').trim().split(/\s+/).pop() ?? '';
const SECRET = String.raw`(?:token(?!s)|secret|password|otp|session_?id|reset_?code|api_?key)\w*`;

const JVM_SINKS: readonly Sink[] = [
  { open: /\bgetRuntime\(\)\s*\.exec\s*\(/g, key: 'command', at: 0 }, { open: /\bProcessBuilder\s*\(/g, key: 'command', also: /["'](?:\/bin\/)?(?:ba)?sh["']|cmd(?:\.exe)?["']/ },
  { open: /\.(?:executeQuery|executeUpdate|execute|addBatch|prepareStatement|createQuery|createNativeQuery|createSQLQuery|queryForObject|queryForList|queryForMap|rawQuery|execSQL)\s*\(/g, key: 'sql', at: 0 }, { open: /\bjdbcTemplate\s*\.(?:query|update)\s*\(/gi, key: 'sql', at: 0 },
  { open: /\bnew\s+(?:File|FileInputStream|FileReader|FileOutputStream|FileWriter|RandomAccessFile)\s*\(|(?<![\w.])(?:File|FileInputStream|FileReader)\s*\(|\b(?:Paths\.get|Path\.of)\s*\(/g, key: 'path' },
  { open: /\bURI\.create\s*\(|(?<![\w.])(?:new\s+)?URL\s*\(|\.(?:getForObject|getForEntity|postForObject|exchange)\s*\(/g, key: 'address', at: 0, whole: true },
  { open: /\.(?:sendRedirect|respondRedirect)\s*\(/g, key: 'redirect', at: 0, whole: true }, { open: /\bObjectInputStream\s*\(/g, key: 'load' }, { open: /\.(?:evaluateString|eval|parseExpression)\s*\(/g, key: 'code', at: 0, whole: true },
];

const LANGUAGES: readonly Language[] = [
  {
    file: /\.go$/i,
    given: /\b\w+\.(?:URL\.Query\(\)|FormValue\(|PostFormValue\(|PathValue\(|Header\.Get\(|QueryParam\(|PostForm\(|DefaultQuery\(|GetHeader\()|\bc\.(?:Query|Param|Params|FormValue)\(|\bmux\.Vars\(|\bchi\.URLParam\(/,
    set: /^\s*(?:var\s+)?([A-Za-z_]\w*(?:\s*,\s*\w+)*)(?:\s+[A-Za-z_.]+)?\s*:?=(?!=)\s*(.+)$/,
    safe: /\b(?:strconv\.\w+|uuid\.\w+|filepath\.Base|path\.Base|html\.EscapeString|template\.HTMLEscapeString|url\.(?:QueryEscape|PathEscape)|len)\((?:[^()]|\([^()]*\))*\)/g,
    sinks: [
      { open: /\bexec\.Command(?:Context)?\s*\(/g, key: 'command', also: /["`](?:\/bin\/)?(?:ba|z)?sh["`]|["`]cmd(?:\.exe)?["`]|powershell/ },
      { open: /\.(?:Query|QueryRow|Exec|Queryx|MustExec|Raw|Get|Select)\s*\(/g, key: 'sql', at: 0, also: /\b(?:select|insert|update|delete|with)\b/i }, { open: /\.(?:QueryContext|QueryRowContext|ExecContext)\s*\(/g, key: 'sql', at: 1 }, { open: /\.(?:Query|QueryRow|Exec)\s*\(\s*(?:ctx|\w+\.Context\(\)|context\.\w+\(\))\s*,/g, key: 'sql', at: 0 },
      { open: /\b(?:os|ioutil)\.(?:Open|OpenFile|ReadFile|WriteFile|Create|Remove|RemoveAll|ReadDir)\s*\(/g, key: 'path', at: 0 }, { open: /\bhttp\.ServeFile\s*\(/g, key: 'path', at: 2 }, { open: /\bc\.File\s*\(/g, key: 'path', at: 0 },
      { open: /\bhttp\.(?:Get|Head|Post|PostForm)\s*\(/g, key: 'address', at: 0, whole: true }, { open: /\bhttp\.NewRequest\s*\(/g, key: 'address', at: 1, whole: true },
      { open: /\bhttp\.Redirect\s*\(/g, key: 'redirect', at: 2, whole: true }, { open: /\bc\.Redirect\s*\(/g, key: 'redirect', at: 1, whole: true }, { open: /\btemplate\.(?:HTML|JS)\s*\(/g, key: 'markup' },
    ],
    start: /^func\s+(?:\([^)]*\)\s*)?(\w+)\s*\(/gm, names: (one) => one.trim().split(/\s+/)[0] ?? '',
    off: [[/InsecureSkipVerify\s*:\s*true/, 'tls'], [/\b(?:md5|sha1|sha256)\.Sum\w*\([^)\n]*pass(?:word|wd)/i, 'hash'], [new RegExp(`${SECRET}[^;\\n]{0,20}=[^;\\n]{0,60}\\brand\\.(?:Int|Intn|Int63|Uint32)\\(`, 'i'), 'random']],
  },
  {
    file: /\.(?:java|kts?)$/i,
    given: /\b\w*[rR]equest\.(?:getParameter|getHeader|getQueryString|getPathInfo|getParameterValues|getRequestURI)\(|\bcall\.(?:parameters|request\.(?:queryParameters|headers))\b|\bcall\.receive(?:Text)?\b/,
    taken: /@(?:RequestParam|PathVariable|RequestHeader|CookieValue|RequestBody|QueryParam|PathParam|FormParam|HeaderParam)(?:\([^)]*\))?\s*(?:final\s+)?(?:String\s+(\w+)|(\w+)\s*:\s*String)/g,
    set: /^\s*(?:(?:final|val|var)\s+)*(?:[A-Z][\w<>[\], ?]*\s+)?(\w+)\s*(?::\s*[\w<>?]+\s*)?=(?!=)\s*(.+)$/,
    safe: /\b(?:(?:Integer|Long|Double|Boolean|UUID)\.\w+|HtmlUtils\.htmlEscape|StringEscapeUtils\.\w+|URLEncoder\.encode|Encode\.for\w+|FilenameUtils\.getName)\((?:[^()]|\([^()]*\))*\)|[\w.()[\]"'!?]+\.(?:toInt|toLong|toIntOrNull|toLongOrNull|getFileName|length)\(\)/g,
    filled: /\$\{([^}]*)\}|\$(\w+)/g, sinks: JVM_SINKS,
    start: /^[ \t]*(?:(?:public|private|protected|static|final|override|suspend|internal|synchronized)\s+)*(?:fun\s+(?:\w+\.)?|(?!return|new|else|throw)[A-Za-z][\w<>[\], ?.]*\s+)(\w+)\s*\(/gm, names: (one) => (/^\s*(?:\w+\s+)?(\w+)\s*:/.exec(one)?.[1] ?? last(one)),
    off: [[/\bALLOW_ALL_HOSTNAME_VERIFIER\b|\bNoopHostnameVerifier\b|\bTrustAllStrategy\b|checkServerTrusted\([^)]*\)\s*(?:throws\s+\w+\s*)?\{\s*\}/, 'tls'], [/\bgetInstance\(\s*"(?:MD5|SHA-?1|SHA-?256)"\s*\)[^;]{0,60}pass(?:word|wd)/i, 'hash'], [new RegExp(`${SECRET}\\s*=[^;\\n]{0,60}(?:Math\\.random\\(|new\\s+Random\\()`, 'i'), 'random']],
  },
  {
    file: /\.cs$/i,
    given: /\bRequest\.(?:Query|Form|Headers|Cookies|RouteValues|Path|QueryString)\b/,
    taken: /\[From(?:Query|Route|Form|Header|Body)(?:\([^)]*\))?\]\s*(string)\??\s+(\w+)/g,
    set: /^\s*(?:(?:var|string|String|object|dynamic)\??\s+)?(\w+)\s*=(?![=>])\s*(.+)$/,
    safe: /\b(?:(?:int|long|double|decimal|bool|Guid)\.\w+|Convert\.To\w+|(?:Path\.)?GetFileName|(?:HttpUtility\.|WebUtility\.)?HtmlEncode|Uri\.EscapeDataString|UrlEncode)\((?:[^()]|\([^()]*\))*\)/g,
    filled: /\{([^{}:]*)(?::[^{}]*)?\}/g,
    sinks: [
      { open: /\bProcess\.Start\s*\(/g, key: 'command' }, { open: /\bnew\s+(?:Sql|Npgsql|MySql|Sqlite|OleDb|Oracle)Command\s*\(/g, key: 'sql', at: 0 }, { open: /\.(?:FromSqlRaw|ExecuteSqlRaw|ExecuteSqlRawAsync|SqlQueryRaw)\s*\(/g, key: 'sql', at: 0 },
      { open: /\.(?:Query|QueryAsync|QueryFirst\w*|QuerySingle\w*|Execute|ExecuteAsync|ExecuteScalar\w*)(?:<[^>]*>)?\s*\(/g, key: 'sql', at: 0, also: /\b(?:select|insert|update|delete)\b/i },
      { open: /\bFile\.(?:ReadAll\w+|OpenRead|Open|WriteAll\w+|Delete)\s*\(|\bPhysicalFile\s*\(|\bnew\s+(?:FileStream|StreamReader)\s*\(/g, key: 'path', at: 0 }, { open: /\.(?:GetAsync|GetStringAsync|GetStreamAsync|PostAsync)\s*\(/g, key: 'address', at: 0, whole: true },
      { open: /(?<!Local)\bRedirect(?:Permanent)?\s*\(/g, key: 'redirect', at: 0, whole: true }, { open: /\bHtml\.Raw\s*\(|\bnew\s+HtmlString\s*\(/g, key: 'markup' },
    ],
    start: /^[ \t]*(?:(?:public|private|protected|internal|static|async|override|virtual)\s+)+[\w<>[\],?. ]+\s+(\w+)\s*\(/gm, names: last,
    off: [[/DangerousAcceptAnyServerCertificateValidator|Server(?:Certificate(?:Custom)?ValidationCallback)\s*\+?=\s*(?:delegate|\([^)]*\)\s*=>\s*true)/, 'tls'], [/\bnew\s+BinaryFormatter\s*\(/, 'load'], [/\b(?:MD5|SHA1|SHA256)\b[^;\n]{0,80}pass(?:word|wd)/i, 'hash'], [new RegExp(`${SECRET}\\s*=[^;\\n]{0,60}new\\s+Random\\(`, 'i'), 'random']],
  },
  {
    file: /\.(?:rb|erb)$/i,
    given: /(?<![\w.:])(?:params|cookies)(?:\[|\.(?:fetch|dig|require)\()|\brequest\.(?:headers|query_parameters|env|referer|original_url)\b/,
    set: /^\s*(@?\w+)\s*(?:\|\|)?=(?![=~>])\s*(.+)$/,
    safe: /(?:\b(?:Integer|Float|Shellwords\.escape|File\.basename|ERB::Util\.\w+|CGI\.escape\w*|sanitize\w*|\w+_(?:path|url)|url_for|quote|connection\.quote)\((?:[^()]|\([^()]*\))*\))|[\w@.[\]:]+\.(?:to_i|to_f|shellescape|parameterize|to_sym|length|size|present\?|blank\?)\b/g,
    filled: /#\{([^}]*)\}/g,
    sinks: [
      { open: /(?<![\w.])(?:Kernel\.)?(?:system|exec|spawn)[ (]\s*(?=["'\w@])/g, key: 'command', at: 0 }, { open: /\b(?:IO\.popen|Open3\.\w+)[ (]\s*/g, key: 'command', at: 0 }, { open: /(?<![\w"'])(?=`)|%x[({[]/g, key: 'command', at: 0 },
      { open: /\.(?:where|find_by_sql|order|group|having|joins|pluck|execute|select_all|exec_query|delete_by|count_by_sql)[ (]\s*(?=["'\w@])/g, key: 'sql', at: 0, also: /#\{|\+|^@?\w+$|^params/ },
      { open: /\b(?:File|IO)\.(?:read|open|write|binread|readlines|delete|new)[ (]\s*|(?<![\w.])(?:send_file|render\s+file:)[ (]?\s*/g, key: 'path', at: 0 }, { open: /\b(?:URI\.open|Net::HTTP\.get|HTTParty\.\w+|Faraday\.\w+|RestClient\.\w+)[ (]\s*/g, key: 'address', at: 0, whole: true },
      { open: /(?<![\w.])redirect_to[ (]\s*/g, key: 'redirect', at: 0, whole: true }, { open: /(?<![\w.])(?:eval|instance_eval|class_eval)[ (]\s*/g, key: 'code', at: 0 }, { open: /(?<![\w.])raw[ (]\s*/g, key: 'markup', at: 0 }, { open: /\bMarshal\.load[ (]\s*/g, key: 'load', at: 0 },
    ],
    start: /^[ \t]*def\s+(?:self\.)?(\w+[?!]?)\s*\(/gm, names: (one) => one.replace(/[:=].*$/s, '').trim(),
    off: [[/\bVERIFY_NONE\b/, 'tls'], [/\.permit!/, 'fields'], [/\bDigest::(?:MD5|SHA1|SHA256)\.\w+[ (][^\n]{0,40}pass(?:word|wd)/i, 'hash'], [new RegExp(`${SECRET}\\s*=[^\\n]{0,40}\\brand\\b`, 'i'), 'random']],
  },
  {
    file: /\.rs$/i,
    given: /\b(?:req|request|parts)\.(?:query_string|uri|headers|param|query|path|match_info|cookie)\(/,
    // Values that arrive as a number or another fixed form cannot do harm.
    taken: /\b(?:Query|Path|Json|Form|RawQuery)\(\s*(?:mut\s+)?(\w+)\s*\)\s*:\s*(?:\w+::)*(?:Query|Path|Json|Form|RawQuery)\b(?!<\s*(?:[iu](?:\d+|size)|f(?:32|64)|bool|(?:uuid::)?Uuid)\s*>)|(\w+)\s*:\s*(?:web::|extract::)(?:Query|Path|Json|Form)<(?!\s*(?:[iu](?:\d+|size)|f(?:32|64)|bool|(?:uuid::)?Uuid)\s*>)/g,
    set: /^\s*let\s+(?:mut\s+)?(\w+)(?:\s*:\s*[^=]+)?\s*=(?!=)\s*(.+)$/,
    safe: /[\w.()&*?]+\.(?:parse::<[^>]*>|len|is_empty|file_name)\(\)|\b(?:encode_\w+|escape_\w+|html_escape::\w+|urlencoding::encode)\((?:[^()]|\([^()]*\))*\)/g,
    filled: /\{(\w+)(?::[^{}]*)?\}/g, inline: true,
    sinks: [
      { open: /\bCommand::new\s*\(\s*"(?:\/bin\/)?(?:ba|z)?sh"\s*\)\s*\.arg\(\s*"-c"\s*\)\s*\.arg\s*\(/g, key: 'command', at: 0 }, { open: /\bCommand::new\s*\(\s*"(?:\/bin\/)?(?:ba|z)?sh"\s*\)\s*\.args\s*\(/g, key: 'command', at: 0 }, { open: /\bCommand::new\s*\(/g, key: 'command', at: 0, whole: true },
      { open: /\b(?:query|query_as|query_scalar|sql_query)(?:::<(?:[^<>]|<[^<>]*>)*>)?\s*\(/g, key: 'sql', at: 0 }, { open: /\.(?:execute|query|query_one|query_opt|query_row|prepare|batch_execute|execute_batch|simple_query)\s*\(/g, key: 'sql', at: 0, also: /\b(?:select|insert|update|delete|with)\b/i },
      { open: /\b(?:fs::(?:read|read_to_string|write|remove_file|remove_dir_all|read_dir|copy)|File::(?:open|create)|NamedFile::open(?:_async)?)\s*\(/g, key: 'path', at: 0 }, { open: /\breqwest::(?:blocking::)?get\s*\(|\bclient\.(?:get|post|put|delete|head)\s*\(/g, key: 'address', at: 0, whole: true },
      { open: /\bRedirect::(?:to|temporary|permanent|found)\s*\(/g, key: 'redirect', at: 0, whole: true }, { open: /(?<![\w.:])(?:Html|PreEscaped)\s*\(/g, key: 'markup', at: 0 },
    ],
    start: /^[ \t]*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+(\w+)(?:<[^>]*>)?\s*\(/gm, names: (one) => one.split(':')[0]!.replace(/\b(?:mut|&)\s*/g, '').trim(),
    off: [[/danger_accept_invalid_(?:certs|hostnames)\(\s*true\s*\)|SslVerifyMode::NONE/, 'tls'], [/\b(?:Md5|Sha1|Sha256)::digest\([^)\n]*pass(?:word|wd)/i, 'hash']],
  },
];
/** Whether a file takes in anything a person sends. */
export const takesIn = (language: Language, body: string) => language.given.test(body) || (language.taken ? new RegExp(language.taken.source).test(body) : false);
export const languageOf = (name: string): Language | undefined => LANGUAGES.find(({ file }) => file.test(name));

export interface ServerHelper { name: string; at: number; file: string; key: string; whole: boolean }

/** A program without its comments, each line in its place. */
const without = (raw: string, ruby: boolean, rust = false) => { /* A lifetime ('a) is no text, and a test client only asks the program itself. */ const body = rust ? raw.replace(/'(?=[a-z_]\w*\b(?!'))/g, ' ').replace(/\bclient(?=\.)/g, /\bTestClient\b/.test(raw) ? 'tester' : 'client') : raw; return (ruby ? body.replace(/^\s*#(?!\{).*$/gm, '') : body.replace(/\/\*[\s\S]*?\*\//g, (text) => text.replace(/[^\n]/g, ' ')).replace(/(^|\s)\/\/.*$/gm, '$1')); };

function follow(language: Language, body: string, helpers: readonly ServerHelper[], seed?: readonly string[]): Array<{ at: number; key: string; text: string }> {
  const names = new Map<string, boolean>(), ruby = language.file.test('a.rb'), out: Array<{ at: number; key: string; text: string }> = [];
  /** The values in a piece of code, without the words that only stand in a text. */
  const values = (text: string) => {
    const inside = language.filled && (ruby || language.inline || /\$/.test(text)) ? Array.from(text.matchAll(language.filled), (match) => match[1] ?? match[2] ?? '').join(' ') : '';
    return `${text.replace(language.safe, '0').replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`[^`]*`/g, '""')} ${inside.replace(language.safe, '0')}`;
  };
  // A request is asked for a value by its name, which is lost once texts are taken out; the call itself still stands.
  const holds = (text: string, whole = false) => { const said = values(text); if (!seed && language.given.test(said)) return true; for (const [name, free] of names) if ((free || !whole) && new RegExp(`(?<![\\w.@])${literal(name)}(?![\\w(])`).test(said)) return true; return false; };
  const checked = (name: string) => { const n = literal(name); return new RegExp(`(?:contains|containsKey|Contains|ContainsKey|include\\?|key\\?|matches|MatchString|IsMatch|match\\?|is_match|HasPrefix|starts_with|is_valid\\w*|startsWith|StartsWith|start_with\\?|IsLocalUrl|isValid\\w*|IsValid\\w*|valid\\w*\\?|validate\\w*|Validate\\w*|slices\\.Contains)\\s*\\([^()\\n]{0,80}(?<![\\w.])${n}(?!\\w)|(?<![\\w.@])${n}\\.(?:matches|match\\?|startsWith|StartsWith|HasPrefix|start_with\\?|in\\?)|(?<![\\w.@])${n}\\s*(?:!=|==|=~|!~)\\s*(?!""|''|nil|null)["'/]|\\w*(?:allowed|Allowed|ALLOWED|known|permitted)\\w*\\[\\s*${n}\\s*\\]|\\b(?:switch|when|case)\\s*\\(?\\s*${n}\\s*\\)?\\s*(?:\\{|\\n)`).test(body); };
  const keep = (name: string, free: boolean) => { if (/^@?[A-Za-z_]\w*$/.test(name) && name !== '_' && name !== 'err' && !names.has(name) && !checked(name)) names.set(name, free); };
  for (const name of seed ?? []) keep(name, true);
  if (!seed && language.taken) for (const match of body.matchAll(language.taken)) keep((language.file.test('a.cs') ? match[2] : match[1] ?? match[2])!, true);
  if (seed && !names.size) return [];
  const lines = body.split('\n');
  for (let pass = 0; pass < 2; pass += 1) for (const line of lines) {
    const set = language.set.exec(line);
    // A database gives back rows, not the text it was asked with.
    if (!set || !holds(set[2]!) || /\.(?:Query|QueryRow|Exec|executeQuery|find|find_by|findById|where)\w*\s*\(/.test(set[2]!.replace(language.given, ''))) continue;
    keep(set[1]!.split(',')[0]!.trim(), !/^\$?["'`](?!#\{|\$\{|\{)/.test(set[2]!));
  }
  if (!names.size && (seed || !language.given.test(body)) && !helpers.length) return [];
  const front = (value: string) => { const plain = value.trim(); return /^\$?["'`]/.test(plain) ? /^\$?["'`](?:#\{|\$\{|\$\w|\{)/.test(plain) && holds(plain, true) : holds(plain.split(/\s*\+\s*/)[0]!, true); };
  const quoted = (at: number) => { const before = body.slice(body.lastIndexOf('\n', at) + 1, at); return before.split('"').length % 2 === 0; };
  for (const sink of language.sinks) for (const match of body.matchAll(sink.open)) {
    if (quoted(match.index)) continue;
    const from = match.index + match[0].length, bracket = /[({[]\s*$/.test(match[0]) || match[0].includes('(');
    const all = bracket ? argument(body, from, true) : body.slice(from).split('\n')[0]!.split(/\s+(?:if|unless|do)\s/)[0]!, value = (sink.at === undefined ? all : parts(all)[sink.at] ?? '').trim();
    if (!value || (sink.also && !sink.also.test(sink.at === undefined ? all : value) && !/^@?\w+$/.test(value))) continue;
    // A named setting of a call, such as where(name: params[:name]), is passed beside the statement.
    if (sink.key === 'sql' && /^:?\w+(?::(?!:)|\s*=>)/.test(value)) continue;
    if (sink.key === 'path' && /\.normalize\(\)|GetFullPath|filepath\.Clean|File\.expand_path|canonicalize\(/.test(body) && /startsWith|StartsWith|HasPrefix|start_with\?|starts_with/.test(body)) continue;
    if (sink.whole ? front(value) : holds(value)) out.push({ at: match.index, key: sink.key, text: SAYS[sink.key]! });
  }
  for (const helper of helpers) for (const match of body.matchAll(new RegExp(`(?<!\\w)${literal(helper.name)}\\s*\\(`, 'g'))) {
    const before = body.slice(body.lastIndexOf('\n', match.index) + 1, match.index);
    if (/\b(?:func|fun|fn|def|def self\.|void|String|string|Task|int)\s*(?:\([^)]*\)\s*)?(?:self\.)?$/.test(before) || quoted(match.index)) continue;
    const value = parts(argument(body, match.index + match[0].length, true))[helper.at];
    if (value && (helper.whole ? front(value) : holds(value))) out.push({ at: match.index, key: helper.key, text: `hands a value a person sends to ${helper.name}${helper.file ? ` in ${helper.file}` : ''}, which ${SAYS[helper.key]}` });
  }
  return out;
}

const WHOLE = new Set(['address', 'redirect']);
/** Functions that do harm with a value handed to them. A name two files use for different things is left out. */
export function serverHelpers(files: Record<string, string>, language: Language): ServerHelper[] {
  const found = new Map<string, ServerHelper[]>(), said = new Map<string, number>(), ruby = language.file.test('a.rb');
  let read = 0;
  for (const [file, raw] of Object.entries(files)) {
    if (!language.file.test(file) || raw.length > 400_000 || TESTS.test(file) || (read += raw.length) > 3_000_000) continue;
    const body = without(raw, ruby, language.file.test('a.rs'));
    const acts = language.sinks.some(({ open }) => new RegExp(open.source, open.flags.replace('g', '')).test(body));
    for (const match of body.matchAll(language.start)) {
      const name = match[1]!, from = match.index + match[0].length, takes = argument(body, from, true);
      if (/^(?:if|for|while|switch|catch|main|init)$/.test(name)) continue;
      said.set(name, (said.get(name) ?? 0) + 1);
      if (!acts || !takes.trim()) continue;
      const after = body.slice(from + takes.length + 1), open = after.indexOf('{');
      const inside = ruby ? after.slice(0, Math.max(0, after.search(new RegExp(`\\n${/^[ \t]*/.exec(match[0])![0]}end\\b`)))) : open >= 0 && open < 200 && !after.slice(0, open).includes(';') ? argument(after, open + 1, true, 40_000) : '';
      // Most functions hold nothing that could do harm, and are passed over at once.
      if (!inside || !language.sinks.some(({ open }) => { open.lastIndex = 0; const has = open.test(inside); open.lastIndex = 0; return has; })) continue;
      parts(takes).slice(0, 6).forEach((one, at) => { const spot = follow(language, inside, [], [language.names(one)])[0]; if (spot) found.set(name, [...(found.get(name) ?? []), { name, at, file, key: spot.key, whole: WHOLE.has(spot.key) }]); });
    }
  }
  return [...found].flatMap(([name, list]) => (said.get(name) === 1 ? list : []));
}

export const TESTS = /(?:^|\/)(?:tests?|spec|__tests__|src\/test)\/|_test\.go$|(?:Test|Tests|Spec)\.(?:java|kt|cs)$|_(?:spec|test)\.rb$/;
export function serverWeakSpots(name: string, raw: string, helpers: readonly ServerHelper[] = []): WeakSpot[] {
  const language = languageOf(name);
  if (!language || TESTS.test(name)) return [];
  const body = without(raw, language.file.test('a.rb'), language.file.test('a.rs'));
  const spots = takesIn(language, body) ? follow(language, body, helpers.map((one) => (one.file === name ? { ...one, file: '' } : one))) : [];
  return [...spots, ...language.off.flatMap(([re, key]) => { const at = body.search(re); return at < 0 ? [] : [{ at, key, text: SAYS[key]! }]; })].map(({ at, key, text }) => ({ line: lineAt(body, at), key, text }));
}
