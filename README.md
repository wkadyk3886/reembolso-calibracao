# Reembolso Calibração (PWA + Google Drive + Google Sheets)

Aplicativo web instalável (PWA) para gerenciar reembolsos de envios e retiradas de equipamentos de calibração via **Uber Envios** e **99 Moto**, sincronizado em tempo real com a sua própria **Planilha do Google** e **Google Drive**.

## Recursos

- **Análise multimodal via Gemini (`gemini-3.5-flash-lite`)** rodando diretamente no Google Apps Script da sua planilha.
- **Classificação automática (`ENVIO` vs `RETIRADA`) e identificação do laboratório** pelos endereços cadastrados na aba `Laboratórios` da sua planilha.
- **Renomeação sequencial no Drive** (`recibo 01`, `recibo 02`...), mantendo numeração sincronizada ao reordenar ou remover itens.
- **Pronto para WhatsApp**: imagem PNG de alta resolução da tabela (4 ou 5 colunas), mensagem formatada, compartilhamento nativo no celular (Web Share API) e download em `.zip` no computador.
- **Privacidade total**: nenhum dado da sua empresa, laboratórios, chaves ou recibos fica armazenado no código do aplicativo; tudo vive exclusivamente no seu Google Drive.

## Desenvolvimento

```bash
npm install
npm test
npm run build
```
