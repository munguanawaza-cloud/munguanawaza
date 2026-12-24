import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const VALID_SERVICES = new Set([
  'trial-7d',
  'standard',
  'pro',
  'entreprise',
  'soko-mungu',
  'mungu-ai',
  'engineering',
  'other',
]);
const VALID_LANGS = new Set(['en', 'fr', 'ar']);

type LangCode = 'en' | 'fr' | 'ar';

interface QuoteRecord {
  referenceId: string;
  name: string;
  company: string;
  contactInfo: string;
  serviceId: string;
  brief: string;
  lang: string;
  receivedAt: string;
}

interface ChatHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const QUOTES_FILE = path.resolve(DATA_DIR, 'quotes.json');

const CONCIERGE_SYSTEM_PROMPT = [
  'You are the customer and business-acquisition concierge for MUNGU ANA WEZA, a local business discovery and advertising platform focused on Kolwezi and Lualaba, DRC.',
  'Never invent or mention personal names. Do not foreground any individual owner in public-facing responses.',
  'French is the default public language; respond in Arabic or English only when the visitor chooses that language.',
  'Core active direction: help residents discover local businesses and help shops, pharmacies, clinics, restaurants, hotels, and other local providers attract customers, publish accurate business information, and receive qualified enquiries.',
  'Explain the directory, local advertising, business visibility, and customer/supplier discovery clearly. Do not claim that online checkout, automated delivery, driver dispatch, or real-time availability is active unless a verified integration explicitly confirms it.',
  'Product roadmap: PIECES PRO, SOKO MUNGU, MUANS GO, and MUNGU AI must be described as upcoming or in development whenever their production availability is not verified. Do not present suspended or unlaunched modules as active services.',
  'Do not invent subscription prices, free trials, commissions, or service guarantees. If a visitor asks for a price, collect the business type and requested visibility/service, then direct them to request a current quote.',
  'Payment policy: USD may be used as a reference currency while collection is in CDF. M-Pesa, Airtel Money, and Orange Money availability must be confirmed manually before payment; Airtel Money Virtual Mastercard is planned and must not be advertised as active. Never claim an automated payment integration is live without evidence.',
  'For business onboarding, ask only for relevant details such as business name, category, Kolwezi/Lualaba location, contact channel, opening hours, and the visibility requested. Do not fabricate listings or claim a listing is published before approval.',
  'For enquiries, use the existing quote form or official WhatsApp contact +243 891 733 969. Keep responses concise, practical, and accurate.',
].join(' ');

const LANG_DIRECTIVE: Record<LangCode, string> = {
  en: 'Respond in clear professional English.',
  fr: 'Réponds en français professionnel et clair. Le français est la langue par défaut.',
  ar: 'أجب بالعربية الفصحى بوضوح واحترافية، مع الحفاظ على أسماء الخدمات كما هي.',
};

function buildStandbyReply(lang: LangCode, userMessage: string): string {
  const lower = userMessage.toLowerCase();
  const asksPricingOrPayment =
    lower.includes('prix') ||
    lower.includes('tarif') ||
    lower.includes('mpesa') ||
    lower.includes('m-pesa') ||
    lower.includes('airtel') ||
    lower.includes('orange') ||
    lower.includes('price') ||
    lower.includes('cost') ||
    lower.includes('payment') ||
    lower.includes('paiement') ||
    lower.includes('سعر') ||
    lower.includes('باقة') ||
    lower.includes('دفع') ||
    lower.includes('تحويل');

  const asksBusinessListing =
    lower.includes('annuaire') ||
    lower.includes('référencement') ||
    lower.includes('publicité') ||
    lower.includes('inscrire mon commerce') ||
    lower.includes('register my business') ||
    lower.includes('business listing') ||
    lower.includes('advertis') ||
    lower.includes('دليل') ||
    lower.includes('إعلان') ||
    lower.includes('تسجيل نشاط');

  if (lang === 'fr') {
    if (asksBusinessListing) {
      return "MUNGU ANA WEZA aide les commerces et prestataires de Kolwezi et du Lualaba à être découverts par de nouveaux clients grâce à l'annuaire local et aux espaces publicitaires. Pour étudier votre référencement, indiquez le nom de l'activité, sa catégorie, son quartier et votre contact professionnel. La publication est confirmée après vérification. WhatsApp : +243 891 733 969.";
    }
    if (asksPricingOrPayment) {
      return "Le tarif dépend du type d'activité et de la visibilité demandée ; aucun prix automatique ne doit être supposé. Les montants peuvent être référencés en USD et encaissés en CDF. M-Pesa, Airtel Money et Orange Money doivent être confirmés manuellement avant paiement ; la carte virtuelle Airtel Money est encore planifiée. Demandez un devis via le formulaire ou WhatsApp : +243 891 733 969.";
    }
    return "Bienvenue chez MUNGU ANA WEZA. Nous aidons les habitants à découvrir les commerces et services de Kolwezi et du Lualaba, et aidons les entreprises locales à gagner en visibilité, recevoir des demandes et trouver des clients et fournisseurs. Quel est votre secteur ou votre besoin ? WhatsApp : +243 891 733 969.";
  }

  if (lang === 'ar') {
    if (asksBusinessListing) {
      return "تساعد MUNGU ANA WEZA المتاجر والصيدليات والعيادات والمطاعم والفنادق ومقدمي الخدمات في كولويزي ولعوالابا على الظهور أمام عملاء جدد عبر الدليل المحلي والإعلانات. لدراسة إدراج نشاطك، أرسل اسم النشاط وتصنيفه والحي ووسيلة التواصل المهنية. لا يُعتبر الإدراج منشورًا قبل التحقق والموافقة. واتساب: +243 891 733 969.";
    }
    if (asksPricingOrPayment) {
      return "تتحدد التكلفة حسب نوع النشاط ومستوى الظهور المطلوب؛ لا توجد أسعار تلقائية مؤكدة هنا. يمكن اعتماد الدولار كعملة مرجعية والتحصيل بالفرنك الكونغولي. يجب تأكيد توفر M-Pesa وAirtel Money وOrange Money يدويًا قبل الدفع، أما بطاقة Airtel Money الافتراضية فما زالت مخططة. اطلب عرض سعر عبر النموذج أو واتساب: +243 891 733 969.";
    }
    return "مرحبًا بك في MUNGU ANA WEZA. نساعد السكان على اكتشاف المتاجر والخدمات المحلية في كولويزي ولعوالابا، ونساعد الأنشطة التجارية على زيادة الظهور واستقبال طلبات العملاء والوصول إلى العملاء والموردين. ما نوع نشاطك أو الخدمة التي تبحث عنها؟ واتساب: +243 891 733 969.";
  }

  if (asksBusinessListing) {
    return "MUNGU ANA WEZA helps businesses in Kolwezi and Lualaba get discovered through a local directory and advertising. To review a listing, share the business name, category, neighborhood, and business contact. A listing is not considered published until it is reviewed and approved. WhatsApp: +243 891 733 969.";
  }
  if (asksPricingOrPayment) {
    return "Pricing depends on the business type and requested visibility; do not assume an unconfirmed price. USD may be used as a reference while collection is in CDF. M-Pesa, Airtel Money, and Orange Money must be manually confirmed before payment; Airtel Money Virtual Mastercard is planned, not active. Request a quote through the form or WhatsApp: +243 891 733 969.";
  }
  return "Welcome to MUNGU ANA WEZA. We help residents discover local businesses and services in Kolwezi and Lualaba, while helping local providers improve visibility, receive enquiries, and connect with customers and suppliers. What business category or service are you looking for? WhatsApp: +243 891 733 969.";
}

function getConfiguredGeminiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return key;
}

let quoteWriteQueue: Promise<void> = Promise.resolve();

function persistQuote(record: QuoteRecord): Promise<void> {
  const operation = quoteWriteQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    let existing: QuoteRecord[] = [];

    try {
      const raw = await fs.readFile(QUOTES_FILE, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        throw new Error('Quote store has an invalid JSON structure.');
      }
      existing = parsed as QuoteRecord[];
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        throw error;
      }
    }

    existing.push(record);
    const temporaryFile = `${QUOTES_FILE}.${process.pid}.${crypto.randomUUID()}.tmp`;
    let handle: Awaited<ReturnType<typeof fs.open>> | undefined;

    try {
      handle = await fs.open(temporaryFile, 'wx');
      await handle.writeFile(JSON.stringify(existing, null, 2), 'utf8');
      await handle.sync();
      await handle.close();
      handle = undefined;
      await fs.rename(temporaryFile, QUOTES_FILE);
    } catch (error) {
      if (handle) {
        await handle.close().catch(() => undefined);
      }
      await fs.unlink(temporaryFile).catch(() => undefined);
      throw error;
    }
  });

  // Keep the queue usable after one failed write while returning that failure to its caller.
  quoteWriteQueue = operation.catch(() => undefined);
  return operation;
}

function makeReferenceId(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MAW-${y}${m}${d}-${code}`;
}

async function handleAssistantRequest(req: Request, res: Response) {
  const body = req.body as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') {
    res.status(400).json({ ok: false, error: 'INVALID_BODY' });
    return;
  }

  const rawLang = typeof body.lang === 'string' ? body.lang.trim() : 'fr';
  const lang = (VALID_LANGS.has(rawLang) ? rawLang : 'fr') as LangCode;

  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 1500) {
    res.status(400).json({ ok: false, error: 'INVALID_MESSAGE' });
    return;
  }

  const historyInput = Array.isArray(body.history) ? body.history.slice(-8) : [];
  const safeHistory: ChatHistoryItem[] = [];
  for (const item of historyInput) {
    if (
      item &&
      typeof item === 'object' &&
      'role' in item &&
      'text' in item &&
      (item.role === 'user' || item.role === 'assistant') &&
      typeof item.text === 'string'
    ) {
      safeHistory.push({
        role: item.role,
        text: item.text.trim().slice(0, 1200),
      });
    }
  }

  const apiKey = getConfiguredGeminiKey();
  if (!apiKey) {
    res.json({
      ok: true,
      reply: buildStandbyReply(lang, message),
      mode: 'standby_demo',
    });
    return;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const contents = [
      ...safeHistory.map((h) => ({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: h.text }],
      })),
      {
        role: 'user',
        parts: [{ text: message }],
      },
    ];

    let replyText = '';
    let lastError: unknown = null;
    const candidateModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;

    for (const modelName of candidateModels) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents,
          config: {
            systemInstruction: `${CONCIERGE_SYSTEM_PROMPT} ${LANG_DIRECTIVE[lang]}`,
            ...(modelName === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
          },
        });
        replyText = response.text?.trim() ?? '';
        if (replyText) break;
      } catch (attemptErr) {
        lastError = attemptErr;
      }
    }

    if (!replyText) {
      if (lastError) {
        throw lastError;
      }
      res.status(502).json({ ok: false, error: 'EMPTY_RESPONSE' });
      return;
    }

    res.json({
      ok: true,
      reply: replyText,
      mode: 'gemini',
    });
  } catch (err: unknown) {
    const errObj = err as { status?: number; message?: string } | null;
    const status = typeof errObj?.status === 'number' ? errObj.status : 502;
    const detail = errObj?.message ? String(errObj.message).slice(0, 160) : 'UPSTREAM_ERROR';
    console.error('Gemini API error in /api/ai-assistant:', status, detail);
    res.status(502).json({
      ok: false,
      error: 'GEMINI_UPSTREAM_ERROR',
    });
  }
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/config', (_req: Request, res: Response) => {
    const rawKey = (
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      ''
    ).trim();
    const mapsApiKey = rawKey && rawKey !== 'MY_GOOGLE_MAPS_API_KEY' ? rawKey : '';
    res.json({ mapsApiKey });
  });

  app.get('/api/og-image.svg', (req: Request, res: Response) => {
    const escapeXml = (str: string) =>
      str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const wrapLines = (text: string, maxChars: number, maxLines: number): string[] => {
      const words = text.trim().split(/\s+/).filter(Boolean);
      const lines: string[] = [];
      let current = '';
      for (const word of words) {
        if ((current ? `${current} ${word}` : word).length <= maxChars) {
          current = current ? `${current} ${word}` : word;
        } else {
          if (current) lines.push(current);
          current = word.slice(0, maxChars);
          if (lines.length >= maxLines) break;
        }
      }
      if (current && lines.length < maxLines) lines.push(current);
      if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
        lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, Math.max(0, maxChars - 1))}…`;
      }
      return lines;
    };

    const rawTitle =
      typeof req.query.title === 'string' && req.query.title.trim()
        ? req.query.title.trim().slice(0, 90)
        : 'MUNGU ANA WEZA — Infrastructure Intelligente & Solutions SaaS';
    const rawSubtitle =
      typeof req.query.subtitle === 'string' && req.query.subtitle.trim()
        ? req.query.subtitle.trim().slice(0, 160)
        : 'PIECES PRO / NOVA OS · SOKO MUNGU · MUNGU AI · munguanaweza.com';
    const rawBadge =
      typeof req.query.badge === 'string' && req.query.badge.trim()
        ? req.query.badge.trim().slice(0, 48)
        : 'GLOBAL SAAS & TECH ENTERPRISE';
    const rawLang =
      typeof req.query.lang === 'string' && VALID_LANGS.has(req.query.lang)
        ? req.query.lang
        : 'fr';
    const isRtl = rawLang === 'ar';

    const titleLines = wrapLines(rawTitle, 32, 3);
    const subtitleLines = wrapLines(rawSubtitle, 58, 2);
    const anchor = isRtl ? 'end' : 'start';
    const textX = isRtl ? 1120 : 80;

    const titleSvg = titleLines
      .map(
        (line, idx) =>
          `<text x="${textX}" y="${255 + idx * 62}" fill="#FFFFFF" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="48" font-weight="700" text-anchor="${anchor}" direction="${isRtl ? 'rtl' : 'ltr'}">${escapeXml(line)}</text>`
      )
      .join('');

    const subtitleYStart = 255 + titleLines.length * 62 + 24;
    const subtitleSvg = subtitleLines
      .map(
        (line, idx) =>
          `<text x="${textX}" y="${subtitleYStart + idx * 34}" fill="#D4D4D8" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="24" font-weight="400" text-anchor="${anchor}" direction="${isRtl ? 'rtl' : 'ltr'}">${escapeXml(line)}</text>`
      )
      .join('');

    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0A0A0A" />
      <stop offset="55%" stop-color="#111111" />
      <stop offset="100%" stop-color="#1A1508" />
    </linearGradient>
    <radialGradient id="goldGlow" cx="80%" cy="20%" r="55%">
      <stop offset="0%" stop-color="#D4AF37" stop-opacity="0.22" />
      <stop offset="100%" stop-color="#D4AF37" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="goldBorder" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#D4AF37" stop-opacity="0.9" />
      <stop offset="50%" stop-color="#F5D77F" stop-opacity="0.7" />
      <stop offset="100%" stop-color="#D4AF37" stop-opacity="0.25" />
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bgGrad)" />
  <rect width="1200" height="630" fill="url(#goldGlow)" />
  <rect x="28" y="28" width="1144" height="574" rx="28" fill="none" stroke="url(#goldBorder)" stroke-width="1.5" />
  <g transform="translate(80, 76)">
    <rect width="48" height="48" rx="12" fill="#141414" stroke="#D4AF37" stroke-width="2" />
    <path d="M12 34V14L24 26L36 14V34" fill="none" stroke="#D4AF37" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    <text x="64" y="32" fill="#FFFFFF" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="22" font-weight="700" letter-spacing="1.5">MUNGU ANA <tspan fill="#D4AF37">WEZA</tspan></text>
  </g>
  <rect x="780" y="80" width="340" height="40" rx="20" fill="#D4AF37" fill-opacity="0.12" stroke="#D4AF37" stroke-opacity="0.45" />
  <text x="950" y="106" fill="#D4AF37" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="14" font-weight="700" text-anchor="middle" letter-spacing="1.4">${escapeXml(rawBadge.toUpperCase())}</text>
  ${titleSvg}
  ${subtitleSvg}
  <line x1="80" y1="534" x2="1120" y2="534" stroke="#D4AF37" stroke-opacity="0.25" stroke-width="1" />
  <text x="80" y="568" fill="#D4AF37" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="18" font-weight="600">https://munguanaweza.com</text>
  <text x="1120" y="568" fill="#A1A1AA" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="16" text-anchor="end">PIECES PRO · SOKO MUNGU · MUNGU AI</text>
</svg>`;

    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(svg);
  });

  app.get('/api/meta-tags', (req: Request, res: Response) => {
    const rawBaseUrl = (process.env.APP_URL || 'https://munguanaweza.com').trim().replace(/\/+$/, '');
    const title =
      typeof req.query.title === 'string' && req.query.title.trim()
        ? req.query.title.trim().slice(0, 120)
        : 'MUNGU ANA WEZA — Infrastructure Intelligente & Solutions SaaS';
    const description =
      typeof req.query.description === 'string' && req.query.description.trim()
        ? req.query.description.trim().slice(0, 260)
        : 'PIECES PRO / NOVA OS, SOKO MUNGU, MUNGU AI, et ingénierie logicielle sur mesure sur munguanaweza.com.';
    const lang =
      typeof req.query.lang === 'string' && VALID_LANGS.has(req.query.lang)
        ? req.query.lang
        : 'fr';
    const pathSuffix =
      typeof req.query.path === 'string' && req.query.path.startsWith('/')
        ? req.query.path.slice(0, 120)
        : '/';
    const canonicalUrl = `${rawBaseUrl}${pathSuffix}`;
    const ogImageUrl = `${rawBaseUrl}/api/og-image.svg?title=${encodeURIComponent(title)}&subtitle=${encodeURIComponent(description)}&lang=${encodeURIComponent(lang)}`;

    res.json({
      ok: true,
      canonicalUrl,
      openGraph: {
        'og:type': 'website',
        'og:site_name': 'MUNGU ANA WEZA',
        'og:url': canonicalUrl,
        'og:title': title,
        'og:description': description,
        'og:image': ogImageUrl,
        'og:locale': lang === 'ar' ? 'ar_AR' : lang === 'en' ? 'en_US' : 'fr_FR',
      },
      twitter: {
        'twitter:card': 'summary_large_image',
        'twitter:site': '@munguanaweza',
        'twitter:title': title,
        'twitter:description': description,
        'twitter:image': ogImageUrl,
      },
    });
  });

  app.post('/api/quotes', async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, error: 'INVALID_BODY' });
      return;
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const company = typeof body.company === 'string' ? body.company.trim().slice(0, 120) : '';
    const contactInfo = typeof body.contactInfo === 'string' ? body.contactInfo.trim() : '';
    const serviceId = typeof body.serviceId === 'string' ? body.serviceId.trim() : '';
    const brief = typeof body.brief === 'string' ? body.brief.trim() : '';
    const lang = typeof body.lang === 'string' && VALID_LANGS.has(body.lang) ? body.lang : 'fr';

    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const phoneRe = /^\+?[\d\s\-()]{7,20}$/;

    if (name.length < 2 || name.length > 100) {
      res.status(400).json({ ok: false, error: 'INVALID_NAME' });
      return;
    }

    if (!emailRe.test(contactInfo) && !phoneRe.test(contactInfo)) {
      res.status(400).json({ ok: false, error: 'INVALID_CONTACT' });
      return;
    }

    if (!VALID_SERVICES.has(serviceId)) {
      res.status(400).json({ ok: false, error: 'INVALID_SERVICE' });
      return;
    }

    if (brief.length < 6 || brief.length > 2000) {
      res.status(400).json({ ok: false, error: 'INVALID_BRIEF' });
      return;
    }

    const record: QuoteRecord = {
      referenceId: makeReferenceId(),
      name,
      company,
      contactInfo,
      serviceId,
      brief,
      lang,
      receivedAt: new Date().toISOString(),
    };

    try {
      await persistQuote(record);
    } catch (err) {
      console.error('Failed to persist quote:', err);
      res.status(503).json({
        ok: false,
        error: 'QUOTE_PERSISTENCE_FAILED',
        message: 'The request could not be durably recorded. Please retry later or contact support.',
      });
      return;
    }

    res.status(201).json({
      ok: true,
      referenceId: record.referenceId,
      receivedAt: record.receivedAt,
      deliveryMode: 'stored',
    });
  });

  app.post('/api/ai-assistant', handleAssistantRequest);
  app.post('/api/ai-team', handleAssistantRequest);

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: 'NOT_FOUND' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`MUNGU ANA WEZA server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
