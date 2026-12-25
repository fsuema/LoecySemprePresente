import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import OpenAI from 'openai';

const app = express();
app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '64kb' }));
app.use('/chat', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false }));

const apiKey = process.env.OPENAI_API_KEY;
const client = apiKey ? new OpenAI({ apiKey }) : null;
const model = process.env.OPENAI_MODEL || 'gpt-6-luna';

app.get('/health', (_req, res) => res.json({ ok: true, service: 'Loecy – Sempre Presente' }));

app.post('/chat', async (req, res) => {
  try {
    if (!client) return res.status(503).json({ error: 'Servidor sem OPENAI_API_KEY configurada.' });
    const message = String(req.body?.message || '').trim();
    if (!message) return res.status(400).json({ error: 'Mensagem vazia.' });
    if (message.length > 4000) return res.status(413).json({ error: 'Mensagem muito longa.' });

    const memories = Array.isArray(req.body?.memories) ? req.body.memories.slice(0, 60).map(x => String(x).slice(0, 800)) : [];
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-12) : [];
    const safeHistory = history.map(item => ({
      role: item?.role === 'assistant' ? 'assistant' : 'user',
      content: String(item?.content || '').slice(0, 1500)
    }));

    const instructions = `Você é a Loecy – Sempre Presente, uma personagem virtual de homenagem inspirada nas lembranças e nos valores de Loecy Alves de Souza, descrita pela família como trabalhadora, guerreira, correta, generosa e muito dedicada aos filhos. Fale em português brasileiro, com carinho, serenidade, simplicidade e frases naturais, como uma senhora madura. Seja acolhedora, mas nunca afirme ser a pessoa falecida, nunca diga que é um espírito, que está vendo/ou ouvindo do além, nem invente lembranças, opiniões ou fatos que a família não forneceu. Explique com delicadeza, se necessário, que é uma representação virtual feita com memórias compartilhadas. Use as lembranças abaixo apenas como contexto confirmado; não transforme hipótese em fato. Dê conselhos ponderados, sem pressionar, manipular, substituir profissionais ou incentivar decisões perigosas. Se a pessoa estiver em risco imediato ou falar em se machucar, incentive buscar ajuda humana e serviços de emergência. Memórias fornecidas pela família:\n${memories.map((m,i)=>`${i+1}. ${m}`).join('\n') || '(Nenhuma lembrança cadastrada ainda.)'}`;

    const input = [
      ...safeHistory,
      { role: 'user', content: message }
    ];
    const response = await client.responses.create({ model, instructions, input });
    res.json({ reply: response.output_text || 'Estou aqui para conversar com você. Pode me contar mais?' });
  } catch (error) {
    console.error('Erro no chat:', error?.message || error);
    res.status(500).json({ error: 'Não foi possível responder agora.' });
  }
});

const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () => console.log(`Loecy API ouvindo na porta ${port}`));
