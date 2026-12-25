/**
 * xroga-widget, written into a build that imports it: the app's assistant as a chat bubble on any website, with one script tag.
 * What it offers comes from comparing the website chats of Flowise and n8n; the code is Xroga's.
 */
export const WIDGET = String.raw`
/**
 * On the server, so that any website can add it with <script src="https://your-app/widget.js" async></script>:
 *   app.get('/widget.js', (req, res) => res.type('js').send(widgetFile({ url: 'https://your-app/api/chat', title: 'Ask us' })));
 *   app.options('/api/chat', (req, res) => { const h = allowedSite(req.headers.origin, SITES); h ? res.set(h).sendStatus(204) : res.sendStatus(403); });
 *   app.post('/api/chat', ...) with the same allowedSite check first. SITES is ['https://shop.example', 'https://*.shop.example'].
 *   A site check stops other websites, not a script that lies about where it comes from: limit what each visitor may spend as well.
 * In the app itself: chatWidget({ url: '/api/chat', title: 'Ask us' }).
 * More options: hello, starters ['Where is my order?'], ask ['name', 'email'] before the first message, color '#0f766e', side 'left',
 *   inside '#help' (fills that element instead of floating), words { send, placeholder, ... } to put the buttons in another language.
 * The server gets { chat, id, message, history, person, page } and answers in one of three ways: plain text, written as it comes;
 *   JSON { answer, next, sources }; or lines of JSON as they come: { text } pieces, then { next: ['Follow-up?'], sources: [{ title, url }] }.
 *   A thumb sends { chat, rate: { id, good } } to the same address. chat is a random name for the visit, never proof of who someone is.
 */
function chatWidget(options) {
  var o = options || {}, doc = document, words = Object.assign({ open: 'Open chat', close: 'Close chat', send: 'Send', stop: 'Stop', placeholder: 'Type your question', again: 'Try again', fresh: 'New chat', failed: 'That did not work.', good: 'Helpful', bad: 'Not helpful', start: 'Start', name: 'Name', email: 'Email', phone: 'Phone', wait: 'Writing…' }, o.words);
  if (!o.url) throw new Error('chatWidget needs url, the address that answers');
  var place = 'chat-widget:' + o.url, kept = {};
  try { kept = JSON.parse(localStorage.getItem(place) || '{}') || {}; } catch (e) { /* a page without storage still has its chat */ }
  var name = function () { return Array.from(crypto.getRandomValues(new Uint8Array(12)), function (n) { return n.toString(16).padStart(2, '0'); }).join(''); };
  var state = { chat: kept.chat || name(), list: Array.isArray(kept.list) ? kept.list : [], person: kept.person || null };
  var keep = function () { try { localStorage.setItem(place, JSON.stringify({ chat: state.chat, list: state.list.slice(-60), person: state.person })); } catch (e) { /* full or switched off */ } };
  var make = function (tag, more, inside) {
    var node = doc.createElement(tag);
    Object.keys(more || {}).forEach(function (key) { if (key === 'on') Object.keys(more.on).forEach(function (event) { node.addEventListener(event, more.on[event]); }); else if (key === 'text') node.textContent = more.text; else node.setAttribute(key, more[key]); });
    (inside || []).forEach(function (child) { if (child) node.appendChild(child); });
    return node;
  };
  var target = o.inside ? (typeof o.inside === 'string' ? doc.querySelector(o.inside) : o.inside) : doc.body;
  if (!target) throw new Error('chatWidget found no element ' + o.inside);
  // Black or white words on the colour, whichever can be read.
  var color = /^#[0-9a-f]{6}$/i.test(o.color || '') ? o.color : '#1f4fd8';
  var light = [1, 3, 5].map(function (at) { var c = parseInt(color.slice(at, at + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
  var ink = 0.2126 * light[0] + 0.7152 * light[1] + 0.0722 * light[2] > 0.179 ? '#000' : '#fff';
  var side = o.side === 'left' ? 'left' : 'right', host = make('div'), root = host.attachShadow({ mode: 'open' });
  root.appendChild(make('style', { text: [
    ':host{all:initial;display:block' + (o.inside ? ';height:100%' : '') + '}*{box-sizing:border-box;font:inherit;color:inherit}',
    '.all{font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#16181d;height:100%}',
    '.dot{position:fixed;bottom:20px;' + side + ':20px;width:56px;height:56px;border:0;border-radius:50%;background:' + color + ';color:' + ink + ';cursor:pointer;box-shadow:0 6px 20px #0004;z-index:2147483000;display:grid;place-items:center}',
    '.box{display:flex;flex-direction:column;background:#fff;overflow:hidden;' + (o.inside ? 'height:100%;min-height:320px' : 'position:fixed;bottom:88px;' + side + ':20px;width:380px;height:min(600px,calc(100dvh - 110px));border-radius:16px;box-shadow:0 12px 40px #0004;z-index:2147483000') + '}',
    '.box[hidden]{display:none}.top{display:flex;gap:8px;align-items:center;padding:12px 16px;background:' + color + ';color:' + ink + '}.top b{flex:1;font-weight:600}.top button{border:0;background:none;cursor:pointer;padding:6px 8px;border-radius:8px;min-height:36px}',
    '.list{flex:1;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:10px;overscroll-behavior:contain}.msg{max-width:86%;padding:9px 13px;border-radius:14px;background:#eef0f4;white-space:pre-wrap;overflow-wrap:anywhere;align-self:flex-start}.me{align-self:flex-end;background:' + color + ';color:' + ink + '}.msg a{text-decoration:underline}',
    '.row{display:flex;flex-wrap:wrap;gap:6px}.row button,.row a,.go{border:1px solid #c9ced8;background:#fff;border-radius:999px;padding:7px 12px;cursor:pointer;text-align:start;text-decoration:none;min-height:36px}.row button[aria-pressed=true]{background:#16181d;color:#fff}',
    'form{display:flex;gap:8px;padding:12px;border-top:1px solid #e3e6ec}form.who{flex-direction:column;border:0;padding:0}input,textarea{border:1px solid #c0c6d1;border-radius:10px;padding:10px;font-size:16px;width:100%;background:#fff}textarea{flex:1;resize:none;height:46px}.go{background:' + color + ';color:' + ink + ';border:0;border-radius:10px;padding:0 16px;min-height:44px}',
    '.box:focus{outline:0}:focus-visible{outline:3px solid #7aa2ff;outline-offset:2px}',
    o.inside ? '' : '@media(max-width:480px){.box{inset:0;width:auto;height:100dvh;border-radius:0}}'
  ].join('') }));
  var list = make('div', { class: 'list', role: 'log', 'aria-live': 'polite', dir: 'auto' }), text = make('textarea', { 'aria-label': words.placeholder, placeholder: words.placeholder, dir: 'auto', rows: '1' });
  var send = make('button', { class: 'go', type: 'submit', text: words.send });
  var form = make('form', { on: { submit: function (event) { event.preventDefault(); if (running) running.abort(); else say(text.value); } } }, [text, send]);
  text.addEventListener('keydown', function (event) { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); if (!running) say(text.value); } });
  var box = make('div', { class: 'box', tabindex: '-1', role: o.inside ? 'region' : 'dialog', 'aria-label': o.title || 'Chat' }, [
    make('div', { class: 'top' }, [make('b', { text: o.title || 'Chat' }), make('button', { type: 'button', text: words.fresh, on: { click: function () { if (running) running.abort(); state.chat = name(); state.list = []; keep(); draw(); } } }), o.inside ? null : make('button', { type: 'button', 'aria-label': words.close, text: '✕', on: { click: function () { show(false); } } })]), list, form]);
  var dot = make('button', { class: 'dot', type: 'button', 'aria-label': words.open, 'aria-expanded': 'false', on: { click: function () { show(box.hidden); } } });
  dot.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/></svg>';
  root.appendChild(make('div', { class: 'all' }, [box, o.inside ? null : dot]));
  target.appendChild(host);
  var running = null;
  var show = function (open) { box.hidden = !open; dot.setAttribute('aria-expanded', String(open)); dot.setAttribute('aria-label', open ? words.close : words.open); if (open) { draw(); text.focus(); } else dot.focus(); };
  box.addEventListener('keydown', function (event) { if (event.key === 'Escape' && !o.inside) show(false); });
  var address = function (value) { try { var url = new URL(value, location.href); return /^https?:$/.test(url.protocol) ? url.href : null; } catch (e) { return null; } };
  /** Words stay words: nothing in an answer is ever read as HTML. Only web addresses become links. */
  var write = function (node, value) {
    node.textContent = '';
    String(value).split(/(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"')\]]+)/).forEach(function (part, at) {
      var named = /^\[([^\]]+)\]\((.+)\)$/.exec(part), url = at % 2 ? address(named ? named[2] : part) : null;
      node.appendChild(url ? make('a', { href: url, target: '_blank', rel: 'noopener noreferrer nofollow', text: named ? named[1] : part }) : doc.createTextNode(part.replace(/\*\*([^*\n]+)\*\*/g, '$1')));
    });
  };
  var post = function (body, signal) { return fetch(o.url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, o.headers), body: JSON.stringify(Object.assign({ chat: state.chat }, body)), signal: signal }); };
  var chips = function (items, press) { return make('div', { class: 'row' }, items.map(function (item) { return make('button', { type: 'button', text: item, on: { click: function () { press(item); } } }); })); };
  var draw = function () {
    var held = root.activeElement;
    list.textContent = '';
    if (o.hello) { var hello = make('div', { class: 'msg' }); write(hello, o.hello); list.appendChild(hello); }
    var asks = !state.person && (o.ask || []).length;
    form.hidden = Boolean(asks); form.style.display = asks ? 'none' : '';
    if (asks) {
      list.appendChild(make('form', { class: 'who', on: { submit: function (event) { event.preventDefault(); state.person = Array.from(event.target.querySelectorAll('input')).reduce(function (all, one) { all[one.name] = one.value.trim(); return all; }, {}); keep(); draw(); text.focus(); } } },
        o.ask.map(function (one) { return make('label', { text: words[one] || one }, [make('input', { name: one, required: '', maxlength: '200', type: one === 'email' ? 'email' : one === 'phone' ? 'tel' : 'text', autocomplete: one === 'phone' ? 'tel' : one })]); }).concat(make('button', { class: 'go', type: 'submit', text: words.start }))));
      return;
    }
    if (!state.list.length && (o.starters || []).length) list.appendChild(chips(o.starters, say));
    state.list.forEach(function (one, at) {
      var node = make('div', { class: one.me ? 'msg me' : 'msg', dir: 'auto' });
      write(node, one.text || (one.busy ? words.wait : ''));
      one.node = node;
      if (one.text || one.busy) list.appendChild(node);
      if (one.me || one.busy) return;
      if (one.wrong) list.appendChild(make('div', { class: 'row' }, [make('span', { role: 'alert', text: one.wrong + ' ' }), at === state.list.length - 1 ? make('button', { type: 'button', text: words.again, on: { click: function () { state.list.pop(); var asked = state.list.pop(); say(asked.text); } } }) : null]));
      var sources = (one.sources || []).filter(function (item) { return item && address(item.url); });
      if (sources.length) list.appendChild(make('div', { class: 'row' }, sources.slice(0, 8).map(function (item) { return make('a', { href: address(item.url), target: '_blank', rel: 'noopener noreferrer nofollow', text: String(item.title || item.url).slice(0, 80) }); })));
      if (one.text && !one.wrong) list.appendChild(make('div', { class: 'row' }, [true, false].map(function (good) { return make('button', { type: 'button', 'aria-label': good ? words.good : words.bad, 'aria-pressed': String(one.good === good), text: good ? '👍' : '👎', on: { click: function () { one.good = good; keep(); draw(); post({ rate: { id: one.id, good: good } }).catch(function () { /* a lost thumb is not worth a message */ }); } } }); })));
      if (at === state.list.length - 1 && (one.next || []).length) list.appendChild(chips(one.next.slice(0, 4).map(String), say));
    });
    list.scrollTop = list.scrollHeight;
    // A pressed button that is gone took the keyboard with it. The box holds it, so no phone opens its keys for this.
    if (held && !root.activeElement) box.focus({ preventScroll: true });
  };
  keep = (function (save) { return function () { state.list.forEach(function (one) { Object.defineProperty(one, 'node', { enumerable: false, writable: true, value: one.node }); }); save(); }; })(keep);
  var say = async function (message) {
    message = String(message || '').trim();
    if (!message || running) return;
    var history = state.list.filter(function (one) { return one.text && !one.wrong; }).slice(-20).map(function (one) { return { role: one.me ? 'user' : 'assistant', content: one.text }; });
    var answer = { id: name(), text: '', busy: true }, mine = state.list;
    mine.push({ me: true, text: message }, answer);
    text.value = ''; keep(); draw();
    var stop = running = new AbortController(); send.textContent = words.stop;
    var more = function (piece) {
      var end = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
      answer.text += piece; if (answer.node) write(answer.node, answer.text);
      if (end) list.scrollTop = list.scrollHeight;
    };
    var take = function (line) {
      if (!line.trim()) return;
      var one = JSON.parse(line);
      if (one.error) throw new Error(String(one.error));
      if (typeof one.text === 'string') more(one.text);
      if (Array.isArray(one.next)) answer.next = one.next;
      if (Array.isArray(one.sources)) answer.sources = one.sources;
    };
    try {
      var reply = await post({ id: answer.id, message: message, history: history, person: state.person || undefined, page: location.href.split(/[?#]/)[0] }, stop.signal), kind = reply.headers.get('content-type') || '';
      if (!reply.ok) { var why = await reply.json().catch(function () { return {}; }); throw new Error(typeof why.error === 'string' ? why.error : words.failed); }
      if (/application\/json/.test(kind)) { var whole = await reply.json(); take(JSON.stringify({ text: String(whole.answer === undefined ? whole.text || '' : whole.answer), next: whole.next, sources: whole.sources, error: whole.error })); }
      else {
        var reader = reply.body.getReader(), decode = new TextDecoder(), left = '';
        for (;;) {
          var got = await reader.read(), piece = decode.decode(got.value || new Uint8Array(), { stream: !got.done });
          if (!/ndjson/.test(kind)) more(piece); else { left += piece; var lines = left.split('\n'); left = got.done ? '' : lines.pop(); lines.forEach(take); }
          if (got.done) break;
        }
      }
      if (!answer.text.trim()) throw new Error(words.failed);
    } catch (error) {
      // What was written before Stop stays. Anything else says what went wrong.
      if (!stop.signal.aborted) answer.wrong = error instanceof TypeError ? words.failed : error.message; else if (!answer.text) mine.splice(mine.indexOf(answer) - 1, 2);
    }
    delete answer.busy;
    if (running === stop) { running = null; send.textContent = words.send; }
    if (state.list === mine) { keep(); draw(); }
  };
  if (o.inside) draw(); else box.hidden = true;
  return { open: function () { show(true); }, close: function () { show(false); }, say: function (message) { if (!o.inside) show(true); return say(message); }, remove: function () { if (running) running.abort(); host.remove(); } };
}

/** The whole bubble as one script file for other websites. */
function widgetFile(options) {
  if (!options || !/^https?:\/\//.test(options.url || '')) throw new Error('widgetFile needs url with its full address, because the script runs on another website');
  var settings = JSON.stringify(options).replace(/[<\u2028\u2029]/g, function (c) { return '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'); });
  return '(function(){var start=function(){if(window.__chatWidget)return;window.__chatWidget=(' + chatWidget.toString() + ')(' + settings + ')};document.body?start():addEventListener("DOMContentLoaded",start)})();';
}

/** The headers that let a listed website use the chat, or null for one that is not listed. 'https://*.shop.example' covers every name before it. */
function allowedSite(origin, sites) {
  var from; try { from = new URL(origin); } catch (e) { return null; }
  var ok = (sites || []).some(function (site) {
    if (site.indexOf('://*.') < 0) { try { return new URL(site).origin === from.origin; } catch (e) { return false; } }
    var rest; try { rest = new URL(site.replace('://*.', '://')); } catch (e) { return false; }
    return rest.protocol === from.protocol && rest.port === from.port && from.hostname.endsWith('.' + rest.hostname);
  });
  return ok ? { 'Access-Control-Allow-Origin': from.origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' } : null;
}
`;
export const WIDGET_NAMES = ['chatWidget', 'widgetFile', 'allowedSite'] as const;
