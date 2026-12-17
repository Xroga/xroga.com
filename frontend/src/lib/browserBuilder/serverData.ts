/**
 * Databases for the preview's server runtime. A server asks for its usual package (better-sqlite3, sqlite3,
 * node:sqlite or pg) and gets the same calls over a real engine compiled for the browser: SQLite (sql.js, MIT) or
 * Postgres (PGlite, Apache-2.0). The data lives in the page and is gone when the preview closes.
 */
const SQLITE_HOME = 'https://cdn.jsdelivr.net/npm/sql.js@1.13.0/dist/';
const POSTGRES = 'https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.3.14/dist/index.js';

/** Frame code. Defines `builtin`, the small Node modules, and `databaseFor(name)`, which loads what a name needs. */
export const SERVER_DATA = `
function Emitter(){this._on={}}
Emitter.prototype.on=Emitter.prototype.addListener=function(n,f){(this._on=this._on||{})[n]=(this._on[n]||[]).concat(f);return this};
Emitter.prototype.once=function(n,f){var self=this;function g(){self.off(n,g);f.apply(self,arguments)}return this.on(n,g)};
Emitter.prototype.off=Emitter.prototype.removeListener=function(n,f){this._on=this._on||{};this._on[n]=(this._on[n]||[]).filter(function(x){return x!==f});return this};
Emitter.prototype.emit=function(n){var list=(this._on||{})[n]||[],args=[].slice.call(arguments,1),self=this;list.forEach(function(f){f.apply(self,args)});return list.length>0};
Emitter.EventEmitter=Emitter;
var builtin={events:Emitter,util:{promisify:function(f){return function(){var a=[].slice.call(arguments),self=this;return new Promise(function(yes,no){a.push(function(e,v){e?no(e):yes(v)});f.apply(self,a)})}},inherits:function(c,p){Object.setPrototypeOf(c.prototype,p.prototype)},format:function(){return[].slice.call(arguments).join(" ")}}};
var sqlite,postgres;
function values(args){var list=[].slice.call(args);if(list.length===1&&Array.isArray(list[0]))list=list[0];
if(list.length===1&&list[0]&&typeof list[0]==="object"&&!(list[0]instanceof Uint8Array)){var named={};Object.keys(list[0]).forEach(function(k){var v=plain(list[0][k]);if(/^[:@$]/.test(k))named[k]=v;else named[":"+k]=named["@"+k]=named["$"+k]=v});return named}
return list.map(plain)}
function plain(v){return v===undefined?null:v===true?1:v===false?0:v instanceof Date?v.toISOString():v}
var made=[];
function Database(){if(!(this instanceof Database))return new Database();this.raw=new sqlite.Database();this.open=true;made.push(this)}
Database.prototype.rows=function(sql,args,one){var s=this.raw.prepare(sql),out=[];try{var v=values(args);if(Array.isArray(v)?v.length:true)s.bind(v);while(s.step()){out.push(s.getAsObject());if(one)break}}finally{s.free()}return out};
Database.prototype.change=function(sql,args){this.rows(sql,args);return{changes:this.raw.getRowsModified(),lastInsertRowid:this.raw.exec("select last_insert_rowid()")[0].values[0][0]}};
Database.prototype.prepare=function(sql){var db=this,held=[];return{run:function(){return db.change(sql,arguments.length?arguments:held)},get:function(){return db.rows(sql,arguments.length?arguments:held,true)[0]},all:function(){return db.rows(sql,arguments.length?arguments:held)},iterate:function(){return db.rows(sql,arguments.length?arguments:held)[Symbol.iterator]()},bind:function(){held=[].slice.call(arguments);return this}}};
Database.prototype.exec=function(sql){this.raw.exec(sql);return this};
Database.prototype.pragma=function(text,o){var found=this.rows("pragma "+text,[]);return o&&o.simple?(found[0]?Object.values(found[0])[0]:undefined):found};
Database.prototype.transaction=function(fn){var db=this;return function(){db.raw.exec("BEGIN");try{var out=fn.apply(this,arguments);db.raw.exec("COMMIT");return out}catch(e){db.raw.exec("ROLLBACK");throw e}}};
Database.prototype.close=function(){this.open=false};
function callbacks(){
function Old(file,mode,ready){if(!(this instanceof Old))return new Old(file,mode,ready);this.db=new Database();var cb=typeof mode==="function"?mode:ready;if(cb)setTimeout(function(){cb(null)},0)}
function split(rest){var a=[].slice.call(rest),cb=typeof a[a.length-1]==="function"?a.pop():null;return{args:a,cb:cb}}
function call(work){return function(sql){var self=this,p=split([].slice.call(arguments,1)),out,failed=null,ctx={};try{out=work(self.db,sql,p.args,ctx)}catch(e){failed=e}
if(p.cb)p.cb.call(ctx,failed,out);else if(failed)throw failed;return self}}
Old.prototype.run=call(function(db,sql,a,ctx){var done=db.change(sql,a);ctx.lastID=done.lastInsertRowid;ctx.changes=done.changes});
Old.prototype.get=call(function(db,sql,a){return db.rows(sql,a,true)[0]});
Old.prototype.all=call(function(db,sql,a){return db.rows(sql,a)});
Old.prototype.each=function(sql){var p=split([].slice.call(arguments,1)),done=null,row=p.cb;if(p.args.length&&typeof p.args[p.args.length-1]==="function"){done=row;row=p.args.pop()}var all=this.db.rows(sql,p.args);all.forEach(function(r){row(null,r)});if(done)done(null,all.length);return this};
Old.prototype.exec=function(sql,cb){try{this.db.exec(sql);if(cb)cb(null)}catch(e){if(cb)cb(e);else throw e}return this};
Old.prototype.serialize=Old.prototype.parallelize=function(fn){if(fn)fn();return this};
Old.prototype.prepare=function(sql){var owner=this,held=[].slice.call(arguments,1),s={};["run","get","all"].forEach(function(m){s[m]=function(){var a=[].slice.call(arguments);if(!a.length||(a.length===1&&typeof a[0]==="function"))a=held.concat(a);owner[m].apply(owner,[sql].concat(a));return s}});s.finalize=function(cb){if(cb)cb(null)};return s};
Old.prototype.close=function(cb){if(cb)cb(null)};
var api={Database:Old,OPEN_READWRITE:2,OPEN_CREATE:4};api.verbose=function(){return api};return api}
var server;
function ask(text,params){if(typeof text==="object"){params=text.values;text=text.text}
return server.then(function(db){if(params&&params.length)return db.query(text,params.map(function(v){return v===undefined?null:v}));return db.exec(text).then(function(all){return all[all.length-1]||{rows:[],fields:[]}})}).then(function(r){return{rows:r.rows,rowCount:r.affectedRows||r.rows.length,fields:r.fields}})}
function Client(){Emitter.call(this)}
Client.prototype=Object.create(Emitter.prototype);
Client.prototype.query=function(text,params,cb){if(typeof params==="function"){cb=params;params=undefined}var out=ask(text,params);if(!cb)return out;out.then(function(r){cb(null,r)},cb)};
Client.prototype.connect=function(cb){var self=this;self.release=function(){};if(cb){setTimeout(function(){cb(null,self,self.release)},0);return}return Promise.resolve(self)};
Client.prototype.end=Client.prototype.release=function(cb){if(typeof cb==="function")cb();return Promise.resolve()};
function loadScript(src){return new Promise(function(yes,no){var s=document.createElement("script");s.src=src;s.onload=yes;s.onerror=function(){no(new Error("could not load "+src))};document.head.appendChild(s)})}
// Redis in memory (the commands of redis/redis, written here), answering the redis and ioredis packages.
var store=new Map(),ends=new Map(),channels={},redis;
function live(k){k=String(k);if(ends.has(k)&&ends.get(k)<=Date.now()){store.delete(k);ends.delete(k)}return store.get(k)}
function held(k,make){var v=live(k);if(v===undefined){v=make();store.set(String(k),v)}return v}
function list(a){return a.length===1&&Array.isArray(a[0])?a[0]:a}
function slice(a,from,to){from=Number(from);to=Number(to);if(from<0)from=Math.max(a.length+from,0);if(to<0)to=a.length+to;return a.slice(from,to+1)}
function fields(a){if(a.length===1&&a[0]&&typeof a[0]==="object"&&!Array.isArray(a[0]))return Object.entries(a[0]);a=list(a);var out=[];for(var i=0;i<a.length;i+=2)out.push([a[i],a[i+1]]);return out}
function ranked(k,rev){var z=live(k)||new Map(),out=[...z].sort(function(x,y){return x[1]-y[1]||(x[0]<y[0]?-1:1)});return rev?out.reverse():out}
var commands={
get:function(k){var v=live(k);return v===undefined?null:v},
set:function(k,v){var o=[].slice.call(arguments,2),opt=o[0]&&typeof o[0]==="object"?o[0]:{};for(var i=0;i<o.length;i++){var w=String(o[i]).toUpperCase();if(w==="EX"||w==="PX")opt[w]=o[++i];if(w==="NX"||w==="XX")opt[w]=true}
var there=live(k)!==undefined;if(opt.NX&&there||opt.XX&&!there)return null;store.set(String(k),String(v));ends.delete(String(k));var ms=opt.PX||opt.EX*1000;if(ms)ends.set(String(k),Date.now()+Number(ms));return"OK"},
setex:function(k,s,v){return commands.set(k,v,"EX",s)},setnx:function(k,v){return commands.set(k,v,"NX")?1:0},
mget:function(){return list([].slice.call(arguments)).map(commands.get)},
del:function(){return list([].slice.call(arguments)).filter(function(k){var had=live(k)!==undefined;store.delete(String(k));ends.delete(String(k));return had}).length},
exists:function(){return list([].slice.call(arguments)).filter(function(k){return live(k)!==undefined}).length},
expire:function(k,s){if(live(k)===undefined)return 0;ends.set(String(k),Date.now()+s*1000);return 1},pexpire:function(k,ms){return commands.expire(k,ms/1000)},
ttl:function(k){if(live(k)===undefined)return-2;return ends.has(String(k))?Math.ceil((ends.get(String(k))-Date.now())/1000):-1},
incrby:function(k,n){var v=Number(live(k)||0)+Number(n);store.set(String(k),String(v));return v},incr:function(k){return commands.incrby(k,1)},decr:function(k){return commands.incrby(k,-1)},decrby:function(k,n){return commands.incrby(k,-n)},
keys:function(p){var at=new RegExp("^"+String(p||"*").replace(/[.+^\${}()|[\\]\\\\]/g,"\\\\$&").replace(/\\*/g,".*").replace(/\\?/g,".")+"$");return[...store.keys()].filter(function(k){return live(k)!==undefined&&at.test(k)})},
flushall:function(){store.clear();ends.clear();return"OK"},flushdb:function(){return commands.flushall()},
hset:function(k){var h=held(k,function(){return new Map()}),n=0;fields([].slice.call(arguments,1)).forEach(function(f){if(!h.has(String(f[0])))n++;h.set(String(f[0]),String(f[1]))});return n},hmset:function(){commands.hset.apply(null,arguments);return"OK"},
hget:function(k,f){var h=live(k);return h&&h.has(String(f))?h.get(String(f)):null},hgetall:function(k){return Object.fromEntries(live(k)||[])},
hdel:function(k){var h=live(k);return h?list([].slice.call(arguments,1)).filter(function(f){return h.delete(String(f))}).length:0},
hincrby:function(k,f,n){var v=Number(commands.hget(k,f)||0)+Number(n);commands.hset(k,f,v);return v},hexists:function(k,f){return commands.hget(k,f)===null?0:1},
lpush:function(k){var a=held(k,function(){return[]});list([].slice.call(arguments,1)).forEach(function(v){a.unshift(String(v))});return a.length},
rpush:function(k){var a=held(k,function(){return[]});list([].slice.call(arguments,1)).forEach(function(v){a.push(String(v))});return a.length},
lpop:function(k){var a=live(k);return a&&a.length?a.shift():null},rpop:function(k){var a=live(k);return a&&a.length?a.pop():null},
lrange:function(k,f,t){return slice(live(k)||[],f,t)},llen:function(k){return(live(k)||[]).length},ltrim:function(k,f,t){store.set(String(k),slice(live(k)||[],f,t));return"OK"},
sadd:function(k){var s=held(k,function(){return new Set()}),was=s.size;list([].slice.call(arguments,1)).forEach(function(v){s.add(String(v))});return s.size-was},
srem:function(k){var s=live(k);return s?list([].slice.call(arguments,1)).filter(function(v){return s.delete(String(v))}).length:0},
smembers:function(k){return[...(live(k)||[])]},sismember:function(k,v){return(live(k)||new Set()).has(String(v))?1:0},scard:function(k){return(live(k)||new Set()).size},
zadd:function(k){var z=held(k,function(){return new Map()}),a=[].slice.call(arguments,1),n=0,pairs=a[0]&&typeof a[0]==="object"?list(a).map(function(x){return[x.score,x.value]}):fields(a);pairs.forEach(function(p){if(!z.has(String(p[1])))n++;z.set(String(p[1]),Number(p[0]))});return n},
zincrby:function(k,n,m){var z=held(k,function(){return new Map()}),v=(z.get(String(m))||0)+Number(n);z.set(String(m),v);return v},
zscore:function(k,m){var z=live(k);return z&&z.has(String(m))?z.get(String(m)):null},zrem:function(k){var z=live(k);return z?list([].slice.call(arguments,1)).filter(function(m){return z.delete(String(m))}).length:0},zcard:function(k){return(live(k)||new Map()).size},
zrange:function(k,f,t,o){var out=slice(ranked(k,o&&o.REV),f,t);return String(o).toUpperCase()==="WITHSCORES"?out.flatMap(function(x){return[x[0],String(x[1])]}):out.map(function(x){return x[0]})},
zrevrange:function(k,f,t,o){var out=slice(ranked(k,true),f,t);return String(o).toUpperCase()==="WITHSCORES"?out.flatMap(function(x){return[x[0],String(x[1])]}):out.map(function(x){return x[0]})},
zrangewithscores:function(k,f,t,o){return slice(ranked(k,o&&o.REV),f,t).map(function(x){return{value:x[0],score:x[1]}})},
rpoplpush:function(a,b){var v=commands.rpop(a);if(v!==null)commands.lpush(b,v);return v},brpop:function(k){var v=commands.rpop(k);return v===null?null:{key:k,element:v}},blpop:function(k){var v=commands.lpop(k);return v===null?null:{key:k,element:v}},
xadd:function(k,id){var a=held(k,function(){return[]}),rest=[].slice.call(arguments,2),message=Object.fromEntries(fields(rest).map(function(f){return[String(f[0]),String(f[1])]}));var at=id==="*"?Date.now()+"-"+a.length:String(id);a.push({id:at,message:message});return at},
xlen:function(k){return(live(k)||[]).length},xrange:function(k,from,to){return(live(k)||[]).filter(function(e){return(from==="-"||e.id>=from)&&(to==="+"||e.id<=to)})},xrevrange:function(k,to,from){return commands.xrange(k,from,to).slice().reverse()},
xread:function(s){var list=[].concat(s&&s.key?s:[]);var out=list.map(function(one){return{name:one.key,messages:(live(one.key)||[]).filter(function(e){return one.id==="0"||e.id>one.id})}}).filter(function(x){return x.messages.length});return out.length?out:null},
publish:function(c,m){var all=channels[c]||[];all.forEach(function(f){setTimeout(function(){f(m,c)},0)});return all.length},
ping:function(){return"PONG"}};
// Strings, hashes, sets, lists, sorted sets and consumer groups that apps use alongside the basics above.
var args=function(a,from){return list([].slice.call(a,from))};
function zmap(k){return live(k)||new Map()}
function bound(v){var s=String(v),open=s.charAt(0)==="(";if(open)s=s.slice(1);return{open:open,at:s==="-inf"?-Infinity:s==="+inf"||s==="inf"?Infinity:Number(s)}}
function between(k,min,max){var a=bound(min),b=bound(max);return ranked(k,false).filter(function(x){return(a.open?x[1]>a.at:x[1]>=a.at)&&(b.open?x[1]<b.at:x[1]<=b.at)})}
function sets(a){return list([].slice.call(a)).map(function(k){return[...(live(k)||[])]})}
function popped(k,rev,n){var z=zmap(k),out=ranked(k,rev).slice(0,n===undefined?1:Number(n));out.forEach(function(x){z.delete(x[0])});return out.map(function(x){return{value:x[0],score:x[1]}})}
var groups=new Map();
Object.assign(commands,{
append:function(k,v){var s=String(live(k)||"")+String(v);store.set(String(k),s);return s.length},strlen:function(k){return String(live(k)||"").length},
getset:function(k,v){var was=commands.get(k);store.set(String(k),String(v));ends.delete(String(k));return was},
getdel:function(k){var was=commands.get(k);commands.del(k);return was},
getex:function(k,o){if(o&&o.EX)commands.expire(k,o.EX);if(o&&o.PX)commands.pexpire(k,o.PX);return commands.get(k)},
psetex:function(k,ms,v){return commands.set(k,v,"PX",ms)},
mset:function(){fields([].slice.call(arguments)).forEach(function(p){commands.set(p[0],p[1])});return"OK"},
incrbyfloat:function(k,n){var v=Number(live(k)||0)+Number(n);store.set(String(k),String(v));return String(v)},
persist:function(k){return live(k)!==undefined&&ends.delete(String(k))?1:0},
expireat:function(k,at){return commands.expire(k,at-Date.now()/1000)},pttl:function(k){var t=commands.ttl(k);return t<0?t:ends.get(String(k))-Date.now()},
type:function(k){var v=live(k);if(v===undefined)return"none";if(v instanceof Set)return"set";if(v instanceof Map)return typeof v.values().next().value==="number"?"zset":"hash";return Array.isArray(v)?(v[0]&&v[0].message?"stream":"list"):"string"},
rename:function(a,b){var v=live(a);if(v===undefined)throw new Error("ERR no such key");store.set(String(b),v);if(ends.has(String(a)))ends.set(String(b),ends.get(String(a)));else ends.delete(String(b));store.delete(String(a));ends.delete(String(a));return"OK"},
unlink:function(){return commands.del.apply(null,arguments)},dbsize:function(){return commands.keys("*").length},
scan:function(cursor,a,b){var o=a&&typeof a==="object"?a:{},match=o.MATCH;if(String(a).toUpperCase()==="MATCH")match=b;return{cursor:0,keys:commands.keys(match||"*")}},
hmget:function(k){return args(arguments,1).map(function(f){return commands.hget(k,f)})},hkeys:function(k){return[...(live(k)||new Map()).keys()]},
hvals:function(k){return[...(live(k)||new Map()).values()]},hlen:function(k){return(live(k)||new Map()).size},
hsetnx:function(k,f,v){if(commands.hexists(k,f))return 0;commands.hset(k,f,v);return 1},
spop:function(k,n){var s=live(k)||new Set(),out=[...s].slice(0,n===undefined?1:Number(n));out.forEach(function(v){s.delete(v)});return n===undefined?(out.length?out[0]:null):out},
srandmember:function(k,n){var a=[...(live(k)||[])].sort(function(){return Math.random()-.5});return n===undefined?(a.length?a[0]:null):a.slice(0,Number(n))},
sinter:function(){var all=sets(arguments);return(all[0]||[]).filter(function(v){return all.every(function(s){return s.indexOf(v)>=0})})},
sunion:function(){return[...new Set([].concat.apply([],sets(arguments)))]},
sdiff:function(){var all=sets(arguments);return(all[0]||[]).filter(function(v){return!all.slice(1).some(function(s){return s.indexOf(v)>=0})})},
lindex:function(k,i){var a=live(k)||[];i=Number(i);var v=a[i<0?a.length+i:i];return v===undefined?null:v},
lset:function(k,i,v){var a=live(k)||[];i=Number(i);if(i<0)i+=a.length;if(i<0||i>=a.length)throw new Error("ERR index out of range");a[i]=String(v);return"OK"},
lrem:function(k,n,v){var a=live(k)||[],limit=Math.abs(Number(n))||Infinity,done=0,back=Number(n)<0;for(var i=back?a.length-1:0;i>=0&&i<a.length&&done<limit;){if(a[i]===String(v)){a.splice(i,1);done++;if(back)i--}else i+=back?-1:1}return done},
zrank:function(k,m){var i=ranked(k,false).findIndex(function(x){return x[0]===String(m)});return i<0?null:i},
zrevrank:function(k,m){var i=ranked(k,true).findIndex(function(x){return x[0]===String(m)});return i<0?null:i},
zrangebyscore:function(k,min,max){return between(k,min,max).map(function(x){return x[0]})},
zrangebyscorewithscores:function(k,min,max){return between(k,min,max).map(function(x){return{value:x[0],score:x[1]}})},
zcount:function(k,min,max){return between(k,min,max).length},
zremrangebyscore:function(k,min,max){var z=zmap(k),out=between(k,min,max);out.forEach(function(x){z.delete(x[0])});return out.length},
zpopmin:function(k,n){var out=popped(k,false,n);return n===undefined?out[0]||null:out},zpopmax:function(k,n){var out=popped(k,true,n);return n===undefined?out[0]||null:out},
pfadd:function(k){var s=held(k,function(){return new Set()}),was=s.size;args(arguments,1).forEach(function(v){s.add(String(v))});return s.size>was?1:0},
pfcount:function(){return commands.sunion.apply(null,arguments).length},
xgroup:function(what,k,g,id){return commands.xgroupcreate(k,g,id)},
xgroupcreate:function(k,g,id){var name=k+" "+g;if(groups.has(name))throw new Error("BUSYGROUP Consumer Group name already exists");var a=held(k,function(){return[]});groups.set(name,{next:id==="$"?a.length:0,pending:new Map()});return"OK"},
xreadgroup:function(g,consumer,s){var out=[].concat(s).map(function(one){var group=groups.get(one.key+" "+g);if(!group)throw new Error("NOGROUP No such consumer group");var a=live(one.key)||[],got=one.id===">"?a.slice(group.next):a.filter(function(e){return group.pending.get(e.id)===consumer});if(one.id===">"){group.next=a.length;got.forEach(function(e){group.pending.set(e.id,consumer)})}return{name:one.key,messages:got}}).filter(function(x){return x.messages.length});return out.length?out:null},
xack:function(k,g){var group=groups.get(k+" "+g);return group?args(arguments,2).filter(function(id){return group.pending.delete(id)}).length:0}
});
// Bits, places (geo), vector sets and pattern subscriptions.
function km(a,b){var r=Math.PI/180,dy=(b[1]-a[1])*r,dx=(b[0]-a[0])*r,h=Math.sin(dy/2)*Math.sin(dy/2)+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(dx/2)*Math.sin(dx/2);return 12745.6*Math.asin(Math.sqrt(h))}
var UNITS={m:1000,km:1,mi:0.621371,ft:3280.84};
function alike(a,b){var d=0,x=0,y=0;for(var i=0;i<a.length;i++){d+=a[i]*b[i];x+=a[i]*a[i];y+=b[i]*b[i]}return d/(Math.sqrt(x*y)||1)}
var patterns=[];
Object.assign(commands,{
setbit:function(k,at,v){var s=held(k,function(){return new Set()}),was=s.has(Number(at))?1:0;if(Number(v))s.add(Number(at));else s.delete(Number(at));return was},
getbit:function(k,at){return(live(k)||new Set()).has(Number(at))?1:0},bitcount:function(k){return(live(k)||new Set()).size},
geoadd:function(k){var g=held(k,function(){return new Map()}),a=[].slice.call(arguments,1),n=0;var items=a[0]&&typeof a[0]==="object"?list(a).map(function(x){return[x.longitude,x.latitude,x.member]}):[];if(!items.length)for(var i=0;i<a.length;i+=3)items.push([a[i],a[i+1],a[i+2]]);items.forEach(function(x){if(!g.has(String(x[2])))n++;g.set(String(x[2]),[Number(x[0]),Number(x[1])])});return n},
geopos:function(k){return args(arguments,1).map(function(m){var p=(live(k)||new Map()).get(String(m));return p?{longitude:String(p[0]),latitude:String(p[1])}:null})},
geodist:function(k,a,b,unit){var g=live(k)||new Map();if(!g.has(String(a))||!g.has(String(b)))return null;return(km(g.get(String(a)),g.get(String(b)))*UNITS[unit||"m"]).toFixed(4)},
geosearch:function(k,from,by){var g=live(k)||new Map(),centre=typeof from==="object"?[from.longitude,from.latitude]:g.get(String(from));if(!centre)return[];var unit=by.unit||"km",radius=by.radius;return[...g].map(function(e){return[e[0],km(centre,e[1])*UNITS[unit]]}).filter(function(e){return e[1]<=radius}).sort(function(a,b){return a[1]-b[1]}).map(function(e){return e[0]})},
vadd:function(k,vector,member){var v=held(k,function(){return new Map()}),was=v.has(String(member));v.set(String(member),vector.map(Number));return was?0:1},
vsim:function(k,query,o){var v=live(k)||new Map(),q=Array.isArray(query)?query.map(Number):v.get(String(query));if(!q)return[];return[...v].map(function(e){return[e[0],alike(q,e[1])]}).sort(function(a,b){return b[1]-a[1]}).slice(0,o&&o.COUNT||10).map(function(e){return e[0]})},
vrem:function(k,m){var v=live(k);return v&&v.delete(String(m))?1:0},vcard:function(k){return(live(k)||new Map()).size}
});
var published=commands.publish;
commands.publish=function(c,m){var hit=patterns.filter(function(p){return p.match.test(c)});hit.forEach(function(p){setTimeout(function(){p.fn(m,c)},0)});return published(c,m)+hit.length};
function redisClient(promiseAll){var on={},client;
function run(name,args){var cb=typeof args[args.length-1]==="function"?args.pop():null;return new Promise(function(yes,no){try{var got=commands[name].apply(null,args);
if(promiseAll&&(name==="xrange"||name==="xrevrange"))got=got.map(function(e){return[e.id,Object.entries(e.message).flat()]});yes(got)}catch(e){no(e)}}).then(function(v){if(cb)cb(null,v);return v},function(e){if(cb)cb(e);throw e})}
function batch(){var queued=[],b=new Proxy({},{get:function(_,p){var n=String(p).toLowerCase();if(n==="exec"||n==="execaspipeline")return function(){return Promise.all(queued.map(function(q){return run(q[0],q[1])})).then(function(all){return promiseAll?all.map(function(v){return[null,v]}):all})};
if(commands[n])return function(){queued.push([n,[].slice.call(arguments)]);return b}}});return b}
var own={on:function(e,f){(on[e]=on[e]||[]).push(f);if(e==="ready"||e==="connect")setTimeout(f,0);return client},once:function(e,f){return own.on(e,f)},
connect:function(){return Promise.resolve(client)},quit:function(){return Promise.resolve("OK")},disconnect:function(){return Promise.resolve()},
subscribe:function(c,f){(channels[c]=channels[c]||[]).push(f||function(m){(on.message||[]).forEach(function(g){g(c,m)})});return Promise.resolve(1)},
duplicate:function(){return redisClient(promiseAll)},psubscribe:function(p,f){var at=new RegExp("^"+String(p).split("*").map(function(x){return x.replace(/[^A-Za-z0-9_:-]/g,".")}).join(".*")+"$");patterns.push({match:at,fn:f||function(m,c){(on.pmessage||[]).forEach(function(g){g(p,c,m)})}});return Promise.resolve(1)},multi:batch,pipeline:batch,isopen:true,isready:true,status:"ready"};
client=new Proxy({},{get:function(_,p){var n=String(p).toLowerCase();if(own[n]!==undefined)return own[n];if(commands[n])return function(){return run(n,[].slice.call(arguments))}}});return client}
function redisFor(name){if(name==="redis")return{createClient:function(){return redisClient(false)}};
var Redis=function(){return redisClient(true)};Redis.default=Redis;Redis.Redis=Redis;return Redis}
// Data tests, as dbt writes them: each tests/*.sql is a query that returns the rows that are wrong.
async function dataTests(files,note){var names=Object.keys(files).filter(function(n){return/^tests\\/.+\\.sql$/.test(n)}).sort();
for(var name of names){try{var rows=made.length?made[0].rows(files[name],[]):server?(await ask(files[name])).rows:null;
if(rows&&rows.length)note("The data check "+name+" found "+rows.length+" wrong rows, the first: "+JSON.stringify(rows[0]).slice(0,200))}catch(e){note("The data check "+name+" could not run: "+(e.message||e))}}}
// Cloudflare D1 (workers-sdk) over the same SQLite, starting from schema.sql and migrations/.
function d1(disk){var db=new Database();Object.keys(disk).filter(function(n){return n==="schema.sql"||/^migrations\\/.+\\.sql$/.test(n)}).sort().forEach(function(n){db.exec(disk[n])});
function statement(sql,held){var meta=function(){return{changes:db.raw.getRowsModified(),last_row_id:db.raw.exec("select last_insert_rowid()")[0].values[0][0]}};
return{bind:function(){return statement(sql,[].slice.call(arguments))},all:async function(){var results=db.rows(sql,held);return{success:true,results:results,meta:meta()}},run:async function(){return this.all()},
first:async function(column){var row=db.rows(sql,held,true)[0];return row?column?row[column]:row:null},raw:async function(){return db.rows(sql,held).map(function(r){return Object.values(r)})}}}
return{prepare:function(sql){return statement(sql,[])},batch:async function(list){var out=[];for(var one of list)out.push(await one.all());return out},exec:async function(sql){db.exec(sql);return{count:1}}}}
async function databaseFor(name){
if(name==="pg"){if(!postgres){var lib=await import(${JSON.stringify(POSTGRES)});server=lib.PGlite.create();await server;postgres={Pool:Client,Client:Client,types:{setTypeParser:function(){}}}}return postgres}
if(name==="redis"||name==="ioredis")return redisFor(name);
if(name!=="better-sqlite3"&&name!=="sqlite3"&&name!=="sqlite")return;
if(!sqlite){await loadScript(${JSON.stringify(SQLITE_HOME + 'sql-wasm.js')});sqlite=await window.initSqlJs({locateFile:function(f){return ${JSON.stringify(SQLITE_HOME)}+f}})}
return name==="sqlite3"?callbacks():name==="sqlite"?{DatabaseSync:Database}:Database}
`;
