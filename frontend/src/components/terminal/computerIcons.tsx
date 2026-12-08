/**
 * Xroga's own icons for permission and computer access: one rounded line with a soft fill of the same colour.
 * A raised hand waits for you, a shield with a tick looks after the routine, an open lock means nothing stops it.
 */
import type { ReactNode, SVGProps } from 'react';

function Mark({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {children}
    </svg>
  );
}

const SOFT = { fill: 'currentColor', fillOpacity: 0.16 } as const;

export const AskMark = (props: SVGProps<SVGSVGElement>) => (
  <Mark {...props}>
    <path {...SOFT} d="M8 12.6V6.4a1.45 1.45 0 0 1 2.9 0V5a1.45 1.45 0 0 1 2.9 0v1.4a1.45 1.45 0 0 1 2.9 0v1.8a1.45 1.45 0 0 1 2.9 0v5.9c0 3.9-2.8 6.7-6.6 6.7-2.5 0-4.1-.9-5.5-3l-2.700-4.1a1.5 1.500 0 0 1 2.4-1.8Z" />
    <path d="M10.9 6.4v4.8M13.8 6.4v4.8M16.7 8.2v3.600" />
  </Mark>
);

export const ApproveMark = (props: SVGProps<SVGSVGElement>) => (
  <Mark {...props}>
    <path {...SOFT} d="M12 2.8 19.2 5.600v5.6c0 4.7-2.9 8.100-7.2 10-4.3-1.9-7.2-5.300-7.2-10V5.6Z" />
    <path d="m8.600 11.9 2.400 2.400 4.600-4.700" strokeWidth="2" />
  </Mark>
);

export const FullMark = (props: SVGProps<SVGSVGElement>) => (
  <Mark {...props}>
    <rect {...SOFT} x="4.500" y="10.5" width="15" height="10.500" rx="3.500" />
    <path d="M8 10.5V7.4a4 4 0 0 1 7.800-1.300" />
    <path d="M12 14.200v3" strokeWidth="2.200" />
  </Mark>
);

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
