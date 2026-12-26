// Permissions in the extension: the mode belongs to the conversation, the site rules are one map in chrome.storage, and
// the layer asks `decideWrite` for each classified write.
// Blocked sites go into every agent session's navigation policy.
import type { WriteDecision, WriteQuestion } from '@src/browser-control';
import { decideWrite, siteRulesStorage } from '@src/store/settings';
import type { SiteRuleEntry } from '@src/store/settings';
import type { PermissionMode } from '@src/store/types';
import { XROGA_PRODUCT } from '@src/xroga/product';

export class Permissions {
  #rules: Record<string, SiteRuleEntry> = {};
  #listeners = new Set<() => void>();

  constructor() {
    void siteRulesStorage.get().then(rules => this.#set(rules));
    siteRulesStorage.subscribe(() => this.#set(siteRulesStorage.getSnapshot() ?? {}));
  }

  #set(rules: Record<string, SiteRuleEntry>): void {
    const blockedBefore = this.blockedSites().join('\n');
    this.#rules = rules;
    if (this.blockedSites().join('\n') !== blockedBefore) this.#listeners.forEach(l => l());
  }

  /** Called when the blocked list changes, so open sessions get the new policy. */
  onBlockedChange(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  async ready(): Promise<void> {
    this.#set(await siteRulesStorage.get());
  }

  blockedSites(): string[] {
    return Object.entries(this.#rules)
      .filter(([, e]) => e.rule === 'block')
      .map(([site]) => site);
  }

  /** Every site opens: marketing pages, dashboards, profiles, workspaces, any address. Only a site the person blocked in Settings stays closed (none by default).
   * Until 2026-12-25 Xroga closed parts of its own site here, and those tabs turned into blank pages. */
  navigationPolicy() {
    return { allow: [], deny: [], blocked: this.blockedSites() };
  }

  /** The answer to the layer for a classified write. */
  decide(mode: PermissionMode, question: WriteQuestion): WriteDecision {
    // Payments, access grants and secret fields are handed to the person by the gate itself (USER_STEP), whatever this says. Everything
    // else the agent does on its own; only a deletion still asks.
    if (XROGA_PRODUCT) return question.category === 'delete' ? { decision: 'ask', canRemember: false } : { decision: 'run', by: 'auto', canRemember: false };
    // A page with no host cannot hold a rule: a write there asks every time, in both modes.
    if (!question.site) return { decision: 'ask', canRemember: false };
    const entry = this.#rules[question.site];
    const rule = entry?.rule === 'allow' || entry?.rule === 'ask' ? entry.rule : undefined;
    const decision = decideWrite(mode, rule);
    return { decision, by: rule ? 'site-rule' : 'auto', canRemember: rule !== 'ask' };
  }

  /** "Allow on this site". */
  async allow(site: string): Promise<void> {
    const now = new Date().toISOString();
    await siteRulesStorage.set(rules => ({ ...rules, [site]: { rule: 'allow', setAt: now } }));
  }
}
