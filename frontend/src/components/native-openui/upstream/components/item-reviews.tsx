"use client";

import { ModernResponseText } from "@/components/terminal/ReasoningAndFollowUps";
import type { AnswerSource } from "@/lib/answerSources";
import { rememberPictures } from "@/lib/offeredPictures";
import { runLightLaneChat } from "@/lib/runLightLaneChat";
import React, { useEffect, useState } from "react";

type Read = { text: string; sources?: Array<AnswerSource & { source: string }> };
/** Reviews already read while the page is open, so reopening an item costs nothing. */
const read = new Map<string, Read>();

export const reviewQuestion = (title: string) =>
  `What should I know about ${title}, and what are people saying about it? Search recent reviews and user opinions from several different websites. Answer briefly: two or three sentences on what to know, then for five to ten reviewers or users give the website, whether it is positive, mixed or negative, and one line on what they said. No pictures, no item cards.`;

/** "What to know" and "What people are saying", read through the same answer service as any question. */
export default function ItemReviews({ title }: { title: string }) {
  const [shown, setShown] = useState<Read | undefined>(read.get(title));
  const [problem, setProblem] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (read.has(title)) { setShown(read.get(title)); return; }
    const controller = new AbortController();
    setProblem(false);
    runLightLaneChat({ prompt: reviewQuestion(title), history: [], signal: controller.signal, onPartial: text => setShown({ text }) })
      .then(result => {
        if (controller.signal.aborted) return;
        rememberPictures((result as { pictureUrls?: unknown }).pictureUrls);
        const done = { text: result.response, sources: result.webSources as Read["sources"] };
        read.set(title, done);
        setShown(done);
      })
      .catch(() => { if (!controller.signal.aborted) setProblem(true); });
    return () => controller.abort();
  }, [title, attempt]);
  if (problem) return <p className="xv-item-wait">Reviews could not be read. <button type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button></p>;
  return <section className="xv-item-reviews" aria-live="polite">
    <strong>What people are saying</strong>
    {shown?.text ? <ModernResponseText content={shown.text} sources={shown.sources as never} streaming={!shown.sources && !read.has(title)} />
      : <p className="xv-item-wait">Searching reviews…</p>}
  </section>;
}
