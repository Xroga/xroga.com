"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, Plug } from "lucide-react";
import { xrogaConnect } from "@/lib/xrogaConnect";

/** One app the reader can connect from the answer: its real logo and name, and a button that opens its own sign-in. */
function ConnectApp({ slug }: { slug: string }) {
  const [app, setApp] = useState<{ name: string; logo?: string }>();
  const [state, setState] = useState<"ready" | "opening" | "connected">("ready");
  const [problem, setProblem] = useState("");

  const check = useCallback(async () => {
    const { sessionId } = await xrogaConnect.session();
    const { toolkits } = await xrogaConnect.toolkits(sessionId, { toolkits: [slug] });
    if (toolkits.some(item => item.toolkit === slug && item.connected)) setState("connected");
  }, [slug]);

  useEffect(() => {
    let shown = true;
    void xrogaConnect.catalogToolkit(slug).then(found => { if (shown) setApp(found.toolkit); }).catch(() => undefined);
    void check().catch(() => undefined);
    // Coming back from the app's sign-in window shows the new state without a reload.
    const back = () => void check().catch(() => undefined);
    window.addEventListener("focus", back);
    return () => { shown = false; window.removeEventListener("focus", back); };
  }, [slug, check]);

  const connect = async () => {
    // Opened before any waiting, or the browser blocks it.
    const popup = window.open("", "xroga-connect", "width=600,height=760,resizable=yes,scrollbars=yes");
    setState("opening");
    setProblem("");
    try {
      const { sessionId } = await xrogaConnect.session();
      const { redirectUrl } = await xrogaConnect.link(sessionId, slug);
      if (!/^https:\/\//i.test(redirectUrl)) throw new Error("No sign-in page was returned.");
      if (popup) { popup.location.href = redirectUrl; popup.focus(); } else window.location.href = redirectUrl;
    } catch (error) {
      popup?.close();
      setProblem(error instanceof Error ? error.message : "Could not start the connection.");
    }
    setState(current => current === "opening" ? "ready" : current);
  };

  const name = app?.name ?? slug.replace(/[_-]+/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
  return (
    <li>
      {app?.logo ? <img src={app.logo} alt="" width={28} height={28} referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} />
        : <Plug size={22} aria-hidden="true" />}
      <strong>{name}</strong>
      {state === "connected" ? <span className="xv-connected"><Check size={14} aria-hidden="true" />Connected</span>
        : <button type="button" disabled={state === "opening"} onClick={() => void connect()}>{state === "opening" ? "Opening…" : "Connect"}</button>}
      {problem ? <small role="alert">{problem}</small> : null}
    </li>
  );
}

// The same form the integrations screen uses, loaded only when someone opens it.
const CustomMcpForm = React.lazy(() => import("@/components/integrations/CustomMcpManager").then(module => ({ default: module.CustomMcpCreateForm })));

/** The reader's own MCP server, added without leaving the chat. Keys are typed in its sign-in window, never in a message. */
function CustomServer() {
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState("");
  return (
    <li>
      <Plug size={22} aria-hidden="true" />
      <strong>Your own MCP server</strong>
      {added ? <ConnectedMark /> : <button type="button" aria-expanded={open} onClick={() => setOpen(current => !current)}>{open ? "Close" : "Add"}</button>}
      {open && !added ? <div className="xv-connect-form"><React.Suspense fallback={<small>Loading…</small>}><CustomMcpForm onCreated={setAdded} /></React.Suspense></div> : null}
      {added ? <small><a href={"/dashboard/integrations/" + encodeURIComponent(added)}>Open it to check its tools</a></small> : null}
    </li>
  );
}

function ConnectedMark() {
  return <span className="xv-connected"><Check size={14} aria-hidden="true" />Added</span>;
}

export function ConnectApps({ apps }: { apps: string[] }) {
  return <ul className="xv-connect">{apps.map(slug => slug === "custom-mcp" ? <CustomServer key={slug} /> : <ConnectApp key={slug} slug={slug} />)}</ul>;
}
