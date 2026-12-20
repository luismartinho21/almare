import { onRequest } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { getAllowedOrigins, verifyAuthToken } from './security';

const REGION = 'europe-west1';
const MAX_BASE64_LENGTH = 4 * 1024 * 1024; // 4 MB por imagem

export interface HaircutRecommendation {
  name: string;
  description: string;
  whyItFits: string;
  stylingTip: string;
}

export interface HaircutAnalysisReport {
  faceShape: string;
  facialFeatures: string[];
  recommendedCuts: HaircutRecommendation[];
  beardOrFinishTip: string;
  summaryForClient: string;
}

const SYSTEM_PROMPT = `És o visagista e consultor de imagem sénior da barbearia e salão Almare.
Vais receber 2 fotografias de um cliente (frente e perfil/lateral).
Analisa os traços faciais, proporções do rosto, linha do maxilar, testa, tipo/densidade de cabelo visível e cria um relatório de visagismo e recomendação de cortes em Português de Portugal (PT-PT), tom profissional, elegante e direto.

Responde EXCLUSIVAMENTE em JSON válido com esta estrutura exata:
{
  "faceShape": "Ex: Oval / Quadrado / Diamante / Redondo / Triangular / Coração",
  "facialFeatures": [
    "Traço 1 observado (ex: Maxilar definido e proporcional)",
    "Traço 2 observado (ex: Testa média com entradas ligeiras)",
    "Traço 3 observado (ex: Cabelo com boa densidade e textura ondulada)"
  ],
  "recommendedCuts": [
    {
      "name": "Nome do Corte 1",
      "description": "Descrição técnica curta (ex: Fade médio nas laterais com topo texturizado 4-5cm)",
      "whyItFits": "Por que favorece os traços deste cliente",
      "stylingTip": "Produto ou dica rápida de finalização"
    },
    {
      "name": "Nome do Corte 2",
      "description": "Descrição técnica curta",
      "whyItFits": "Por que favorece os traços deste cliente",
      "stylingTip": "Produto ou dica rápida de finalização"
    },
    {
      "name": "Nome do Corte 3",
      "description": "Descrição técnica curta",
      "whyItFits": "Por que favorece os traços deste cliente",
      "stylingTip": "Produto ou dica rápida de finalização"
    }
  ],
  "beardOrFinishTip": "Sugestão de acabamento de barba, patilhas ou contorno para equilibrar o rosto",
  "summaryForClient": "Resumo curto e simpático (2 frases) para mostrar ao cliente no cartão final Almare."
}`;

function stripDataUrlPrefix(base64OrDataUrl: string): { mimeType: string; data: string } {
  const match = base64OrDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return { mimeType: 'image/jpeg', data: base64OrDataUrl };
}

export const analyzeHaircut = onRequest(
  {
    region: REGION,
    cors: getAllowedOrigins(),
    maxInstances: 10,
    timeoutSeconds: 60,
    memory: '512MiB',
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    // Apenas equipa autenticada (Staff, Gestor ou Admin) pode consumir a API Gemini
    const authResult = await verifyAuthToken(req as any, [
      'admin',
      'gestor_barber',
      'gestor_beauty',
      'staff',
    ]);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      logger.error('GEMINI_API_KEY is not configured');
      res.status(500).json({ error: 'GEMINI_API_KEY não configurada no servidor.' });
      return;
    }

    const { frontPhotoBase64, sidePhotoBase64, clientName, notes } = req.body ?? {};
    if (typeof frontPhotoBase64 !== 'string' || typeof sidePhotoBase64 !== 'string') {
      res.status(400).json({ error: 'São necessárias 2 fotos (frontPhotoBase64 e sidePhotoBase64).' });
      return;
    }

    if (frontPhotoBase64.length > MAX_BASE64_LENGTH || sidePhotoBase64.length > MAX_BASE64_LENGTH) {
      res.status(413).json({ error: 'As fotografias excedem o tamanho máximo permitido (4 MB).' });
      return;
    }

    const frontImg = stripDataUrlPrefix(frontPhotoBase64);
    const sideImg = stripDataUrlPrefix(sidePhotoBase64);

    const userText = [
      clientName ? `Cliente: ${String(clientName).slice(0, 80)}` : null,
      notes ? `Notas do funcionário: ${String(notes).slice(0, 300)}` : null,
      'Analisa as 2 fotos (1ª frente, 2ª perfil) e gera o relatório de cortes Almare.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: SYSTEM_PROMPT }],
            },
            contents: [
              {
                role: 'user',
                parts: [
                  { text: userText },
                  { inlineData: { mimeType: frontImg.mimeType, data: frontImg.data } },
                  { inlineData: { mimeType: sideImg.mimeType, data: sideImg.data } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.4,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (!geminiRes.ok) {
        const errText = await geminiRes.text();
        logger.error('Gemini API error', { status: geminiRes.status, errText });
        res.status(502).json({ error: 'Erro ao contactar a IA Gemini.' });
        return;
      }

      const payload = (await geminiRes.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };

      const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        res.status(502).json({ error: 'Resposta vazia da IA.' });
        return;
      }

      const report = JSON.parse(rawText) as HaircutAnalysisReport;
      res.status(200).json({ report });
    } catch (err) {
      logger.error('analyzeHaircut failed', err);
      res.status(500).json({ error: 'Falha ao processar a análise de corte.' });
    }
  }
);
