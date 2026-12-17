import { describe, expect, it } from 'vitest';
import { unpackZip } from '../archive-read';
import { makeDocumentBytes, normalizeDocument, type MediaEnv } from '../document-tool';
import { pictureBoxes } from '../office-write';

// a real 2x1 PNG (red, blue) and a tiny JPEG header are enough for the structure of the files
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP8z8Dwn4GBgQEAAAoEAwHmGcIAAAAASUVORK5CYII='), c => c.charCodeAt(0));
const picture = (alt?: string) => ({ data: PNG, format: 'png' as const, width: 800, height: 400, ...(alt ? { alt } : {}) });
const env: MediaEnv = {
  fetchImage: async url => { if (url.includes('missing')) throw new Error('the picture at x answered HTTP 404'); return picture('fetched'); },
  renderChart: async spec => ({ ...picture(String(spec.title ?? 'chart')) }),
};
const text = (b: Uint8Array | undefined) => new TextDecoder().decode(b);

describe('pictures in Word', () => {
  it('embeds an image and a chart with their parts, relationships and content types', async () => {
    const doc = normalizeDocument({ format: 'docx', blocks: [{ type: 'title', text: 'Report' }, { type: 'image', url: 'https://x.test/a.png', alt: 'Logo', caption: 'Figure 1' }, { type: 'chart', chart: { kind: 'bar', values: [1, 2], title: 'Sales' } }] });
    expect(doc.ok).toBe(true);
    const bytes = await makeDocumentBytes((doc as unknown as { request: never }).request, env);
    const z = await unpackZip(bytes);
    expect(z.ok).toBe(true);
    const files = (z as { files: Map<string, Uint8Array> }).files;
    expect([...files.keys()]).toEqual(expect.arrayContaining(['word/media/image1.png', 'word/media/image2.png']));
    const document = text(files.get('word/document.xml'));
    expect(document.match(/<w:drawing>/g)).toHaveLength(2);
    expect(document).toContain('r:embed="rIdI1"');
    expect(document).toContain('descr="Logo"');
    expect(document).toContain('Figure 1');
    expect(text(files.get('word/_rels/document.xml.rels'))).toContain('Id="rIdI2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image2.png"');
    expect(text(files.get('[Content_Types].xml'))).toContain('Extension="png" ContentType="image/png"');
    // 800x400 px at 96 dpi is 21 cm: it is brought down to the text width (15.9 cm) with its proportions
    expect(document).toContain('<wp:extent cx="5724000" cy="2862000"/>');
  });

  it('a picture that cannot be fetched stops the file and names the block', async () => {
    const doc = normalizeDocument({ format: 'docx', blocks: [{ type: 'paragraph', text: 'a' }, { type: 'image', url: 'https://x.test/missing.png' }] });
    await expect(makeDocumentBytes((doc as unknown as { request: never }).request, env)).rejects.toThrow('block 2 (image): the picture at x answered HTTP 404');
  });

  it('says so when there is no browser to fetch with', async () => {
    const doc = normalizeDocument({ format: 'docx', blocks: [{ type: 'image', url: 'https://x.test/a.png' }] });
    await expect(makeDocumentBytes((doc as unknown as { request: never }).request)).rejects.toThrow('need the browser');
  });
});

describe('pictures in PowerPoint', () => {
  it('puts a picture beside the text, fitted with its proportions, with its own part and relationship', async () => {
    const doc = normalizeDocument({ format: 'pptx', slides: [{ title: 'Cover' }, { title: 'Results', bullets: ['one', 'two'], image: { url: 'https://x.test/a.png', alt: 'Chart' } }, { title: 'Only a chart', chart: { kind: 'bar', values: [3, 1] } }] });
    const bytes = await makeDocumentBytes((doc as unknown as { request: never }).request, env);
    const files = ((await unpackZip(bytes)) as { files: Map<string, Uint8Array> }).files;
    expect([...files.keys()]).toEqual(expect.arrayContaining(['ppt/media/image1.png', 'ppt/media/image2.png']));
    const s2 = text(files.get('ppt/slides/slide2.xml'));
    expect(s2).toContain('<p:pic>');
    expect(s2).toContain('r:embed="rIdP1"');
    expect(s2).toContain('descr="Chart"');
    expect(text(files.get('ppt/slides/_rels/slide2.xml.rels'))).toContain('Target="../media/image1.png"');
    expect(text(files.get('ppt/slides/_rels/slide3.xml.rels'))).toContain('Target="../media/image2.png"');
    expect(text(files.get('[Content_Types].xml'))).toContain('Extension="png"');
    // the cover has no picture and needs no relationship to one
    expect(text(files.get('ppt/slides/_rels/slide1.xml.rels'))).not.toContain('image');
  });

  it('places one picture beside text on the right and alone in the middle, never off the slide', () => {
    const slide = { pictures: [{ ...picture(), width: 1600, height: 1600 }], bullets: ['a'] };
    const [beside] = pictureBoxes(slide, 1400000);
    expect(beside!.x).toBeGreaterThan(12192000 * 0.5);
    expect(beside!.x + beside!.w).toBeLessThanOrEqual(12192000);
    const [alone] = pictureBoxes({ pictures: [picture()] }, 1400000);
    expect(alone!.x + alone!.w / 2).toBeCloseTo(12192000 / 2, -3);
    expect(alone!.y + alone!.h).toBeLessThanOrEqual(6858000);
    expect(pictureBoxes({}, 0)).toEqual([]);
  });
});
