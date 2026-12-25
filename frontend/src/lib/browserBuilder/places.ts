/**
 * Where an error happened, for the repair: the project's own file, the line, and the code on it. A message alone ("Cannot
 * read properties of undefined") leaves the model to guess among all the files. Every script of a page being tried is
 * named after its file, so the browser's own stack leads back to it; compiled TypeScript is followed back to the line as
 * it was written.
 */
export const WHERE = '\nWhere: ';

/** A problem without its place: what is shown to the person, and what tells whether two problems are the same. */
export const messageOf = (failure: string): string => failure.split(WHERE)[0]!;

/** Names a script after its file. Put at the very end of the script. */
export const sourceMark = (name: string): string => `\n//# sourceURL=xroga:///${encodeURI(name).replace(/#/g, '%23')}`;

/** Gives the scripts written inside a page their page's name. */
export function markInline(page: string, name: string): string {
  let count = 0;
  return page.replace(/(<script\b([^>]*)>)([\s\S]*?)(<\/script>)/gi, (all, open: string, attributes: string, body: string, close: string) => {
    const type = /\stype\s*=\s*["']?([^"'\s>]*)/i.exec(attributes)?.[1] ?? '';
    if (!body.trim() || /\ssrc\s*=/i.test(attributes) || (type && !/^(?:module|text\/javascript|application\/javascript)$/i.test(type)) || body.includes('sourceURL=')) return all;
    return `${open}${body}${sourceMark(`${name}*${++count}`)}\n${close}`;
  });
}

/**
 * window.__where(error) gives "\nWhere: file line N: code < called from ...", or nothing when no file of the project is in
 * the stack. __at does the same for what window.onerror is told. __sources holds the files and __maps the source maps when
 * the page compiles them itself. Browsers count the lines of named scripts differently, so that is measured first; where a
 * browser counts in a way that is not understood, only the file is named.
 */
export const PLACES = String.raw`

<script>


(function(){
var LINE=/xroga:\/\/\/([^\s()]+?):(\d+)(?::(\d+))?/g,lineIn=function(stack,name){var m=new RegExp("xroga:///"+name+":(\\d+)").exec(String(stack||""));return m?+m[1]:0};
var pageOff=lineIn(new Error("x").stack,"self")-6,codeOff=null;
try{codeOff=lineIn(new Function("a","\nreturn new Error('x').stack\n//# sourceURL=xroga:///self2")(1),"self2")-2}catch(e){}
var known=[pageOff===0,codeOff!==null&&codeOff>=0&&codeOff<=2];
window.__mark=function(name){return"\n//# sourceURL=xroga:///"+encodeURI(name).replace(/#/g,"%23")};
var DIGITS="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function written(map,line,column){var rows=map.split(";"),source=0,best=0;
for(var i=0;i<rows.length&&i<line;i++){var at=0,first=true;rows[i].split(",").forEach(function(one){if(!one)return;var fields=[],value=0,shift=0;
for(var k=0;k<one.length;k++){var d=DIGITS.indexOf(one.charAt(k));value|=(d&31)<<shift;if(d&32)shift+=5;else{fields.push(value&1?-(value>>1):value>>1);value=shift=0}}
at+=fields[0];if(fields.length<4)return;source+=fields[2];if(i<line-1||first||at<column)best=source+1;first=false})}return best}
function text(name){var own=window.__sources&&window.__sources[name];if(typeof own==="string")return own.split("\n");
var end="sourceURL=xroga:///"+encodeURI(name).replace(/#/g,"%23"),all=document.scripts;
for(var i=0;i<all.length;i++){var body=all[i].textContent;if(body.trim().slice(-end.length)===end)return body.split("\n")}return null}
window.__where=function(error){try{
var stack=String(error&&error.stack||""),found=[],met={},m;
var add=function(name,line,code){var key=name+":"+line;if(met[key])return;met[key]=1;code=String(code||"").trim();
found.push(name.replace(/\*\d+$/,"")+(line?" line "+line:"")+(code?": "+code.slice(0,160):""))};
LINE.lastIndex=0;
while(found.length<3&&(m=LINE.exec(stack))){var name=decodeURIComponent(m[1]),line=+m[2],column=+m[3]||0;if(/^self2?$/.test(name))continue;
var compiled=window.__maps&&name in window.__maps,rows=text(name);
if(compiled){if(!known[1]){add(name,0);continue}line=written(window.__maps[name],line-codeOff,column);add(name,line,rows&&line?rows[line-1]:"")}
else if(!known[0])add(name,0);
// A script written inside a page has no line of its own in the file; its code says where it is.
else if(/\*\d+$/.test(name))add(name,0,rows&&rows[line-1]);
else add(name,line-1,rows&&rows[line-1])}
if(!found.length&&window.__sources){var frames=[],P=/File "(?:\/home\/pyodide\/|\.\/)?([^"<>]+)", line (\d+)/g;while(m=P.exec(stack))if(typeof window.__sources[m[1]]==="string")frames.unshift([m[1],+m[2]]);
frames.slice(0,3).forEach(function(f){add(f[0],f[1],window.__sources[f[0]].split("\n")[f[1]-1])})}
return found.length?"\nWhere: "+found.join(" < called from ").slice(0,700):""}catch(e){return""}};
// Code that cannot be read never ran, so it has no stack, and the line the browser gives counts from the top of the whole
// page. The line is found by reading the script up to one line after another, until it says the same thing.
function unread(from,said){var m=/xroga:\/\/\/([^\s()]+)/.exec(String(from)),name=m&&decodeURIComponent(m[1]),rows=name&&text(name);if(!rows)return"";
var says=function(upTo){try{new Function(rows.slice(0,upTo).join("\n"));return""}catch(e){return String(e.message)}},low=1,high=rows.length;
if(!said||says(high)!==said)return"\nWhere: "+name.replace(/\*\d+$/,"");
while(low<high){var middle=(low+high)>>1;if(says(middle)===said)high=middle;else low=middle+1}
return"\nWhere: "+(/\*\d+$/.test(name)?name.replace(/\*\d+$/,""):name+" line "+(low-1))+": "+rows[low-1].trim().slice(0,160)}
window.__at=function(error,from){return __where(error)||(error instanceof SyntaxError?unread(from,error.message):"")};
})();
//# sourceURL=xroga:///self
</script>`;
