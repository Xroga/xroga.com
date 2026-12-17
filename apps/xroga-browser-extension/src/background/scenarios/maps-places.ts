// `diagnostics places` on the real Google Maps: the result batches the page downloads become clean business rows (name, address, phone, website, rating).
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'S6-maps-places',
  set: 'C',
  title: 'diagnostics places reads the businesses from real Google Maps result batches',
  covers: 'kind places: the /search?tbm=map answers the Maps page downloads, parsed into rows with title, address, phone, website, rating and a plus code, without opening any place',
  async run(ctx) {
    await ctx.open('about:blank');
    const started = await ctx.call('diagnostics', { kind: 'places' });
    const url = 'https://www.google.com/maps/search/dentist+in+Dubai?hl=en&gl=ae';
    const nav = await ctx.call('navigate', { url });
    let got = await ctx.call('diagnostics', { kind: 'places' });
    for (let i = 0; i < 15 && !/places · [1-9]/.test(got.text); i++) {
      await new Promise(r => setTimeout(r, 2000));
      got = await ctx.call('diagnostics', { kind: 'places' });
    }
    const lines = got.text.split('\n');
    const rows = lines.filter(l => /^\d+\. /.test(l));
    const withPhone = rows.filter(l => /tel \+?[\d ()-]{6,}/.test(l)).length;
    const withAddress = rows.filter(l => /Dubai|دبي|UAE|United Arab/i.test(l)).length;
    const withPlus = rows.filter(l => /[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2}/.test(l)).length;
    return outcome(
      'at least 5 businesses parsed from the batches, most with an address in Dubai, some with a phone, a plus code on each',
      JSON.stringify({ started: started.text.slice(0, 120), nav: nav.ok, head: got.text.slice(0, 500), first: rows.slice(0, 3), n: rows.length, withPhone, withAddress, withPlus }).slice(0, 1500),
      nav.ok && rows.length >= 5 && withAddress >= 3 && withPhone >= 1 && withPlus >= rows.length - 1,
    );
  },
});
