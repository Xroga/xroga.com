/** The PDFs of this conversation, so that the person's own file is worked on and not the words taken out of it. In this tab's memory only. */
export const PAPER_INDEX_NAME = 'xroga-paper-index.txt';

const papers = new Map<string, File>();
let counter = 0;
export function keepPaper(file: File): string {
  for (const [id, one] of papers) if (one === file) return id;
  const id = `F${++counter}`;
  papers.set(id, file);
  if (papers.size > 200) papers.delete(papers.keys().next().value!);
  return id;
}
export const keptPaper = (id: string): File | undefined => papers.get(id);
export const isPaper = (file: Pick<File, 'type' | 'name'>) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

/** Tells the answer that this file can still be changed here, and the answer's own way to ask for that. */
export const KEPT_PAPER_MARK = '[[pdf-kept]]';
export const PAPER_MARK = '[[pdf-files]]';
type Turn = { content?: string; attachedFiles?: ReadonlyArray<{ name: string; paperId?: string }>; madeFiles?: ReadonlyArray<{ name: string; paperId?: string }> };
const idsOf = (turn: Turn) => [...turn.attachedFiles ?? [], ...turn.madeFiles ?? []].filter((file) => file.paperId && papers.has(file.paperId));
export const withKeptPapers = <T extends Turn>(messages: readonly T[]): T[] => messages.map((turn) => { const files = idsOf(turn); return files.length ? { ...turn, content: `${turn.content ?? ''}\n\n${KEPT_PAPER_MARK} ${files.map((file) => `"${file.name}"`).join(', ')}` } : turn; });
export const paperIdsOf = (messages: readonly Turn[]): string[] => [...new Set(messages.flatMap((turn) => idsOf(turn).map((file) => file.paperId!)))];

/** A shortcut only, for a follow-up without a new file: it saves one round. Without it the model asks with PAPER_MARK. */
const WORK = /\b(?:merge|combine|join|split|separate|extract|reorder|rearrange|rotate|turn|crop|trim|delete|remove|drop|insert|swap|number(?:ing|ed)?|page numbers?|ocr|searchable|bibtex|bibliography|json|latex|formulas?|equations?|stamp|watermark|sign|signature|signed|initials?|fill|filled|complete the form|redact|black ?out|censor|hide|anonymi[sz]e|compress|shrink|smaller|reduce|under \d+ ?[mk]b|resize|a4|letter size|flatten|convert|turn into|export|save as|excel|xlsx|csv|spreadsheet|tables?|word (?:file|document|doc)|docx|markdown|png|jpe?g|images? to pdf|(?:to|into|as|in|one|single) (?:a )?pdf|pdf (?:of|from)|per sheet|booklet|put .{1,60} on)\b/i;
const WORK_ELSEWHERE = /जोड़|मिला|अलग|हटा|निकाल|घुमा|भर|हस्ताक्षर|साइन|छोटा|बदल|छुपा|छिपा|तालिका|टेबल|एक्सेल|वर्ड|نکال|ملا|جوڑ|الگ|ہٹا|بھر|دستخط|چھوٹا|تبدیل|چھپا|ایکسل|ادمج|قسم|احذف|وقع|توقيع|املأ|حول|ضغط|جدول|合并|拆分|删除|旋转|签名|填写|压缩|表格|转换|水印|結合|分割|削除|署名|変換|圧縮/u;
const ROMAN = /\b(?:jod|jodo|mila ?(?:do|de|kar)|alag|hata|hatao|nikal\w*|ghuma\w*|bhar ?(?:do|de|na|o)?|sign kar\w*|dastakhat|chhota|chota|badal\w*|chhupa\w*|chupa\w*|unir|juntar|combinar|dividir|separar|girar|rellenar|firmar|firma|comprimir|convertir|fusionner|diviser|remplir|signer|compresser|zusammen\w*|teilen|drehen|ausf[uü]llen|unterschr\w*|komprimier\w*|umwandeln|unisci|dividi|compila|firmare|assinar|preencher|dividir|comprimir)\b/i;
export const wantsPaperWork = (message: string): boolean => WORK.test(message) || WORK_ELSEWHERE.test(message) || ROMAN.test(message);
/** The part of a draft the person may see: a request for a file is Xroga's to read. */
export const beforePaperRequest = (draft: string): string => draft.replace(/(?:^|\n)[ \t]*(?:`{3,}|~{3,})[ \t]*(?:$|x$|xr(?:$|o)[\s\S]*$)/, '').trimEnd();
/** Pictures alone are the media editor's, unless a PDF is asked for. */
export const wantsPdf = (message: string): boolean => /\bpdfs?\b/i.test(message);
