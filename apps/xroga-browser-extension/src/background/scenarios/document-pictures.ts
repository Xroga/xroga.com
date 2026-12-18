// make_document with pictures on the real internet: a real photograph is fetched from a web address and a chart is drawn, then both go into a Word document and a slide deck made in the
// service worker. The files are saved through chrome.downloads (and left in Downloads/Xroga-Canary for an independent check by another Office reader; the checker deletes them).
import { bytesToBase64, makeDocumentBytes, normalizeDocument } from '../../agent/document-tool';
import { readDocx, readPptx } from '../../agent/office-read';
import { unpackZip } from '../../agent/archive-read';
import { ZipFile } from '../../agent/zip-read';
import { officeMedia } from '../../extension/office-media';
import { saveText } from '../../extension/downloads';
import { defineScenario, outcome } from './registry';

const PHOTO = 'https://interactive-examples.mdn.mozilla.net/media/cc0-images/elephant-660-480.jpg';

defineScenario({
  id: 'S8-document-pictures',
  set: 'C',
  title: 'a Word document and a deck with a real photograph and a drawn chart',
  covers: 'make_document pictures: fetched JPEG kept as it is, chart drawn on a canvas as PNG, relationships and content types, saved to Downloads',
  async run() {
    const doc = normalizeDocument({
      format: 'docx',
      title: 'Elephant report',
      blocks: [
        { type: 'title', text: 'Elephant report' },
        { type: 'paragraph', text: 'A photograph and a chart, both embedded in the file.' },
        { type: 'image', url: PHOTO, alt: 'An elephant', caption: 'Figure 1. An elephant', widthCm: 12 },
        { type: 'chart', chart: { kind: 'bar', labels: ['Africa', 'Asia', 'Zoos'], values: [415000, 48000, 3000], title: 'Elephants by place (illustration)', colors: ['#2f5496', '#ed7d31', '#70ad47'] }, caption: 'Figure 2. A drawn chart' },
      ],
    });
    const deck = normalizeDocument({
      format: 'pptx',
      title: 'Elephant deck',
      slides: [{ title: 'Elephants', subtitle: 'Pictures in a deck', background: '1F3864' }, { title: 'The animal', bullets: ['Largest land animal', 'Lives in herds'], image: { url: PHOTO, alt: 'An elephant' } }, { title: 'Numbers', chart: { kind: 'bar', labels: ['A', 'B', 'C'], values: [3, 5, 2], title: 'Counts' } }],
    });
    if (!doc.ok || !deck.ok) throw new Error('the requests were not accepted');
    const docx = await makeDocumentBytes(doc.request, officeMedia);
    const pptx = await makeDocumentBytes(deck.request, officeMedia);
    const dz = (await unpackZip(docx)) as { ok: true; files: Map<string, Uint8Array> };
    const pz = (await unpackZip(pptx)) as { ok: true; files: Map<string, Uint8Array> };
    const text = await readDocx(new ZipFile(docx));
    const slides = await readPptx(new ZipFile(pptx));
    const jpeg = dz.files.get('word/media/image1.jpg');
    const png = dz.files.get('word/media/image2.png');
    const magic = (b: Uint8Array | undefined, ...m: number[]) => !!b && m.every((v, i) => b[i] === v);
    const saved: unknown[] = [];
    if (await chrome.permissions.contains({ permissions: ['downloads'] }).catch(() => false)) {
      for (const [name, bytes, mime] of [['xroga-s8-pictures.docx', docx, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], ['xroga-s8-pictures.pptx', pptx, 'application/vnd.openxmlformats-officedocument.presentationml.presentation']] as const) {
        const s = await saveText({ filename: `Xroga-Canary/${name}`, content: bytesToBase64(bytes), mimeType: mime, base64: true }, false);
        const [item] = await chrome.downloads.search({ id: s.downloadId });
        saved.push([s.state, item?.fileSize ?? 0, item?.filename ?? '']);
      }
    }
    const checks: Record<string, boolean> = {
      photoKeptAsJpeg: magic(jpeg, 0xff, 0xd8) && (jpeg?.length ?? 0) > 10_000,
      chartIsPng: magic(png, 0x89, 0x50, 0x4e, 0x47) && (png?.length ?? 0) > 2_000,
      docxText: text.includes('Elephant report') && text.includes('Figure 1. An elephant'),
      docxDrawings: (new TextDecoder().decode(dz.files.get('word/document.xml')).match(/<w:drawing>/g) ?? []).length === 2,
      deckHasMedia: pz.files.has('ppt/media/image1.jpg') && pz.files.has('ppt/media/image2.png'),
      deckSlides: slides.length === 3 && slides[1]!.paragraphs.join(' ').includes('Largest land animal'),
      saved: saved.length === 0 || saved.every(s => (s as unknown[])[0] === 'complete'),
    };
    return outcome(
      'the photo is kept as a JPEG and the chart is a PNG in both files, with the text and slides intact',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), sizes: [docx.length, pptx.length, jpeg?.length, png?.length], saved }),
      Object.values(checks).every(Boolean),
    );
  },
});
