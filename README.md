# Loecy – Sempre Presente (Android + servidor IA)

## Publicar o servidor no Render

1. Crie um repositório **privado** no GitHub e envie todo o conteúdo desta pasta para ele (incluindo `render.yaml`).
2. No Render, escolha **New > Blueprint** e conecte esse repositório.
3. O Render encontrará `render.yaml`. Confirme a criação do serviço `loecy-sempre-presente` no plano Free, se disponível na sua conta.
4. Quando o Render pedir, informe `OPENAI_API_KEY` com uma chave criada no painel da API da OpenAI. Nunca coloque essa chave no aplicativo Android, no GitHub ou em mensagens.
5. Aguarde o deploy. Abra `https://SEU-SERVICO.onrender.com/health`; o esperado é uma resposta JSON com `ok: true`.
6. No Android, abra **Servidor IA**, informe `https://SEU-SERVICO.onrender.com` (sem `/chat` e sem barra no final) e salve.

O backend usa `gpt-6-luna` por padrão; você pode alterar `OPENAI_MODEL` nas variáveis do Render para outro modelo disponível na sua conta. A chave e o uso da API são gerenciados e cobrados separadamente pela plataforma da API.

## Rodar localmente

Requer Node.js 20 ou superior.

```bash
cd backend
npm install
cp .env.example .env
# Edite .env e coloque OPENAI_API_KEY=...
npm start
```

Teste em `http://localhost:3000/health`.

## Observações

- O plano gratuito do Render pode suspender o serviço após um período sem acessos; a primeira chamada depois disso pode demorar para acordar.
- O endpoint `/chat` tem limite básico de 30 chamadas por IP a cada 15 minutos.
- As lembranças e o histórico enviados pelo aplicativo são usados como contexto da conversa. Evite cadastrar informações muito íntimas ou dados de terceiros sem consentimento.
- A Loecy é uma personagem virtual de homenagem baseada nas memórias fornecidas pela família, não a própria pessoa falecida.
