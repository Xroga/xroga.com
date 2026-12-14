'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AuthFlowFrame } from '@/components/auth/AuthFlowFrame';
import { AuthGradientButton } from '@/components/auth/AuthModern';
import { createClient } from '@/lib/supabase/client';
import { EMAIL_LINKS, type EmailLinkType } from '@/lib/supabase/emailLinks';

/**
 * Where the button in an account email lands. The link works in any browser or device, and is only used up when
 * the person presses the button, so a mail scanner that opens it cannot spend it.
 */
export default function ConfirmPage() {
  const [link, setLink] = useState<{ token: string; type: EmailLinkType } | null>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const token = query.get('token_hash');
    const type = query.get('type') as EmailLinkType | null;
    setLink(token && type && Object.hasOwn(EMAIL_LINKS, type) ? { token, type } : null);
  }, []);

  async function confirm() {
    if (!link) return;
    setPending(true);
    const { error } = await createClient().auth.verifyOtp({ token_hash: link.token, type: link.type });
    if (error) { setFailed(true); setPending(false); return; }
    window.location.assign('/workspace');
  }

  if (link === null || failed) {
    return <AuthFlowFrame title="This link no longer works" subtitle="Email links work once and expire after a while.">
      <p role="alert" className="text-sm text-[var(--auth-text)]">If you already used it, just <Link href="/auth/login" className="text-[#69a4ff] underline">sign in</Link>. Otherwise request a new email.</p>
    </AuthFlowFrame>;
  }
  const words = link ? EMAIL_LINKS[link.type] : EMAIL_LINKS.email;
  return <AuthFlowFrame title={words.title} subtitle={words.subtitle}>
    <AuthGradientButton type="button" disabled={!link || pending} onClick={confirm}>{pending ? 'One moment…' : words.button}</AuthGradientButton>
  </AuthFlowFrame>;
}
