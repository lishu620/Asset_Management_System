async function loadImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // 部分浏览器不支持该参数或格式，走 Image 回退
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
    return { source: image, revoke: () => URL.revokeObjectURL(url), width: image.width, height: image.height };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

export async function compressImage(file, { maxEdge = 2560, quality = 0.85, threshold = 1.2 * 1024 * 1024 } = {}) {
  if (!file || !String(file.type || '').startsWith('image/')) return file;
  if (file.type === 'image/gif') return file;
  if (file.size <= threshold) return file;
  let source = null;
  let revoke = null;
  try {
    source = await loadImageSource(file);
    const bitmap = source.source || source;
    const width = Number(source.width || bitmap.width);
    const height = Number(source.height || bitmap.height);
    if (!width || !height) return file;
    const scale = Math.min(1, maxEdge / Math.max(width, height));
    if (scale >= 1) {
      if (typeof bitmap.close === 'function') bitmap.close();
      revoke?.();
      return file;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (typeof bitmap.close === 'function') bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    const baseName = String(file.name || 'photo').replace(/\.[^.]+$/, '') || 'photo';
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return file;
  } finally {
    if (typeof revoke === 'function') revoke();
  }
}
