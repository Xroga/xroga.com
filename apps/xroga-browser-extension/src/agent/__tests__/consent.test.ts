import { describe, expect, it } from 'vitest';
import { consentDismissal } from '../consent';

const page = (...lines: string[]) => ['heading "Welcome"', ...lines, '[e9] link "Pricing"'].join('\n');

describe('consentDismissal', () => {
  it('picks the reject control of a cookie banner', () => {
    const outline = page('text "We use cookies to improve your experience"', '[e3] button "Accept all"', '[e4] button "Reject all"');
    expect(consentDismissal(outline)).toEqual({ ref: 'e4', name: 'Reject all' });
  });
  it('takes "necessary only" wordings', () => {
    expect(consentDismissal(page('text "Cookie settings"', '[e5] button "Accept necessary cookies only"'))?.ref).toBe('e5');
    expect(consentDismissal(page('text "Your privacy"', '[e6] button "Decline"'))?.ref).toBe('e6');
  });
  it('never clicks Accept, and does nothing without a banner', () => {
    expect(consentDismissal(page('text "We use cookies"', '[e3] button "Accept all"', '[e4] button "Manage preferences"'))).toBeNull();
    expect(consentDismissal(page('[e3] button "Decline"'))).toBeNull();
    expect(consentDismissal('')).toBeNull();
  });
});

import { modalDismissal } from '../consent';
describe('promotional pop-ups', () => {
  const promo = ['page "Shop"', 'dialog "Get 10% off" [modal]', '  text "Subscribe to our newsletter for a discount"', '  [e7] textbox "Email"', '  [e8] button "Subscribe"', '  [e9] button "No thanks"', '[e1] link "Home"'].join('\n');
  it('closes a modal promotion with its own close control', () => {
    expect(modalDismissal(promo)).toEqual({ ref: 'e9', name: 'No thanks' });
  });
  it('leaves a sign-in or payment dialog, and a non-modal banner, alone', () => {
    expect(modalDismissal(['dialog "Sign in" [modal]', '  text "Enter your password"', '  [e2] button "Close"'].join('\n'))).toBeNull();
    expect(modalDismissal(['dialog "Pay" [modal]', '  text "Subscribe and pay: card number"', '  [e2] button "Close"'].join('\n'))).toBeNull();
    expect(modalDismissal(promo.replace(' [modal]', ''))).toBeNull();
  });
});
