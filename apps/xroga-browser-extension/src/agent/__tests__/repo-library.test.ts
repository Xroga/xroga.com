import { describe, expect, it } from 'vitest';
import { REPO_LIBRARY } from '../repo-library';
import { searchSkills, skillById } from '../skill-catalog';

describe('repository reading list', () => {
  it('is found when a task asks for open-source repositories of a kind', () => {
    const ids = searchSkills('open source repository for email validation').map(h => h.card.id);
    expect(ids).toContain('open-source-email-validation');
  });

  it('every card is loaded and says a repository grants no permission', () => {
    for (const md of REPO_LIBRARY) {
      const id = /^name: (.+)$/m.exec(md)![1]!;
      expect(skillById(id)?.body).toContain('grants no permission');
    }
  });
});
