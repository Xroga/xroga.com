/**
 * XML for a person's own web API: an answer in XML becomes ordinary data, and a request an API wants in XML is written from
 * ordinary data. No document type is read and no entity of a document's own is opened, so an answer can never reach for a file
 * or grow by itself.
 */
type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);

export const looksLikeXml = (contentType: string, text: string): boolean =>
  /^\s*(?:<\?xml\b|<[A-Za-z_])/.test(text) && !/^\s*(?:<!doctype html|<html\b)/i.test(text) && (/[/+]xml\b/i.test(contentType) || /^\s*<\?xml\b/.test(text)) && !/html/i.test(contentType);

const NAMED: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const readable = (text: string): string => text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (whole, ten?: string, sixteen?: string, name?: string) => {
  if (name) return NAMED[name] ?? whole;
  const code = ten ? Number(ten) : parseInt(sixteen!, 16);
  return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : whole;
});
const local = (name: string) => name.slice(name.indexOf(':') + 1);
/** Adds one value under a name; a name that comes again becomes a list. */
const put = (into: Json, name: string, value: unknown): void => {
  if (!Object.prototype.hasOwnProperty.call(into, name)) Object.defineProperty(into, name, { value, enumerable: true, writable: true, configurable: true });
  else if (Array.isArray(into[name])) (into[name] as unknown[]).push(value);
  else into[name] = [into[name], value];
};

/**
 * The data of an XML text: an element is a field, one that comes again is a list, an attribute is "@name", and the text of an
 * element that also has attributes or elements is "#text". Undefined when the text is not whole XML.
 */
export function xmlToData(text: string): Json | undefined {
  const root: Json = {}, open: Array<{ name: string; own: Json; text: string }> = [];
  const piece = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^[>]*(?:\[[\s\S]*?\]\s*)?>|<\/\s*([^\s>]+)\s*>|<([^\s/>!?]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/gy;
  const close = (one: { name: string; own: Json; text: string }) => {
    const said = one.text.trim(), empty = !Object.keys(one.own).length;
    if (!empty && said) put(one.own, '#text', said);
    put(open.length ? open[open.length - 1]!.own : root, one.name, empty ? said : one.own);
  };
  for (let at = 0; at < text.length;) {
    const next = text.indexOf('<', at), top = open[open.length - 1];
    const between = text.slice(at, next < 0 ? text.length : next);
    if (top) top.text += readable(between);
    else if (between.replace(/^\uFEFF/, '').trim()) return undefined;
    if (next < 0) break;
    piece.lastIndex = next;
    const found = piece.exec(text);
    if (!found) return undefined;
    at = piece.lastIndex;
    const [, cdata, ends, starts, attributes = '', alone] = found;
    if (cdata !== undefined) { if (!top) return undefined; top.text += cdata; }
    else if (ends) {
      if (!top || top.name !== local(ends)) return undefined;
      open.pop();
      close(top);
    } else if (starts) {
      const one = { name: local(starts), own: {} as Json, text: '' };
      for (const [, name, double, single] of attributes.matchAll(/(?<!\S)([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        if (!/^xmlns(?::|$)/.test(name!)) put(one.own, `@${local(name!)}`, readable(double ?? single ?? ''));
      }
      if (alone) close(one); else if (open.push(one) > 500) return undefined;
    }
  }
  return !open.length && Object.keys(root).length ? root : undefined;
}

const NAME = /^[A-Za-z_][\w.-]{0,99}$/;
const written = (value: unknown): string => String(value).replace(/[&<>"]/g, sign => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[sign]!).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const xmlOf = (schema: unknown): Json => (isRecord(schema) && isRecord(schema.xml) ? schema.xml : {});

/** Data written as XML, with the names, lists and attributes the description of the API gives it. Undefined for a name XML cannot have. */
export function dataToXml(data: unknown, schema: unknown, root: string): string | undefined {
  let good = true;
  const element = (name: string, value: unknown, shape: unknown): string => {
    const own = xmlOf(shape), said = typeof own.prefix === 'string' && NAME.test(own.prefix) ? `${own.prefix}:${name}` : name;
    if (!NAME.test(name)) { good = false; return ''; }
    const space = typeof own.namespace === 'string' ? ` xmlns${typeof own.prefix === 'string' ? `:${own.prefix}` : ''}="${written(own.namespace)}"` : '';
    if (!isRecord(value)) return `<${said}${space}>${value === null || value === undefined ? '' : written(value)}</${said}>`;
    const fields = isRecord(shape) && isRecord(shape.properties) ? shape.properties : {};
    let attributes = '', inside = '';
    for (const [field, one] of Object.entries(value)) {
      if (one === undefined) continue;
      const about = fields[field], named = xmlOf(about), called = typeof named.name === 'string' ? named.name : field.replace(/^@/, '');
      if (field === '#text') inside += written(one);
      else if (named.attribute === true || field.startsWith('@')) { if (NAME.test(called)) attributes += ` ${called}="${written(one)}"`; else good = false; }
      else if (Array.isArray(one)) {
        const items = isRecord(about) ? about.items : undefined, each = xmlOf(items).name;
        const all = one.map(item => element(typeof each === 'string' ? each : called, item, items)).join('');
        inside += named.wrapped === true ? `<${called}>${all}</${called}>` : all;
      } else inside += element(called, one, about);
    }
    return `<${said}${space}${attributes}>${inside}</${said}>`;
  };
  const text = `<?xml version="1.0" encoding="UTF-8"?>${element(root, data, schema)}`;
  return good ? text : undefined;
}
