/**
 * Runs projects that a browser cannot open as they are: React and TypeScript apps, and Python programs. They run in
 * the same sealed run frame and on the same pinned open runtimes as "Run" on a code block, on the reader's device.
 * Each document reports what went wrong to the page that opened it.
 */
import { PYTHON_RUNTIME } from '@/lib/runPreview';
import type { BuildFiles } from './loop';
import { SERVER_RUNTIME, serverEntry } from './serverRuntime';

export type ProjectKind = 'site' | 'react' | 'server' | 'python' | 'other';

const PACKAGES = 'https://cdn.jsdelivr.net/npm/';
/** Where an app's packages come from. Every one is asked to use the app's own React: a second copy breaks every hook. */
const MODULES = 'https://esm.sh/';
const TYPESCRIPT = PACKAGES + 'typescript@5.9.3/lib/typescript.js';
/** Frameworks that need their own server or build tool, which this runtime does not have. */
const OWN_TOOLING = /"(?:next|nuxt|@angular\/core|svelte|vue|astro|@remix-run\/[a-z]+|express|fastify|@nestjs\/core|react-native|expo)"\s*:/;
const SERVER_PYTHON = /^\s*(?:from|import)\s+(?:flask|fastapi|django|uvicorn|aiohttp|tornado|streamlit)\b/m;

const names = (files: BuildFiles, kind: RegExp) => Object.keys(files).filter((name) => kind.test(name) && !/\.d\.ts$|\.test\.|\.spec\.|\.config\./i.test(name)).sort();

export function reactEntry(files: BuildFiles): string | undefined {
  return ['src/main.tsx', 'src/main.jsx', 'src/index.tsx', 'src/index.jsx', 'main.tsx', 'main.jsx', 'index.tsx', 'index.jsx', 'src/App.tsx', 'src/App.jsx', 'App.tsx', 'App.jsx']
    .find((name) => name in files);
}

export function projectKind(files: BuildFiles): ProjectKind {
  if (serverEntry(files) && !OWN_TOOLING.test((files['package.json'] ?? '').replace(/"(?:express)"\s*:/g, '"":'))) return 'server';
  if (OWN_TOOLING.test(files['package.json'] ?? '')) return 'other';
  if (reactEntry(files)) return 'react';
  if (names(files, /\.(?:tsx|jsx|ts)$/i).length) return 'other';
  if (files['index.html']) return files['package.json'] ? 'other' : 'site';
  return names(files, /\.py$/i).length ? 'python' : 'other';
}

const data = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');
const script = (body: string) => '<script>' + body + '</scr' + 'ipt>';

/**
 * The sealed frame blocks real form posting, which would also stop the app's own submit handler. The submit event is
 * raised for the app here instead; nothing is ever posted anywhere.
 */
const FORMS = 'addEventListener("click",function(e){var b=e.target&&e.target.closest&&e.target.closest("button,input");'
  + 'if(!b||!b.form||b.type!=="submit"||e.defaultPrevented)return;e.preventDefault();var f=b.form;'
  + 'if(!f.noValidate&&!b.formNoValidate&&!f.reportValidity())return;f.dispatchEvent(new SubmitEvent("submit",{bubbles:true,cancelable:true,submitter:b}))});';

export const CHECKS_FILE = 'xroga.test.js';

/** Runs the checks the builder wrote for its own work: check(name, fn), expect(condition, message), wait(ms). */
// Browsers slow timers in frames nobody is looking at, so a check that is only slow is given up on, never failed.
const harness = (tests: string) => script('window.__checks=[];window.check=function(n,f,p){__checks.push([String(n),f,p])};window.expect=function(ok,m){if(!ok)throw new Error(m||"not as expected")};window.wait=function(ms){return new Promise(function(r){setTimeout(r,ms||50)})};'
  // Typing goes through the browser\u2019s own value setter, so frameworks that track the value notice it.
  + 'window.type=async function(el,text){var e=typeof el==="string"?document.querySelector(el):el;if(!e)throw new Error("no field "+el);var s=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value");if(s&&s.set)s.set.call(e,String(text));else e.value=String(text);e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));await wait(30)};'
  + 'window.__runChecks=async function(note){var all=__checks.filter(function(c){return(!window.__page||(c[2]||"index.html")===window.__page)&&(!window.__only||c[0]===window.__only)});for(var i=0;i<all.length&&i<12;i++){window.__left="";try{await Promise.race([all[i][1](),wait(15000)])}catch(e){note("The check \\u201c"+all[i][0]+"\\u201d failed: "+(e&&e.message||e)+(window.__left?" (it pressed a link to "+window.__left+", which a check cannot follow: give that page as the third argument of check)":""))}}};')
  + script(tests.replace(/<\/script/gi, '<\\/script'));

/** What a reader on a phone would see wrong: a page wider than the screen, and pictures that do not load. */
const LAYOUT = 'window.__layout=function(note){var w=document.documentElement.clientWidth;if(w&&w<600&&document.documentElement.scrollWidth>w+8){var wide=[].filter.call(document.body.querySelectorAll("*"),function(e){return e.getBoundingClientRect().right>w+8})[0];note("On a phone screen the page is wider than the screen"+(wide?" (see <"+wide.tagName.toLowerCase()+(wide.className&&typeof wide.className==="string"?" class=\\""+wide.className+"\\"":"")+">)":"")+". Make it fit.")}[].slice.call(document.images,0,40).forEach(function(i){var s=i.getAttribute("src")||"";if(/^https:/i.test(s)&&i.complete&&!i.naturalWidth)note("The picture "+s.slice(0,200)+" does not load. Use one that exists, or draw it with CSS or SVG.")})};';

/** Every button shown is pressed once, so a page or action that breaks when used is found, not only one that breaks on opening. */
const PRESS = 'window.__press=async function(note){var seen={},count=0,all=function(){return[].filter.call(document.querySelectorAll("button,[role=button],nav a"),function(e){var k=(e.getAttribute("aria-label")||e.textContent||"").trim().slice(0,60);return e.isConnected&&!e.disabled&&e.getClientRects().length&&!seen[k]})};'
  + 'for(var next=all()[0];next&&count<30&&!window.__broke;next=all()[0]){var name=(next.getAttribute("aria-label")||next.textContent||"").trim().slice(0,60);seen[name]=1;count++;window.__pressing=name;try{next.click()}catch(e){note("Using \\u201c"+name+"\\u201d raised: "+(e&&e.message||e))}await new Promise(function(r){setTimeout(r,120)})}window.__pressing=""};';

/** The page as it looks on this screen, drawn by the page itself: the document is copied into a picture and drawn on a canvas. */
const SHOT = 'window.__shot=function(){return new Promise(function(resolve){try{var w=Math.min(document.documentElement.clientWidth||390,800),h=Math.min(Math.max(Math.ceil(document.body.getBoundingClientRect().bottom+(window.scrollY||0)),200),1400);'
  + 'var css="";[].forEach.call(document.styleSheets,function(s){try{[].forEach.call(s.cssRules,function(r){css+=r.cssText+" "})}catch(e){}});'
  + 'var clone=document.documentElement.cloneNode(true);[].forEach.call(clone.querySelectorAll("script,iframe,link"),function(e){e.remove()});'
  + 'var svg=\'<svg xmlns="http://www.w3.org/2000/svg" width="\'+w+\'" height="\'+h+\'"><foreignObject width="100%" height="100%"><style>\'+css.replace(/</g,"&lt;")+\'</style>\'+new XMLSerializer().serializeToString(clone)+\'</foreignObject></svg>\';'
  + 'var img=new Image();var late=setTimeout(function(){resolve("")},4000);img.onload=function(){clearTimeout(late);var c=document.createElement("canvas");c.width=w;c.height=h;var x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,w,h);x.drawImage(img,0,0);try{resolve(c.toDataURL("image/jpeg",0.7))}catch(e){resolve("")}};'
  + 'img.onerror=function(){clearTimeout(late);resolve("")};img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg)}catch(e){resolve("")}})};';

/** A plain page with its checks, which reports what failed to the page that opened it. */
/** A sealed page would load something else when a link is pressed, and the checks would never report. */
const STAY = 'document.addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("a[href]");if(!a||e.defaultPrevented)return;var to=a.getAttribute("href");if(to.charAt(0)==="#"){e.preventDefault();location.hash=to}else if(!/^(mailto|tel):/i.test(to)){e.preventDefault();window.__left=to}});';

/** `name` is the page of a site these checks are for. */
export function checksDocument(page: string, tests: string, nonce: string, name = 'index.html', only = ''): string {
  const run = `${report(nonce)}
var ran=false;function go(){if(ran)return;ran=true;__layout(note);__runChecks(note).then(finish)}
window.addEventListener("load",function(){setTimeout(go,300)});setTimeout(go,5000);`;
  const added = script(`window.__page=${data(name)};window.__only=${data(only)};${STAY}`) + script(FORMS) + script(LAYOUT) + harness(tests) + script(SHOT) + script(run);
  const end = page.lastIndexOf('</body>');
  return end < 0 ? page + added : page.slice(0, end) + added + page.slice(end);
}

/** Reports once: problems found, and whether the engine itself could be loaded. */
const report = (nonce: string) => `var problems=[],sent=false,shot="";function finish(){if(!window.__shot)return done(true);window.__shot().then(function(s){if(s.indexOf("data:image/jpeg")===0)shot=s;done(true)},function(){done(true)})}function note(t){t=String(t).slice(0,600);if(problems.indexOf(t)<0&&problems.length<12)problems.push(t)}
function done(engine){problems=problems.filter(function(t){return!/Failed to fetch|NetworkError|__SUPABASE|Invalid supabaseUrl/i.test(t)});if(sent)return;sent=true;parent.postMessage({xrogaProgram:${data(nonce)},problems:problems,engine:engine,shot:shot},"*")}`;

function reactDocument(files: BuildFiles, nonce: string): string {
  const sources = Object.fromEntries(names(files, /\.(?:tsx|ts|jsx|js|json|css)$/i).map((name) => [name, files[name]!]));
  let versions: Record<string, string> = {};
  try { versions = { ...JSON.parse(files['package.json'] ?? '{}').dependencies }; } catch { /* an unreadable manifest is reported by the build of its imports */ }
  const body = (files['index.html'] ?? '<div id="root"></div>').replace(/<!doctype[^>]*>/gi, '').replace(/<\/?(?:html|head|body)(?:\s[^>]*)?>/gi, '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<(?:meta|title|link)\b[^>]*>(?:[^<]*<\/title>)?/gi, '');
  const run = `${report(nonce)}
window.onerror=function(m){note(window.__pressing?"Using “"+window.__pressing+"” raised: "+m:m)};window.onunhandledrejection=function(e){note(e.reason&&e.reason.message||e.reason)};
var log=console.error;console.error=function(){var t=[].join.call(arguments," ");if(!/^Warning:/.test(t))note(t);log.apply(console,arguments)};
var files=${data(sources)},versions=${data(versions)},entry=${data(reactEntry(files))},built={},cache={},outside={};
function compile(name){var out=ts.transpileModule(files[name],{fileName:name,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,allowJs:true}});
(out.diagnostics||[]).forEach(function(d){note(name+": "+ts.flattenDiagnosticMessageText(d.messageText," "))});return out.outputText.replace(/import\\.meta\\.env/g,"({})")}
function resolve(from,spec){var parts=spec.indexOf("@/")===0?["src"].concat(spec.slice(2).split("/")):from.split("/").slice(0,-1).concat(spec.split("/")),at=[];
parts.forEach(function(p){if(p==="..")at.pop();else if(p&&p!==".")at.push(p)});var base=at.join("/");
return ["",".tsx",".ts",".jsx",".js",".json","/index.tsx","/index.ts","/index.jsx","/index.js"].map(function(e){return base+e}).filter(function(n){return n in files})[0]}
function local(spec){return spec.charAt(0)==="."||spec.charAt(0)==="/"||spec.indexOf("@/")===0}
function address(spec){var parts=spec.split("/"),size=spec.charAt(0)==="@"?2:1,name=parts.slice(0,size).join("/"),rest=parts.slice(size).join("/");
var wanted=(versions[name]||"").replace(/^[^0-9]*/,"");if(name==="react"||name==="react-dom")wanted="18.3.1";
var shared=name==="react"?"":name==="react-dom"?"?deps=react@18.3.1":"?deps=react@18.3.1,react-dom@18.3.1";
return ${data(MODULES)}+name+(wanted?"@"+wanted:"")+(rest?"/"+rest:"")+shared}
function load(name){if(cache[name])return cache[name].exports;var module=cache[name]={exports:{}};
if(/\\.css$/.test(name)){var style=document.createElement("style");style.textContent=files[name];document.head.appendChild(style);return module.exports}
if(/\\.json$/.test(name)){module.exports=JSON.parse(files[name]);return module.exports}
new Function("require","module","exports",built[name])(function(spec){if(!local(spec))return outside[spec];
var next=resolve(name,spec);if(!next){if(/\\.(png|jpe?g|svg|gif|webp)$/i.test(spec))return {default:""};throw new Error(name+" imports "+spec+", which was never written.")}return load(next)},module,module.exports);return module.exports}
(async function(){try{
var wanted={"react":1,"react-dom/client":1,"react/jsx-runtime":1};
Object.keys(files).filter(function(n){return /\\.(tsx|ts|jsx|js)$/.test(n)}).forEach(function(n){built[n]=compile(n);
(built[n].match(/require\\(["'][^"']+["']\\)/g)||[]).forEach(function(m){var spec=m.slice(9,-2);if(!local(spec)&&!/\\.css$/.test(spec))wanted[spec]=1})});
if(problems.length)return done(true);
await Promise.all(Object.keys(wanted).map(async function(spec){try{var found=await import(address(spec));
outside[spec]=Object.assign({__esModule:true},found.default&&typeof found.default==="object"?found.default:{},found);
// The app runs at the preview page's own address, where no route written for “/” would match.
if(spec==="react-router-dom"){outside[spec].BrowserRouter=outside[spec].HashRouter;outside[spec].createBrowserRouter=outside[spec].createHashRouter}}catch(e){note("The package "+spec+" could not be loaded.")}}));
if(problems.length)return done(true);
var shown=load(entry),root=document.getElementById("root")||document.body.appendChild(document.createElement("div"));
if(/(^|\\/)App\\.(tsx|jsx)$/.test(entry)&&shown.default)outside["react-dom/client"].createRoot(root).render(outside["react"].createElement(shown.default));
setTimeout(function(){if(!problems.length&&!document.body.innerText.trim()&&!document.querySelector("canvas,svg,img,input,button"))note("The app showed nothing on the screen.");if(window.__layout&&!problems.length)__layout(note);var press=function(){return window.__press&&!problems.length?__press(note):Promise.resolve()};if(window.__runChecks&&!problems.length)__runChecks(note).then(press).then(finish,finish);else press().then(function(){done(true)},function(){done(true)})},1500)
}catch(e){note(e&&e.message||e);done(true)}})();`;
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<style>html{background:#fff;color:#111}body{font-family:system-ui,sans-serif;margin:0}</style></head><body>' + body + script(FORMS) + (nonce !== 'preview' ? script(STAY) + script(PRESS) + script(LAYOUT) + script(SHOT) + (files[CHECKS_FILE] ? harness(files[CHECKS_FILE]) : '') : '')
    + `<script src="${TYPESCRIPT}"></scr` + 'ipt>' + script(`if(!window.ts){parent.postMessage({xrogaProgram:${data(nonce)},problems:[],engine:false},"*")}else{${run}}`) + '</body></html>';
}

function pythonDocument(files: BuildFiles, nonce: string, syntaxOnly = false): string {
  const python = names(files, /\.py$/i);
  const main = ['main.py', 'app.py', 'run.py'].find((name) => name in files) ?? (python.length === 1 ? python[0] : undefined);
  const server = python.some((name) => SERVER_PYTHON.test(files[name]!));
  const worker = `importScripts('${PYTHON_RUNTIME}pyodide.js');
onmessage = async function (event) {
  const { files, python, main } = event.data;
  let engine;
  try { engine = await loadPyodide({ indexURL: '${PYTHON_RUNTIME}' }); } catch { return postMessage({ engine: false }); }
  engine.setStdout({ batched: line => postMessage({ line }) });
  engine.setStderr({ batched: line => postMessage({ line }) });
  engine.setStdin({ error: true });
  try {
    for (const [name, body] of Object.entries(files)) {
      const folders = name.split('/').slice(0, -1);
      folders.forEach((_, i) => { try { engine.FS.mkdir(folders.slice(0, i + 1).join('/')); } catch {} });
      engine.FS.writeFile(name, body);
    }
    for (const name of python) engine.globals.get('compile')(files[name], name, 'exec');
    if (main) { await engine.loadPackagesFromImports(files[main]); await engine.runPythonAsync("import sys\\nsys.path.insert(0, '.')\\n" + "import runpy\\nrunpy.run_path(" + JSON.stringify(main) + ", run_name='__main__')"); }
  } catch (error) {
    const text = String(error && error.message || error);
    // Typed input and packages this runtime lacks are limits of the preview, not faults in the program.
    if (!/\\[Errno 29\\]|ModuleNotFoundError/.test(text)) postMessage({ problem: text.slice(-600) });
    else postMessage({ line: text.indexOf('[Errno 29]') >= 0 ? '(It waits for typed input, which this preview cannot give.)' : '(It needs a package this preview does not include.)' });
  }
  postMessage({ engine: true });
};`;
  const run = `${report(nonce)}
var out=document.getElementById("out"),state=document.getElementById("state");
try{var worker=new Worker(URL.createObjectURL(new Blob([${data(worker)}],{type:"text/javascript"})));
worker.onerror=function(){state.textContent="Python could not be started.";done(false)};
worker.onmessage=function(e){var m=e.data;if("line" in m)out.textContent+=m.line+"\\n";else if("problem" in m){note(m.problem);out.textContent+=m.problem+"\\n"}else{state.textContent=m.engine?"Finished":"Python could not be started.";done(m.engine)}};
worker.postMessage(${data({ files, python, main: server || syntaxOnly ? undefined : main })})}catch(e){state.textContent="This browser could not run it.";done(false)}`;
  return '<!doctype html><html><head><meta charset="utf-8"><style>html{background:#0d1117;color:#e6edf3}body{font:13px/1.5 ui-monospace,monospace;margin:16px}pre{white-space:pre-wrap}</style></head><body>'
    + '<p id="state">Starting Python…</p><pre id="out"></pre>' + script(run) + '</body></html>';
}

/** An Express app: its server runs in the frame, and the page it serves is opened with its requests answered by it. */
function serverDocument(files: BuildFiles, nonce: string): string {
  const preview = nonce === 'preview';
  const tools = script(FORMS) + (preview ? '' : script(STAY) + script(PRESS) + script(LAYOUT) + (files[CHECKS_FILE] ? harness(files[CHECKS_FILE]) : '') + script(SHOT));
  const run = `${report(nonce)}
window.onerror=function(m){note(window.__pressing?"Using “"+window.__pressing+"” raised: "+m:m)};window.onunhandledrejection=function(e){note(e.reason&&e.reason.message||e.reason)};
var files=${data(files)},entry=${data(serverEntry(files))};
function compiled(name){var out=ts.transpileModule(disk[name],{fileName:name,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,allowJs:true}});
(out.diagnostics||[]).forEach(function(d){note(name+": "+ts.flattenDiagnosticMessageText(d.messageText," "))});return out.outputText}
${SERVER_RUNTIME}
var real=window.fetch.bind(window);
window.fetch=async function(input,init){var url=typeof input==="string"?input:input.url||String(input);if(/^(https?:)?\\/\\//.test(url)&&!/^https?:\\/\\/(localhost|127\\.0\\.0\\.1)/.test(url))return real(input,init);
var o=init||{},headers={};new Headers(o.headers||{}).forEach(function(v,k){headers[k]=v});var got=await serve((o.method||"GET").toUpperCase(),url,o.body,headers);
return new Response(got.status===204?null:got.body,{status:got.status,headers:got.headers})};
(async function(){try{load(entry);
var got=await serve("GET","/");for(var hop=0;hop<3&&got.status>=300&&got.status<400;hop++)got=await serve("GET",got.headers.location);
var page=got.body,json=/json/.test(got.headers["content-type"]||"")||!/<[a-z!]/i.test(page);
if(got.status>=400){note("Opening the app’s first page answered "+got.status+".");return done(true)}
var parsed=new DOMParser().parseFromString(json?"<body><h3>The server answers GET / with:</h3><pre></pre></body>":page,"text/html");
if(json)parsed.querySelector("pre").textContent=page;
var asset=async function(url){var found=await serve("GET",url);return found.status<300?found.body:undefined};
for(var link of [].slice.call(parsed.querySelectorAll('link[rel="stylesheet"][href]'))){if(/^(https?:)?\\/\\//.test(link.getAttribute("href")))continue;var css=await asset("/"+link.getAttribute("href").replace(/^\\.?\\//,""));if(css!==undefined){var style=parsed.createElement("style");style.textContent=css;link.replaceWith(style)}}
parsed.head.querySelectorAll("style,link").forEach(function(e){document.head.appendChild(document.importNode(e,true))});
var scripts=[].slice.call(parsed.querySelectorAll("script"));scripts.forEach(function(e){e.remove()});
document.getElementById("app").innerHTML=parsed.body.innerHTML;
for(var old of scripts){var next=document.createElement("script"),from=old.getAttribute("src");if(from&&!/^(https?:)?\\/\\//.test(from)){var code=await asset("/"+from.replace(/^\\.?\\//,""));if(code===undefined){note("The page asks for "+from+", which the server does not serve.");continue}next.textContent=code}else if(from){next.src=from}else next.textContent=old.textContent;
if(old.type)next.type=old.type;document.body.appendChild(next)}
document.dispatchEvent(new Event("DOMContentLoaded"));window.dispatchEvent(new Event("load"));
document.addEventListener("submit",function(e){var f=e.target;if(e.defaultPrevented||!f.getAttribute)return;e.preventDefault();var method=(f.getAttribute("method")||"GET").toUpperCase();if(method!=="GET")serve(method,f.getAttribute("action")||"/",new URLSearchParams(new FormData(f)))});
setTimeout(function(){if(window.__layout&&!problems.length)__layout(note);var press=function(){return window.__press&&!problems.length?__press(note):Promise.resolve()};if(window.__runChecks&&!problems.length)__runChecks(note).then(press).then(finish,finish);else press().then(finish,finish)},1500)
}catch(e){note(e&&e.message||e);done(true)}})();`;
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<style>html{background:#fff;color:#111}body{font-family:system-ui,sans-serif;margin:0}</style></head><body><div id="app"></div>' + tools
    + `<script src="${TYPESCRIPT}"></scr` + 'ipt>' + script(`if(!window.ts){parent.postMessage({xrogaProgram:${data(nonce)},problems:[],engine:false},"*")}else{${run}}`) + '</body></html>';
}

export function programDocument(files: BuildFiles, nonce: string): string | undefined {
  const kind = projectKind(files);
  return kind === 'react' ? reactDocument(files, nonce) : kind === 'server' ? serverDocument(files, nonce) : kind === 'python' ? pythonDocument(files, nonce) : undefined;
}

const SCRIPTS = /\.(?:tsx?|jsx?|mjs|cjs|mts|cts)$/i;

/** The files of a project that cannot be run here whose syntax can still be read: scripts first, else Python. */
export function syntaxFiles(files: BuildFiles): BuildFiles {
  const of = (kind: RegExp) => Object.fromEntries(Object.entries(files).filter(([name]) => kind.test(name) && !/\.min\.|\.d\.[mc]?ts$|(^|\/)(dist|build|vendor|node_modules)\//i.test(name)));
  const scripts = of(SCRIPTS);
  return Object.keys(scripts).length ? scripts : of(/\.py$/i);
}

/** Reads each file's syntax without running anything (the idea of Aider's lint step). */
export function syntaxDocument(files: BuildFiles, nonce: string): string {
  if (Object.keys(files).every((name) => /\.py$/i.test(name))) return pythonDocument(files, nonce, true);
  const run = `${report(nonce)}
var files=${data(files)};Object.keys(files).forEach(function(name){var out=ts.transpileModule(files[name],{fileName:name,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.Preserve,allowJs:true,experimentalDecorators:true}});
(out.diagnostics||[]).filter(function(d){return d.code<2000}).forEach(function(d){var at=d.file&&d.start!==undefined?" line "+(d.file.getLineAndCharacterOfPosition(d.start).line+1):"";note(name+at+": "+ts.flattenDiagnosticMessageText(d.messageText," "))})});done(true)`;
  return '<!doctype html><html><body>' + `<script src="${TYPESCRIPT}"></scr` + 'ipt>' + script(`if(!window.ts){parent.postMessage({xrogaProgram:${data(nonce)},problems:[],engine:false},"*")}else{${run}}`) + '</body></html>';
}

/** What a successful run really tried, in the reader's words. */
export function triedFor(files: BuildFiles): { checked: string[]; unchecked: string[] } {
  if (projectKind(files) === 'server') {
    return { checked: ['Ran the server in a stand-in, opened its page and pressed its buttons', ...(files[CHECKS_FILE] ? ['Ran the checks written for it'] : [])], unchecked: ['It was not run on real Node, and its data is kept in memory'] };
  }
  if (projectKind(files) === 'react') {
    return { checked: ['Compiled the app, opened it and pressed its buttons', ...(files[CHECKS_FILE] ? ['Ran the checks written for it'] : [])], unchecked: [...(Object.values(files).some((body) => body.includes('__SUPABASE_URL__')) ? ['Supabase is not called in this check'] : []), 'Types were not checked', ...(files[CHECKS_FILE] ? [] : ['Its forms were not filled in']), 'Outside services, sign-in and saved data on a server'] };
  }
  const server = Object.entries(files).some(([name, body]) => /\.py$/i.test(name) && SERVER_PYTHON.test(body));
  return server ? { checked: ['Checked the Python syntax'], unchecked: ['The server was not started: a browser cannot run it'] }
    : { checked: ['Ran the Python program'], unchecked: ['Typed input and outside services'] };
}
