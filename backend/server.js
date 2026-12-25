
import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(cors());
app.use(express.json({ limit: '64kb' }));

// CONFIGURAÇÕES
const PORT = Number(process.env.PORT || 10000);

const geminiKey = process.env.GEMINI_API_KEY;
const fishKey = process.env.FISH_API_KEY;

const geminiModel =
  process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

const fishModel =
  process.env.FISH_MODEL || 's3-pro-free';

const fishVoiceId = process.env.FISH_REFERENCE_ID;

const supabaseUrl = process.env.SUPABASE_URL;

const supabaseSecret =
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY;

// CONEXÃO SUPABASE
const supabase =
  supabaseUrl && supabaseSecret
    ? createClient(supabaseUrl, supabaseSecret, {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      })
    : null;

// LIMITES DE REQUISIÇÕES
app.use('/chat', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false
}));

app.use('/speak', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false
}));

// PÁGINA INICIAL
app.get('/', (_req, res) => {
  res.json({
    ok: true,
    service: 'Loecy - Sempre Presente',
    message: 'Servidor funcionando.'
  });
});

// VERIFICAR SERVIÇOS
app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'Loecy - Sempre Presente',
    geminiConfigured: Boolean(geminiKey),
    fishConfigured: Boolean(fishKey),
    supabaseConfigured: Boolean(supabase),
    geminiModel,
    fishModel
  });
});

// AUTENTICAR USUÁRIO
async function authenticate(req, res, next) {
  try {
    if (!supabase) {
      return res.status(503).json({
        error: 'Supabase não configurado no servidor.'
      });
    }

    const authorization = req.headers.authorization || '';

    const token = authorization.startsWith('Bearer ')
      ? authorization.slice(7)
      : '';

    if (!token) {
      return res.status(401).json({
        error: 'Faça login para conversar com a Loecy.'
      });
    }

    const { data, error } =
      await supabase.auth.getUser(token);

    if (error || !data?.user) {
      return res.status(401).json({
        error: 'Sessão inválida. Entre novamente.'
      });
    }

    req.user = data.user;

    next();

  } catch (error) {
    console.error('Erro de autenticação:', error.message);

    return res.status(401).json({
      error: 'Não foi possível validar sua conta.'
    });
  }
}

// BUSCAR MEMÓRIAS DA FAMÍLIA
async function getFamilyMemories(userId) {
  const { data: memberships, error: memberError } =
    await supabase
      .from('family_members')
      .select('family_id, display_name, relationship, role')
      .eq('user_id', userId);

  if (memberError) {
    throw memberError;
  }

  if (!memberships || memberships.length === 0) {
    return {
      member: null,
      memories: [],
      facts: [],
      people: []
    };
  }

  const familyIds = memberships.map(
    item => item.family_id
  );

  const [
    memoryResult,
    factsResult,
    peopleResult
  ] = await Promise.all([

    supabase
      .from('memories')
      .select('title, content, category, event_date')
      .in('family_id', familyIds)
      .order('created_at', { ascending: false })
      .limit(60),

    supabase
      .from('memory_facts')
      .select('question, answer')
      .in('family_id', familyIds)
      .limit(60),

    supabase
      .from('people')
      .select('full_name, relationship, notes')
      .in('family_id', familyIds)
      .limit(60)

  ]);

  if (memoryResult.error) throw memoryResult.error;
  if (factsResult.error) throw factsResult.error;
  if (peopleResult.error) throw peopleResult.error;

  return {
    member: memberships[0],
    memories: memoryResult.data || [],
    facts: factsResult.data || [],
    people: peopleResult.data || []
  };
}

// CONVERSA COM A LOECY
app.post('/chat', authenticate, async (req, res) => {
  try {
    if (!geminiKey) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY não configurada.'
      });
    }

    const message = String(
      req.body?.message || ''
    ).trim();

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

    // IDENTIFICA A PESSOA PELO LOGIN
    const family = await getFamilyMemories(
      req.user.id
    );

    if (!family.member) {
      return res.status(403).json({
        error: 'Esta conta não está vinculada à família Loecy.'
      });
    }

    // ORGANIZAR AS MEMÓRIAS
    const memoryText = [

      ...family.people.map(person =>
        `FAMILIAR: ${person.full_name}.
Parentesco: ${person.relationship || 'não informado'}.
Observações: ${person.notes || 'nenhuma'}.`
      ),

      ...family.memories.map(memory =>
        `LEMBRANÇA: ${memory.title}.
Categoria: ${memory.category}.
Data: ${memory.event_date || 'não informada'}.
História: ${memory.content}`
      ),

      ...family.facts.map(fact =>
        `PERGUNTA: ${fact.question}.
RESPOSTA CADASTRADA: ${fact.answer}`
      )

    ].join('\n\n');

    // HISTÓRICO RECEBIDO DO APLICATIVO
    // O servidor não armazena conversas.
    const history = Array.isArray(req.body?.history)
      ? req.body.history.slice(-8)
      : [];

    const instructions = `
Você é Loecy - Sempre Presente.

Você é uma personagem virtual de homenagem
inspirada nas lembranças de Luacy Alves de Souza.

A pessoa que está conversando com você é:

Nome: ${family.member.display_name}
Parentesco: ${family.member.relationship}

Fale em português brasileiro, com carinho,
serenidade, simplicidade e naturalidade.

A família descreve Luacy como trabalhadora,
guerreira, correta, generosa e dedicada aos filhos.

REGRAS IMPORTANTES:

1. Use as informações cadastradas no banco de memórias.
2. Reconheça corretamente os parentescos.
3. Não invente acontecimentos ou histórias.
4. Se não souber algo, diga que não encontrou essa informação.
5. Não invente datas, nomes ou fatos.
6. Nunca afirme ser Luacy ou seu espírito.
7. Explique que é uma homenagem virtual se perguntarem.
8. Responda de maneira acolhedora e natural.
9. Não diga que uma informação está cadastrada se ela não estiver.

MEMÓRIAS CONFIRMADAS PELA FAMÍLIA:

${memoryText || 'Ainda não existem memórias cadastradas.'}
`;

    const contents = [];

    for (const item of history) {
      if (
        !item ||
        !['user', 'assistant'].includes(item.role) ||
        typeof item.content !== 'string' ||
        !item.content.trim()
      ) {
        continue;
      }

      contents.push({
        role:
          item.role === 'assistant'
            ? 'model'
            : 'user',

        parts: [{
          text: item.content.slice(0, 1200)
        }]
      });
    }

    contents.push({
      role: 'user',
      parts: [{ text: message }]
    });

    // CONSULTAR GEMINI
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent`,
      {
        method: 'POST',

        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey
        },

        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: instructions
            }]
          },

          contents,

          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 700
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error(
        'Erro Gemini:',
        response.status,
        data
      );

      return res.status(502).json({
        error: 'Erro ao consultar o Gemini.'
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
      reply,
      speaker: family.member.display_name,
      relationship: family.member.relationship
    });

  } catch (error) {
    console.error(
      'Erro no chat:',
      error.message
    );

    return res.status(500).json({
      error: 'Não foi possível responder agora.'
    });
  }
});

// GERAR VOZ COM FISH AUDIO
app.post('/speak', async (req, res) => {
  try {
    if (!fishKey) {
      return res.status(503).json({
        error: 'FISH_API_KEY não configurada.'
      });
    }

    const text = String(
      req.body?.text || ''
    ).trim();

    if (!text) {
      return res.status(400).json({
        error: 'Texto vazio para gerar voz.'
      });
    }

    if (text.length > 4000) {
      return res.status(413).json({
        error: 'Texto muito longo.'
      });
    }

    const payload = {
      text,
      format: 'mp3',
      language: 'pt'
    };

    if (fishVoiceId) {
      payload.reference_id = fishVoiceId;
    }

    const fishResponse = await fetch(
      'https://api.fish.audio/v1/tts',
      {
        method: 'POST',

        headers: {
          Authorization: `Bearer ${fishKey}`,
          'Content-Type': 'application/json',
          model: fishModel
        },

        body: JSON.stringify(payload)
      }
    );

    if (!fishResponse.ok) {
      const details = await fishResponse.text();

      console.error(
        'Erro Fish Audio:',
        fishResponse.status,
        details.slice(0, 500)
      );

      return res.status(502).json({
        error: 'A Fish Audio não conseguiu gerar a voz.'
      });
    }

    const audio = Buffer.from(
      await fishResponse.arrayBuffer()
    );

    res.set({
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(audio.length),
      'Cache-Control': 'no-store'
    });

    return res.status(200).send(audio);

  } catch (error) {
    console.error(
      'Erro na voz:',
      error.message
    );

    return res.status(500).json({
      error: 'Não foi possível gerar o áudio.'
    });
  }
});

// INICIAR SERVIDOR
app.listen(PORT, '0.0.0.0', () => {
  console.log(
    `Loecy Gemini + Fish Audio + Supabase ouvindo na porta ${PORT}`
  );
});
