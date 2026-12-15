"use client";

import { Download, FolderCode, Play, Square } from "lucide-react";
import React, { useState } from "react";
import { PreviewProblem } from "@/components/terminal/PreviewProblem";
import { projectPage, type AnswerFiles } from "@/lib/answerProject";
import { downloadProject } from "@/lib/projectZip";
import { PREVIEW_SANDBOX, RUN_FRAME } from "@/lib/runPreview";

/** The files of one answer, run together: a single block of a project cannot run by itself. */
export function AnswerProject({ files }: { files: AnswerFiles }) {
  const [open, setOpen] = useState(false);
  const page = projectPage(files, "preview");
  const names = Object.keys(files);
  return (
    <div className="xv-project">
      <div className="xv-project-head">
        <FolderCode size={18} aria-hidden="true" />
        <span><strong>{names.length} files in this answer</strong>{page ? "Run them together right here" : "Download them with their folders"}</span>
        <button type="button" data-quiet onClick={() => void downloadProject("project", names.map((path) => ({ path, content: files[path]! })))}><Download size={14} />ZIP</button>
        {page ? <button type="button" onClick={() => setOpen(value => !value)} aria-pressed={open}>{open ? <Square size={14} /> : <Play size={14} />}{open ? "Close" : "Run"}</button> : null}
      </div>
      {page && open ? <div className="xv-project-run">
        <PreviewProblem key={page} />
        <iframe allow="clipboard-write" title="The project running" sandbox={PREVIEW_SANDBOX} referrerPolicy="no-referrer" src={RUN_FRAME}
          onLoad={event => event.currentTarget.contentWindow?.postMessage({ xrogaRun: page }, "*")} />
      </div> : null}
    </div>
  );
}
