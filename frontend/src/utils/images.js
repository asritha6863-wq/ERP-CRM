// Shrinks an image (File or data URL) so its longest side is at most `max` pixels,
// and returns a JPEG data URL. Used to keep uploaded photos small before saving.
export function resizeImage(source, max = 1000, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const isFile = typeof source !== 'string';
    const url = isFile ? URL.createObjectURL(source) : source;
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      if (isFile) URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { if (isFile) URL.revokeObjectURL(url); reject(new Error('Could not read that image')); };
    img.src = url;
  });
}
