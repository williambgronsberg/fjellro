/*
 * Photos are resized in the browser and stored in Firestore (Cloud Storage
 * needs the paid plan). A thumbnail (photos/{id}) for lists and the page,
 * and a large version (photoFull/{id}) under Firestore's 1 MiB doc limit.
 */
const FULL = { edge: 1600, maxChars: 900_000 };
const THUMB = { edge: 640, maxChars: 140_000 };

export type Prepared = {
  mime: "image/webp" | "image/jpeg";
  width: number;
  height: number;
  thumb: string;
  full: string;
};

function supportsWebp() {
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  return c.toDataURL("image/webp").startsWith("data:image/webp");
}

async function encode(bitmap: ImageBitmap, edge: number, maxChars: number, mime: string) {
  let scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
  for (let attempt = 0; attempt < 8; attempt++) {
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const hgt = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = hgt;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, hgt);
    for (const quality of [0.82, 0.72, 0.62]) {
      const data = canvas.toDataURL(mime, quality).split(",")[1];
      if (data.length <= maxChars) return { data, width: w, height: hgt };
    }
    scale *= 0.8;
  }
  throw new Error("Bildet ble for stort selv etter nedskalering. Prøv et annet bilde.");
}

export async function preparePhoto(file: File): Promise<Prepared> {
  if (!file.type.startsWith("image/")) throw new Error("Filen er ikke et bilde.");
  if (file.size > 40 * 1024 * 1024) throw new Error("Bildet er større enn 40 MB.");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const mime = supportsWebp() ? "image/webp" : "image/jpeg";
    const full = await encode(bitmap, FULL.edge, FULL.maxChars, mime);
    const thumb = await encode(bitmap, THUMB.edge, THUMB.maxChars, mime);
    return { mime, width: full.width, height: full.height, thumb: thumb.data, full: full.data };
  } finally {
    bitmap.close();
  }
}
