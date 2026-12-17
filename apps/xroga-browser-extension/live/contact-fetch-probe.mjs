// Measurement only: how long a plain fetch of a business home page takes, and what it finds, against what a tab has to load.
const sites = ['ivory-dental.co.uk','springfield-dental.co.uk','yorkshireorthodontics.co.uk','headingleydentalcare.co.uk','horsforthdentalpractice.co.uk','horsforthsmileclinic.co.uk','manorsquaredental.co.uk','templepractice.com','kldc.co.uk','rothwelldentalsurgery.co.uk','vicidental.com'];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const NOT_MAIL = /\.(?:png|jpe?g|gif|svg|webp|avif|css|js)$/i;
const one = async site => {
  const t0 = performance.now();
  try {
    const res = await fetch(`https://${site}/`, { redirect: 'follow', signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 Safari/537.36', accept: 'text/html' } });
    const html = await res.text();
    const mails = [...new Set((html.match(EMAIL) ?? []).filter(m => !NOT_MAIL.test(m)))];
    const contactLinks = [...html.matchAll(/href="([^"#]{1,200})"/gi)].map(m => m[1]).filter(h => /contact|about|find-us|reach/i.test(h)).length;
    return { site, ms: Math.round(performance.now() - t0), status: res.status, bytes: html.length, mails: mails.slice(0, 2), contactLinks };
  } catch (e) { return { site, ms: Math.round(performance.now() - t0), err: String(e.cause?.code ?? e.name) }; }
};
const t = performance.now();
const rows = await Promise.all(sites.map(one));
for (const r of rows) console.log(JSON.stringify(r));
console.log('ALL PARALLEL', Math.round(performance.now() - t), 'ms');
