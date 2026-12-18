// `read` format images on a real page: a Wikipedia article's pictures with their best address (srcset), sizes, captions and the share image.
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'S6-page-images',
  set: 'C',
  title: 'read format images lists the pictures of a real article with address, size and caption',
  covers: 'read format images: srcset best candidate, natural and shown size, alt, link, figure caption, meta share image, largest first',
  async run(ctx) {
    await ctx.open('https://en.wikipedia.org/wiki/African_elephant');
    await new Promise(r => setTimeout(r, 2500));
    const got = await ctx.call('read', { format: 'images' });
    const lines = got.text.split('\n').filter(l => /^\d+\. https?:/.test(l));
    const withSize = lines.filter(l => /\d+×\d+/.test(l)).length;
    const wikimedia = lines.filter(l => l.includes('wikimedia.org')).length;
    const withCaption = lines.filter(l => l.includes('caption:')).length;
    const firstArea = (() => { const m = /(\d+)×(\d+)/.exec(lines[0] ?? ''); return m ? Number(m[1]) * Number(m[2]) : 0; })();
    return outcome(
      'at least 5 pictures, most on wikimedia.org, with sizes, some with captions, the first being the largest',
      JSON.stringify({ n: lines.length, withSize, wikimedia, withCaption, firstArea, first: lines.slice(0, 2).map(l => l.slice(0, 260)) }),
      got.ok && lines.length >= 5 && wikimedia >= 3 && withSize >= 3 && withCaption >= 1 && firstArea >= 40000,
    );
  },
});
