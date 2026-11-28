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
