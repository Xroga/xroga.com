/**
 * Xroga's own stand-in for a Node web server, so an Express app can be opened and tried in the preview. The server's
 * code runs inside the same sealed frame as the page: a request the page makes is answered by the matching route,
 * and nothing is listened on or sent anywhere. Data lives in memory and is gone when the preview is closed.
 */
import type { BuildFiles } from './loop';

const SERVER_FILES = ['server.js', 'server.ts', 'index.js', 'index.ts', 'app.js', 'app.ts', 'src/server.js', 'src/server.ts', 'src/index.js', 'src/index.ts', 'src/app.js', 'src/app.ts', 'server/index.js', 'server/index.ts'];
/** Packages the stand-in provides. A server needing anything else is not claimed to run. */
const PROVIDED = new Set(['express', 'cors', 'body-parser', 'dotenv', 'path', 'fs', 'crypto', 'morgan']);
const IMPORTED = /(?:\brequire\(\s*|\bfrom\s+|^\s*import\s+)["']([^"'./][^"']*)["']/gm;

export function serverEntry(files: BuildFiles): string | undefined {
  const entry = SERVER_FILES.find((name) => /\brequire\(\s*["']express["']|\bfrom\s+["']express["']/.test(files[name] ?? ''));
  if (!entry) return undefined;
  const code = Object.entries(files).filter(([name]) => /\.[cm]?[jt]s$/.test(name) && !/(^|\/)(public|static)\//.test(name) && !/\.test\.|\.config\./.test(name));
  return code.every(([, body]) => [...body.matchAll(IMPORTED)].every((found) => PROVIDED.has(found[1]!.replace(/^node:/, '')))) ? entry : undefined;
}

/**
 * The code run in the frame. It expects `files` (every file), `compiled(name)` (a file as CommonJS), `entry`, `note`,
 * and defines `serve(method, url, body, headers)`, which answers one request the way the server would.
 */
export const SERVER_RUNTIME = `
var routes=[],cache={},disk=Object.assign({},files);
function clean(p){var at=[];String(p).split("/").forEach(function(s){if(s==="..")at.pop();else if(s&&s!==".")at.push(s)});return at.join("/")}
function match(pattern,path){if(pattern instanceof RegExp)return pattern.test(path)?{}:null;var names=[],source=String(pattern).replace(/\\/+$/,"").replace(/[.+?^\${}()|[\\]\\\\]/g,"\\\\$&").replace(/:(\\w+)/g,function(_,n){names.push(n);return"([^/]+)"}).replace(/\\*/g,".*");
var found=new RegExp("^"+source+"/?$").exec(path);if(!found)return null;var params={};names.forEach(function(n,i){params[n]=decodeURIComponent(found[i+1])});return params}
function router(){var own=[];var r=function(req,res,next){run(own,req,res,next)};r.stack=own;
r.use=function(){var a=[].slice.call(arguments),at=typeof a[0]==="string"?a.shift():"/";a.flat().forEach(function(f){own.push({method:"USE",path:at,handle:f})});return r};
["get","post","put","patch","delete","all"].forEach(function(m){r[m]=function(path){var fs=[].slice.call(arguments,1).flat();fs.forEach(function(f){own.push({method:m.toUpperCase(),path:path,handle:f})});return r}});
r.route=function(path){var o={};["get","post","put","patch","delete"].forEach(function(m){o[m]=function(f){r[m](path,f);return o}});return o};
r.set=r.engine=r.disable=r.enable=function(){return r};r.listen=function(port,a,b){var cb=typeof a==="function"?a:b;if(cb)setTimeout(cb,0);return{close:function(){},on:function(){}}};return r}
function run(stack,req,res,done){var i=0;function next(error){if(res.finished)return;var layer=stack[i++];if(!layer)return done&&done(error);var path=req.path,params;
if(layer.method==="USE"){var base=layer.path.replace(/\\/+$/,"");if(base&&path!==base&&path.indexOf(base+"/")!==0)return next(error);params={}}else{if(layer.method!=="ALL"&&layer.method!==req.method)return next(error);params=match(layer.path,path);if(!params)return next(error)}
var isError=layer.handle.length===4;if(Boolean(error)!==isError)return next(error);
var held=req.path;if(layer.method==="USE"&&layer.handle.stack){var cut=layer.path.replace(/\\/+$/,"");req.path=req.path.slice(cut.length)||"/"}
var back=function(e){req.path=held;next(e)};Object.assign(req.params,params);
try{var out=isError?layer.handle(error,req,res,back):layer.handle(req,res,back);if(out&&out.then)out.then(null,back)}catch(e){back(e)}}next()}
var app=router();
function express(){return app}express.Router=router;
express.json=express.urlencoded=express.text=express.raw=function(){return function(q,s,n){n()}};
express.static=function(root){var base=clean(root);return function(req,res,next){var name=clean(base+"/"+(req.path==="/"?"index.html":req.path));if(req.method==="GET"&&name in disk)return res.type(name).send(disk[name]);next()}};
var path={join:function(){return"/"+clean([].slice.call(arguments).join("/"))},resolve:function(){return"/"+clean([].slice.call(arguments).join("/"))},dirname:function(p){return"/"+clean(p).split("/").slice(0,-1).join("/")},basename:function(p){return clean(p).split("/").pop()},extname:function(p){var m=/\\.[^./]*$/.exec(p);return m?m[0]:""}};
function missing(p){var e=new Error("ENOENT: no such file "+p);e.code="ENOENT";return e}
var fs={existsSync:function(p){return clean(p)in disk},readFileSync:function(p){var k=clean(p);if(!(k in disk))throw missing(p);return disk[k]},writeFileSync:function(p,d){disk[clean(p)]=String(d)},mkdirSync:function(){}};
fs.promises={readFile:async function(p){return fs.readFileSync(p)},writeFile:async function(p,d){fs.writeFileSync(p,d)},mkdir:async function(){}};
var provided={express:express,cors:function(){return function(q,s,n){n()}},morgan:function(){return function(q,s,n){n()}},"body-parser":{json:express.json,urlencoded:express.urlencoded},dotenv:{config:function(){return{}}},path:path,fs:fs,"fs/promises":fs.promises,crypto:window.crypto};
var proc={env:{},cwd:function(){return"/"},on:function(){}};
function load(name){if(cache[name])return cache[name].exports;var module=cache[name]={exports:{}};if(/\\.json$/.test(name)){module.exports=JSON.parse(disk[name]);return module.exports}
var dir="/"+name.split("/").slice(0,-1).join("/");
new Function("require","module","exports","__dirname","__filename","process",compiled(name))(function(spec){var bare=spec.replace(/^node:/,"");if(bare in provided)return provided[bare];
var base=clean(dir+"/"+spec),next=["",".js",".ts",".json","/index.js","/index.ts"].map(function(e){return base+e}).filter(function(n){return n in disk})[0];
if(!next&&/\\.js$/.test(base))next=base.replace(/js$/,"ts");if(!(next in disk))throw new Error(name+" imports "+spec+", which was never written.");return load(next)},module,module.exports,dir,"/"+name,proc);return module.exports}
function serve(method,url,body,headers){return new Promise(function(resolve){var at=new URL(url,"http://app.local"),sent={status:200,headers:{},body:""};
var req={method:method,url:at.pathname+at.search,originalUrl:at.pathname+at.search,path:at.pathname,params:{},query:Object.fromEntries(at.searchParams),headers:headers||{},cookies:{},get:function(n){return this.headers[String(n).toLowerCase()]}};
var text=typeof body==="string"?body:body instanceof URLSearchParams?body.toString():"";
try{req.body=text?JSON.parse(text):{}}catch(e){req.body=Object.fromEntries(new URLSearchParams(text))}
var res={finished:false,locals:{},headersSent:false,status:function(c){sent.status=c;return this},set:function(k,v){sent.headers[String(k).toLowerCase()]=v;return this},
type:function(t){var m=/\\.?(html|css|js|json|svg|txt)$/.exec(t);return this.set("content-type",m?{html:"text/html",css:"text/css",js:"text/javascript",json:"application/json",svg:"image/svg+xml",txt:"text/plain"}[m[1]]:t)},
send:function(b){if(this.finished)return this;if(b!==null&&typeof b==="object")return this.json(b);sent.body=b===undefined?"":String(b);this.finished=this.headersSent=true;resolve(sent);return this},
json:function(b){this.set("content-type","application/json");sent.body=JSON.stringify(b);this.finished=this.headersSent=true;resolve(sent);return this},
sendStatus:function(c){return this.status(c).send(String(c))},end:function(b){return this.send(b)},redirect:function(a,b){sent.status=b?a:302;return this.set("location",b||a).send("")},
sendFile:function(p){var k=clean(p);return k in disk?this.type(k).send(disk[k]):this.status(404).send("Not found")}};
res.setHeader=res.header=res.set;
run(app.stack,req,res,function(error){if(error){note("The server failed on "+method+" "+req.path+": "+(error.message||error));res.status(500).json({error:String(error.message||error)})}else res.status(404).send("Cannot "+method+" "+req.path)})})}
`;
