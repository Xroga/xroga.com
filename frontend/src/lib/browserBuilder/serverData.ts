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
function Database(){if(!(this instanceof Database))return new Database();this.raw=new sqlite.Database();this.open=true}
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
async function databaseFor(name){
if(name==="pg"){if(!postgres){var lib=await import(${JSON.stringify(POSTGRES)});server=lib.PGlite.create();await server;postgres={Pool:Client,Client:Client,types:{setTypeParser:function(){}}}}return postgres}
if(name!=="better-sqlite3"&&name!=="sqlite3"&&name!=="sqlite")return;
if(!sqlite){await loadScript(${JSON.stringify(SQLITE_HOME + 'sql-wasm.js')});sqlite=await window.initSqlJs({locateFile:function(f){return ${JSON.stringify(SQLITE_HOME)}+f}})}
return name==="sqlite3"?callbacks():name==="sqlite"?{DatabaseSync:Database}:Database}
`;
