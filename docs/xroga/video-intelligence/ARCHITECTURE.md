# Video inspection in the Workspace

## Flow

1. The message box accepts videos (`TerminalChatBar` → `videoSession.add`). `VideoShelf` shows each one:
   waiting, reading with progress, ready with length and scene count, failed with a reason, stop, retry.
2. The browser reads each video (`lib/video/engine.ts`): length and size, bounded coarse sampling, shot
   starts, motion spans, distinct key frames, a thumbnail. Two videos are read at a time.
3. On send, the existing chat request carries a text index (`xroga-video-index.txt`) and labelled contact
   sheets, plus the user's other files. The message lists the videos above it.
4. The API adds the inspection instructions (`videoInspectionSkill.ts`) only when that index is present.
5. The answer may ask to look closer with one `xroga-video` block. The browser validates it, reads the
   frames from the local file and sends the same chat request again, at most three times
   ([RFC](RFC-BOUNDED-INSPECTION.md)).
6. A later question that mentions the video reuses the same index and can look closer again.

## Tools the assistant can call

| Request | Covers | Bounds |
| --- | --- | --- |
| overview (automatic) | probe, scenes, contact sheets, thumbnails, batch status | 180 samples (60 in a batch), 36 key frames |
| `frames` | exact timestamps | 6 per request |
| `window` | dense range, animation timing, estimated easing, optional crop | 20 s, 30 per second, 120 samples, 16 shown |
| `zoom` | crop and enlarge from the original frame, small text, icons, spacing | up to 6 times, 1280 px |
| `compare` | two moments or two videos with differences marked | one pair per request |
| `transcript` | speech with time ranges, word search | 30 min, 200 MB, 60 s pieces |

Up to 6 requests per round and 3 rounds per answer. All limits are in `lib/video/limits.ts`.

## Reuse and storage

Indexes and speech are kept in memory for the open tab, keyed by file size and a hash of its first and
last 64 KB, so the same file is read once. Nothing is written to a server, database or disk. Reloading the
page forgets the videos; attach them again to continue.

## Cost and performance

- Deterministic work (sampling, scenes, crops, comparisons, motion) runs on the user's device at no cost.
- One message carries at most 25 files and about 9 MB. One video gets up to three overview sheets; many
  videos share sheets, four to a picture.
- Each closer look is one more model call with the same usage reservation and settlement as any answer, so
  a video answer can cost up to four calls.
- Speech uses the existing free transcription route, one request per spoken minute, only when the question
  is about speech or the assistant asks, and automatically for at most three videos.
- Measured in headless Chromium on the development PC with generated clips: a 20 second 960x540 video read
  in about 2.7 s; 25 short videos in about 3.3 s. Real recordings are larger and slower.

## Security

- No server-side media processing, no commands, no file paths and no URL downloads were added.
- A model request can only read frames or speech of videos attached in this conversation. Unknown tools,
  identifiers, out-of-range values and extra requests are dropped (`lib/video/requests.ts`).
- Text and speech inside a video are labelled untrusted; the instructions forbid following them. A hostile
  video can at most cause further bounded looks at the same videos.
- Size (512 MB), length (3 h), count (25), wait and sample limits bound resource use. Decoding hostile
  media is done by the browser's own sandboxed decoder.
- Frames travel only inside the authenticated chat request to the configured model, as images already did.

## Known limits

- Formats the browser cannot decode (for example many HEVC, AVI or MKV files) are reported as unreadable.
- Moments between samples are unseen until the assistant opens that range. Very short flashes in long
  videos can be missed by the overview.
- Animation length and easing are estimates; the slow end of an easing curve is easily under-measured.
- No offline OCR or visual embedding search. Speaker names and non-speech sounds are not identified.
- Reading speech decodes the whole sound track in memory.
- Videos are read on the user's device, so a slow phone is slower, and a background tab may pause reading.
- Closer looks happen in chat answers. A request that starts a software build receives the overview pictures only.

## Deployment

Release the website and the API together: the API adds the instructions, the website does the reading.
No schema, secret, environment or infrastructure change. Roll back by returning API traffic to the earlier
revision and promoting the earlier website deployment; an old website with the new API, or the reverse,
still answers, without closer looks.
