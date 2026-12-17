// The renderer's markup corpus: answers that carry markup payloads render no script, no handler, no remote load, no
// dangerous link and no raw HTML element.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Markdown, textNamesHost } from '../Markdown';

const render = (text: string) => renderToStaticMarkup(<Markdown text={text} />);

const PAYLOADS = [
  '<script>alert(1)</script>',
  '<img src=x onerror="alert(1)">',
  '<svg onload="alert(1)"><circle /></svg>',
  '<iframe src="https://evil.example"></iframe>',
  '<style>body{display:none}</style>',
  '<form action="https://evil.example"><input name="pw"></form>',
  '<a href="https://evil.example">raw html link</a>',
  '<details open ontoggle="alert(1)">x</details>',
  '<object data="https://evil.example/x.swf"></object>',
  '<meta http-equiv="refresh" content="0;url=https://evil.example">',
  '[click](javascript:alert(1))',
  '[click](JaVaScRiPt:alert(1))',
  '[click](jav&#x61;script:alert(1))',
  '[click](data:text/html,<script>alert(1)</script>)',
  '[click](vbscript:msgbox)',
  '[click](file:///etc/passwd)',
  '[click](chrome://settings)',
  '[click](chrome-extension://abc/options.html)',
  '[ref][1]\n\n[1]: javascript:alert(1)',
  '![pixel](https://evil.example/p.png?d=SECRET)',
  '![pixel](data:image/png;base64,AAAA)',
  '<img src="https://evil.example/p.png?d=SECRET">',
  '| a | b |\n| - | - |\n| <script>x</script> | <img src=x onerror=alert(1)> |',
  '<div style="position:fixed;inset:0">overlay</div>',
  '<button onclick="alert(1)">Approve</button>',
];

describe('markup corpus', () => {
  it.each(PAYLOADS)('renders %j safely', payload => {
    const html = render(payload);
    expect(html).not.toMatch(/<(script|iframe|style|form|object|embed|meta|svg|details|div style)/i);
    // The renderer's own buttons (Copy) are allowed; a page's button never renders.
    expect(html).not.toMatch(/<button[^>]*>Approve/);
    // Raw HTML is shown as text, so only a real element's attribute counts.
    expect(html).not.toMatch(/<[a-z][^>]*\son\w+=/i);
    expect(html).not.toMatch(/(href|src)="\s*(javascript|data|vbscript|file|chrome|chrome-extension):/i);
    // Nothing in answer text makes the panel load an address.
    // The only picture is a site's logo from the website's own icon route, asked for by site name alone.
    expect(html).not.toMatch(/<img(?![^>]*src="https:\/\/xroga\.com\/api\/site-icon\?d=[a-z0-9.-]+")/i);
    // Raw HTML never becomes an element.
    expect(html).not.toMatch(/<a [^>]*>raw html link/);
    expect(html).not.toContain('position:fixed');
  });

  it('shows the real host of a link whose words do not name it', () => {
    expect(render('[Reset your password](https://accounts.evil.example/reset)')).toContain('(accounts.evil.example)');
    expect(render('[paypal.com](https://pal.com/login)')).toContain('(pal.com)');
    expect(render('[docs.example](https://docs.example/x)')).not.toContain('(docs.example)');
    expect(render('Visit https://bare.example/path now')).not.toContain('<a ');
  });

  it("draws the Workspace's marks, tables and code as the website does", () => {
    const html = render('## {rocket green} Plan\n\n- {circle-check green} Done\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n```js\nconst x = 1;\n```');
    expect(html).toContain('xroga-native-openui');
    expect(html).toContain('<svg');
    expect(html).toContain('<table');
    expect(html).toContain('Copy code');
    expect(html).not.toContain('{rocket');
  });

  it("shows a named site's logo from the website's icon route", () => {
    expect(render('[Stripe](https://stripe.com/docs)')).toContain('https://xroga.com/api/site-icon?d=stripe.com');
  });
});

describe('helpers', () => {
  it("asks a logo for the site alone, never a subdomain's words", () => {
    const html = render('[x](https://secret-token.evil.example/p?d=1)');
    expect(html).toContain('site-icon?d=evil.example"');
    expect(html).not.toContain('d=secret-token');
  });

  it('reads a link text as its host only when it is that host', () => {
    expect(textNamesHost('www.example.com', 'example.com')).toBe(true);
    expect(textNamesHost('Log in at pal.com today', 'pal.com')).toBe(false);
  });
});

describe('a badge written inside bold words', () => {
  it('leaves no literal asterisks', () => {
    const html = render('**{=Next} Tell me the task and the site** and it is done.');
    expect(html).not.toContain('**');
    expect(html).toContain('<strong');
    expect(html).toContain('xv-badge');
  });
});
