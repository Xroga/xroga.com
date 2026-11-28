# Open-source video capability evaluation (29 November 2026)

## Method and its limits

Ten repositories were cloned shallow and read, not run: no third-party code was installed or executed.
The files read were the skill instructions, tool schemas and the core processing sources named below,
plus each licence and dependency manifest. This is not a line-by-line audit of every file; large parts
(marketing pages, vendored libraries, unrelated capabilities, benchmarks) were not read.

## What Xroga already had

Image and document attachments sent inside the authenticated chat request, a vision-capable model route,
a free speech transcription route, document downloads, and (from the previous change) a fixed 12-frame
sample of an attached video. There was no scene detection, timeline, closer look, zoom, comparison,
motion timing or reuse.

## Constraint that decided the design

Production has no FFmpeg, Python or media storage (`Dockerfile.api` states the video stack was removed),
and the owner asked that videos be read, not saved. A browser already decodes MP4 and WebM, so the useful
**algorithms and skill instructions** were ported to TypeScript that runs on the user's device. No
repository could be dropped in as it is: each is a local command-line or MCP tool that expects a shell,
a file system and mostly FFmpeg or Python.

## Candidates

| Repository (commit read) | Licence | Needs | Paid service | Decision |
| --- | --- | --- | --- | --- |
| bradautomates/claude-video (`03ceb42`) | MIT | Python, FFmpeg, yt-dlp | Optional Gemini, Groq, OpenAI | **Adapted**: time parsing, even sampling that keeps both ends, bounded frame budgets, coarse-then-focused workflow |
| HUANGCHIHHUNGLeo/claude-real-video (`951f5b3`) | MIT | Python, Pillow, FFmpeg | None required | **Adapted**: two-channel change measure and sliding-window de-duplication, adaptive scene detection, contact sheets, untrusted-content rule |
| jordanrendric/claude-video-vision (`4a4f990`) | MIT | Node, FFmpeg | Optional Gemini, OpenAI | **Adapted**: skill workflow (overview, then segments, then detail; never re-request frames) |
| vishalguptax/media-context-mcp (`2cc68be`) | Apache-2.0 | Node, FFmpeg, Tesseract, Whisper | None | **Idea adopted**: dense strip over a narrow window with crop, bounded input schema. No code copied |
| ZhuXinAI/sidesight (`7537348`) | MIT | Node, sharp, FFmpeg, a vision provider | Provider key | **Adapted**: normalised crop regions with validation, zoom from the original frame. Provider layer unnecessary |
| taoufik123-collab/claude-watch (`7711231`) | MIT | Python, FFmpeg, yt-dlp | Optional Groq, OpenAI | **Adapted**: shot pacing figures. Note-vault export is irrelevant |
| tlq5l/agentic-video (`eef496a`) | MIT | Python, local speech models | Optional hosted keys | **Idea adopted**: motion profile from frame-to-frame change, with an overview-then-zoom order. Its counting and benchmark tooling is out of scope |
| justjoehere/Video-watch-skill (`958b30c`) | MIT | Python, PySceneDetect, Tesseract, model keys | Model keys for answers | **Idea adopted**: escalation ladder (dense resample, then zoom, then the model). OCR crop loop not ported |
| opus-pro/video-perception (`c191acc`) | MIT | Rust CLI, Python tools | Gemini or DeepSeek keys for perception | Reference only: signal schema; provider tools add cost and a native binary |
| QwenLM/Qwen-MM-Plugins (`eea0161`) | Apache-2.0 | Python, hosted Qwen models, search keys | Yes for most video capabilities | Reference only: long-video memory needs paid embeddings; editing and generation are out of scope |

Also seen in search and not cloned: awesome-list collections and video **creation** skills, which do not
read video.

## Licence compatibility

MIT and Apache-2.0 both allow this use. Code adapted from MIT projects carries their notices in
`THIRD_PARTY_NOTICES.md`. Nothing was copied from the Apache-2.0 projects. No dependency was added.

## Deliberately not taken

- **yt-dlp / URL download**: fetching arbitrary video links needs server egress controls that this change
  does not add.
- **FFmpeg on the server or in WebAssembly**: not needed for browser-decodable files; adds tens of
  megabytes and infrastructure.
- **Local OCR (Tesseract)**: needs WebAssembly and language files the page security policy does not serve.
  The vision model reads enlarged crops instead. On-screen text is therefore not searchable offline.
- **Embeddings or a vector index** for visual search: no existing system provides them here.
- **Paid video-understanding APIs**: none added; the configured model stays the only reasoning engine.
