import {
  calculateBatchTotal,
  formatBRL,
  formatTableCellLines,
  padReceiptNum,
  resolveTableLayout,
} from './formatters';
import type { ReceiptItem, TableLayoutMode } from './types';

export interface RenderedTableImage {
  dataUrl: string;
  blob: Blob;
  base64: string;
  fileName: string;
  width: number;
  height: number;
}

function wrapLine(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (!text) return [''];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        // Hard wrap overly long token
        let slice = '';
        for (const ch of word) {
          if (ctx.measureText(slice + ch).width > maxWidth) {
            lines.push(slice);
            slice = ch;
          } else {
            slice += ch;
          }
        }
        current = slice;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

export async function renderTableToPng(
  items: ReceiptItem[],
  companyName: string,
  layoutMode: TableLayoutMode = 'auto'
): Promise<RenderedTableImage> {
  const layout = resolveTableLayout(items, layoutMode);
  const label = (companyName || 'EMPRESA').trim();

  const colWidths =
    layout.columns === 4
      ? [76, 540, 140, 130]
      : [76, 470, 130, 130, 118];

  const tableWidth = colWidths.reduce((a, b) => a + b, 0);
  const padX = 28;
  const padY = 24;
  const totalWidth = tableWidth + padX * 2;
  const dpr = 2;

  const fontSpec = '13px "Calibri", "Carlito", "Arial", sans-serif';
  const boldFontSpec = 'bold 13px "Calibri", "Carlito", "Arial", sans-serif';
  const lineHeight = 19;
  const cellPadX = 10;
  const cellPadY = 8;
  const headerHeight = 30;
  const footerHeight = 30;

  // Measure canvas context
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('Contexto Canvas 2D indisponível neste navegador.');
  }
  mCtx.font = fontSpec;

  const descMaxWidth = colWidths[1] - cellPadX * 2;
  const preparedRows = items.map((item, idx) => {
    const { headerLine, equipLines } = formatTableCellLines(item);
    const wrappedLines: string[] = [];
    wrappedLines.push(...wrapLine(mCtx, headerLine, descMaxWidth));
    if (equipLines.length > 0) {
      equipLines.forEach((eq) => {
        wrappedLines.push(...wrapLine(mCtx, eq, descMaxWidth));
      });
    }
    const rowHeight = Math.max(36, wrappedLines.length * lineHeight + cellPadY * 2);
    return {
      recibo: item.reciboNum || padReceiptNum(idx + 1),
      wrappedLines,
      empresa: (item.empresa || 'VERIFICAR').trim().toUpperCase(),
      servico: item.servico || 'UBER ENVIOS',
      valorText: formatBRL(item.valor),
      rowHeight,
    };
  });

  const bodyHeight =
    preparedRows.length > 0
      ? preparedRows.reduce((sum, r) => sum + r.rowHeight, 0)
      : 42;
  const totalHeight = padY * 2 + headerHeight + bodyHeight + footerHeight;

  const canvas = document.createElement('canvas');
  canvas.width = totalWidth * dpr;
  canvas.height = totalHeight * dpr;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contexto Canvas 2D indisponível neste navegador.');
  }

  ctx.scale(dpr, dpr);

  // Clean white sheet backdrop
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalWidth, totalHeight);

  // Faint spreadsheet grid lines outside table to echo clean tabular precision without clutter
  ctx.strokeStyle = '#F1F5F9';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, padY);
  ctx.lineTo(totalWidth, padY);
  ctx.stroke();

  const headers =
    layout.columns === 4
      ? ['RECIBO', label, 'empresa', layout.valueHeader]
      : ['RECIBO', label, 'empresa', 'SERVIÇO', layout.valueHeader];

  let y = padY;
  let x = padX;

  // Draw Header Row
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 1;
  for (let c = 0; c < headers.length; c++) {
    const w = colWidths[c];
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x, y, w, headerHeight);
    ctx.strokeRect(x + 0.5, y + 0.5, w, headerHeight);

    ctx.fillStyle = '#0F172A';
    ctx.font = boldFontSpec;
    ctx.textBaseline = 'middle';

    if (c === 1) {
      ctx.textAlign = 'left';
      ctx.fillText(headers[c], x + cellPadX, y + headerHeight / 2);
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(headers[c], x + w / 2, y + headerHeight / 2);
    }
    x += w;
  }

  y += headerHeight;

  // Draw Data Rows
  if (preparedRows.length === 0) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(padX, y, tableWidth, bodyHeight);
    ctx.strokeRect(padX + 0.5, y + 0.5, tableWidth, bodyHeight);
    ctx.fillStyle = '#64748B';
    ctx.font = fontSpec;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Nenhum recibo lançado no lote atual', padX + tableWidth / 2, y + bodyHeight / 2);
    y += bodyHeight;
  } else {
    for (let r = 0; r < preparedRows.length; r++) {
      const row = preparedRows[r];
      const rh = row.rowHeight;
      x = padX;

      const cellValues =
        layout.columns === 4
          ? [row.recibo, '', row.empresa, row.valorText]
          : [row.recibo, '', row.empresa, row.servico, row.valorText];

      for (let c = 0; c < colWidths.length; c++) {
        const w = colWidths[c];
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(x, y, w, rh);
        ctx.strokeStyle = '#111827';
        ctx.strokeRect(x + 0.5, y + 0.5, w, rh);

        ctx.fillStyle = '#0F172A';
        ctx.font = fontSpec;
        ctx.textBaseline = 'middle';

        if (c === 1) {
          ctx.textAlign = 'left';
          const blockHeight = row.wrappedLines.length * lineHeight;
          let textY = y + (rh - blockHeight) / 2 + lineHeight / 2;
          for (let li = 0; li < row.wrappedLines.length; li++) {
            ctx.fillText(row.wrappedLines[li], x + cellPadX, textY);
            textY += lineHeight;
          }
        } else {
          ctx.textAlign = 'center';
          ctx.fillText(cellValues[c], x + w / 2, y + rh / 2);
        }
        x += w;
      }
      y += rh;
    }
  }

  // Draw TOTAL Row (placed cleanly under empresa/SERVIÇO & VALOR columns, matching image.png)
  const labelColIdx = layout.columns === 4 ? 2 : 3;
  const valColIdx = layout.columns === 4 ? 3 : 4;
  let totalLabelX = padX;
  for (let i = 0; i < labelColIdx; i++) totalLabelX += colWidths[i];
  const totalValX = totalLabelX + colWidths[labelColIdx];
  const totalAmount = formatBRL(calculateBatchTotal(items));

  ctx.fillStyle = '#0F172A';
  ctx.font = boldFontSpec;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText('TOTAL', totalLabelX + colWidths[labelColIdx] / 2, y + footerHeight / 2);
  ctx.fillText(totalAmount, totalValX + colWidths[valColIdx] / 2, y + footerHeight / 2);

  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] || '';

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Falha ao gerar imagem PNG da tabela.'));
    }, 'image/png');
  });

  const safeLabel = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  return {
    dataUrl,
    blob,
    base64,
    fileName: safeLabel ? `Tabela_Reembolso_${safeLabel}.png` : 'Tabela_Reembolso.png',
    width: totalWidth,
    height: totalHeight,
  };
}
