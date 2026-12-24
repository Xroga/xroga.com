/**
 * The answer of an MCP tool, opened. MCP wraps what a tool says in blocks: the data often stands twice (as fields and again as the
 * same JSON in a text), pictures and files stand in it as long encoded text, and a failed tool answers like a successful one with
 * `isError` beside it. Opened here once, so a list can be paged and counted, a file can be downloaded, and a failure is a failure.
 * (The rules of fastmcp, Apache-2.0, and executor, MIT; written here, no code copied.)
 */
import type { AppFile } from './appFiles.js';
import { parseExactJson } from './exactJson.js';

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const ENVELOPE = new Set(['content', 'structuredContent', 'structured_content', 'isError', 'is_error', '_meta', 'meta', 'resultType', 'result_type']);
const BLOCKS = new Set(['text', 'image', 'audio', 'resource', 'resource_link']);
const parsed = (text: string): unknown => { if (!/^\s*[[{]/.test(text)) return undefined; try { return parseExactJson(text); } catch { return undefined; } };
/** The same value whatever the order of its fields. */
const same = (value: unknown): string => JSON.stringify(value, (_key, inner: unknown) => isObject(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a < b ? -1 : 1)) : inner) ?? '';
const nameOf = (address: unknown): string => typeof address === 'string' ? address.split(/[?#]/)[0]!.split('/').pop() ?? '' : '';

function envelope(data: unknown): Json | undefined {
  if (!isObject(data)) return undefined;
  const keys = Object.keys(data);
  if (Array.isArray(data.content) && keys.every((key) => ENVELOPE.has(key)) && data.content.every((one) => isObject(one) && BLOCKS.has(String(one.type)))
    && (data.content.length || keys.length > 1)) return data;
  // A provider in between puts it in a field of its own.
  return keys.length === 1 && isObject(data[keys[0]!]) ? envelope(data[keys[0]!]) : undefined;
}

/** What the tool gave, its files apart, and why it failed when it did. Undefined for an answer that is not wrapped this way. */
export function openMcpAnswer(data: unknown): { data: unknown; files: AppFile[]; failed?: string } | undefined {
  const answer = envelope(data);
  if (!answer) return undefined;
  const texts: string[] = [], links: Json[] = [], files: AppFile[] = [];
  const file = (encoded: unknown, mimeType: unknown, name: string) => {
    if (typeof encoded !== 'string' || !encoded) return;
    const type = typeof mimeType === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(mimeType) ? mimeType : 'application/octet-stream';
    files.push({ name: name || `${type.split('/')[0]}-${files.length + 1}.${type.split('/')[1]!.split('+')[0]}`, mimeType: type, bytes: Buffer.from(encoded, 'base64') });
  };
  for (const block of answer.content as Json[]) {
    if (block.type === 'text' && typeof block.text === 'string') texts.push(block.text);
    else if (block.type === 'image' || block.type === 'audio') file(block.data, block.mimeType, '');
    else if (block.type === 'resource' && isObject(block.resource)) {
      if (typeof block.resource.text === 'string') texts.push(block.resource.text);
      else file(block.resource.blob, block.resource.mimeType, nameOf(block.resource.uri));
    } else if (block.type === 'resource_link') links.push(Object.fromEntries(['uri', 'name', 'title', 'description'].flatMap((key) => typeof block[key] === 'string' ? [[key, block[key]]] : [])));
  }
  if (answer.isError === true || answer.is_error === true) return { data: {}, files: [], failed: texts.join('\n').trim() || 'The tool reported an error without saying why.' };
  let fields = answer.structuredContent ?? answer.structured_content;
  // A tool that gives a list or a plain value has it put in a field called "result".
  const whole = fields;
  if (isObject(fields) && Object.keys(fields).length === 1 && 'result' in fields) fields = fields.result;
  const known = new Set(fields === undefined ? [] : [same(fields), same(whole)]);
  const rest = texts.filter((text) => { const value = parsed(text); return !known.has(value === undefined ? same(text) : same(value)); });
  const said = rest.map((text) => parsed(text) ?? text);
  const main = fields === undefined ? said.length === 1 ? said[0] : said : said.length ? { result: fields, text: said.length === 1 ? said[0] : said } : fields;
  return { data: links.length ? { result: main, links } : main, files };
}
