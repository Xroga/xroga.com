/** The shapes of engine.js. The code itself is plain JavaScript, because the same text also goes into built apps. */
export interface Word { text: string; x: number; y: number; w: number; h: number; size: number; note?: boolean }
export interface PageWords { number: number; width: number; height: number; words: Word[] }
export type Region = [x: number, y: number, width: number, height: number];
export type Pages = string | number;
export interface Stamp { text?: string; picture?: string; pages?: Pages; at?: number[]; place?: string; after?: string; above?: string; nth?: number; each?: boolean; size?: number; width?: number; color?: string; opacity?: number; angle?: number; bold?: boolean; watermark?: boolean }
export interface PdfJob {
  parts?: Array<{ file: string; pages?: Pages }>; fill?: Record<string, string | boolean>; fillFile?: string; flat?: boolean; turn?: Array<{ pages?: Pages; by: number }>; crop?: { at: Region; pages?: Pages };
  hide?: Array<{ words?: string; at?: Region; pages?: Pages }>; stamp?: Stamp[]; numbers?: true | { from?: number; text?: string; pages?: Pages; place?: string; size?: number; color?: string };
  paper?: string; perSheet?: number; smaller?: boolean | 'most'; each?: 'page' | 'file' | number; title?: string;
}
export interface Field { name: string; kind: string; options?: string[]; value?: string | boolean; field: unknown }
type Lib = typeof import('pdf-lib');
type Reader = Pick<typeof import('pdfjs-dist'), 'getDocument'>;
export function isPdf(bytes: Uint8Array): boolean;
export function pageList(spec: Pages | undefined, total: number): number[];
export function openPdf(PDFLib: Lib, bytes: Uint8Array, name: string): Promise<import('pdf-lib').PDFDocument>;
export function wordsOf(pdfjs: Reader, bytes: Uint8Array, wanted?: readonly number[]): Promise<PageWords[]>;
export function findText(page: PageWords, text: string, over?: boolean): Array<{ x: number; y: number; w: number; h: number }>;
export function tablesOf(pages: readonly PageWords[]): Array<{ rows: string[][]; pages: number[] }>;
export function paintPage(pdfjs: Reader, bytes: Uint8Array, number: number, options?: { dpi?: number; type?: string; quality?: number; cover?: Array<{ x: number; y: number; w: number; h: number }> }): Promise<{ bytes: Uint8Array; width: number; height: number; pixels: [number, number] }>;
export function fieldsOf(PDFLib: Lib, doc: import('pdf-lib').PDFDocument): Field[];
export function makePdf(job: PdfJob, tools: { files: Record<string, Uint8Array>; PDFLib: Lib; pdfjs?: Reader }): Promise<{ files: Array<{ bytes: Uint8Array; pages: number; label?: string }>; notes: string[] }>;
