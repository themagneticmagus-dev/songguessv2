/**
 * Resizes and compresses an uploaded image file client-side to a lightweight square avatar data URL.
 * Prevents oversized multi-megabyte JSON payloads from failing on Vercel serverless limits or slow sockets.
 */
export async function compressAvatarFile(file: File, maxSize = 256): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> {
  if (!file.type.startsWith('image/')) {
    return { ok: false, error: 'Please select a valid image file (PNG, JPG, WebP, or GIF).' };
  }
  if (file.size > 10 * 1024 * 1024) {
    return { ok: false, error: 'Source image must be under 10 MB.' };
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not decode image.'));
        el.src = objectUrl;
      });

      const canvas = document.createElement('canvas');
      const size = Math.min(maxSize, Math.max(64, Math.min(img.naturalWidth || maxSize, img.naturalHeight || maxSize)));
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return { ok: false, error: 'Could not process image in this browser.' };
      }

      // Center-crop to square
      const srcW = img.naturalWidth || size;
      const srcH = img.naturalHeight || size;
      const side = Math.min(srcW, srcH);
      const sx = Math.floor((srcW - side) / 2);
      const sy = Math.floor((srcH - side) / 2);
      ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      return { ok: true, dataUrl };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return { ok: false, error: 'Unable to load that image file. Try a PNG or JPEG.' };
  }
}
