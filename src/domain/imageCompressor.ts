export interface PreparedUploadFile {
  fileName: string;
  mimeType: string;
  base64Data: string;
  originalSize: number;
  compressedSize: number;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const COMPRESS_THRESHOLD_BYTES = 1.5 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1800;

const EXTENSION_MIME_MAP: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
};

export function inferMimeType(file: File): string {
  if (file.type && file.type.trim()) {
    const t = file.type.toLowerCase();
    if (t === 'image/jpg') return 'image/jpeg';
    return t;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return EXTENSION_MIME_MAP[ext] || '';
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function compressCanvasImage(file: File): Promise<{ blob: Blob; mimeType: string; fileName: string }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
      el.src = bitmapUrl;
    });

    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas indisponível para comprimir imagem.');
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Falha ao comprimir imagem.'))),
        'image/jpeg',
        0.88
      );
    });

    const baseName = file.name.replace(/\.[^.]+$/, '');
    return {
      blob,
      mimeType: 'image/jpeg',
      fileName: `${baseName}.jpg`,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export async function prepareFileForUpload(file: File): Promise<PreparedUploadFile> {
  const mime = inferMimeType(file);
  const supported = new Set(Object.values(EXTENSION_MIME_MAP));
  if (!supported.has(mime)) {
    throw new Error(`Formato não suportado (${file.name}). Envie PDF, PNG, JPG, WebP ou HEIC.`);
  }

  const isCompressible = mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp';
  if (isCompressible && file.size > COMPRESS_THRESHOLD_BYTES) {
    try {
      const compressed = await compressCanvasImage(file);
      if (compressed.blob.size <= MAX_FILE_BYTES) {
        const buffer = await compressed.blob.arrayBuffer();
        return {
          fileName: compressed.fileName,
          mimeType: compressed.mimeType,
          base64Data: arrayBufferToBase64(buffer),
          originalSize: file.size,
          compressedSize: compressed.blob.size,
        };
      }
    } catch {
      // Fall back to original bytes if under limit
    }
  }

  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`O arquivo "${file.name}" excede 10 MB mesmo após compressão.`);
  }

  const buffer = await file.arrayBuffer();
  return {
    fileName: file.name,
    mimeType: mime,
    base64Data: arrayBufferToBase64(buffer),
    originalSize: file.size,
    compressedSize: file.size,
  };
}
