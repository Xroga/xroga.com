import { NATIVE_UI_MARKER, PARTIAL_NATIVE_PRESENTATION_NOTE, splitNativeOpenUiAnswer } from '../../../backend/src/ai/nativeOpenUi';
import { readableAnswer } from '../../../backend/src/ai/wholeAnswer';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import type { Nodes } from 'mdast';
import { isLegacyPublicSearchReview, savedSearchReviewLink, WEB_SEARCH_NOT_RUN, workspaceReviewId } from './connectedAppResult';

const presentationSyntax = /<<<XROGA_OPENUI|(?:\x60{3,}|~{3,})[ \t]*(?:openui(?:lang|-lang)?|xroga-ui|xroga-openui-v1|xroga-response-json-v1)\b|^ {0,3}root[ \t]*=[ \t]*[A-Z][A-Za-z0-9]*[ \t]*\(|"format"\s*:\s*"xroga-openui-v1"/im;

export function isPresentationLanguage(language?: string): boolean {
  return /^(?:openui(?:lang|-lang)?|xroga-ui|xroga-openui-v1|xroga-response-json-v1)$/i.test(language?.trim() ?? '');
}

/** Strip tagged presentation data while keeping ordinary Markdown code and prose. */
export function publicAnswerText(text: string, streaming = false): string {
  const markerTail = streaming && /<{1,3}[A-Z0-9_>]*[ \t]*$/u.exec(text)?.[0]?.trimEnd();
  const partialMarker = markerTail && NATIVE_UI_MARKER.trim().startsWith(markerTail);
  const shown = presentationSyntax.test(text) || partialMarker ? splitNativeOpenUiAnswer(text, streaming).text : text;
  // Whatever wrote it, and whenever it was saved, nobody is shown the raw pieces of a program as an answer.
  return streaming ? shown : readableAnswer(shown);
}

/** The leading visual-recovery marker is internal wording; copied and exported answers start at the answer. */
export function withoutVisualRecoveryNote(text: string): string {
  const marker = `${PARTIAL_NATIVE_PRESENTATION_NOTE}\n\n`;
  return text.startsWith(marker) ? text.slice(marker.length) : text;
}

/** A drawn 3D model is told by its name where it cannot be drawn: its plan is no text for a reader. */
const modelsByName = (text: string) => text.replace(/^([ \t]*)(`{3,}|~{3,})[ \t]*model3d[^\n]*\n([\s\S]*?)(?:^[ \t]*\2[ \t]*$|$(?![\s\S]))/gm, (_all, _in, _mark, plan: string) => {
  const name = /"name"\s*:\s*"((?:[^"\\]|\\.){1,120})"/.exec(plan)?.[1];
  return `[3D model${name ? `: ${name.replace(/\\(.)/g, '$1')}` : ''}]\n`;
});

/** Private action links stay available in Workspace and out of read-only exports. */
export function publicAnswerExportText(text: string): string {
  const prose = modelsByName(publicAnswerText(text));
  if (!/\/dashboard\/actions\/confirm\//i.test(prose)) return prose;
  const replacements: Array<{ start: number; end: number; text: string }> = [];
  const visit = (node: Nodes) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start !== undefined && end !== undefined) {
      if (node.type === 'paragraph') {
        const paragraph = prose.slice(start, end);
        const speaker = /^Xroga:[ \t]*\r?\n/.exec(paragraph)?.[0] ?? '';
        const body = paragraph.slice(speaker.length);
        if (savedSearchReviewLink(body)) {
          const notice = isLegacyPublicSearchReview(body) ? WEB_SEARCH_NOT_RUN : 'This search was awaiting review in Workspace.';
          replacements.push({ start, end, text: speaker + notice });
          return;
        }
      }
      if (node.type === 'link' && workspaceReviewId(node.url)) {
        replacements.push({ start, end, text: 'Review in Workspace' });
        return;
      }
    }
    if ('children' in node) node.children.forEach(visit);
  };
  visit(unified().use(remarkParse).parse(prose));
  return replacements.reverse().reduce((result, { start, end, text: replacement }) =>
    result.slice(0, start) + replacement + result.slice(end), prose);
}
