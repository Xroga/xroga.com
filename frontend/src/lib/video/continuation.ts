/**
 * The bounded way back to the video inside one chat answer: when the answer asks to look closer,
 * the same chat request is sent again with the new pictures, at most a few times.
 * See docs/xroga/video-intelligence/RFC-BOUNDED-INSPECTION.md.
 */
import { videoLimits } from './limits';
import { readVideoRequests, type MakeRequest, type VideoRequest } from './requests';

export function describeRequest(request: VideoRequest): string {
  if (request.tool === 'compare') return `comparing ${request.a.video} and ${request.b.video}`;
  if (request.tool === 'find') return `looking through ${request.in.join(', ')} for ${request.copies ? 'copies' : request.sort ? request.sort.join(', ') : request.like ? `pictures like ${request.like}` : request.words!.join(', ')}`;
  if (request.tool === 'footage') return `finding real ${request.kind === 'photo' ? 'photos' : 'film'} of ${request.find.join(', ')}`;
  if (request.tool === 'see') return `looking for ${request.want.join(' and ')} in ${request.video}`;
  if (request.tool === 'watch') return `counting what moves in ${request.video}`;
  if (request.tool === 'transcript') return `listening to ${request.video}`;
  if (request.tool === 'window') return `looking through ${request.video} from ${Math.floor(request.start)}s to ${Math.ceil(request.end)}s`;
  if (request.tool === 'zoom') return `zooming into ${request.video} at ${request.at.toFixed(1)}s`;
  return `opening frames of ${request.video}`;
}

export async function continueInspection<Answer extends { response?: string }, Attachment, Made extends { name: string } = never>(first: Answer, deps: {
  look: (requests: VideoRequest[]) => Promise<{ attachments: Attachment[]; notes: string[]; files?: Made[] }>;
  /** Makes the files an answer asked for. */
  make?: (edits: MakeRequest[]) => Promise<{ files: Made[]; failed: string[] }>;
  ask: (followUp: { note: string; attachments: Attachment[] }) => Promise<Answer>;
  onLooking?: (text: string) => void;
  signal?: AbortSignal;
}): Promise<Answer & { madeFiles?: Made[] }> {
  let answer = first;
  const seen: string[] = [], files: Made[] = [];
  let gathered: Attachment[] = [];
  const done = (response: string | undefined) => ({ ...answer, response, ...(files.length ? { madeFiles: files } : {}) });
  for (let round = 1; ; round += 1) {
    const { requests, edits, refused, text } = readVideoRequests(answer.response ?? '');
    if (deps.signal?.aborted) return done(text || answer.response);
    const failed = refused.map(reason => `A file was not made: ${reason}.`);
    if (edits.length && deps.make) {
      const made = await deps.make(edits);
      files.push(...made.files);
      failed.push(...made.failed.map(reason => `Not made: ${reason}`));
    }
    // Everything asked for is there and checked: the answer ends here, without another call to the assistant.
    if (!requests.length && !failed.length) return done(text || (files.length ? 'Here is your file.' : answer.response));
    if (round > videoLimits.rounds) {
      return done([text, ...failed].filter(Boolean).join('\n\n') || 'I looked at the video several times but could not finish. Ask about one moment or one part of the screen and I will look there.');
    }
    if (requests.length) {
      deps.onLooking?.(`Looking closer: ${requests.map(describeRequest).join(', ')}…`);
      const evidence = await deps.look(requests);
      seen.push(...evidence.notes);
      files.push(...evidence.files ?? []);
      gathered = [...evidence.attachments, ...gathered];
    }
    const last = round === videoLimits.rounds;
    answer = await deps.ask({
      attachments: gathered,
      note: [`Video inspection round ${round} of ${videoLimits.rounds}.${requests.length ? ' The pictures you asked for are attached.' : ''}`, ...seen, ...failed,
        ...(files.length ? [`Already made and shown to the person: ${files.map(file => file.name).join(', ')}. Do not make these again.`] : []),
        failed.length ? 'If the reason can be corrected, ask again with the correction. Otherwise tell the person plainly what could not be made and why; never say a file exists that is not listed as made.' : '',
        last ? 'This was the last round: answer now from what you have seen.' : 'Answer now if you have seen enough, otherwise ask again.'].filter(Boolean).join('\n'),
    });
  }
}
