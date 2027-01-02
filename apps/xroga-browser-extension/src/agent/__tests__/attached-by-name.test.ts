import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { putBlob } from '@src/store/conversations';
import { attachedByName } from '../attachments';

describe('a guessed path to an attached file', () => {
  it('means the attachment of that name in this chat only', async () => {
    const data = new Blob(['x'], { type: 'video/mp4' });
    await putBlob({ id: 'a1', conversationId: 'c1', name: 'Clip.mp4', mimeType: 'video/mp4', size: 1, data } as never);
    expect(await attachedByName(['/clip.mp4'], 'c1')).toEqual(['a1']);
    expect(await attachedByName(['C:\\Users\\x\\Clip.mp4'], 'c1')).toEqual(['a1']);
    expect(await attachedByName(['/clip.mp4'], 'c2')).toBeUndefined();
    expect(await attachedByName(['/clip.mp4', '/other.txt'], 'c1')).toBeUndefined();
  });
});
