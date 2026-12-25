
import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '64kb' }));

const PORT = Number(process.env.PORT || 10000);

const fishKey = process.env.FISH_API_KEY;
const fishModel = process.env.FISH_MODEL || 's3-pro-free';
const fishVoiceId = process.env.FISH_REFERENCE_ID;

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseSecret =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabase =
    supabaseUrl && supabaseSecret
        ? createClient(supabaseUrl, supabaseSecret, {
            auth: {
                autoRefreshToken: false,
                persistSession: false
            }
        })
        : null;

// LIMITES
app.use('/chat', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false
}));

app.use('/responses', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false
}));

app.use('/speak', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    standardHeaders: 'draft-8',
    legacyHeaders: false
}));

// INÍCIO
app.get('/', (_req, res) => {
    res.json({
        ok: true,
        service: 'Loecy - Sempre Presente',
        message: 'Banco de respostas e voz funcionando.'
    });
});

// VERIFICAR SERVIDOR
app.get('/health', (_req, res) => {
    res.json({
        ok: true,
        service: 'Loecy - Sempre Presente',
        supabaseConfigured: Boolean(supabase),
        fishConfigured: Boolean(fishKey),
        responseMode: 'database_only'
    });
});

// AUTENTICAÇÃO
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
                error: 'Faça login para usar a Loecy.'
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
        console.error('Erro autenticação:', error.message);

        return res.status(401).json({
            error: 'Não foi possível validar sua conta.'
        });
    }
}

// IDENTIFICAR FAMÍLIA
async function getMembership(userId) {
    const { data, error } = await supabase
        .from('family_members')
        .select('family_id, display_name, relationship, role')
        .eq('user_id', userId);

    if (error) throw error;

    return data || [];
}

async function getFamilyForUser(userId) {
    const memberships = await getMembership(userId);

    if (!memberships.length) return null;

    return memberships[0];
}

// NORMALIZAR PERGUNTAS
function normalize(value) {
    return String(value || '')
        .toLocaleLowerCase('pt-BR')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

const STOP_WORDS = new Set([
    'a', 'o', 'as', 'os', 'um', 'uma',
    'de', 'do', 'da', 'dos', 'das',
    'que', 'quem', 'qual', 'quais',
    'como', 'quando', 'onde', 'porque',
    'por', 'para', 'com', 'e', 'ou',
    'foi', 'sao', 'ser', 'me', 'minha',
    'meu', 'minhas', 'meus', 'voce',
    'voces', 'ela', 'ele', 'isso',
    'essa', 'esse', 'sobre', 'tem', 'tinha'
]);

function words(value) {
    return normalize(value)
        .split(' ')
        .filter(word =>
            word.length > 1 && !STOP_WORDS.has(word)
        );
}

// ENCONTRAR MELHOR RESPOSTA
function findBestResponse(message, rows) {
    const normalizedMessage = normalize(message);
    const messageWords = new Set(words(message));

    let best = null;
    let bestScore = 0;

    for (const row of rows) {
        if (!row.active) continue;

        const normalizedQuestion = normalize(row.question);

        const keywords = (row.keywords || [])
            .map(normalize)
            .filter(Boolean);

        if (normalizedMessage === normalizedQuestion) {
            return row;
        }

        if (
            normalizedQuestion.length >= 5 &&
            (
                normalizedMessage.includes(normalizedQuestion) ||
                normalizedQuestion.includes(normalizedMessage)
            )
        ) {
            return row;
        }

        const terms = new Set([
            ...words(row.question),
            ...keywords.flatMap(words)
        ]);

        if (!terms.size || !messageWords.size) continue;

        let matches = 0;

        for (const term of terms) {
            if (messageWords.has(term)) matches++;
        }

        const coverage =
            matches / Math.max(
                1,
                Math.min(messageWords.size, terms.size)
            );

        const precision = matches / terms.size;

        const score =
            coverage * 0.65 + precision * 0.35;

        if (matches >= 2 && score > bestScore) {
            bestScore = score;
            best = row;
        }
    }

    return bestScore >= 0.42 ? best : null;
}

// CONVERSA: SOMENTE BANCO DE DADOS
app.post('/chat', authenticate, async (req, res) => {
    try {
        const message = String(
            req.body?.message || ''
        ).trim();

        if (!message) {
            return res.status(400).json({
                error: 'Digite uma pergunta para a Loecy.'
            });
        }

        if (message.length > 4000) {
            return res.status(413).json({
                error: 'Pergunta muito longa.'
            });
        }

        // IDENTIFICAR QUEM ESTÁ FALANDO
        const member = await getFamilyForUser(req.user.id);

        if (!member) {
            return res.status(403).json({
                error: 'Esta conta não está vinculada à família Loecy.'
            });
        }

        // CONSULTAR BANCO
        const { data: responses, error } = await supabase
            .from('responses')
            .select(
                'id, question, keywords, answer, category, active'
            )
            .eq('family_id', member.family_id)
            .eq('active', true)
            .limit(500);

        if (error) throw error;

        const found = findBestResponse(
            message,
            responses || []
        );

        let reply;

        if (found) {
            reply = found.answer;
        } else {
            reply =
                'Ainda não tenho essa resposta cadastrada. ' +
                'Peça ao Evandro ou à Karen para adicionar ' +
                'essa informação ao banco de respostas.';
        }

        return res.json({
            ok: true,
            reply,
            matched: Boolean(found),
            responseId: found?.id || null,
            speaker: member.display_name,
            relationship: member.relationship,
            mode: 'database_only'
        });

    } catch (error) {
        console.error('Erro no chat:', error.message);

        return res.status(500).json({
            error: 'Não foi possível consultar o banco de respostas.'
        });
    }
});

// LISTAR RESPOSTAS
app.get('/responses', authenticate, async (req, res) => {
    try {
        const member = await getFamilyForUser(req.user.id);

        if (!member) {
            return res.status(403).json({
                error: 'Conta sem família vinculada.'
            });
        }

        const { data, error } = await supabase
            .from('responses')
            .select('*')
            .eq('family_id', member.family_id)
            .order('created_at', { ascending: false })
            .limit(500);

        if (error) throw error;

        return res.json({
            ok: true,
            responses: data || []
        });

    } catch (error) {
        console.error('Erro ao listar:', error.message);

        return res.status(500).json({
            error: 'Não foi possível listar as respostas.'
        });
    }
});

// PERMISSÃO DE ADMINISTRAÇÃO
async function requireEditor(req, res, next) {
    try {
        const member = await getFamilyForUser(req.user.id);

        if (!member) {
            return res.status(403).json({
                error: 'Conta sem família vinculada.'
            });
        }

        if (!['admin', 'editor'].includes(member.role)) {
            return res.status(403).json({
                error: 'Somente administradores e editores podem alterar respostas.'
            });
        }

        req.familyMember = member;
        next();

    } catch (error) {
        console.error('Erro de permissão:', error.message);

        return res.status(500).json({
            error: 'Não foi possível verificar a permissão.'
        });
    }
}

// VALIDAR CADASTRO
function validateResponseBody(body) {
    const question = String(
        body?.question || ''
    ).trim();

    const answer = String(
        body?.answer || ''
    ).trim();

    const category = String(
        body?.category || 'Geral'
    ).trim();

    const keywords = Array.isArray(body?.keywords)
        ? body.keywords
            .map(item => String(item).trim())
            .filter(Boolean)
            .slice(0, 40)
        : String(body?.keywords || '')
            .split(',')
            .map(item => item.trim())
            .filter(Boolean)
            .slice(0, 40);

    if (!question || !answer) {
        return {
            error: 'Preencha a pergunta e a resposta.'
        };
    }

    if (
        question.length > 500 ||
        answer.length > 4000 ||
        category.length > 100
    ) {
        return {
            error: 'Um dos campos ultrapassou o tamanho permitido.'
        };
    }

    return {
        question,
        answer,
        category: category || 'Geral',
        keywords
    };
}

// CADASTRAR RESPOSTA
app.post(
    '/responses',
    authenticate,
    requireEditor,
    async (req, res) => {
        try {
            const input = validateResponseBody(req.body);

            if (input.error) {
                return res.status(400).json({
                    error: input.error
                });
            }

            const { data, error } = await supabase
                .from('responses')
                .insert({
                    family_id: req.familyMember.family_id,
                    question: input.question,
                    keywords: input.keywords,
                    answer: input.answer,
                    category: input.category,
                    active: true,
                    created_by: req.user.id
                })
                .select()
                .single();

            if (error) throw error;

            return res.status(201).json({
                ok: true,
                response: data
            });

        } catch (error) {
            console.error('Erro ao cadastrar:', error.message);

            return res.status(500).json({
                error: 'Não foi possível cadastrar a resposta.'
            });
        }
    }
);

// EDITAR RESPOSTA
app.put(
    '/responses/:id',
    authenticate,
    requireEditor,
    async (req, res) => {
        try {
            const input = validateResponseBody(req.body);

            if (input.error) {
                return res.status(400).json({
                    error: input.error
                });
            }

            const { data, error } = await supabase
                .from('responses')
                .update({
                    question: input.question,
                    keywords: input.keywords,
                    answer: input.answer,
                    category: input.category,
                    updated_at: new Date().toISOString()
                })
                .eq('id', req.params.id)
                .eq('family_id', req.familyMember.family_id)
                .select()
                .maybeSingle();

            if (error) throw error;

            if (!data) {
                return res.status(404).json({
                    error: 'Resposta não encontrada.'
                });
            }

            return res.json({
                ok: true,
                response: data
            });

        } catch (error) {
            console.error('Erro ao editar:', error.message);

            return res.status(500).json({
                error: 'Não foi possível editar a resposta.'
            });
        }
    }
);

// EXCLUIR RESPOSTA
app.delete(
    '/responses/:id',
    authenticate,
    requireEditor,
    async (req, res) => {
        try {
            const { data, error } = await supabase
                .from('responses')
                .delete()
                .eq('id', req.params.id)
                .eq('family_id', req.familyMember.family_id)
                .select('id')
                .maybeSingle();

            if (error) throw error;

            if (!data) {
                return res.status(404).json({
                    error: 'Resposta não encontrada.'
                });
            }

            return res.json({
                ok: true,
                deleted: true
            });

        } catch (error) {
            console.error('Erro ao excluir:', error.message);

            return res.status(500).json({
                error: 'Não foi possível excluir a resposta.'
            });
        }
    }
);

// VOZ FISH AUDIO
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
                error: 'Texto vazio para gerar áudio.'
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
        console.error('Erro na voz:', error.message);

        return res.status(500).json({
            error: 'Não foi possível gerar o áudio.'
        });
    }
});

// INICIAR SERVIDOR
app.listen(PORT, '0.0.0.0', () => {
    console.log(
        `Loecy - Banco de respostas + Fish Audio na porta ${PORT}`
    );
});
