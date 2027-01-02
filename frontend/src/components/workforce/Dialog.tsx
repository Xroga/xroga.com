"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./workforce.module.css";

/** A side panel drawn on the body, so the app's header and dock can never cover it. */
export function Dialog({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const close = useRef<HTMLButtonElement>(null);
  const done = useRef(onClose);
  done.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") done.current(); };
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); before?.focus?.(); };
  }, []);
  return createPortal(
    <div className={`${styles.root} ${styles.overlay}`} onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={label} className={styles.panel} onClick={(e) => e.stopPropagation()}>
        <button ref={close} className={styles.close} onClick={onClose}>Close</button>
        {children}
      </div>
    </div>,
    document.body,
  );
}
