/**
 * Xroga's own stand-in for a Node web server, so an Express app can be opened and tried in the preview. The server's
 * code runs inside the same sealed frame as the page: a request the page makes is answered by the matching route,
 * and nothing is listened on or sent anywhere. Data lives in memory and is gone when the preview is closed.
 */
import type { BuildFiles } from './loop';

const SERVER_FILES = ['server.js', 'server.ts', 'index.js', 'index.ts', 'app.js', 'app.ts', 'src/server.js', 'src/server.ts', 'src/index.js', 'src/index.ts', 'src/app.js', 'src/app.ts', 'server/index.js', 'server/index.ts'];
const WORKER_FILES = ['src/index.ts', 'src/index.js', 'src/worker.ts', 'src/worker.js', 'worker.ts', 'worker.js', '_worker.js', 'index.ts', 'index.js'];
/** A Cloudflare Worker or a Hono app: its default export answers requests. */
export const workerEntry = (files: BuildFiles): string | undefined => WORKER_FILES.find((name) => /\bexport\s+default\s*\{[\s\S]*?\bfetch\b\s*[(:,}]/.test(files[name] ?? '')
  || /\bfrom\s+["']hono["']/.test(files[name] ?? '') && /\bexport\s+default\s+\w+/.test(files[name]!));

/** The other services of a project: each folder under services/ with its own server. */
export const serviceEntries = (files: BuildFiles): string[] => Object.keys(files).filter((name) => /^services\/[^/]+\/(?:server|index|app)\.[jt]s$/.test(name) && serves(files, name)).sort();

const serves = (files: BuildFiles, name: string): boolean => /\brequire\(\s*["'](?:express|(?:node:)?http)["']|\bfrom\s+["'](?:express|(?:node:)?http)["']/.test(files[name] ?? '')
    && (/["']express["']/.test(files[name]!) || /\bcreateServer\s*\(/.test(files[name]!));

export function serverEntry(files: BuildFiles): string | undefined {
  return workerEntry(files) ?? SERVER_FILES.find((name) => serves(files, name)) ?? serviceEntries(files)[0];
}

const PYTHON_FILES = ['main.py', 'app.py', 'server.py', 'run.py', 'wsgi.py', 'src/main.py', 'src/app.py', 'app/main.py'];

/** A Flask or FastAPI program, which the preview serves the same way. */
export function pythonServerEntry(files: BuildFiles): string | undefined {
  return PYTHON_FILES.find((name) => /^\s*(?:from|import)\s+(?:flask|fastapi)\b/m.test(files[name] ?? ''));
}

/**
 * The code run in the frame. It expects `files` (every file), `compiled(name)` (a file as CommonJS), `entry`, `note`,
 * and defines `serve(method, url, body, headers)`, which answers one request the way the server would.
 */
export const SERVER_RUNTIME = `
var routes=[],cache={},disk=Object.assign({},files),workerApp,workerModule;
function clean(p){var at=[];String(p).split("/").forEach(function(s){if(s==="..")at.pop();else if(s&&s!==".")at.push(s)});return at.join("/")}
function match(pattern,path){if(pattern instanceof RegExp)return pattern.test(path)?{}:null;var names=[],source=String(pattern).replace(/\\/+$/,"").replace(/[.+?^\${}()|[\\]\\\\]/g,"\\\\$&").replace(/:(\\w+)/g,function(_,n){names.push(n);return"([^/]+)"}).replace(/\\*/g,".*");
var found=new RegExp("^"+source+"/?$").exec(path);if(!found)return null;var params={};names.forEach(function(n,i){params[n]=decodeURIComponent(found[i+1])});return params}
function router(){var own=[];var r=function(req,res,next){run(own,req,res,next)};r.stack=own;
r.use=function(){var a=[].slice.call(arguments),at=typeof a[0]==="string"?a.shift():"/";a.flat().forEach(function(f){own.push({method:"USE",path:at,handle:f})});return r};
["get","post","put","patch","delete","all"].forEach(function(m){r[m]=function(path){var fs=[].slice.call(arguments,1).flat();fs.forEach(function(f){own.push({method:m.toUpperCase(),path:path,handle:f})});return r}});
r.route=function(path){var o={};["get","post","put","patch","delete"].forEach(function(m){o[m]=function(f){r[m](path,f);return o}});return o};
var settings={};r.locals={};r.set=function(k,v){settings[k]=v;return r};r.enable=function(k){settings[k]=true;return r};r.disable=function(k){settings[k]=false;return r};r.engine=function(){return r};r.on=function(){return r};r.param=function(n,f){own.push({method:"USE",path:"/",handle:function(q,s,next){next()}});return r};
var addGet=r.get;r.get=function(path){return arguments.length===1&&typeof path==="string"&&path.charAt(0)!=="/"?settings[path]:addGet.apply(r,arguments)};r.listen=function(port,a,b){var cb=typeof a==="function"?a:b;if(typeof port==="number"||/^\\d+$/.test(port))ports[port]=r;if(cb)setTimeout(cb,0);return{close:function(){},on:function(){}}};return r}
function run(stack,req,res,done){var i=0;function next(error){if(res.finished)return;var layer=stack[i++];if(!layer)return done&&done(error);var path=req.path,params;
if(layer.method==="USE"){var base=layer.path.replace(/\\/+$/,"");if(base&&path!==base&&path.indexOf(base+"/")!==0)return next(error);params={}}else{if(layer.method!=="ALL"&&layer.method!==req.method)return next(error);params=match(layer.path,path);if(!params)return next(error)}
var isError=layer.handle.length===4;if(Boolean(error)!==isError)return next(error);
var held=req.path;if(layer.method==="USE"&&layer.handle.stack){var cut=layer.path.replace(/\\/+$/,"");req.path=req.path.slice(cut.length)||"/"}
var back=function(e){req.path=held;next(e)};Object.assign(req.params,params);
try{var out=isError?layer.handle(error,req,res,back):layer.handle(req,res,back);if(out&&out.then)out.then(null,back)}catch(e){back(e)}}next()}
var ports={},app,first=true;
// Each express() is its own app, so several services can run side by side; the first is the one the page opens.
function express(){var made=router();if(first){first=false;made.use(function(q,s,n){n()});app=made}return made}
app=router();express.Router=router;
express.json=express.urlencoded=express.text=express.raw=function(){return function(q,s,n){n()}};
express.static=function(root){var base=clean(root);return function(req,res,next){var name=clean(base+"/"+(req.path==="/"?"index.html":req.path));if(req.method==="GET"&&name in disk)return res.type(name).send(disk[name]);next()}};
var path={join:function(){return"/"+clean([].slice.call(arguments).join("/"))},resolve:function(){return"/"+clean([].slice.call(arguments).join("/"))},dirname:function(p){return"/"+clean(p).split("/").slice(0,-1).join("/")},basename:function(p){return clean(p).split("/").pop()},extname:function(p){var m=/\\.[^./]*$/.exec(p);return m?m[0]:""}};
function missing(p){var e=new Error("ENOENT: no such file "+p);e.code="ENOENT";return e}
var fs={existsSync:function(p){return clean(p)in disk},readFileSync:function(p){var k=clean(p);if(!(k in disk))throw missing(p);return disk[k]},writeFileSync:function(p,d){disk[clean(p)]=String(d)},mkdirSync:function(){}};
fs.readdirSync=function(p){var dir=clean(p)+"/",out=[];Object.keys(disk).forEach(function(n){if(n.indexOf(dir)===0){var one=n.slice(dir.length).split("/")[0];if(out.indexOf(one)<0)out.push(one)}});if(!out.length)throw missing(p);return out.sort()};
fs.promises={readdir:async function(p){return fs.readdirSync(p)},readFile:async function(p){return fs.readFileSync(p)},writeFile:async function(p,d){fs.writeFileSync(p,d)},mkdir:async function(){}};
function pass(){return function(q,s,n){n()}}
function cookiesOf(header){var out={};String(header||"").split(";").forEach(function(p){var i=p.indexOf("=");if(i>0)out[p.slice(0,i).trim()]=decodeURIComponent(p.slice(i+1).trim())});return out}
var jar={},sessions={};
function session(){return function(req,res,next){var id=jar["connect.sid"]||(jar["connect.sid"]="s"+Date.now());req.sessionID=id;var held=sessions[id]||(sessions[id]={});held.destroy=function(cb){delete sessions[id];req.session=null;if(cb)cb()};held.save=function(cb){if(cb)cb()};held.regenerate=function(cb){sessions[id]=req.session={destroy:held.destroy,save:held.save,regenerate:held.regenerate};if(cb)cb()};req.session=held;next()}}
var outside={},web=window.crypto;
// randomUUID exists only on secure pages; this works on all of them.
function uuid(){if(web.randomUUID)return web.randomUUID();var b=web.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;var h=Array.from(b,function(x){return(x+256).toString(16).slice(1)}).join("");return h.slice(0,8)+"-"+h.slice(8,12)+"-"+h.slice(12,16)+"-"+h.slice(16,20)+"-"+h.slice(20)}
function randomBytes(n){var b=web.getRandomValues(new Uint8Array(n));b.toString=function(kind){if(kind==="base64"||kind==="base64url"){var s=btoa(String.fromCharCode.apply(null,this));return kind==="base64"?s:s.replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"")}return Array.prototype.map.call(this,function(x){return(x+256).toString(16).slice(1)}).join("")};return b}
var nodeCrypto={randomUUID:function(){return uuid()},getRandomValues:function(a){return web.getRandomValues(a)},randomBytes:randomBytes,randomInt:function(a,b){if(b===undefined){b=a;a=0}return a+web.getRandomValues(new Uint32Array(1))[0]%(b-a)},subtle:web&&web.subtle,webcrypto:web};
var url={fileURLToPath:function(u){return String(u).replace("file://","")},pathToFileURL:function(p){return new URL("file:///"+clean(p))},URL:URL,URLSearchParams:URLSearchParams};
var nodeApp,http={createServer:function(a,b){var h=typeof a==="function"?a:b;var s={on:function(n,f){if(n==="request")nodeApp=f;return s},listen:app.listen,close:function(){}};if(h&&h!==app)nodeApp=h;return s}};
var provided={"cloudflare:workers":{DurableObject:function(state,env){this.ctx=state;this.env=env},WorkerEntrypoint:function(ctx,env){this.ctx=ctx;this.env=env},WorkflowEntrypoint:function(ctx,env){this.ctx=ctx;this.env=env}},"cloudflare:workflows":{NonRetryableError:Error},"cloudflare:email":{EmailMessage:function(from,to,raw){this.from=from;this.to=to;this.raw=raw}},http:http,express:express,cors:function(){return function(q,s,n){n()}},morgan:function(){return function(q,s,n){n()}},"body-parser":{json:express.json,urlencoded:express.urlencoded},dotenv:{config:function(){return{}}},path:path,fs:fs,"fs/promises":fs.promises,crypto:nodeCrypto,url:url,helmet:pass,compression:pass,"express-rate-limit":pass,"cookie-parser":pass,"express-session":session,
os:{platform:function(){return"linux"},tmpdir:function(){return"/tmp"},homedir:function(){return"/"},cpus:function(){return[{}]},EOL:"\\n"},
querystring:{parse:function(t){return Object.fromEntries(new URLSearchParams(t))},stringify:function(o){return new URLSearchParams(o).toString()}},
timers:{setTimeout:function(f,ms){return setTimeout(f,ms)},setInterval:function(f,ms){return setInterval(f,ms)},setImmediate:function(f){return setTimeout(f,0)}},"timers/promises":{setTimeout:function(ms,v){return new Promise(function(r){setTimeout(function(){r(v)},ms)})}}};
var proc={env:{NODE_ENV:"development"},argv:["node"],platform:"linux",version:"v22.0.0",versions:{node:"22.0.0"},cwd:function(){return"/"},on:function(){return proc},once:function(){return proc},exit:function(){},uptime:function(){return 1},memoryUsage:function(){return{rss:0,heapUsed:0,heapTotal:0}},nextTick:function(f){var a=[].slice.call(arguments,1);Promise.resolve().then(function(){f.apply(null,a)})},hrtime:{bigint:function(){return BigInt(Math.round(performance.now()*1e6))}},stdout:{write:function(){return true}},stderr:{write:function(){return true}}};
var setNow=function(f){return setTimeout(f,0)};
var placeOf=typeof __where==="function"?__where:function(){return""},markOf=typeof __mark==="function"?__mark:function(){return""};
function load(name){if(cache[name])return cache[name].exports;var module=cache[name]={exports:{}};if(/\\.json$/.test(name)){module.exports=JSON.parse(disk[name]);return module.exports}
var dir="/"+name.split("/").slice(0,-1).join("/");
new Function("require","module","exports","__dirname","__filename","process","setImmediate",compiled(name)+markOf(name))(function(spec){var bare=spec.replace(/^node:/,"");if(bare in provided)return provided[bare];if(bare in outside)return outside[bare];
var base=clean(dir+"/"+spec),next=["",".js",".ts",".json","/index.js","/index.ts"].map(function(e){return base+e}).filter(function(n){return n in disk})[0];
if(!next&&/\\.js$/.test(base))next=base.replace(/js$/,"ts");if(!(next in disk))throw new Error(name+" imports "+spec+", which was never written.");return load(next)},module,module.exports,dir,"/"+name,proc,setNow);
var made=module.exports&&module.exports.default;if(made&&typeof made.fetch==="function"){workerApp=made;workerModule=module.exports}return module.exports}
// A Cloudflare Worker (workers-sdk): its fetch handler answers, with its variables, in-memory KV and the public files.
function r2(){var m=new Map();var object=function(k){var o=m.get(k);if(!o)return null;return{key:k,size:o.bytes.length,httpMetadata:o.meta,httpEtag:'"'+o.bytes.length+'"',customMetadata:o.custom,get body(){return new Response(o.bytes).body},
text:async function(){return new TextDecoder().decode(o.bytes)},json:async function(){return JSON.parse(new TextDecoder().decode(o.bytes))},arrayBuffer:async function(){return o.bytes.slice().buffer},writeHttpMetadata:function(h){if(o.meta.contentType)h.set("content-type",o.meta.contentType)}}};
return{put:async function(k,v,o){m.set(k,{bytes:new Uint8Array(await new Response(v).arrayBuffer()),meta:o&&o.httpMetadata||{},custom:o&&o.customMetadata||{}});return object(k)},get:async function(k){return object(k)},head:async function(k){return object(k)},
delete:async function(k){[].concat(k).forEach(function(one){m.delete(one)})},list:async function(o){return{objects:[...m.keys()].filter(function(k){return k.indexOf(o&&o.prefix||"")===0}).sort().map(object),truncated:false}}}}
// Pairs like a Durable Object's name and class, or a queue's binding and name, from wrangler.toml or .jsonc.
function bindings(text,section,first,second){var out=[];if(text.indexOf(section)<0)return out;var parts=text.split(/\\[\\[|\\{/);parts.forEach(function(part){var a=new RegExp("(?:^|[\\\\s\\"',])"+first+"[\\"']?\\\\s*[:=]\\\\s*[\\"']([\\\\w-]+)[\\"']","m").exec(part),b=new RegExp(second+"[\\"']?\\\\s*[:=]\\\\s*[\\"']([\\\\w-]+)[\\"']").exec(part);if(a&&b)out.push([a[1],b[1]])});return out}
var context={waitUntil:function(p){Promise.resolve(p).catch(function(e){note("Background work failed: "+(e.message||e)+placeOf(e))})},passThroughOnException:function(){}};
function objectStorage(){var m=new Map();var s={get:async function(k){if(Array.isArray(k))return new Map(k.filter(function(x){return m.has(x)}).map(function(x){return[x,structuredClone(m.get(x))]}));return m.has(k)?structuredClone(m.get(k)):undefined},
put:async function(k,v){if(typeof k==="object")Object.keys(k).forEach(function(x){m.set(x,structuredClone(k[x]))});else m.set(k,structuredClone(v))},delete:async function(k){return m.delete(k)},deleteAll:async function(){m.clear()},
list:async function(o){return new Map([...m].filter(function(e){return e[0].indexOf(o&&o.prefix||"")===0}).sort())},transaction:async function(f){return f(s)},setAlarm:async function(at){s.alarm=at},getAlarm:async function(){return s.alarm||null}};return s}
function durable(className,env){var made={};function get(id){var key=String(id);return new Proxy({},{get:function(_,p){if(p==="then")return undefined;
var one=made[key];if(!one){var Class=workerModule&&workerModule[className];if(!Class)throw new Error("The Durable Object class "+className+" is not exported");var state={id:key,storage:objectStorage(),blockConcurrencyWhile:function(f){return f()},waitUntil:context.waitUntil,acceptWebSocket:function(){}};one=made[key]=new Class(state,env)}
if(p==="fetch")return function(u,i){return one.fetch(u instanceof Request?u:new Request(new URL(u,"http://app.local"),i))};return typeof one[p]==="function"?function(){return Promise.resolve(one[p].apply(one,arguments))}:one[p]}})}
return{idFromName:function(n){return n},idFromString:function(n){return n},newUniqueId:function(){return uuid()},get:get,getByName:get}}
function queue(name,env){var send=async function(body){setTimeout(function(){if(!workerApp.queue)return note("The queue "+name+" has no queue() handler to receive messages");var message={id:uuid(),body:body,timestamp:new Date(),attempts:1,ack:function(){},retry:function(){}};
Promise.resolve().then(function(){return workerApp.queue({queue:name,messages:[message],ackAll:function(){},retryAll:function(){}},env,context)}).catch(function(e){note("The queue handler failed: "+(e.message||e)+placeOf(e))})},0)};
return{send:send,sendBatch:async function(list){for(var one of list)await send(one.body)}}}
// The other Worker bindings (workers-sdk), standing in during the preview.
function single(text,section){var m=new RegExp("(?:^|[^A-Za-z0-9_])"+section+"(?![A-Za-z0-9_])[^A-Za-z0-9_]{1,10}binding[^A-Za-z0-9_]{1,6}([A-Za-z0-9_]+)").exec(text);return m&&m[1]}
function workflow(className,env){var runs={};var make=function(id){return{id:id,status:async function(){var r=runs[id];return{status:r.status,output:r.output,error:r.error}},sendEvent:async function(e){r=runs[id];(r.waiting[e.type]||function(p){r.events[e.type]=p})(e.payload)},pause:async function(){},resume:async function(){},terminate:async function(){runs[id].status="terminated"}}};var r;
return{create:async function(o){var id=o&&o.id||uuid(),run={status:"running",events:{},waiting:{}};runs[id]=run;
var step={do:async function(name,config,fn){if(typeof config==="function"){fn=config;config={}}var tries=config&&config.retries&&config.retries.limit||0;for(var i=0;;i++){try{return await fn()}catch(e){if(i>=Math.min(tries,3))throw e}}},sleep:async function(){},sleepUntil:async function(){},
waitForEvent:function(name,opts){var type=opts&&opts.type||name;return new Promise(function(yes){var done=function(p){yes({type:type,payload:p,timestamp:new Date()})};if(type in run.events)done(run.events[type]);else run.waiting[type]=done})}};
setTimeout(function(){var Class=workerModule&&workerModule[className];Promise.resolve().then(function(){if(!Class)throw new Error("The Workflow class "+className+" is not exported");return new Class(context,env).run({payload:o&&o.params,instanceId:id,timestamp:new Date()},step)}).then(function(out){run.status="complete";run.output=out},function(e){run.status="errored";run.error=String(e.message||e);note("The workflow "+className+" failed: "+run.error+placeOf(e))})},0);return make(id)},
get:async function(id){if(!runs[id])throw new Error("instance.not_found");return make(id)}}}
function vectors(){var m=new Map();var like=function(a,b){var d=0,x=0,y=0;for(var i=0;i<a.length;i++){d+=a[i]*b[i];x+=a[i]*a[i];y+=b[i]*b[i]}return d/(Math.sqrt(x*y)||1)};var put=async function(list){list.forEach(function(v){m.set(v.id,v)});return{count:list.length}};
return{insert:put,upsert:put,getByIds:async function(ids){return ids.map(function(i){return m.get(i)}).filter(Boolean)},deleteByIds:async function(ids){ids.forEach(function(i){m.delete(i)});return{count:ids.length}},
query:async function(q,o){var filter=o&&o.filter||{};var all=[...m.values()].filter(function(v){return Object.keys(filter).every(function(k){return v.metadata&&v.metadata[k]===filter[k]})&&(!(o&&o.namespace)||v.namespace===o.namespace)}).map(function(v){var hit={id:v.id,score:like(q,v.values)};if(o&&o.returnValues)hit.values=v.values;if(o&&o.returnMetadata&&o.returnMetadata!=="none")hit.metadata=v.metadata;return hit}).sort(function(a,b){return b.score-a.score}).slice(0,o&&o.topK||5);return{matches:all,count:all.length}}}}
function limiter(limit,period){var seen={};return{limit:async function(o){var key=o&&o.key||"",now=Date.now(),kept=(seen[key]||[]).filter(function(t){return now-t<period*1000});var ok=kept.length<limit;if(ok)kept.push(now);seen[key]=kept;return{success:ok}}}}
function extraBindings(env,text){
bindings(text,"workflows","binding","class_name").forEach(function(b){env[b[0]]=workflow(b[1],env)});
bindings(text,"services","binding","service").forEach(function(b){env[b[0]]={fetch:async function(u,i){return workerApp.fetch(u instanceof Request?u:new Request(new URL(u,"http://app.local"),i),env,context)}}});
bindings(text,"ratelimits","name","namespace_id").forEach(function(b){var at=text.slice(text.indexOf(b[0])),l=/limit["']?[^0-9A-Za-z]{1,4}([0-9]+)/.exec(at),p=/period["']?[^0-9A-Za-z]{1,4}([0-9]+)/.exec(at);env[b[0]]=limiter(l?Number(l[1]):10,p?Number(p[1]):60)});
bindings(text,"vectorize","binding","index_name").forEach(function(b){env[b[0]]=vectors()});
bindings(text,"analytics_engine","binding","dataset").forEach(function(b){env[b[0]]={writeDataPoint:function(){}}});
bindings(text,"hyperdrive","binding","id").forEach(function(b){env[b[0]]={connectionString:"postgres://preview:preview@localhost:5432/preview",host:"localhost",port:5432,user:"preview",password:"preview",database:"preview"}});
bindings(text,"send_email","name","name").forEach(function(b){env[b[0]]={send:async function(){note("An email was not sent: the preview does not send mail.");return{messageId:uuid()}}}});
var v=single(text,"version_metadata");if(v)env[v]={id:"preview",tag:"",timestamp:new Date().toISOString()};
var ai=single(text,"ai");if(ai)env[ai]={run:async function(){throw new Error("Workers AI runs only after the app is published to Cloudflare.")}}}
function workerEnv(){var env={},text=disk["wrangler.toml"]||disk["wrangler.jsonc"]||disk["wrangler.json"]||"";
var kv=function(){var m=new Map();return{get:async function(k,o){var v=m.get(k);if(v===undefined)return null;var t=typeof o==="string"?o:o&&o.type;return t==="json"?JSON.parse(v):v},put:async function(k,v){m.set(k,String(v))},delete:async function(k){m.delete(k)},list:async function(o){return{keys:[...m.keys()].filter(function(k){return k.indexOf(o&&o.prefix||"")===0}).map(function(name){return{name:name}}),list_complete:true}}}};
(text.match(/["']?binding["']?\\s*[:=]\\s*["'](\\w+)["']/g)||[]).forEach(function(line){env[/["'](\\w+)["']$/.exec(line)[1]]=kv()});
(text.match(/r2_buckets[\\s\\S]*?binding["']?\\s*[:=]\\s*["']\\w+["']/g)||[]).forEach(function(line){env[/["'](\\w+)["']$/.exec(line)[1]]=r2()});
bindings(text,"durable_objects","name","class_name").forEach(function(b){env[b[0]]=durable(b[1],env)});
bindings(text,"queues","binding","queue").forEach(function(b){env[b[0]]=queue(b[1],env)});
var d=/d1_databases[\\s\\S]*?binding["']?\\s*[:=]\\s*["'](\\w+)["']/.exec(text);if(d&&typeof d1==="function")env[d[1]]=d1(disk);
var vars=/\\[vars\\]([^\\[]*)/.exec(text)||/"vars"\\s*:\\s*\\{([^}]*)\\}/.exec(text);if(vars)vars[1].replace(/["']?(\\w+)["']?\\s*[:=]\\s*["']([^"']*)["']/g,function(_,k,v){env[k]=v});
env.ASSETS={fetch:async function(r){var k=assetAt(new URL(r.url||r,"http://app.local").pathname);return k?new Response(disk[k],{headers:{"content-type":mime(k)}}):new Response("Not found",{status:404})}};extraBindings(env,text);return env}
function assetAt(p){var name=clean(p==="/"?"index.html":p);return["public/"+name,"public/"+name+".html","public/"+name+"/index.html",name].filter(function(n){return n in disk&&!/\\.[cm]?ts$|wrangler|package\\.json|^src\\//.test(n)})[0]}
function mime(k){var e=/\\.(\\w+)$/.exec(k);return{html:"text/html",css:"text/css",js:"text/javascript",json:"application/json",svg:"image/svg+xml"}[e&&e[1]]||"text/plain"}
var envHeld;
function nodeStyle(req,res,text,sent,resolve){var on={};req.on=function(n,f){on[n]=f;if(n==="end")setTimeout(function(){if(on.data&&text)on.data(text);on.end()},0);return req};req.setEncoding=function(){};
req[Symbol.asyncIterator]=async function*(){if(text)yield text};
var out="";res.statusCode=200;res.writeHead=function(c,a,b){sent.status=res.statusCode=c;var h=typeof a==="object"?a:b;for(var k in h||{})res.set(k,h[k]);return res};
res.write=function(c){out+=String(c);return true};res.end=function(c){if(res.finished)return res;if(c!==undefined)out+=String(c);res.finished=true;if(sent.status===200)sent.status=res.statusCode;sent.body=out;resolve(sent);return res};
try{var r=nodeApp(req,res);if(r&&r.then)r.then(null,fail)}catch(e){fail(e)}function fail(e){note("The server failed on "+req.method+" "+req.path+": "+(e.message||e)+placeOf(e));sent.status=500;res.statusCode=500;res.end(String(e.message||e))}}
function inside(u){var m=/^https?:\\/\\/([^\\/?#:]+):(\\d+)/.exec(u);return Boolean(m&&m[1].indexOf(".")<0&&ports[m[2]])}
function serve(method,url,body,headers){return new Promise(function(resolve){var at=new URL(url,"http://app.local"),sent={status:200,headers:{},body:""},fire=function(){res.emit("finish");res.emit("close")};
var req={method:method,url:at.pathname+at.search,originalUrl:at.pathname+at.search,path:at.pathname,params:{},query:Object.fromEntries(at.searchParams),headers:headers||{},cookies:{},get:function(n){return this.headers[String(n).toLowerCase()]}};
var text=typeof body==="string"?body:body instanceof URLSearchParams?body.toString():"";
try{req.body=text?JSON.parse(text):{}}catch(e){req.body=Object.fromEntries(new URLSearchParams(text))}
var res=req.res={req:req,finished:false,locals:{},headersSent:false,status:function(c){sent.status=c;return this},set:function(k,v){sent.headers[String(k).toLowerCase()]=v;return this},
type:function(t){var m=/\\.?(html|css|js|json|svg|txt)$/.exec(t);return this.set("content-type",m?{html:"text/html",css:"text/css",js:"text/javascript",json:"application/json",svg:"image/svg+xml",txt:"text/plain"}[m[1]]:t)},
send:function(b){if(this.finished)return this;if(b!==null&&typeof b==="object")return this.json(b);sent.body=b===undefined?"":String(b);this.finished=this.headersSent=true;fire();resolve(sent);return this},
json:function(b){this.set("content-type","application/json");sent.body=JSON.stringify(b);this.finished=this.headersSent=true;fire();resolve(sent);return this},
sendStatus:function(c){return this.status(c).send(String(c))},end:function(b){return this.send(b)},redirect:function(a,b){sent.status=b?a:302;return this.set("location",b||a).send("")},
sendFile:function(p){var k=clean(p);return k in disk?this.type(k).send(disk[k]):this.status(404).send("Not found")}};
res.setHeader=res.header=res.set;
// Listeners as in Node, so an app can time or log each reply when it finishes.
var heard={};res.on=res.once=res.addListener=function(e,f){(heard[e]=heard[e]||[]).push(f);return res};res.off=res.removeListener=function(e,f){heard[e]=(heard[e]||[]).filter(function(g){return g!==f});return res};res.emit=function(e){var a=[].slice.call(arguments,1);(heard[e]||[]).slice().forEach(function(f){try{f.apply(res,a)}catch(x){}});return true};
Object.defineProperty(res,"statusCode",{get:function(){return sent.status},set:function(v){sent.status=v}});Object.defineProperty(res,"writableEnded",{get:function(){return res.finished}});
res.writeHead=function(c,h){sent.status=c;if(h&&typeof h==="object")Object.keys(h).forEach(function(k){res.set(k,h[k])});return res};
req.on=req.once=req.addListener=function(){return req};req.res=res;
req.header=req.get;req.ip="127.0.0.1";req.ips=[];req.hostname="app.local";req.protocol="http";req.secure=false;req.baseUrl="";req.xhr=String((headers||{})["x-requested-with"]||"").toLowerCase()==="xmlhttprequest";
req.is=function(t){var c=String(req.headers["content-type"]||"");return c.indexOf(t.indexOf("/")<0?t:t.replace("*",""))>=0?t:false};
req.accepts=function(){var want=[].slice.call(arguments).flat(),a=String(req.headers.accept||"*/*");return want.filter(function(t){return a.indexOf("*/*")>=0||a.indexOf(t)>=0})[0]||false};
req.cookies=Object.assign({},jar,cookiesOf(req.headers.cookie));req.signedCookies={};
res.cookie=function(k,v){jar[k]=typeof v==="object"?JSON.stringify(v):String(v);return this};res.clearCookie=function(k){delete jar[k];return this};
res.location=function(u){return this.set("location",u)};res.vary=function(k){return this.append("vary",k)};res.attachment=function(n){return this.set("content-disposition","attachment"+(n?"; filename="+JSON.stringify(n):""))};
res.download=function(p,n){return this.attachment(n||path.basename(p)).sendFile(p)};res.links=function(o){return this.set("link",Object.keys(o).map(function(k){return"<"+o[k]+">; rel="+k}).join(", "))};
res.format=function(o){var k=Object.keys(o).filter(function(k){return k!=="default"&&req.accepts(k)})[0]||(o.default?"default":Object.keys(o)[0]);o[k](req,res,function(){});return this};
res.get=res.getHeader=function(k){return sent.headers[String(k).toLowerCase()]};res.removeHeader=function(k){delete sent.headers[String(k).toLowerCase()]};
res.append=function(k,v){var old=this.get(k);return this.set(k,old===undefined?v:old+", "+v)};
if(workerApp&&!nodeApp){var fail=function(e){note("The server failed on "+method+" "+req.path+": "+(e.message||e)+placeOf(e));res.status(500).send(String(e.message||e))};
try{var bare=method==="GET"||method==="HEAD";
if(req.path==="/__scheduled"&&workerApp.scheduled){Promise.resolve(workerApp.scheduled({cron:req.query.cron||"",scheduledTime:Date.now()},envHeld||(envHeld=workerEnv()),context)).then(function(){res.send("Scheduled job ran")}).catch(fail);return}
var first=method==="GET"&&assetAt(req.path);if(first){res.type(first).send(disk[first]);return}Promise.resolve(workerApp.fetch(new Request("http://app.local"+req.url,{method:method,headers:headers||{},body:bare?undefined:text}),envHeld||(envHeld=workerEnv()),context)).then(async function(out){
if(out.status===404&&method==="GET"){var set=disk["wrangler.toml"]||disk["wrangler.jsonc"]||disk["wrangler.json"]||"",miss=/single-page-application/.test(set)?assetAt("/"):/404-page/.test(set)&&assetAt("/404.html");if(miss)return res.status(/single/.test(set)?200:404).type(miss).send(disk[miss])}out.headers.forEach(function(v,k){sent.headers[k]=v});res.status(out.status).send(await out.text())}).catch(fail)}catch(e){fail(e)}return}
if(nodeApp){nodeStyle(req,res,text,sent,resolve);return}
var served=ports[at.port]||(ports[3000]||app);if(!served.stack.length)served=app;
run(served.stack,req,res,function(error){if(error){note("The server failed on "+method+" "+req.path+": "+(error.message||error)+placeOf(error));res.status(500).json({error:String(error.message||error)})}else res.status(404).send("Cannot "+method+" "+req.path)})})}
`;

/** The same job for a Flask or FastAPI app: requests are handed to it inside the page, as its test client does. */
export const PYTHON_SERVE = `
import sys, json, importlib, asyncio, traceback
_app = None
_failed = []
def _heard(sender, exception, **extra):
    _failed.append(''.join(traceback.format_exception(type(exception), exception, exception.__traceback__)))
def _find(module_name):
    global _app
    if 'flask' in sys.modules:
        sys.modules['flask'].Flask.run = lambda *a, **k: None
    try:
        # The browser has no threads, so work FastAPI would hand to one is done where it stands.
        import anyio.to_thread
        async def _here(func, *args, **kwargs):
            return func(*args)
        anyio.to_thread.run_sync = _here
    except ImportError:
        pass
    module = importlib.import_module(module_name)
    found = [v for v in vars(module).values() if type(v).__name__ in ('Flask', 'FastAPI')]
    if not found and callable(getattr(module, 'create_app', None)):
        found = [module.create_app()]
    if not found:
        raise RuntimeError('No Flask or FastAPI app was found in ' + module_name)
    _app = found[0]

async def _serve(method, url, body, headers):
    headers = json.loads(headers)
    if type(_app).__name__ == 'Flask':
        if not getattr(_app, '_client', None):
            _app._client = _app.test_client()
            # Flask answers 500 and keeps the reason to itself, so it is asked for.
            sys.modules['flask'].got_request_exception.connect(_heard, _app)
        _failed.clear()
        got = _app._client.open(url, method=method, data=body.encode(), headers=headers)
        return json.dumps({'status': got.status_code, 'headers': {k.lower(): v for k, v in got.headers.items()}, 'body': got.get_data(as_text=True), 'failed': _failed[-1] if _failed else ''})
    path, _, query = url.partition('?')
    scope = {'type': 'http', 'asgi': {'version': '3.0'}, 'http_version': '1.1', 'method': method, 'scheme': 'http', 'path': path, 'raw_path': path.encode(),
             'query_string': query.encode(), 'root_path': '', 'headers': [(k.lower().encode(), str(v).encode()) for k, v in headers.items()], 'client': ('local', 1), 'server': ('app.local', 80)}
    sent = {'status': 500, 'headers': {}, 'body': b''}
    waiting = [{'type': 'http.request', 'body': body.encode(), 'more_body': False}]
    async def receive():
        return waiting.pop() if waiting else {'type': 'http.disconnect'}
    async def send(message):
        if message['type'] == 'http.response.start':
            sent['status'] = message['status']
            sent['headers'] = {k.decode(): v.decode() for k, v in message.get('headers', [])}
        else:
            sent['body'] += message.get('body', b'')
    await _app(scope, receive, send)
    return json.dumps({'status': sent['status'], 'headers': sent['headers'], 'body': sent['body'].decode('utf-8', 'replace')})
`;
