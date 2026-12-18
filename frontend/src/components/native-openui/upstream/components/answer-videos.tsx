"use client";

import type { VideoItem } from "@/lib/answerBlocks";
import { ExternalLink, Play, Search, Star } from "lucide-react";
import React, { useState } from "react";

/** Published videos, played inside the answer. The player loads only after the reader presses play. */
export function AnswerVideos({ items }: { items: VideoItem[] }) {
  const [playing, setPlaying] = useState("");
  return (
    <div className="xv-videos" data-count={Math.min(items.length, 2)}>
      {items.map(item => <figure key={item.url} dir="auto">
        {!item.id ? <a className="xv-video-search" href={item.url} target="_blank" rel="noopener noreferrer"><Search size={18} aria-hidden="true" />Search videos on YouTube</a>
          : playing === item.id ? <iframe title={item.title} src={"https://www.youtube-nocookie.com/embed/" + item.id + "?autoplay=1&rel=0"}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          : <button type="button" className="xv-video-play" aria-label={"Play " + item.title} onClick={() => setPlaying(item.id!)}>
              <img src={"https://i.ytimg.com/vi/" + item.id + "/hqdefault.jpg"} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
                onError={event => { event.currentTarget.hidden = true; }} />
              <span aria-hidden="true"><Play size={22} fill="currentColor" /></span>
            </button>}
        <figcaption>
          {item.priority ? <span className="xv-video-priority" data-priority={item.priority}><Star size={12} aria-hidden="true" />{item.tag ?? null}</span> : null}
          <strong>{item.title}</strong>
          {item.caption && item.caption !== item.title ? <small>{item.caption}</small> : null}
          {item.id ? <a href={item.url} target="_blank" rel="noopener noreferrer">YouTube<ExternalLink size={12} aria-hidden="true" /></a> : null}
        </figcaption>
      </figure>)}
    </div>
  );
}
