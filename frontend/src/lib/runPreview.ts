/**
 * "Run" on a code block: the page the reader sees when they choose to run web code from an answer.
 *
 * The page is shown in a frame with scripts only. It has its own empty origin, so it cannot reach Xroga's page,
 * sign-in or storage, and its policy allows no outside scripts and no requests. Nothing runs until the reader asks.
 */
export type RunnableKind = 'page' | 'script' | 'style' | 'python' | 'typescript' | 'sql' | 'react';

export const PREVIEW_SANDBOX = 'allow-scripts';

const POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https:; img-src https: data: blob:; "
  + "font-src https: data:; media-src https: data: blob:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";

/**
 * Languages a browser cannot read itself run on open runtimes, each fetched from one pinned public address and only
 * when the reader chooses Run. The reader's code stays in the browser.
 */
export const PYTHON_RUNTIME = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
const TYPESCRIPT = 'https://cdn.jsdelivr.net/npm/typescript@5.9.3/lib/';
const SQLITE = 'https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/';
const REACT = 'https://cdn.jsdelivr.net/npm/react@18.3.1/umd/';
const REACT_DOM = 'https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/';

/** Only the listed runtime folders may supply scripts or be requested. */
const runtimePolicy = (...from: string[]) => `default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: ${from.join(' ')}; worker-src blob:; `
  + `connect-src ${from.join(' ')}; style-src 'unsafe-inline'; img-src https: data: blob:; frame-src 'none'; form-action 'none'; base-uri 'none'`;

/** Imports that mean the code needs a server, a build step or packages this preview does not have. */
const needsPackages = (code: string) => [...code.matchAll(/(?:\bfrom\s+|\brequire\s*\(\s*|(?:^|\n)\s*import\s+)["']([^"']+)["']/g)]
  .some(found => !/^react(?:-dom(?:\/client)?)?$/.test(found[1]!)) || /\bprocess\.(?:env|argv)\b|\bmodule\.exports\b/.test(code);

const hasMarkup = (code: string) => /(?:\(|return|=>|=|&&|\?|:)\s*<(?:[A-Za-z][\w.]*(?:\s[^<>]*)?\/?>|>)/.test(code.replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""'));

export function runnableKind(code: string, language?: string): RunnableKind | null {
  const key = (language ?? '').toLowerCase();
  const text = code.trim();
  if (!text) return null;
  if (['html', 'htm', 'xhtml', 'svg'].includes(key) || /^<(?:!doctype html|html|svg)\b/i.test(text)) return 'page';
  if (key === 'css') return 'style';
  if (['py', 'python', 'python3'].includes(key)) return 'python';
  if (['sql', 'sqlite'].includes(key)) return 'sql';
  const script = ['js', 'javascript', 'mjs'].includes(key), typed = ['ts', 'typescript'].includes(key), view = ['jsx', 'tsx', 'react'].includes(key);
  if (!script && !typed && !view) return null;
  if (needsPackages(text)) return null;
  if (view || hasMarkup(text) || /\bfrom\s+["']react/.test(text)) return 'react';
  if (typed) return 'typescript';
  return /(?:^|\n)\s*(?:import|export)\s/.test(text) ? null : 'script';
}

const shell = (head: string, body: string, policy = POLICY) => '<!doctype html><html><head><meta charset="utf-8">'
  + `<meta http-equiv="Content-Security-Policy" content="${policy}">`
  + '<meta name="viewport" content="width=device-width, initial-scale=1">'
  + '<style>html{background:#fff;color:#111}body{font-family:system-ui,sans-serif;margin:16px}</style>'
  + `${head}</head><body>${body}</body></html>`;

/** Errors and printed lines are shown in the page, so a script with no visible output still says what it did. */
const OUTPUT = '<pre id="xroga-output" style="white-space:pre-wrap;font:13px/1.5 ui-monospace,monospace;margin:12px 0 0"></pre><script>'
  + '(function(){var out=document.getElementById("xroga-output");function show(kind,parts){out.textContent+=kind+[].map.call(parts,function(p){'
  + 'try{return typeof p==="string"?p:JSON.stringify(p)}catch(e){return String(p)}}).join(" ")+"\\n"}'
  + '["log","info","warn","error"].forEach(function(n){console[n]=function(){show(n==="error"?"Error: ":"",arguments)}});'
  + 'window.onerror=function(m){show("Error: ",[m])};window.onunhandledrejection=function(e){show("Error: ",[String(e.reason)])}})();</scr' + 'ipt>';

const data = (value: string) => JSON.stringify(value).replace(/</g, '\\u003c');

/** The program runs beside the page, so a long loop never freezes it and Close always stops it. */
function workerDocument(source: string, code: string, starting: string, policy: string): string {
  return shell('', `<p id="state">${starting}</p>`
    + '<pre id="xroga-output" style="white-space:pre-wrap;font:13px/1.5 ui-monospace,monospace;margin:0"></pre><script>'
    + '(function(){var out=document.getElementById("xroga-output"),state=document.getElementById("state"),printed=false;'
    + `try{var worker=new Worker(URL.createObjectURL(new Blob([${data(source)}],{type:"text/javascript"})));`
    + 'worker.onerror=function(){state.textContent="This could not be run. Check your connection and try again."};'
    + 'worker.onmessage=function(e){var m=e.data;if(typeof m==="string"){printed=true;out.textContent+=m+"\\n"}else if(m.ready){state.textContent="Running"}else{state.textContent=printed?"Finished":"Finished with nothing printed"}};'
    + `worker.postMessage(${data(code)})}catch(e){state.textContent="This browser could not run it: "+e}})();`
    + '</scr' + 'ipt>', policy);
}

const PYTHON_WORKER = `importScripts('${PYTHON_RUNTIME}pyodide.js');
onmessage = async function (event) {
  try {
    const python = await loadPyodide({ indexURL: '${PYTHON_RUNTIME}' });
    python.setStdout({ batched: line => postMessage(line) });
    python.setStderr({ batched: line => postMessage(line) });
    python.setStdin({ error: true });
    await python.loadPackagesFromImports(event.data);
    postMessage({ ready: true });
    await python.runPythonAsync(event.data);
    postMessage({ done: true });
  } catch (error) {
    const text = String(error && error.message || error);
    postMessage(text.indexOf('[Errno 29]') >= 0 ? 'This program waits for typed input, which this preview cannot give. Replace input() with a fixed value, then run it again.' : 'Error: ' + text);
    postMessage({ done: true });
  }
};`;

const TYPESCRIPT_WORKER = `importScripts('${TYPESCRIPT}typescript.js');
const show = (...parts) => postMessage(parts.map(part => { try { return typeof part === 'string' ? part : JSON.stringify(part); } catch { return String(part); } }).join(' '));
console.log = console.info = console.warn = show; console.error = (...parts) => show('Error:', ...parts);
self.onunhandledrejection = event => show('Error: ' + event.reason);
onmessage = async function (event) {
  try {
    const out = ts.transpileModule(event.data, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
    postMessage({ ready: true });
    const AsyncFunction = (async () => {}).constructor;
    await new AsyncFunction('exports', 'require', out)({}, name => { throw new Error('This preview cannot load the package ' + name); });
    await new Promise(resolve => setTimeout(resolve, 200));
  } catch (error) { postMessage('Error: ' + (error && error.message || error)); }
  postMessage({ done: true });
};`;

const SQL_WORKER = `importScripts('${SQLITE}sql-wasm.js');
onmessage = async function (event) {
  try {
    const sqlite = await initSqlJs({ locateFile: file => '${SQLITE}' + file });
    const database = new sqlite.Database();
    postMessage({ ready: true });
    for (const result of database.exec(event.data)) {
      postMessage(result.columns.join(' | '));
      for (const row of result.values.slice(0, 200)) postMessage(row.map(value => value === null ? 'NULL' : String(value)).join(' | '));
      postMessage(' ');
    }
    postMessage('Run on an empty SQLite database that is thrown away when you close this.');
  } catch (error) { postMessage('Error: ' + (error && error.message || error) + ' (This preview uses SQLite on an empty database.)'); }
  postMessage({ done: true });
};`;

function reactDocument(code: string): string {
  const script = (src: string) => `<script src="${src}"></scr` + 'ipt>';
  return shell('', '<div id="root"></div>' + OUTPUT + script(`${TYPESCRIPT}typescript.js`) + script(`${REACT}react.production.min.js`)
    + script(`${REACT_DOM}react-dom.production.min.js`) + '<script>(function(){try{'
    + `var source=${data(code)};`
    + 'var out=ts.transpileModule(source,{fileName:"view.tsx",compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;'
    + 'var shared=Object.assign({},React,{default:React,__esModule:true});var dom=Object.assign({},ReactDOM,{default:ReactDOM,__esModule:true});'
    + 'var exports={},require=function(name){if(name==="react")return shared;if(name.indexOf("react-dom")===0)return dom;throw new Error("This preview cannot load the package "+name)};'
    // The component to show is the default export, or one named App.
    + 'var hooks=Object.keys(React).filter(function(k){return k.indexOf("use")===0});'
    + 'hooks.forEach(function(k){window[k]=React[k]});'
    + 'var found=new Function("React","ReactDOM","exports","require",out+";return exports.default||(typeof App===\\"function\\"?App:null)")(React,ReactDOM,exports,require);'
    + 'var root=document.getElementById("root");if(found&&!root.childNodes.length)ReactDOM.createRoot(root).render(React.createElement(found))'
    + '}catch(e){console.error(String(e&&e.message||e))}})();</scr' + 'ipt>', runtimePolicy(TYPESCRIPT, REACT, REACT_DOM));
}

export function previewDocument(code: string, kind: RunnableKind): string {
  if (kind === 'python') return workerDocument(PYTHON_WORKER, code, 'Starting Python. The first run takes a few seconds.', runtimePolicy(PYTHON_RUNTIME));
  if (kind === 'typescript') return workerDocument(TYPESCRIPT_WORKER, code, 'Starting TypeScript. Types are not checked here.', runtimePolicy(TYPESCRIPT));
  if (kind === 'sql') return workerDocument(SQL_WORKER, code, 'Starting the database.', runtimePolicy(SQLITE));
  if (kind === 'react') return reactDocument(code);
  if (kind === 'script') return shell('', `${OUTPUT}<script>${code.replace(/<\/script/gi, '<\\/script')}</script>`);
  if (kind === 'style') {
    const classes = [...new Set([...code.matchAll(/\.([A-Za-z_][\w-]{0,40})/g)].map(found => found[1]!))].slice(0, 8);
    const samples = classes.map(name => `<p><button class="${name}">${name}</button></p>`).join('');
    return shell(`<style>${code.replace(/<\/style/gi, '<\\/style')}</style>`,
      `<h2>Sample heading</h2><p>Sample text with a <a href="#">link</a>.</p><p><button>Sample button</button></p>${samples}`);
  }
  // The policy goes first, before anything the code itself loads.
  return shell('', code.replace(/<!doctype[^>]*>/gi, '').replace(/<\/?(?:html|head|body)(?:\s[^>]*)?>/gi, ''));
}
