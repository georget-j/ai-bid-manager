// A phone photo is several megabytes and says where it was taken. Redrawing it here
// makes it small enough to store and to fit in a Word file, and drops the location.

/** Prints sharply at half a page wide. */
const MAX_SIDE = 1000;
const MAX_BYTES = 170_000;

export async function shrinkPhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    for (let side = MAX_SIDE; side > 300; side *= 0.8) {
      const scale = Math.min(side / Math.max(width, height), 1);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d")!;
      // A JPEG has no see-through parts, and they would turn black.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.82, 0.7, 0.6]) {
        const jpeg = await new Promise<Blob | null>((done) =>
          canvas.toBlob(done, "image/jpeg", quality),
        );
        if (jpeg && jpeg.size <= MAX_BYTES) return jpeg;
      }
    }
    throw new Error("too big");
  } finally {
    URL.revokeObjectURL(url);
  }
}
