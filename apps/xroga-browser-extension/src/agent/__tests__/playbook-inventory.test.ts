import { describe, expect, it } from 'vitest';
import { SKILLS } from '../skills';

// Every playbook the product ships. A merge or a rewrite that drops one fails here; removing one on purpose means
// removing it from this list too.
const SHIPPED = `spreadsheet-entry spreadsheet-integrity financial-model account-setup choose-method connected-apps seo google-ads meta-ads design-editor video-editor scheduling exact-count lead-generation canvas-editor-by-hand app-script-console repository-skills business-records endpoint-marketplace work-split cloud database shell code site-qa a11y-audit speed-debug cookie-debug debugging long-task research forms dashboards account consequential`.split(' ');

describe('playbook inventory', () => {
  it('still ships every playbook', () => {
    const present = new Set(SKILLS.map(skill => skill.id));
    expect(SHIPPED.filter(id => !present.has(id))).toEqual([]);
  });
});
