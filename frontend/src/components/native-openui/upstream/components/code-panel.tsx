"use client";

import { Check, Code2, Copy, Download, PenLine, Play } from "lucide-react";
import { needsRunFrame, PREVIEW_SANDBOX, previewDocument, RUN_FRAME, runnableKind, showsPage } from "@/lib/runPreview";
import { codeFile } from "@/lib/codeFile";
import { flowSteps } from "@/lib/flowSteps";
import { answerBlock, DRAWN_BLOCKS, drawnFence, readableBlockLines } from "@/lib/answerBlocks";
import { offeredOnly } from "@/lib/offeredPictures";
import { IN_EXTENSION } from "@/lib/surface";
import { AnswerBlockView, FlowRows } from "./answer-blocks";
import { MarkdownBlocks } from "./markdown";
import React, { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from "react";
import type { HighlightedToken } from "@/lib/codeHighlight";
import { checkable, codeNotes } from "@/lib/codeNotes";
import { isPresentationLanguage } from "@/lib/publicAnswerText";

/** 3D models written in an answer. Loaded only when an answer holds one. */
const ModelCard = lazy(() => import("@/components/terminal/ModelCard"));
/** The counted result of a test between versions. */
const TestCard = lazy(() => import("@/components/terminal/TestCard"));

const languageLabels: Record<string, string> = {
  py: "Python", python: "Python",
  js: "JavaScript", javascript: "JavaScript",
  ts: "TypeScript", typescript: "TypeScript",
  sh: "Shell", shell: "Shell", bash: "Bash",
  powershell: "PowerShell", ps1: "PowerShell",
  json: "JSON", sql: "SQL", html: "HTML", css: "CSS",
  md: "Markdown", markdown: "Markdown",
  text: "Plain text", plaintext: "Plain text", txt: "Plain text",
};

export function CodePanel(written: { code: string; language?: string; file?: string; inProject?: boolean }) {
  if (written.language?.toLowerCase() === "model3d") return <Suspense fallback={null}><ModelCard code={written.code} /></Suspense>;
  if (written.language?.toLowerCase() === "abtest") return <Suspense fallback={null}><TestCard code={written.code} /></Suspense>;
  return <WrittenCode {...written} />;
}

/** A guest's page asks nothing: the lists are looked up for signed-in people only. */
async function askAboutPackages(code: string, language?: string, file?: string): Promise<string[]> {
  const { packagesInCode, packageNotes } = await import("@/lib/packageNotes");
  const packages = packagesInCode(code, language, file);
  if (!packages.length) return [];
  const { apiFetch, getAccessToken } = await import("@/lib/api");
  if (!await getAccessToken()) return [];
  return packageNotes(packages, wanted => apiFetch("/api/browser-builder/packages", { method: "POST", body: JSON.stringify({ packages: wanted }) }));
}

function WrittenCode(written: { code: string; language?: string; file?: string; inProject?: boolean }) {
  const { code, language } = drawnFence(written.code, written.language);
  const [copied, setCopied] = useState(false);
  const key = language?.toLowerCase() ?? "";
  // A whole web page opens as the page itself; its code is one click away.
  // It opens once it is whole; until then a half-written page is not drawn again and again.
  const [running, setRunning] = useState<boolean>();
  const whole = key === "html" && /^\s*(?:<!doctype html|<html)/i.test(code) && /<\/html>\s*$/i.test(code);
  // A long file is a card with its name and size; its lines are one click away.
  const [shown, setShown] = useState(false);
  // Several lines of plain writing, such as a message to send, read as writing rather than code.
  const sendable = key === "writing" || key === "prompt";
  // Ordinary words in a text fence, even one short line such as a title, are writing the reader will paste, never code.
  const words = code.trim().split(/\s+/);
  const plainWords = words.length >= 4 && !/[{};$<>|`\\=]/.test(code) && words.every(word => !/^-\S|^[./~]\S|\/\//.test(word));
  const prose = ["text", "plaintext", "txt", "message", "email"].includes(key) && (code.trim().includes("\n") || code.trim().length > 90 || plainWords)
    // A fence with no name that holds ordinary sentences is still words to paste, never code.
    || key === "" && plainWords && /[a-z]{3,} [a-z]{2,}/i.test(code);
  const writing = sendable || prose;
  // A document with headings, tables or code inside is shown formatted; it is still copied exactly as written.
  const formatted = (sendable || key === "message" || key === "email") && /^(?:#{1,4} |\|.+\|\s*$|\x60{3})/m.test(code)
    || prose && /^#{2,4} /m.test(code);
  const label = writing ? "Writing" : Object.hasOwn(languageLabels, key) ? languageLabels[key] : language || "Code";
  const copyLabel = label === "Plain text" || writing ? "Copy text" : "Copy code";
  const internal = isPresentationLanguage(language);
  const [highlight, setHighlight] = useState<{ code: string; language?: string; lines: HighlightedToken[][] }>();
  useEffect(() => {
    if (!language || internal) return;
    let current = true;
    void import("@/lib/codeHighlight").then(module => module.highlightCode(code, language)).then(lines => {
      if (current && lines) setHighlight({ code, language, lines });
    }).catch(() => {});
    return () => { current = false; };
  }, [code, internal, language]);
  const [notes, setNotes] = useState<{ code: string; list: string[] }>();
  useEffect(() => {
    if (!language || internal || !checkable(language)) return;
    let current = true;
    // Code still being written changes many times a second; it is checked once it stands still.
    const wait = setTimeout(() => void codeNotes(code, language).then(list => { if (current) setNotes({ code, list }); }).catch(() => {}), 900);
    return () => { current = false; clearTimeout(wait); };
  }, [code, internal, language]);
  // Packages named here are looked up in the public lists once the block is in view, so nothing is asked for code nobody reads.
  const box = useRef<HTMLDivElement>(null);
  const [packages, setPackages] = useState<{ code: string; list: string[] }>();
  useEffect(() => {
    const element = box.current;
    if (!element || internal || IN_EXTENSION || written.inProject || typeof IntersectionObserver === "undefined") return;
    let current = true, wait: ReturnType<typeof setTimeout> | undefined;
    const seen = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) { clearTimeout(wait); return; }
      wait = setTimeout(() => { seen.disconnect(); void askAboutPackages(code, language, written.file).then(list => { if (current && list.length) setPackages({ code, list }); }).catch(() => {}); }, 900);
    });
    seen.observe(element);
    return () => { current = false; clearTimeout(wait); seen.disconnect(); };
  }, [code, internal, language, written.file, written.inProject]);
  if (internal) return null;
  const colored = highlight?.code === code && highlight.language === language ? highlight.lines : undefined;
  const copy = () =>
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }).catch(() => {});
  const download = () => {
    const file = codeFile(code, language);
    const url = URL.createObjectURL(new Blob([file.content], { type: file.type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const steps = key === "flow" ? flowSteps(code) : [];
  // Picture addresses are shown only when the server offered them outside the answer text.
  const block = offeredOnly(answerBlock(key, code));
  const drawn = steps.length ? <FlowRows steps={steps} /> : block ? <AnswerBlockView block={block} /> : undefined;
  // Pictures not yet resolved by the server show nothing rather than their placeholder lines.
  if (key === "pictures" && !block) return null;
  // A build is a whole answer, not a block: the block's box would strip its bullets, spacing and type.
  if (block?.kind === "xroga-build") return <div className="xv-build-answer">{drawn}</div>;
  if (drawn) return (
    <figure className={block ? "xv-block" : "xv-flow"} aria-label={block ? block.kind : "Flow"}>
      {drawn}
      {key === "pictures" ? null : <button type="button" onClick={copy} aria-label={block ? "Copy block" : "Copy flow"}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy"}</button>}
    </figure>
  );
  // A drawn block that cannot be drawn is read as plain lines. The reader never sees its notation.
  if (DRAWN_BLOCKS.has(key)) return <ul className="xv-plain-block">{readableBlockLines(code).map((line, i) => <li key={i} dir="auto">{line}</li>)}</ul>;
  // One file of several cannot run alone; the answer runs them together.
  const runs = writing || IN_EXTENSION || written.inProject ? null : runnableKind(code, language);
  const open = Boolean(runs) && (running ?? whole);
  const lineCount = code.split("\n").length;
  const folded = !writing && !formatted && lineCount > 30 && !shown;
  const runLabel = runs && showsPage(runs) ? "Preview" : "Run";
  return (
    <div ref={box} className={writing ? "iui-codeblock xv-writing" : "iui-codeblock"}>
      <div className="iui-codeblock-head">
        <span className="iui-codeblock-language">{writing ? <PenLine size={15} aria-hidden="true" /> : <Code2 size={15} aria-hidden="true" />}{written.file ?? label}</span>
        <span className="iui-codeblock-actions">
          {runs ? <button type="button" onClick={() => { setRunning(!open); if (open) setShown(true); }} aria-label={open ? "Show code" : "Run code"} aria-pressed={open}>
            {open ? <Code2 size={14} /> : <Play size={14} />}
            {open ? "Code" : runLabel}
          </button> : null}
          <button type="button" onClick={download} aria-label="Download file">
            <Download size={14} />
            Download
          </button>
          <button type="button" onClick={copy} aria-label={copyLabel}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Copied" : copyLabel}
          </button>
        </span>
      </div>
      {open ? null : formatted ? <div className="xv-writing-body" dir="auto"><MarkdownBlocks text={code} /></div> : folded ? <button type="button" className="xv-code-folded" onClick={() => setShown(true)}>Show code · {lineCount} lines</button> : <pre tabIndex={0} role="group" aria-label="Code block">
        <code className={language && /^[\w+#.-]+$/.test(language) ? "language-" + language : undefined}>{colored ? colored.map((line, i) => (
          <span key={i}>{line.map((token, j) => <span key={j} className="iui-code-token" style={{
            "--iui-code-light": token.light, "--iui-code-dark": token.dark,
          } as CSSProperties}>{token.content}</span>)}{i < colored.length - 1 ? "\n" : null}</span>
        )) : code}</code>
      </pre>}
      {runs && open ? needsRunFrame(runs)
        ? <iframe allow="clipboard-write" key={code} className="xv-run-preview" data-output={showsPage(runs) ? undefined : ""} title="Preview of this code" sandbox={PREVIEW_SANDBOX} referrerPolicy="no-referrer" src={RUN_FRAME}
            onLoad={event => event.currentTarget.contentWindow?.postMessage({ xrogaRun: previewDocument(code, runs) }, "*")} />
        : <iframe allow="clipboard-write" className="xv-run-preview" data-output={showsPage(runs) ? undefined : ""} title="Preview of this code" sandbox={PREVIEW_SANDBOX} referrerPolicy="no-referrer" srcDoc={previewDocument(code, runs)} /> : null}
      {!open && notes?.code === code && notes.list.length ? <details className="xv-code-notes"><summary>{notes.list.length === 1 ? "1 weak place in this code" : notes.list.length + " weak places in this code"}</summary><ul>{notes.list.map(note => <li key={note}>{note}</li>)}</ul></details> : null}
      {!open && packages?.code === code ? <details className="xv-code-notes"><summary>{packages.list.length === 1 ? "1 thing to know before you install" : packages.list.length + " things to know before you install"}</summary><ul>{packages.list.map(note => <li key={note} dir="auto">{note}</li>)}</ul></details> : null}
    </div>
  );
}
