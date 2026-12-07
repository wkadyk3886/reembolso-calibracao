import JSZip from 'jszip';
import { fetchReceiptFileBase64 } from './apiClient';
import { padReceiptNum } from './formatters';
import type { RenderedTableImage } from './tableCanvas';
import type { ApiCredentials, ReceiptItem } from './types';

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(base64);
  const buffer = new ArrayBuffer(bin.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function createDemoReceiptPlaceholderBlob(item: ReceiptItem): {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array<ArrayBuffer>;
} {
  const txt = [
    `COMPROVANTE DEMONSTRAÇÃO — RECIBO ${item.reciboNum}`,
    `Serviço: ${item.servico}`,
    `Tipo: ${item.tipo} Calibração`,
    `Data: ${item.dataIso} ${item.hora}`,
    `Laboratório: ${item.empresa}`,
    `Valor: R$ ${item.valor.toFixed(2).replace('.', ',')}`,
    `Equipamentos: ${item.equipamentos || '(não informado)'}`,
  ].join('\n');
  const encoded = new TextEncoder().encode(txt);
  const buffer = new ArrayBuffer(encoded.byteLength);
  const bytes = new Uint8Array(buffer);
  bytes.set(encoded);
  return {
    fileName: `recibo ${item.reciboNum}.txt`,
    mimeType: 'text/plain',
    bytes,
  };
}

export async function collectReceiptFiles(
  items: ReceiptItem[],
  creds: ApiCredentials | null,
  isDemo: boolean,
  onProgress?: (done: number, total: number, currentName: string) => void
): Promise<File[]> {
  const files: File[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const num = item.reciboNum || padReceiptNum(i + 1);
    const fallbackName = item.nomeArquivo || `recibo ${num}.pdf`;
    onProgress?.(i, items.length, fallbackName);

    if (isDemo || !creds || !item.driveFileId || item.driveFileId.startsWith('demo-')) {
      const demoFile = createDemoReceiptPlaceholderBlob(item);
      files.push(new File([demoFile.bytes], demoFile.fileName, { type: demoFile.mimeType }));
      continue;
    }

    const remote = await fetchReceiptFileBase64(creds, item.driveFileId);
    const bytes = base64ToUint8Array(remote.base64Data);
    files.push(new File([bytes], remote.fileName || fallbackName, { type: remote.mimeType }));
  }
  onProgress?.(items.length, items.length, 'Concluído');
  return files;
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadZipBundle(
  tableImg: RenderedTableImage,
  receiptFiles: File[]
): Promise<string> {
  const zip = new JSZip();
  zip.file(tableImg.fileName, tableImg.blob);
  for (const file of receiptFiles) {
    zip.file(file.name, file);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  const zipName = `Reembolso_Calibracao_${dateStamp}.zip`;
  triggerBlobDownload(zipBlob, zipName);
  return zipName;
}

export async function shareBundleNative(
  tableImg: RenderedTableImage,
  receiptFiles: File[],
  whatsappText: string
): Promise<'shared' | 'unsupported'> {
  const tableFile = new File([tableImg.blob], tableImg.fileName, { type: 'image/png' });
  const allFiles = [tableFile, ...receiptFiles];

  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function'
  ) {
    return 'unsupported';
  }

  try {
    if (navigator.canShare({ files: allFiles })) {
      await navigator.share({
        title: 'Reembolso Calibração',
        text: whatsappText,
        files: allFiles,
      });
      return 'shared';
    }
    if (navigator.canShare({ files: [tableFile] })) {
      await navigator.share({
        title: 'Reembolso Calibração',
        text: whatsappText,
        files: [tableFile],
      });
      return 'shared';
    }
    return 'unsupported';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'shared';
    }
    return 'unsupported';
  }
}
