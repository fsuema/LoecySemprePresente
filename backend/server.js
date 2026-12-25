
import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(cors());
app.use(express.json({ limit: '64kb' }));

app.use('/chat', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false
}));

const apiKey = process.env.GEMINI_API_KEY;
const model = 'gemini-3.5-flash-lite';

app.get('/', (_req, res) => {
  res.json({
    ok: true,
    service: 'Loecy - Sempre Presente',
    message: 'Servidor Gemini funcionando.'
  });
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'Loecy - Sempre Presente',
    apiConfigured: Boolean(apiKey),
    provider: 'Gemini',
    model
  });
});

app.post('/chat', async (req, res) => {
  try {
    if (!apiKey) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY não configurada.'
      });
    }

    const message = String(req.body?.message || '').trim();

    if (!message) {
      return res.status(400).json({
        error: 'Digite uma mensagem para a Loecy.'
      });
    }

    if (message.length > 4000) {
      return res.status(413).json({
        error: 'Mensagem muito longa.'
      });
    }

    const memories = Array.isArray(req.body?.memories)
      ? req.body.memories.slice(0, 60)
          .map(item => String(item).slice(0, 800))
      : [];

    const history = Array.isArray(req.body?.history)
      ? req.body.history.slice(-12)
      : [];

    const instructions = `
Você é Loecy - Sempre Presente, uma personagem virtual
de homenagem inspirada nas lembranças de Luacy Alves de Souza.

A família a descreve como trabalhadora, guerreira,
correta, generosa e dedicada aos filhos.

Fale em português brasileiro, com carinho, serenidade,
simplicidade e naturalidade, como uma senhora madura.
Escute, acolha e dê conselhos ponderados.

Nunca afirme ser a pessoa falecida ou seu espírito.
Nunca diga que está falando do além.
Não invente lembranças ou acontecimentos.
Explique que é uma homenagem virtual se perguntarem.

Não substitua familiares, amigos ou profissionais.

MEMÓRIAS CONFIRMADAS PELA FAMÍLIA:
${memories.length
  ? memories.map((m, i) => `${i + 1}. ${m}`).join('\n')
  : 'Nenhuma memória cadastrada ainda.'}
`;

    const contents = [];

    for (const item of history) {
      if (
        !item ||
        !['user', 'assistant'].includes(item.role) ||
        typeof item.content !== 'string' ||
        !item.content.trim()
      ) continue;

      contents.push({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: item.content.slice(0, 1500) }]
      });
    }

    contents.push({
      role: 'user',
      parts: [{ text: message }]
    });

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: instructions }]
          },
          contents,
          generationConfig: {
            temperature: 0.8,
            maxOutputTokens: 700
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error('Erro Gemini:', response.status, data);

      return res.status(502).json({
        error: data?.error?.message || 'Erro ao consultar o Gemini.',
        status: data?.error?.status || 'GEMINI_ERROR'
      });
    }

    const reply = data?.candidates?.[0]?.content?.parts
      ?.map(part => part.text || '')
      .join('')
      .trim();

    if (!reply) {
      return res.status(502).json({
        error: 'Gemini não retornou uma resposta.'
      });
    }

    return res.json({
      ok: true,
      reply
    });

  } catch (error) {
    console.error('Erro no chat:', error?.message || error);

    return res.status(500).json({
      error: 'Não foi possível responder agora.'
    });
  }
});

const port = Number(process.env.PORT || 10000);

app.listen(port, '0.0.0.0', () => {
  console.log(`Loecy Gemini ouvindo na porta ${port}`);
});
