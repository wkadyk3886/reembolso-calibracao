import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const srcDir = path.join(__dirname, 'src');
const distDir = path.join(__dirname, 'dist');
const outFile = path.join(distDir, 'ReembolsoCalibracao_API.gs');

const files = [
  '01_AddressMatcher.js',
  '02_ReceiptLogic.js',
  '03_GeminiClient.js',
  '04_DriveSheetApi.js',
];

fs.mkdirSync(distDir, { recursive: true });

const banner = [
  '/**',
  ' * Reembolso Calibracao - API Google Apps Script (Gerado automaticamente)',
  ' * Cole este arquivo inteiro em Extensoes -> Apps Script na sua planilha do Google.',
  ' * Depois recarregue a planilha e use o menu "Reembolso Calibracao -> 1. Configuracao Inicial".',
  ' */',
  '',
].join('\n');

const sections = files.map((fileName) => {
  let content = fs.readFileSync(path.join(srcDir, fileName), 'utf8');
  content = content.replace(/^\/\*\s*eslint-disable[^\n]*\n+/m, '');
  content = content.replace(
    /\nif\s*\(\s*typeof\s+module\s*!==\s*['"]undefined['"][\s\S]*?\}\s*$/m,
    '\n'
  );
  return `// ============================================================================\n// MODULE: ${fileName}\n// ============================================================================\n\n${content.trim()}\n`;
});

const bundled = banner + sections.join('\n');
fs.writeFileSync(outFile, bundled, 'utf8');

// Verify syntax using node --check via stdin (Node does not recognize .gs extension on disk)
execFileSync('node', ['--check'], {
  input: bundled,
  stdio: ['pipe', 'inherit', 'inherit'],
});
console.log(`Built ${outFile} (${bundled.length} bytes)`);
