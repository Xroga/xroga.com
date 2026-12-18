'use client';

import { useEffect } from 'react';
import { Toaster } from 'react-hot-toast';
import { ThemeProvider } from './ThemeProvider';
import { CurrencyDetector } from './CurrencyDetector';
import { LanguageProvider } from './LanguageProvider';
import { OfflineOverlay } from '@/components/errors/OfflineOverlay';
import { ScheduledFeedbackPrompt } from '@/components/feedback/ScheduledFeedbackPrompt';
import { getFirstVisitTime } from '@/lib/scheduledFeedback';
import { recoverCorruptStorage } from '@/lib/storageRecovery';
import { installClipboardFallback } from '@/lib/clipboardFallback';
import { CompanionProvider } from '@/components/companion/CompanionProvider';
import { PointerClickFeedback } from '@/components/ui/PointerClickFeedback';
import { PublicThemeBackground } from '@/components/layout/PublicThemeBackground';
import { PublicMarketingChrome } from '@/components/layout/PublicMarketingChrome';

export function RootProviders({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    recoverCorruptStorage();
    installClipboardFallback(navigator.clipboard, document);
    getFirstVisitTime();
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('xroga_error_recovery_attempted');
    }
  }, []);

  return (
    <ThemeProvider>
      <PublicThemeBackground />
      <LanguageProvider>
        <CompanionProvider>
          <CurrencyDetector />
          <PublicMarketingChrome>{children}</PublicMarketingChrome>
          <PointerClickFeedback />
          <OfflineOverlay />
          <ScheduledFeedbackPrompt />
          <Toaster
            position="top-right"
            toastOptions={{
              duration: 5000,
              style: {
                background: 'var(--card)',
                color: 'var(--foreground)',
                border: '1px solid var(--card-border)',
              },
            }}
          />
        </CompanionProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
