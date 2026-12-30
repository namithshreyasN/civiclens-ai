import { estimateDataUrlBytes, MAX_PHOTO_BYTES } from '../../shared/types.ts';

export interface CompressedPhoto {
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the selected image.'));
    img.src = src;
  });
}

export async function compressPhotoUnderLimit(
  file: File,
  maxBytes = MAX_PHOTO_BYTES
): Promise<CompressedPhoto> {
  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type.toLowerCase())) {
    throw new Error('Please choose a JPEG, PNG, or WebP photograph.');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Image file is too large (maximum 20 MB before compression).');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image compression is not supported in this browser.');
  }

  let maxDim = 1280;
  let quality = 0.84;
  let bestDataUrl = '';
  let bestWidth = img.naturalWidth;
  let bestHeight = img.naturalHeight;

  for (let attempt = 0; attempt < 9; attempt++) {
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const candidate = canvas.toDataURL('image/jpeg', quality);
    const bytes = estimateDataUrlBytes(candidate);
    bestDataUrl = candidate;
    bestWidth = width;
    bestHeight = height;

    if (bytes <= maxBytes) {
      return {
        dataUrl: candidate,
        sizeBytes: bytes,
        width,
        height,
      };
    }

    if (quality > 0.5) {
      quality -= 0.1;
    } else {
      maxDim = Math.round(maxDim * 0.8);
      quality = 0.72;
    }
  }

  const finalBytes = estimateDataUrlBytes(bestDataUrl);
  if (finalBytes > maxBytes) {
    throw new Error('Could not compress this image under 500 KB. Please choose a smaller photo.');
  }
  return {
    dataUrl: bestDataUrl,
    sizeBytes: finalBytes,
    width: bestWidth,
    height: bestHeight,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} KB`;
}
