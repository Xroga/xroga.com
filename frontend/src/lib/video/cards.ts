/** What a message lists for its attachments, kept beside them rather than inside the request. */
export interface AttachmentCard { name: string; type: string; videoId?: string; pictureId?: string; paperId?: string; thumbnail?: string; seconds?: number; repeated?: boolean }

const cards = new WeakMap<object, AttachmentCard[]>();
export const showCards = (attachment: object, list: AttachmentCard[]) => { cards.set(attachment, list); };
/** `undefined` means the attachment is an ordinary file; a list replaces it, and may be empty. */
export const cardsFor = (attachment: object): AttachmentCard[] | undefined => cards.get(attachment);
