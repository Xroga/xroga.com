import { describe, expect, it } from 'vitest';
import { formatImages, imagesExpression } from '../page-images';

describe('page images inventory', () => {
  it('lists largest first with their context and drops trackers', () => {
    const text = formatImages({
      url: 'https://x.test/',
      images: [
        { url: 'https://x.test/pixel.gif', source: 'img', naturalWidth: 1, naturalHeight: 1, shownWidth: 1, shownHeight: 1 },
        { url: 'https://x.test/small.jpg', source: 'img', naturalWidth: 300, naturalHeight: 200, shownWidth: 150, shownHeight: 100, alt: 'A small one' },
        { url: 'https://x.test/big.jpg', source: 'img', naturalWidth: 2000, naturalHeight: 1000, shownWidth: 600, shownHeight: 300, alt: 'Big', link: 'https://x.test/big-page', caption: 'The big one', heading: 'Gallery' },
        { url: 'https://x.test/share.png', source: 'meta', alt: 'share image' },
      ],
    });
    const lines = text.split('\n');
    expect(lines[0]).toBe('3 images on this page, largest first:');
    expect(lines[1]).toContain('1. https://x.test/big.jpg');
    expect(lines[1]).toContain('2000×1000 (shown 600×300)');
    expect(lines[1]).toContain('links to https://x.test/big-page');
    expect(lines[1]).toContain('caption: The big one');
    expect(lines[1]).toContain('under: Gallery');
    expect(text).not.toContain('pixel.gif');
    expect(text).toContain('meta');
  });
  it('says so when there is nothing useful', () => {
    expect(formatImages({ url: 'x', images: [] })).toMatch(/no images/);
  });
  it('the page script is one self-contained expression', () => {
    const js = imagesExpression();
    expect(js.startsWith('(function(){')).toBe(true);
    expect(() => new Function(js)).not.toThrow();
  });
});
