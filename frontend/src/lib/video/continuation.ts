/**
 * The bounded way back to the video inside one chat answer: when the answer asks to look closer,
 * the same chat request is sent again with the new pictures, at most a few times.
 * See docs/xroga/video-intelligence/RFC-BOUNDED-INSPECTION.md.
 */
import { videoLimits } from './limits';
import { readVideoRequests, type VideoRequest } from './requests';

export function describeRequest(request: VideoRequest): string {
  if (request.tool === 'compare') return `comparing ${request.a.video} and ${request.b.video}`;
  if (request.tool === 'transcript') return `listening to ${request.video}`;
  if (request.tool === 'window') return `looking through ${request.video} from ${Math.floor(request.start)}s to ${Math.ceil(request.end)}s`;
  if (request.tool === 'zoom') return `zooming into ${request.video} at ${request.at.toFixed(1)}s`;
  return `opening frames of ${request.video}`;
}

export async function continueInspection<Answer extends { response?: string }, Attachment>(first: Answer, deps: {
  look: (requests: VideoRequest[]) => Promise<{ attachments: Attachment[]; notes: string[] }>;
  ask: (followUp: { note: string; attachments: Attachment[] }) => Promise<Answer>;
  onLooking?: (text: string) => void;
  signal?: AbortSignal;
}): Promise<Answer> {
  let answer = first;
  const seen: string[] = [];
  let gathered: Attachment[] = [];
  for (let round = 1; ; round += 1) {
    const { requests, text } = readVideoRequests(answer.response ?? '');
    if (!requests.length || round > videoLimits.rounds || deps.signal?.aborted) {
      return { ...answer, response: text || (requests.length ? 'I looked at the video several times but could not finish. Ask about one moment or one part of the screen and I will look there.' : answer.response) };
    }
    deps.onLooking?.(`Looking closer: ${requests.map(describeRequest).join(', ')}…`);
    const evidence = await deps.look(requests);
    seen.push(...evidence.notes);
    gathered = [...evidence.attachments, ...gathered];
    const last = round === videoLimits.rounds;
    answer = await deps.ask({
      attachments: gathered,
      note: `Video inspection round ${round} of ${videoLimits.rounds}. The pictures you asked for are attached.\n${seen.join('\n')}\n${last ? 'This was the last round: answer now from what you have seen.' : 'Answer now if you have seen enough, otherwise ask again.'}`,
    });
  }
}
