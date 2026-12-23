/**
 * A picture reduced to a few hundred brightness values, to tell whether a second look shows anything new. Small noise (a
 * render's grain, a blinking cursor) does not make two pictures different; a moved or recoloured object does.
 */
const SIDE = 32;

export async function sketchPicture(image: string): Promise<number[] | undefined> {
  try {
    const bytes = Uint8Array.from(atob(image.slice(image.indexOf(',') + 1)), letter => letter.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    const canvas = new OffscreenCanvas(SIDE, SIDE);
    const context = canvas.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, SIDE, SIDE);
    bitmap.close();
    const { data } = context.getImageData(0, 0, SIDE, SIDE);
    return Array.from({ length: SIDE * SIDE * 3 }, (_, at) => data[Math.floor(at / 3) * 4 + at % 3]!);
  } catch { return undefined; }
}

export const looksSame = (before: number[], after: number[]): boolean =>
  before.length === after.length && before.every((value, at) => Math.abs(value - after[at]!) <= 6);
