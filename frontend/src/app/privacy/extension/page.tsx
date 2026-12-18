import type { Metadata } from 'next';
import Link from 'next/link';
import { buildMetadata } from '@/lib/seo';
import { COMPANY_CONTACT } from '@/lib/companyContact';
import { LegalPageShell } from '@/components/legal/LegalPageShell';

export const metadata: Metadata = buildMetadata({
  title: 'Browser Extension Privacy',
  description: 'What the Xroga Browser Automation extension sends, what stays on your device and how to remove it.',
  path: '/privacy/extension',
});

const sections: [string, string[]][] = [
  ['What it does', [
    'Xroga Browser Automation works in your own browser tabs on the tasks you give it.',
  ]],
  ['What is sent to Xroga', [
    'Your request, the page content the task needs (password, card and one-time-code fields are masked), the results of its steps and the model messages for the task. Xroga forwards model messages to its model provider and records usage for billing. Run results and operational records are kept on Xroga servers.',
    'Screenshots stay on your device unless a task needs the model to look at the page or you attach one yourself. Documents you ask it to read may be sent to be processed.',
  ]],
  ['Other requests the panel makes', [
    'Site logos in answers are requested from xroga.com using only the site domain name. Live prices and currency rates are requested from public price services using only the currency codes.',
    'If you connect an app, sign-in happens on that service. Inputs you approve are sent through Xroga and its connector provider (Composio) to that service. Its credentials are never sent to the extension or the model.',
  ]],
  ['What stays on your device', [
    'Conversations, attachments, run checkpoints, workflow hints, timings and any downloaded on-device models, separated by Xroga account. A browser-only sign-in credential keeps you signed in; the server keeps only its digest, with an expiry.',
  ]],
  ['What we do not do', [
    'The extension sends no analytics. We do not sell your data and do not use it for advertising, credit or lending.',
  ]],
  ['Your control', [
    'Stop a task at any time. Use Sign out in the panel to revoke access. Delete all data in Settings clears conversations, and removing the extension deletes everything it kept on your device.',
  ]],
];

export default function ExtensionPrivacyPage() {
  return (
    <LegalPageShell title="Xroga Browser Automation privacy">
      <p className="text-[var(--muted)]">Last updated: December 11, 2026</p>
      {sections.map(([heading, paragraphs]) => (
        <section key={heading} className="space-y-3">
          <h2 className="text-lg font-semibold">{heading}</h2>
          {paragraphs.map(text => <p key={text} className="text-[var(--muted)]">{text}</p>)}
        </section>
      ))}
      <p>
        Contact:{' '}
        <a href={`mailto:${COMPANY_CONTACT.email}`} className="text-[var(--accent)] hover:underline">{COMPANY_CONTACT.email}</a>
        . See also the <Link href="/privacy" className="text-[var(--accent)] hover:underline">Xroga Privacy Policy</Link>.
      </p>
    </LegalPageShell>
  );
}
