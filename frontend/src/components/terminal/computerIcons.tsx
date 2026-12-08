/** Xroga's icons for the computer connection and what full access covers. */
import type { ReactNode, SVGProps } from 'react';

function Mark({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {children}
    </svg>
  );
}

/** A screen with the connection point that lights up when Xroga reaches it. */
export const ComputerMark = (props: SVGProps<SVGSVGElement>) => (
  <Mark {...props}><rect x="3" y="4" width="18" height="12.5" rx="3.5" /><path d="M8.5 20.5h7" /><circle cx="12" cy="10.25" r="1.9" fill="currentColor" stroke="none" /></Mark>
);

export const FolderMark = (props: SVGProps<SVGSVGElement>) => (
  <Mark {...props}><path d="M3 9.5V8a3 3 0 0 1 3-3h2.6c.8 0 1.5.3 2 .9l1 1.1H18a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3Z" /><path d="M7.5 13.5h5" /></Mark>
);

export const CommandMark = (props: SVGProps<SVGSVGElement>) => (
  <Mark {...props}><path d="M5 7.5 9.5 12 5 16.5" strokeWidth="2.2" /><path d="M12.5 17h6.5" strokeWidth="2.2" /></Mark>
);

export const ReachMark = (props: SVGProps<SVGSVGElement>) => (
  <Mark {...props}><circle cx="12" cy="12" r="3" /><ellipse cx="12" cy="12" rx="9.5" ry="4.6" transform="rotate(-35 12 12)" /><circle cx="19.6" cy="6.6" r="1.7" fill="currentColor" stroke="none" /></Mark>
);

export const LeaveMark = (props: SVGProps<SVGSVGElement>) => (
  <Mark {...props}><path d="M12 3.5v7" /><path d="M7.3 6.6a8 8 0 1 0 9.4 0" /></Mark>
);
