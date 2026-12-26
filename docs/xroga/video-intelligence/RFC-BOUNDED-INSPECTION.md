# RFC: bounded inspection continuation inside one chat answer

Status: proposed with the implementation, 29 November 2026. Covers invariant INV-02.

## Problem

Looking at a video well needs a second look chosen after the first. The chat answer is one model call, and
the video exists only in the user's browser.

## Decision

No new orchestrator, scheduler, queue or server loop. Inside the existing send path of the Workspace chat,
when an answer contains a valid `xroga-video` block, the browser reads the requested frames and repeats the
same `/api/phase1/chat` request with them. Each repeat passes through the same authentication, planning
contract, usage reservation and settlement. At most three repeats; stopping the answer stops them.

## Callers and alternatives

Only `TerminalChatContext` calls `continueInspection`, and only when the message carries the video index.
A server tool loop was rejected: the server does not hold the video, and storing it was not wanted.
Sending every frame up front was rejected for cost and request size.

## Migration and rollback

Additive. Removing the call returns to single answers; a leftover request block is removed from the text.

## Addition, 23 December 2026: files made from attached media

The same block may hold `edit` requests. The browser checks each one strictly and makes the file on the person's
device (`frontend/src/lib/video/render.ts`). This adds no server route, queue or loop and stays inside the same three
repeats. When every file was made and checked, the answer ends without another request. A file that could not be made
goes back to the assistant with its reason, and is never described as made. The picture index
(`xroga-picture-index.txt`) turns the same path on for a request to change a picture.

## Addition, 23 December 2026: `watch`, and files made from nothing

The block may also hold `watch`: the browser measures movement in a stretch of an attached video and returns the
figures with the next repeat, and shows the person a heat picture and a table. It uses the same three repeats. When a
person clearly asks for a new video, GIF, picture or music and attached nothing, an empty picture index turns the same
path on; no other message carries it. No server route, queue or loop was added.

## Addition, 24 December 2026: designs, codes, speech and seeing

The block may also hold `design`, `picture`, `code`, `speak` and `split`, made on the device like an edit, and `see`,
answered like a look. The same three repeats apply. The picture index now also lists the conversation's designs, after an
answer that made one or when the message asks for a change. A clear request for a poster, picture, code or voice turns
the path on; a request for an app or page does not. No server route, queue or loop was added.
