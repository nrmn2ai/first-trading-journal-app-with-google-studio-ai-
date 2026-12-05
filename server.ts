import { ApiError, GoogleGenAI } from '@google/genai';
import express from 'express';
import http from 'http';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_CHAT_MODEL = 'gemini-3.5-flash';
const PRO_CHAT_MODEL = 'gemini-3.1-pro-preview';

app.use(express.json());

const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
const ai = apiKey ? new GoogleGenAI({
  apiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
}) : null;

app.post('/api/chat', async (req, res) => {
  if (!ai) {
    return res.status(503).json({ error: 'Gemini API key is not configured' });
  }

  try {
    const { messages, systemInstruction, model } = req.body;

    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: 'Messages array is required' });
    }

    const contents = messages.map((m: { role: string; content?: string; text?: string }) => ({
      role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.content || m.text || '' }],
    }));

    const requestedModel = model || DEFAULT_CHAT_MODEL;
    const request = {
      model: requestedModel,
      contents,
      config: {
        systemInstruction:
          systemInstruction ||
          'شما یک مربی ارشد روانشناسی معاملات و مدیر ریسک پراپ فرم برای پلتفرم معاملاتی NRMN2AI هستید. شما به معامله‌گران کمک می‌کنید احساسات لحظه ورود (Confident, Nervous, Bored, Aggressive, Calm, FOMO) را تحلیل کنند، به حد ضرر پایبند باشند و چالش‌های پراپ $200k را با انضباط پاس کنند. پاسخ‌ها را به زبان فارسی روان و با اصطلاحات تخصصی انگلیسی تریدینگ ارائه دهید.',
      },
    };

    try {
      const response = await ai.models.generateContent(request);
      return res.json({ text: response.text, model: requestedModel });
    } catch (error) {
      if (requestedModel !== PRO_CHAT_MODEL || !(error instanceof ApiError) || error.status !== 429) {
        throw error;
      }
    }

    const response = await ai.models.generateContent({ ...request, model: DEFAULT_CHAT_MODEL });
    return res.json({ text: response.text, model: DEFAULT_CHAT_MODEL });
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) {
      return res.status(429).json({ error: 'Gemini request limit reached. Try again later.' });
    }
    console.error('Gemini API request failed', error instanceof ApiError ? error.status : undefined);
    return res.status(500).json({ error: 'Error communicating with Gemini' });
  }
});

// Direct file download endpoints for GitHub sync
app.get('/package-lock.json', (_req, res) => {
  res.download('package-lock.json', 'package-lock.json');
});

app.get('/package.json', (_req, res) => {
  res.download('package.json', 'package.json');
});

app.get('/vite.config.ts', (_req, res) => {
  res.download('vite.config.ts', 'vite.config.ts');
});

app.get('/capacitor.config.json', (_req, res) => {
  res.download('capacitor.config.json', 'capacitor.config.json');
});

app.get('/deploy-ipa-release.yml', (_req, res) => {
  res.download('.github/workflows/deploy-ipa-release.yml', 'deploy-ipa-release.yml');
});

async function start() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    app.use(
      express.static('dist', {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile('dist/index.html', { root: '.' });
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`NRMN2AI Server running on http://localhost:${PORT}`);
  });
}

start();
