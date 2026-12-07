# Design Doc: Reembolso Calibração (PWA + Google Drive + Google Sheets + Gemini)

## 1. Intent and Why
A solo operator regularly sends measurement instruments (gauges, standard blocks, measuring tapes, etc.) to accredited calibration laboratories and picks them up afterward using personal **Uber Envios** and **99 Moto** accounts. Neither platform offers a public API for personal trip receipts.

This project automates receipt reading, classification (`ENVIO` vs `RETIRADA` and laboratory matching), sequential renaming (`recibo 01`, `recibo 02`, ...), spreadsheet synchronization, and WhatsApp-ready bundle delivery across both mobile and desktop.

## 2. Goals, Non-Goals, and Anti-Goals
### Goals
- Responsive, installable PWA (React + Vite + TypeScript + Vanilla CSS) accessible on phone and PC.
- Bidirectional synchronization with the user's private Google Sheet and Google Drive folder via a Google Apps Script JSON API bound to that Sheet.
- Upload multiple receipt PDFs or screenshots (PNG/JPG/WebP/HEIC) from the app or process files dropped directly into the Drive inbox folder (`01 - Entrada`).
- Multimodal extraction via Google Gemini API (`gemini-3.5-flash-lite`) running server-side in Apps Script.
- Deterministic address matching against the configured company origin/destination address and an editable table of laboratories stored in the `Laboratórios` sheet tab.
- Automatic sequential renaming (`recibo 01.<ext>`, `recibo 02.<ext>`, ...) stored in `02 - Lote Atual`, kept in sync on reorder/delete via collision-free two-pass renames.
- WhatsApp-ready output: live-formatted text message, `wa.me` launcher, high-resolution PNG table image (`Tabela_Reembolso.png`) matching the spreadsheet style (4 or 5 columns), mobile Web Share API (`navigator.share({ files })`), and desktop `.zip` package download.
- Batch closing (`Fechar Lote e Arquivar`) moving receipts and table exports into a dated archive subfolder (`03 - Histórico Enviados`) and recording history + duplicate-detection fingerprints in the `Histórico` tab.

### Non-Goals
- Direct API integration with Uber or 99 personal accounts.
- Automated WhatsApp Bot / Meta Business API sending.
- External databases (Firebase/Supabase) or multi-user authentication.

### Anti-Goals
- **Privacy in public repo:** Zero company names, personal contacts, emails, phone numbers, real laboratory lists, Drive folder IDs, API keys, or secret tokens in the public frontend repository.
- Never invent equipment descriptions when not explicitly present in the receipt.
- Never silently double-count duplicate receipts (checked against both open batch and archived history).
- Never permanently delete receipts on remove (move to Drive trash).

## 3. Architecture
- **Frontend:** Generic static React + Vite + TypeScript PWA (`public/` manifest + service worker, `qrcode` for local QR onboarding, `jszip` for desktop bundles, Canvas 2D for `Tabela_Reembolso.png`). Connects to the user's Apps Script Web App via `POST` with `Content-Type: text/plain;charset=utf-8` (CORS-safe) and a per-user secret token stored in `localStorage`.
- **Backend:** Google Apps Script bound to the user's private Google Sheet, using `PropertiesService` for `GEMINI_API_KEY` and `API_SECRET_TOKEN`, `LockService` for concurrency safety, `UrlFetchApp` for Gemini multimodal extraction, and `DriveApp`/`SpreadsheetApp` for file/sheet management.
