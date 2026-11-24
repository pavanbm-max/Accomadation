// =============================================================================
// CENTRALIZED IMAGE COMPRESSION UTILITY FOR SUPABASE STORAGE
//
// Client-side image compression and resizing utility:
// - Compresses images BEFORE uploading to Supabase Storage
// - Reduces storage consumption while preserving critical text readability
//   (Transaction IDs, UPI UTR numbers, amounts, dates, timestamps)
// - Supports WebP conversion with fallback to JPEG
// - Dynamic calculation of original size, compressed size, % saved, dimensions
// =============================================================================

export interface CompressionOptions {
  category?: 'payment_proof' | 'camera_capture' | 'profile_image' | 'general';
  maxDimension?: number; // max width or height in px (default: 1920)
  quality?: number; // 0.0 to 1.0 (defaults based on category)
  format?: 'image/webp' | 'image/jpeg' | 'image/png';
}

export interface CompressedImageResult {
  file: File;
  blob: Blob;
  previewUrl: string;
  base64: string;
  metadata: {
    originalFileSize: number; // bytes
    compressedFileSize: number; // bytes
    compressionPercentage: number; // 0 - 100%
    imageWidth: number;
    imageHeight: number;
    imageFormat: string;
    sha256Hash: string;
    readableSavedText: string;
  };
}

/**
 * Format raw byte count into human-readable string (KB, MB)
 */
export function formatBytes(bytes: number, decimals = 1): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

/**
 * Default compression quality targets by category:
 * - Payment screenshots: WebP, quality 0.88 (preserves UPI UTR & numbers)
 * - Camera captures: WebP, quality 0.82 (receipts & physical proof)
 * - Profile images: WebP, quality 0.80
 * - General images: WebP, quality 0.80
 */
function getDefaultQuality(category: CompressionOptions['category']): number {
  switch (category) {
    case 'payment_proof':
      return 0.88;
    case 'camera_capture':
      return 0.82;
    case 'profile_image':
      return 0.80;
    case 'general':
    default:
      return 0.80;
  }
}

/**
 * Compute SHA-256 hash of an ArrayBuffer using Web Crypto API
 */
async function computeSha256(buffer: ArrayBuffer): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) {
    console.warn('SHA-256 calculation failed, falling back to timestamp hash:', e);
  }
  return `hash_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Load an Image element from a Blob/File
 */
function loadImage(fileOrBlob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(fileOrBlob);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load image file: ' + err));
    };
    img.src = objectUrl;
  });
}

/**
 * Compress an image file or blob client-side
 */
export async function compressImage(
  fileOrBlob: File | Blob,
  options: CompressionOptions = {}
): Promise<CompressedImageResult> {
  const originalFileSize = fileOrBlob.size;
  const originalName = fileOrBlob instanceof File ? fileOrBlob.name : 'upload.jpg';
  const baseName = originalName.substring(0, originalName.lastIndexOf('.')) || originalName;

  const category = options.category || 'payment_proof';
  const targetQuality = options.quality ?? getDefaultQuality(category);
  const maxDim = options.maxDimension ?? 1920;
  const preferredFormat = options.format || 'image/webp';

  // 1. Load image onto off-screen canvas
  const img = await loadImage(fileOrBlob);
  let { width, height } = img;

  // 2. Compute constrained dimensions preserving aspect ratio
  if (width > maxDim || height > maxDim) {
    if (width > height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Canvas 2D context not available for image compression');
  }

  // High-quality image rendering
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // For JPEG exports, fill canvas with white background to handle PNG transparency cleanly
  if (preferredFormat === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.drawImage(img, 0, 0, width, height);

  // 3. Export to Blob with target format and quality
  let compressedBlob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, preferredFormat, targetQuality);
  });

  let actualFormat = preferredFormat;

  // Fallback to image/jpeg if WebP conversion is not supported by older browser
  if (!compressedBlob && preferredFormat === 'image/webp') {
    actualFormat = 'image/jpeg';
    compressedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', targetQuality);
    });
  }

  if (!compressedBlob) {
    throw new Error('Image compression failed during canvas export');
  }

  // If the compressed output is somehow larger than the original (rare, e.g. already heavily compressed file),
  // and dimensions did not need resizing, use the original blob
  if (compressedBlob.size >= originalFileSize && width === img.width && height === img.height) {
    compressedBlob = fileOrBlob;
    actualFormat = (fileOrBlob.type as 'image/webp' | 'image/jpeg' | 'image/png') || 'image/jpeg';
  }

  const compressedFileSize = compressedBlob.size;
  const bytesSaved = Math.max(0, originalFileSize - compressedFileSize);
  const compressionPercentage = originalFileSize > 0
    ? Number(((bytesSaved / originalFileSize) * 100).toFixed(1))
    : 0;

  // 4. Compute file name with proper extension
  const ext = actualFormat === 'image/webp' ? 'webp' : actualFormat === 'image/png' ? 'png' : 'jpg';
  const compressedFileName = `${baseName}.${ext}`;
  const compressedFile = new File([compressedBlob], compressedFileName, {
    type: actualFormat,
    lastModified: Date.now(),
  });

  // 5. Generate Preview URL and Base64 string
  const previewUrl = URL.createObjectURL(compressedBlob);
  const arrayBuffer = await compressedBlob.arrayBuffer();
  const sha256Hash = await computeSha256(arrayBuffer);

  const base64 = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.readAsDataURL(compressedBlob!);
  });

  const readableSavedText = `Original: ${formatBytes(originalFileSize)} → Compressed: ${formatBytes(
    compressedFileSize
  )} (${compressionPercentage}% saved)`;

  return {
    file: compressedFile,
    blob: compressedBlob,
    previewUrl,
    base64,
    metadata: {
      originalFileSize,
      compressedFileSize,
      compressionPercentage,
      imageWidth: width,
      imageHeight: height,
      imageFormat: actualFormat,
      sha256Hash,
      readableSavedText,
    },
  };
}
