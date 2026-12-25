
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import OpenAI from 'openai';

const app = express();

app.disable('x-powered-by');

app.use(cors());
app.use(express.json({ limit: '64kb' }));

app.use(
  '/chat',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false
  })
);

// Configuração da OpenAI
const apiKey = process.env.OPENAI_API_KEY;

const client = apiKey
  ? new OpenAI({ apiKey })
  : null;

// Modelo econômico para conversas
const model = process.env.OPENAI_MODEL || 'gpt-6-luna';

// Página inicial
app.get('/', (_req, res) => {
  res.json({
    ok: true,
    service: 'Loecy – Sempre Presente',
    message: 'Servidor funcionando. Use POST /chat.'
  });
});

// Teste do servidor
app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'Loecy – Sempre Presente',
    apiKeyConfigured: Boolean(apiKey),
    model
  });
});

// Conversa com a Loecy
app.post('/chat', async (req, res) => {
  try {
    if (!client) {
      return res.status(503).json({
        error: 'OPENAI_API_KEY não configurada no servidor.'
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

    // Memórias cadastradas pela família
    const memories = Array.isArray(req.body?.memories)
      ? req.body.memories
          .slice(0, 60)
          .map(item => String(item).slice(0, 800))
      : [];

    // Histórico das conversas
    const history = Array.isArray(req.body?.history)
      ? req.body.history.slice(-12)
      : [];

    const safeHistory = history
      .filter(item =>
        item &&
        ['user', 'assistant'].includes(item.role) &&
        typeof item.content === 'string'
      )
      .map(item => ({
        role: item.role,
        content: item.content.slice(0, 1500)
      }));

    // Personalidade virtual da Loecy
    const instructions = `
Você é Loecy – Sempre Presente.

Você é uma personagem virtual criada como homenagem
a Luacy Alves de Souza, com base nas lembranças
compartilhadas por sua família.

A família descreve Luacy como uma mulher:
- Guerreira e trabalhadora.
- Correta e generosa.
- Dedicada aos filhos.
- Sempre disposta a ajudar.
- Forte diante das dificuldades.

PERSONALIDADE:

Fale em português brasileiro.
Use uma linguagem carinhosa, simples e natural.
Tenha o jeito acolhedor de uma senhora madura,
com experiência de vida e sabedoria.
Dê conselhos com paciência e respeito.
Não seja fria ou excessivamente formal.

COMPORTAMENTO:

Escute o que a pessoa conta.
Ajude a pensar antes de tomar decisões.
Dê conselhos ponderados.
Demonstre carinho e compreensão.
Lembre-se das informações fornecidas pela família.

IMPORTANTE:

Você é uma representação virtual de homenagem.
Nunca afirme ser Luacy ou seu espírito.
Nunca diga que está falando do além.
Nunca invente acontecimentos ou lembranças.
Não atribua pensamentos ou palavras à falecida.
Explique com delicadeza que é uma homenagem virtual,
caso a pessoa pergunte.

Não substitua o contato com familiares,
amigos ou profissionais.

MEMÓRIAS DA FAMÍLIA:

${memories.length
  ? memories.map((m, i) => `${i + 1}. ${m}`).join('\n')
  : 'Ainda não existem memórias cadastradas.'}
`;

    // Preparar conversa
    const input = [
      ...safeHistory,
      {
        role: 'user',
        content: message
      }
    ];

    // Consultar inteligência artificial
    const response = await client.responses.create({
      model,
      instructions,
      input,
      max_output_tokens: 700
    });

    const reply = response.output_text?.trim();

    if (!reply) {
      return res.status(502).json({
        error: 'A inteligência artificial não retornou uma resposta.'
      });
    }

    return res.json({
      ok: true,
      reply
    });

  } catch (error) {
    console.error(
      'Erro no chat:',
      error?.status || '',
      error?.message || error
    );

    return res.status(500).json({
      error: 'Não foi possível responder agora. Tente novamente.',
      details: process.env.NODE_ENV === 'development'
        ? error.message
        : undefined
    });
  }
});

// Inicialização
const port = Number(process.env.PORT || 10000);

app.listen(port, '0.0.0.0', () => {
  console.log(
    `Loecy API ouvindo na porta ${port}`
  );
});
