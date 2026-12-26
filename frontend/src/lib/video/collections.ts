/** Photo collections: many pictures chosen at once, kept as files of the person's own disk in this tab. Nothing is sent. */
export interface Collection { id: string; name: string; files: File[] }
const kept = new Map<string, Collection>();
const PHOTO = /\.(?:jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i;
export const isPhoto = (file: Pick<File, 'type' | 'name'>) => file.type.startsWith('image/') ? !/svg/.test(file.type) : PHOTO.test(file.name);
/** The ending of the small note that stands for a collection until the message is sent. */
export const COLLECTION_NOTE = /\.photos$/i;
export function keepCollection(files: readonly File[], name?: string): { collection: Collection; note: File } | undefined {
  const photos = files.filter(isPhoto).slice(0, 20_000);
  if (!photos.length) return;
  const folder = (photos[0] as File & { webkitRelativePath?: string }).webkitRelativePath?.split('/')[0], collection = { id: `C${kept.size + 1}`, name: (name || folder || 'Photos').slice(0, 80), files: photos };
  kept.set(collection.id, collection);
  return { collection, note: new File([collectionLine(collection)], `${collection.name} (${photos.length} photos).photos`, { type: 'text/plain' }) };
}
export const keptCollection = (id: string) => kept.get(id.toUpperCase());
export const allCollections = () => [...kept.values()];
export const collectionLine = ({ id, name, files }: Collection) => `Photo collection ${id} "${name}": ${files.length} pictures, kept on the person's device and not attached. Search or sort them with the find tool, "in":"${id}". Some names: ${files.slice(0, 12).map(file => file.name).join(', ')}.`;
