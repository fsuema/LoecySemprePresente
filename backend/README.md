# Servidor da Loecy

Este servidor conecta o aplicativo Android à OpenAI Responses API. A chave fica somente no servidor.

## Rodar localmente
1. Instale Node.js 20 ou superior.
2. Nesta pasta, execute `npm install`.
3. Copie `.env.example` para `.env` e preencha `OPENAI_API_KEY` com uma chave criada no painel da API.
4. Execute `npm start`.
5. Verifique `http://localhost:3000/health`.

## Publicar
Publique esta pasta em um serviço de hospedagem Node.js. Configure as variáveis `OPENAI_API_KEY`, `OPENAI_MODEL` (opcional) e `PORT` no painel do serviço. Use HTTPS. No app, abra **Servidor IA** e informe a URL pública, sem barra no final.

A utilização da API é cobrada separadamente da assinatura ChatGPT e depende dos créditos/faturamento da conta da API. Nunca coloque a chave no APK, no Git ou em mensagens.
