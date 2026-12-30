import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import {
  AGENT_MAP,
  getAgentSpec,
  STUDIO_AGENTS,
  type StudioAgentId,
} from './server/agents/studioAgents.ts';

const app = express();
function getCliPort(): number | null {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && args[i + 1]) {
      const parsed = Number(args[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    } else if (args[i].startsWith('--port=')) {
      const parsed = Number(args[i].slice('--port='.length));
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    }
  }
  return null;
}

const PORT = getCliPort() || Number(process.env.PORT) || 3002;

app.use(express.json({ limit: '25mb' }));

// Shared Gemini clients (server-side only; free/standard-tier models)
const geminiApiKey = process.env.GEMINI_API_KEY || '';
// Optional Bearer token for OpenAI-compatible / authenticated Ollama endpoints (server-side only)
const envCustomAiApiToken = (process.env.CUSTOM_AI_API_TOKEN || process.env.OPENAI_API_KEY || '')
  .replace(/^Bearer\s+/i, '')
  .trim();
// UI-entered token kept in server memory so it survives browser refreshes without being stored in browser storage
let runtimeCustomAiToken = '';

function getActiveCustomAiToken(): string {
  return runtimeCustomAiToken || envCustomAiApiToken;
}

function getCustomAiTokenSource(): 'runtime' | 'env' | 'none' {
  if (runtimeCustomAiToken) return 'runtime';
  if (envCustomAiApiToken) return 'env';
  return 'none';
}

function isSameOriginRequest(req: Request): boolean {
  const origin = req.get('origin');
  if (!origin) return true;
  const host = (req.get('x-forwarded-host')?.split(',')[0] || req.get('host') || '').trim();
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
const ai = new GoogleGenAI({
  apiKey: geminiApiKey,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: geminiApiKey,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface CustomAIConfigPayload {
  provider?: 'gemini' | 'openai-compatible' | 'ollama';
  baseUrl?: string;
  model?: string;
  ttsModel?: string;
  customHeaders?: Record<string, string>;
  apiToken?: string;
  timeoutMs?: number;
}

const ALLOWED_GEMINI_TEXT_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);
const ALLOWED_GEMINI_TTS_MODELS = new Set(['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts']);

function isBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === '169.254.169.254' ||
    lower === 'metadata.google.internal' ||
    lower === 'metadata.goog' ||
    lower === '0.0.0.0'
  ) {
    return true;
  }
  return false;
}

function validateExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('無效的 URL 格式，請確認包含 http:// 或 https://');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('僅支援 http:// 或 https:// 協定');
  }
  if (isBlockedHost(parsed.hostname)) {
    throw new Error('基於安全考量，不允許連線至此主機位址');
  }
  return parsed;
}

function extractJsonBlock(raw: string): string {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const trimmed = withoutThink || raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const firstBracket = trimmed.indexOf('[');
  if (firstBrace === -1 && firstBracket === -1) return trimmed;
  if (firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)) {
    const lastBracket = trimmed.lastIndexOf(']');
    if (lastBracket > firstBracket) return trimmed.slice(firstBracket, lastBracket + 1);
  }
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const BLOCKED_HEADERS = new Set([
  'host',
  'content-length',
  'transfer-encoding',
  'connection',
  'cookie',
  'proxy-authorization',
]);

function safeHeaderRecord(headers?: Record<string, string>): Record<string, string> {
  const clean: Record<string, string> = {};
  if (!headers || typeof headers !== 'object') return clean;
  for (const [k, v] of Object.entries(headers)) {
    const key = k.trim();
    if (!key || !HEADER_NAME_RE.test(key) || typeof v !== 'string') continue;
    const lk = key.toLowerCase();
    if (BLOCKED_HEADERS.has(lk)) continue;
    const safeValue = v.replace(/[\r\n]+/g, '').trim();
    if (!safeValue) continue;
    clean[key] = safeValue;
  }
  return clean;
}

function sanitizeBearerToken(raw?: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\r\n]+/g, '')
    .replace(/^Bearer\s+/i, '')
    .trim();
}

function buildCustomAIHeaders(
  customHeaders?: Record<string, string>,
  requestApiToken?: string
): Record<string, string> {
  const sanitized = safeHeaderRecord(customHeaders);
  const hasAuthHeader = Object.keys(sanitized).some((k) => k.toLowerCase() === 'authorization');
  const resolvedToken = sanitizeBearerToken(requestApiToken) || getActiveCustomAiToken();
  if (!hasAuthHeader && resolvedToken) {
    sanitized.Authorization = `Bearer ${resolvedToken}`;
  }
  return {
    ...sanitized,
    'Content-Type': 'application/json',
  };
}

const DEFAULT_AI_TIMEOUT_MS = 300000;
const MIN_AI_TIMEOUT_MS = 5000;
const MAX_AI_TIMEOUT_MS = 1800000;

function resolveTimeoutMs(raw?: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_AI_TIMEOUT_MS;
  return Math.min(Math.max(Math.round(num), MIN_AI_TIMEOUT_MS), MAX_AI_TIMEOUT_MS);
}

interface StreamCompletionResult {
  content: string;
}

async function fetchOpenAICompatibleCompletion(params: {
  endpoint: string;
  headers: Record<string, string>;
  model: string;
  messages: Array<{ role: string; content: string }>;
  expectJson?: boolean;
  provider: 'openai-compatible' | 'ollama';
  idleTimeoutMs: number;
  onDelta?: (delta: string) => void;
}): Promise<StreamCompletionResult> {
  const execute = async (includeResponseFormat: boolean) => {
    const bodyPayload: Record<string, unknown> = {
      model: params.model,
      messages: params.messages,
      stream: true,
    };
    if (includeResponseFormat && params.expectJson && params.provider === 'openai-compatible') {
      bodyPayload.response_format = { type: 'json_object' };
    }

    const controller = new AbortController();
    let timer = setTimeout(() => controller.abort(), params.idleTimeoutMs);
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), params.idleTimeoutMs);
    };
    const clearTimer = () => clearTimeout(timer);

    try {
      const resp = await fetch(params.endpoint, {
        method: 'POST',
        headers: params.headers,
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });
      return { resp, resetTimer, clearTimer };
    } catch (err) {
      clearTimer();
      throw err;
    }
  };

  let handle = await execute(Boolean(params.expectJson && params.provider === 'openai-compatible'));

  // Some local engines (e.g., Basalt, older llama.cpp/vLLM) reject response_format with 400/422; retry once without it.
  if (
    !handle.resp.ok &&
    (handle.resp.status === 400 || handle.resp.status === 422) &&
    params.expectJson &&
    params.provider === 'openai-compatible'
  ) {
    const errText = await handle.resp.text().catch(() => '');
    handle.clearTimer();
    handle = await execute(false);
    void errText;
  }

  const { resp, resetTimer: resetIdleTimer, clearTimer: clearIdleTimer } = handle;

  try {
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw new Error(`自訂 AI 端點回應錯誤 (${resp.status}): ${text.slice(0, 300)}`);
    }

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    // If upstream ignored stream:true and sent normal JSON
    if (contentType.includes('application/json') || !resp.body) {
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data?.choices?.[0]?.message?.content || '';
      if (content && params.onDelta) params.onDelta(content);
      return { content };
    }

    // Parse SSE stream chunk-by-chunk, resetting idle timer on every incoming chunk (including reasoning/thinking tokens)
    const reader = resp.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let content = '';
    let sawSseData = false;
    let rawFallback = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      resetIdleTimer();
      const chunkText = decoder.decode(value, { stream: true });
      rawFallback += chunkText;
      buffer += chunkText;

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith(':')) continue;
        if (!line.startsWith('data:')) continue;
        sawSseData = true;
        const payloadStr = line.slice(5).trim();
        if (!payloadStr || payloadStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payloadStr) as {
            choices?: Array<{
              delta?: { content?: string | null; reasoning_content?: string | null; reasoning?: string | null };
              message?: { content?: string | null };
              text?: string | null;
            }>;
          };
          const choice = parsed?.choices?.[0];
          const deltaText =
            typeof choice?.delta?.content === 'string'
              ? choice.delta.content
              : typeof choice?.message?.content === 'string'
                ? choice.message.content
                : typeof choice?.text === 'string'
                  ? choice.text
                  : '';
          if (deltaText) {
            content += deltaText;
            params.onDelta?.(deltaText);
          }
        } catch {
          // Ignore malformed/partial SSE event chunks
        }
      }
    }

    // Handle trailing buffered SSE line
    const tail = buffer.trim();
    if (tail.startsWith('data:')) {
      sawSseData = true;
      const payloadStr = tail.slice(5).trim();
      if (payloadStr && payloadStr !== '[DONE]') {
        try {
          const parsed = JSON.parse(payloadStr) as {
            choices?: Array<{
              delta?: { content?: string | null };
              message?: { content?: string | null };
              text?: string | null;
            }>;
          };
          const choice = parsed?.choices?.[0];
          const deltaText = choice?.delta?.content || choice?.message?.content || choice?.text || '';
          if (deltaText) {
            content += deltaText;
            params.onDelta?.(deltaText);
          }
        } catch {
          // ignore
        }
      }
    }

    // If the server returned non-SSE plain JSON despite omitting content-type: application/json
    if (!sawSseData && !content && rawFallback.trim().startsWith('{')) {
      try {
        const data = JSON.parse(rawFallback) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const fallbackContent = data?.choices?.[0]?.message?.content || '';
        if (fallbackContent) {
          content = fallbackContent;
          params.onDelta?.(fallbackContent);
        }
      } catch {
        // leave empty to trigger clear error below
      }
    }

    return { content };
  } finally {
    clearIdleTimer();
  }
}

async function runTextAI(params: {
  config?: CustomAIConfigPayload;
  systemInstruction: string;
  prompt: string;
  jsonSchema?: Record<string, unknown>;
  expectJson?: boolean;
}): Promise<string> {
  const provider = params.config?.provider || 'gemini';
  const timeoutMs = resolveTimeoutMs(params.config?.timeoutMs);

  if (provider === 'openai-compatible' || provider === 'ollama') {
    const baseRaw =
      params.config?.baseUrl?.trim() ||
      (provider === 'ollama' ? 'http://127.0.0.1:11434/v1' : '');
    if (!baseRaw) {
      throw new Error('請在「AI API 設定」中填寫自訂端點 Base URL');
    }
    const baseUrl = validateExternalUrl(baseRaw);
    const endpoint = `${baseUrl.toString().replace(/\/+$/, '')}/chat/completions`;
    const model =
      params.config?.model?.trim() || (provider === 'ollama' ? 'qwen2.5:14b' : 'gpt-4o-mini');
    const headers = buildCustomAIHeaders(params.config?.customHeaders, params.config?.apiToken);

    const { content } = await fetchOpenAICompatibleCompletion({
      endpoint,
      headers,
      model,
      messages: [
        { role: 'system', content: params.systemInstruction },
        { role: 'user', content: params.prompt },
      ],
      expectJson: params.expectJson,
      provider,
      idleTimeoutMs: timeoutMs,
    });
    if (!content) {
      throw new Error('自訂 AI 端點未回傳文字內容');
    }
    return content;
  }

  // Built-in Gemini via Interactions API
  if (!geminiApiKey) {
    throw new Error('尚未偵測到伺服器端 GEMINI_API_KEY，請確認環境設定');
  }
  const requestedModel = params.config?.model?.trim() || 'gemini-helium';
  const model = ALLOWED_GEMINI_TEXT_MODELS.has(requestedModel)
    ? requestedModel
    : 'gemini-helium';

  const req: Record<string, unknown> = {
    model,
    system_instruction: params.systemInstruction,
    input: params.prompt,
    store: false,
  };
  if (params.expectJson) {
    req.response_format = params.jsonSchema
      ? {
          type: 'text',
          mime_type: 'application/json',
          schema: params.jsonSchema,
        }
      : {
          type: 'text',
          mime_type: 'application/json',
        };
  }

  const interaction = await ai.interactions.create(req as Parameters<typeof ai.interactions.create>[0]);
  const outputText = (interaction as { output_text?: string }).output_text;
  if (!outputText) {
    throw new Error('Gemini 未回傳內容，請稍後重試');
  }
  return outputText;
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'AbortError')
      return '連線閒置逾時（長時間未收到新 Token），請檢查端點狀態、模型名稱，或至「設定 → 閒置逾時上限」提高秒數';
    return err.message;
  }
  return '發生未預期的伺服器錯誤';
}

// ---------- Health & Diagnostics ----------
app.get('/api/health', (_req: Request, res: Response) => {
  const tokenSource = getCustomAiTokenSource();
  res.json({
    ok: true,
    geminiConfigured: Boolean(geminiApiKey),
    customAiTokenConfigured: tokenSource !== 'none',
    customAiTokenSource: tokenSource,
    availableTextModels: Array.from(ALLOWED_GEMINI_TEXT_MODELS),
    availableTtsModels: Array.from(ALLOWED_GEMINI_TTS_MODELS),
  });
});

app.post('/api/settings/custom-ai-token', (req: Request, res: Response) => {
  if (!isSameOriginRequest(req)) {
    return res.status(403).json({ ok: false, error: '不允許跨來源修改伺服器設定' });
  }
  const rawToken = req.body?.token;
  if (typeof rawToken !== 'string') {
    return res.status(400).json({ ok: false, error: 'Token 必須為文字格式' });
  }
  if (rawToken.length > 4096) {
    return res.status(400).json({ ok: false, error: 'Token 長度超過上限' });
  }
  runtimeCustomAiToken = sanitizeBearerToken(rawToken);
  const tokenSource = getCustomAiTokenSource();
  res.json({
    ok: true,
    customAiTokenConfigured: tokenSource !== 'none',
    customAiTokenSource: tokenSource,
  });
});

app.delete('/api/settings/custom-ai-token', (req: Request, res: Response) => {
  if (!isSameOriginRequest(req)) {
    return res.status(403).json({ ok: false, error: '不允許跨來源修改伺服器設定' });
  }
  runtimeCustomAiToken = '';
  const tokenSource = getCustomAiTokenSource();
  res.json({
    ok: true,
    customAiTokenConfigured: tokenSource !== 'none',
    customAiTokenSource: tokenSource,
  });
});

app.post('/api/ai/test', async (req: Request, res: Response) => {
  try {
    const config = (req.body?.config || {}) as CustomAIConfigPayload;
    const started = Date.now();
    const reply = await runTextAI({
      config,
      systemInstruction: '你是一個連線測試助手，請只回覆 OK。',
      prompt: '請回覆 OK。',
    });
    res.json({
      ok: true,
      latencyMs: Date.now() - started,
      provider: config.provider || 'gemini',
      model:
        config.provider === 'gemini' || !config.provider
          ? ALLOWED_GEMINI_TEXT_MODELS.has(config.model || '')
            ? config.model
            : 'gemini-helium'
          : config.model || 'default',
      sample: reply.slice(0, 80),
    });
  } catch (err) {
    res.status(502).json({ ok: false, error: formatErrorMessage(err) });
  }
});

// ---------- 1. Premise Expansion (#2 & #3) ----------
app.post('/api/ai/premise-expand', async (req: Request, res: Response) => {
  try {
    const {
      premise,
      category,
      style,
      background,
      audienceGender,
      audienceAge,
      tone,
      endingType,
      episodeCount,
      aspectRatio,
      episodeDurationMode = 'auto',
      episodeDurationMinutes,
      episodeDurationSec,
      language = '中文',
      config,
    } = req.body as {
      premise: string;
      category?: string;
      style?: string;
      background?: string;
      audienceGender?: string;
      audienceAge?: string;
      tone?: string;
      endingType?: string;
      episodeCount?: number;
      aspectRatio?: string;
      episodeDurationMode?: 'auto' | 'custom';
      episodeDurationMinutes?: number;
      episodeDurationSec?: number;
      language?: string;
      config?: CustomAIConfigPayload;
    };

    if (!premise || !premise.trim()) {
      return res.status(400).json({ error: '請先輸入一句故事核心構想' });
    }

    const totalEps = Math.min(Math.max(Number(episodeCount) || 6, 1), 120);
    const isEnglish =
      String(language).toLowerCase().includes('en') ||
      String(language).toLowerCase() === 'english';
    const langInstruction = isEnglish
      ? 'Write all story content (title, logline, synopsis, outlines, character/location/prop descriptions) in natural English.'
      : '請一律使用中文（繁體中文）撰寫故事內容。';
    const durationInstruction =
      episodeDurationMode === 'auto'
        ? '由模型依題材與節奏決定（請在 JSON 回傳 recommendedEpisodeDurationMin 與 recommendedEpisodeDurationSec，通常 1-3 分鐘）'
        : `每集約 ${episodeDurationMinutes || Math.round(((episodeDurationSec || 120) / 60) * 10) / 10} 分鐘（${episodeDurationSec || Math.round((episodeDurationMinutes || 2) * 60)} 秒）`;

    const systemInstruction = `你是資深短劇製作人與總編劇。你擅長打造節奏緊湊、每集都有強鉤子與情緒反轉的精品短劇企劃。${langInstruction} 但 visualPrompt / negativePrompt 欄位請一律使用專業精準的英文電影攝影與美術提示詞，方便 ComfyUI 生圖。只回傳合法 JSON。`;

    const prompt = `請根據這一句話構想與定義，規劃一部短劇企劃：
核心構想：「${premise.trim()}」
專案類型：${category || '悬疑'}
視覺風格：${style || '写实电影'}
時代背景：${background || '當代台北都會'}
受众性别：${audienceGender || '不限'}
受众年龄：${audienceAge || '青年'}
调性：${tone || '爽'}
结局设定：${endingType || 'HE 好结局'}
總集數：${totalEps} 集（請列出前 ${Math.min(totalEps, 8)} 集的詳細分集大綱）
畫面比例：${aspectRatio || '9:16'}
單集時長：${durationInstruction}
主語言：${isEnglish ? 'English' : '中文'}

請回傳包含以下欄位的 JSON 物件：
{
  "title": "吸引人的短劇劇名",
  "logline": "一句話核心賣點",
  "synopsis": "150-220字故事總綱（明確符合指定调性与结局方向）",
  "tone": "${tone || '爽'}",
  "worldBackground": "世界觀與美術氛圍設定",
  "visualStyle": "${style || '写实电影'}",
  "recommendedEpisodeDurationMin": 2,
  "recommendedEpisodeDurationSec": 120,
  "episodeOutlines": [
    { "episodeNumber": 1, "title": "分集標題", "summary": "本集核心衝突", "hook": "結尾懸念鉤子" }
  ],
  "characters": [
    {
      "name": "角色姓名",
      "role": "主角 / 對手 / 關鍵配角",
      "age": "年齡設定",
      "appearance": "外型特徵（髮型、眼神、氣質）",
      "outfit": "標誌服裝造型",
      "personality": "性格與說話風格",
      "voicePersona": "聲音特質建議",
      "suggestedVoice": "Kore | Puck | Charon | Fenrir | Zephyr 其中之一",
      "visualPrompt": "Detailed English cinematic portrait prompt matching the visual style (${style || '写实电影'}) for ComfyUI",
      "negativePrompt": "lowres, blurry, watermark, text, deformed hands, extra fingers"
    }
  ],
  "locations": [
    {
      "name": "場景名稱",
      "timeOfDay": "夜晚 / 黃昏 / 清晨 / 日間",
      "mood": "氛圍關鍵字",
      "description": "空間結構與陳設細節",
      "visualPrompt": "Detailed English architectural interior/exterior establishing shot prompt matching (${style || '写实电影'}) for ComfyUI",
      "negativePrompt": "lowres, blurry, text, watermark, people crowding"
    }
  ],
  "props": [
    {
      "name": "道具名稱",
      "significance": "在劇情中的象徵與用途",
      "material": "材質與舊化細節",
      "visualPrompt": "Detailed English studio macro prop photography prompt matching (${style || '写实电影'}) for ComfyUI",
      "negativePrompt": "lowres, blurry, text, watermark, hands"
    }
  ]
}
角色請生成 3 位、場地 3 個、關鍵道具 3 個。`;

    const raw = await runTextAI({
      config,
      systemInstruction,
      prompt,
      expectJson: true,
    });
    const parsed = JSON.parse(extractJsonBlock(raw));
    res.json({ ok: true, data: parsed });
  } catch (err) {
    res.status(502).json({ error: formatErrorMessage(err) });
  }
});

// ---------- 2. Generate Episode Script & Storyboard (#5) ----------
app.post('/api/ai/generate-episode', async (req: Request, res: Response) => {
  try {
    const {
      projectTitle,
      logline,
      visualStyle,
      worldBackground,
      aspectRatio,
      episodeNumber,
      episodeTitle,
      episodeSummary,
      episodeHook,
      targetDurationSec = 60,
      characters = [],
      locations = [],
      props = [],
      shotCount = 8,
      config,
    } = req.body as {
      projectTitle: string;
      logline: string;
      visualStyle: string;
      worldBackground: string;
      aspectRatio: string;
      episodeNumber: number;
      episodeTitle: string;
      episodeSummary: string;
      episodeHook: string;
      targetDurationSec?: number;
      characters?: Array<{ name: string; role: string; appearance?: string; outfit?: string }>;
      locations?: Array<{ name: string; mood?: string }>;
      props?: Array<{ name: string; significance?: string }>;
      shotCount?: number;
      config?: CustomAIConfigPayload;
    };

    const count = Math.min(Math.max(Number(shotCount) || 8, 4), 16);
    const systemInstruction =
      '你是頂級短劇分鏡導演與對白編劇。每個鏡頭必須具備強烈的畫面敘事、明確的運鏡語言、自然的口語化繁體中文台詞，以及可直接丟給 ComfyUI 的英文畫面 Prompt。只回傳合法 JSON。';

    const charList = characters
      .map((c) => `- ${c.name}（${c.role}）：${c.appearance || ''} ${c.outfit || ''}`)
      .join('\n');
    const locList = locations.map((l) => `- ${l.name}（${l.mood || ''}）`).join('\n');
    const propList = props.map((p) => `- ${p.name}（${p.significance || ''}）`).join('\n');

    const prompt = `請撰寫《${projectTitle}》第 ${episodeNumber} 集《${episodeTitle}》的完整分集劇本與 ${count} 個分鏡：
故事總核：${logline}
視覺風格：${visualStyle}
世界背景：${worldBackground}
畫面比例：${aspectRatio || '9:16'}
目標時長：約 ${targetDurationSec} 秒
本集大綱：${episodeSummary}
結尾鉤子：${episodeHook}

可用角色：
${charList || '（請自行設定）'}

可用場景：
${locList || '（請自行設定）'}

可用道具：
${propList || '（請自行設定）'}

請回傳以下 JSON（內容請精煉扼要，避免冗長重複）：
{
  "scriptMarkdown": "精簡場次格式劇本（含場次標題、△關鍵動作、對白，使用 Markdown）",
  "shots": [
    {
      "sceneHeading": "內景・茶館後室・夜",
      "durationSec": 6,
      "framing": "特寫 | 中景 | 全景 | 遠景 | 過肩鏡頭 | 仰拍",
      "cameraMotion": "zoom-in | zoom-out | pan-left | pan-right | static",
      "cameraNote": "緩慢推進聚焦眼神",
      "action": "畫面中發生的具體動作描寫",
      "dialogue": "精煉有張力的繁體中文台詞（無台詞請留空字串）",
      "speaker": "說話角色名稱（旁白請填「旁白」，無台詞留空）",
      "voiceStyle": "語氣指導（例如：低沉克制、略帶懷疑）",
      "audioNote": "環境音與配樂建議（例如：窗外雨聲、低頻大提琴鋪陳）",
      "characterNames": ["林深"],
      "locationName": "茶館後室",
      "propNames": ["舊懷錶"],
      "visualPrompt": "Detailed English cinematic film still prompt matching the visual style, lighting, subject, and framing for ComfyUI",
      "negativePrompt": "lowres, blurry, watermark, text, deformed, cartoon"
    }
  ]
}`;

    const raw = await runTextAI({
      config,
      systemInstruction,
      prompt,
      expectJson: true,
    });
    const parsed = JSON.parse(extractJsonBlock(raw));
    res.json({ ok: true, data: parsed });
  } catch (err) {
    res.status(502).json({ error: formatErrorMessage(err) });
  }
});

// ---------- 3. Rewrite single shot ----------
app.post('/api/ai/rewrite-shot', async (req: Request, res: Response) => {
  try {
    const { shot, instruction, visualStyle, config } = req.body as {
      shot: Record<string, unknown>;
      instruction: string;
      visualStyle?: string;
      config?: CustomAIConfigPayload;
    };

    const raw = await runTextAI({
      config,
      systemInstruction:
        '你是短劇導演與視覺提示詞專家。請根據修改指示優化此單一分鏡，保留繁體中文敘事與英文 ComfyUI visualPrompt。只回傳合法 JSON 物件。',
      prompt: `視覺風格：${visualStyle || '電影寫實'}\n目前分鏡 JSON：${JSON.stringify(shot)}\n修改指示：${instruction}\n請回傳更新後的分鏡物件（保留原欄位結構）。`,
      expectJson: true,
    });
    res.json({ ok: true, data: JSON.parse(extractJsonBlock(raw)) });
  } catch (err) {
    res.status(502).json({ error: formatErrorMessage(err) });
  }
});

// ---------- 4. Parse imported raw script into structured shots (#8) ----------
app.post('/api/ai/parse-script', async (req: Request, res: Response) => {
  try {
    const { scriptText, visualStyle, config } = req.body as {
      scriptText: string;
      visualStyle?: string;
      config?: CustomAIConfigPayload;
    };
    if (!scriptText?.trim()) {
      return res.status(400).json({ error: '劇本文字不可為空' });
    }
    const raw = await runTextAI({
      config,
      systemInstruction:
        '你是資深劇本統籌與分鏡師。請將輸入的文字劇本拆解為結構化分鏡陣列 JSON，visualPrompt 使用英文攝影提示詞。只回傳合法 JSON。',
      prompt: `視覺風格：${visualStyle || '電影寫實'}\n劇本內容：\n${scriptText.slice(0, 12000)}\n\n請回傳 JSON：{ "shots": [{ "sceneHeading": "", "durationSec": 5, "framing": "中景", "cameraMotion": "zoom-in", "cameraNote": "", "action": "", "dialogue": "", "speaker": "", "voiceStyle": "", "audioNote": "", "characterNames": [], "locationName": "", "propNames": [], "visualPrompt": "", "negativePrompt": "lowres, blurry, watermark, text" }] }`,
      expectJson: true,
    });
    res.json({ ok: true, data: JSON.parse(extractJsonBlock(raw)) });
  } catch (err) {
    res.status(502).json({ error: formatErrorMessage(err) });
  }
});

// ---------- 5. Enrich Asset Bible Prompts (#6) ----------
app.post('/api/ai/generate-bible-prompts', async (req: Request, res: Response) => {
  try {
    const { items, category, visualStyle, config } = req.body as {
      items: Array<{ id: string; name: string; description: string }>;
      category: 'character' | 'location' | 'prop';
      visualStyle: string;
      config?: CustomAIConfigPayload;
    };
    const raw = await runTextAI({
      config,
      systemInstruction:
        '你是影視美術指導與 ComfyUI 提示詞專家。請為輸入的項目撰寫具電影質感且風格統一的英文 visualPrompt 與 negativePrompt。只回傳合法 JSON。',
      prompt: `類別：${category}\n統一視覺風格：${visualStyle}\n項目清單：${JSON.stringify(items)}\n\n請回傳 JSON：{ "results": [{ "id": "...", "visualPrompt": "...", "negativePrompt": "..." }] }`,
      expectJson: true,
    });
    res.json({ ok: true, data: JSON.parse(extractJsonBlock(raw)) });
  } catch (err) {
    res.status(502).json({ error: formatErrorMessage(err) });
  }
});

// ---------- 5.5 Extract Characters, Locations & Props From Script ----------
app.post('/api/ai/extract-bible', async (req: Request, res: Response) => {
  try {
    const {
      projectTitle,
      logline,
      visualStyle,
      worldBackground,
      scriptText,
      existingCharacters = [],
      existingLocations = [],
      existingProps = [],
      config,
    } = req.body as {
      projectTitle?: string;
      logline?: string;
      visualStyle?: string;
      worldBackground?: string;
      scriptText?: string;
      existingCharacters?: string[];
      existingLocations?: string[];
      existingProps?: string[];
      config?: CustomAIConfigPayload;
    };

    const content = (scriptText || '').trim();
    if (!content) {
      return res.status(400).json({ error: '目前專案沒有可分析的劇本或分鏡內容' });
    }

    const cappedScript = content.slice(0, 18000);
    const systemInstruction =
      '你是資深影視統籌編劇與美術指導。請嚴格依據提供的劇本與分鏡內容，提取實際出場或被提及的重要「角色」「場地」「道具」，並為每一項產生簡潔設定與可直接用於 ComfyUI 的英文 visualPrompt / negativePrompt。切勿憑空捏造劇本未出現的元素。只回傳合法 JSON。';

    const prompt = `劇名：${projectTitle || '未命名短劇'}
故事核心：${logline || '（無）'}
視覺風格：${visualStyle || '写实电影'}
時代背景：${worldBackground || '（無）'}
既有角色（可跳過重複或補齊缺漏資訊）：${existingCharacters.join('、') || '無'}
既有場地（可跳過重複或補齊缺漏資訊）：${existingLocations.join('、') || '無'}
既有道具（可跳過重複或補齊缺漏資訊）：${existingProps.join('、') || '無'}

劇本與分鏡內容：
${cappedScript}

請回傳以下 JSON（內容精煉扼要，避免冗長）：
{
  "characters": [
    {
      "name": "角色名稱",
      "role": "角色定位（例如：女主角、男主角、反派）",
      "age": "年齡或年齡層",
      "appearance": "外型特徵",
      "outfit": "服裝造型",
      "personality": "個性關鍵字",
      "voicePersona": "聲音氣質",
      "suggestedVoice": "Kore | Zephyr | Charon | Fenrir | Puck",
      "visualPrompt": "English portrait prompt for ComfyUI matching visualStyle",
      "negativePrompt": "lowres, blurry, watermark, text, deformed"
    }
  ],
  "locations": [
    {
      "name": "場地名稱",
      "timeOfDay": "時段（日/夜/黃昏）",
      "mood": "氛圍關鍵字",
      "description": "空間與光影特徵",
      "visualPrompt": "English environment prompt for ComfyUI matching visualStyle",
      "negativePrompt": "lowres, blurry, watermark, text"
    }
  ],
  "props": [
    {
      "name": "道具名稱",
      "material": "材質與外觀",
      "significance": "劇情用途與象徵",
      "visualPrompt": "English prop close-up prompt for ComfyUI matching visualStyle",
      "negativePrompt": "lowres, blurry, watermark, text"
    }
  ]
}`;

    const raw = await runTextAI({
      config,
      systemInstruction,
      prompt,
      expectJson: true,
    });
    res.json({ ok: true, data: JSON.parse(extractJsonBlock(raw)) });
  } catch (err) {
    res.status(502).json({ error: formatErrorMessage(err) });
  }
});

// ---------- 6. Multilingual Subtitle Translation (#13) ----------
app.post('/api/ai/translate-subtitles', async (req: Request, res: Response) => {
  try {
    const { targetLanguage, targetLanguageLabel, cues, projectTitle, config } = req.body as {
      targetLanguage: string;
      targetLanguageLabel: string;
      cues: Array<{ id: string; speaker: string; text: string; voiceStyle?: string }>;
      projectTitle?: string;
      config?: CustomAIConfigPayload;
    };
    if (!Array.isArray(cues) || cues.length === 0) {
      return res.status(400).json({ error: '目前沒有可翻譯的字幕台詞' });
    }
    const raw = await runTextAI({
      config,
      systemInstruction:
        '你是資深影視在地化字幕翻譯師。請將短劇台詞翻譯為道地、自然、符合口語節奏與角色語氣的目標語言字幕，適合配音念白且長度精煉。只回傳合法 JSON。',
      prompt: `劇名：${projectTitle || '短劇'}\n目標語言：${targetLanguageLabel || targetLanguage} (${targetLanguage})\n待翻譯字幕：\n${JSON.stringify(cues)}\n\n請回傳 JSON：{ "translations": [{ "id": "原ID", "text": "翻譯後台詞", "voiceStyle": "目標語言配音語氣指導（英文或簡短敘述）" }] }`,
      expectJson: true,
    });
    res.json({ ok: true, data: JSON.parse(extractJsonBlock(raw)) });
  } catch (err) {
    res.status(502).json({ error: formatErrorMessage(err) });
  }
});

// ---------- 6.5 Multi-Agent Studio Orchestration ----------
app.get('/api/agents', (_req: Request, res: Response) => {
  res.json({ ok: true, agents: STUDIO_AGENTS });
});

app.post('/api/agents/run', async (req: Request, res: Response) => {
  try {
    const {
      agentId,
      task,
      projectContext = '',
      handoffContext = '',
      customSystemInstruction,
      modelOverride,
      config,
    } = req.body as {
      agentId: StudioAgentId;
      task: string;
      projectContext?: string;
      handoffContext?: string;
      customSystemInstruction?: string;
      modelOverride?: string;
      config?: CustomAIConfigPayload;
    };

    if (!task?.trim()) {
      return res.status(400).json({ error: '請輸入要指派給代理的任務內容' });
    }

    const spec = getAgentSpec(agentId);
    const effectiveModel =
      config?.provider === 'gemini' || !config?.provider
        ? modelOverride?.trim() || spec.defaultModel
        : modelOverride?.trim() || config?.model;

    const systemInstruction = `${customSystemInstruction?.trim() || spec.defaultSystemInstruction}
${projectContext ? `\n【目前開啟專案脈絡】\n${projectContext}` : ''}`;

    const prompt = `${handoffContext ? `【前一棒代理交接內容】\n${handoffContext}\n\n` : ''}【本次指派任務】\n${task.trim()}`;

    const started = Date.now();
    const output = await runTextAI({
      config: { ...(config || {}), model: effectiveModel },
      systemInstruction,
      prompt,
    });

    res.json({
      ok: true,
      result: {
        agentId: spec.id,
        agentName: spec.name,
        task: task.trim(),
        model: effectiveModel || spec.defaultModel,
        output,
        durationMs: Date.now() - started,
      },
    });
  } catch (err) {
    res.status(502).json({ error: formatErrorMessage(err) });
  }
});

app.post('/api/agents/orchestrate', async (req: Request, res: Response) => {
  try {
    const {
      goal,
      mode = 'auto',
      selectedAgentIds = [],
      projectContext = '',
      overrides = {},
      config,
    } = req.body as {
      goal: string;
      mode?: 'auto' | 'manual';
      selectedAgentIds?: StudioAgentId[];
      projectContext?: string;
      overrides?: Partial<
        Record<StudioAgentId, { enabled?: boolean; model?: string; systemInstruction?: string }>
      >;
      config?: CustomAIConfigPayload;
    };

    if (!goal?.trim()) {
      return res.status(400).json({ error: '請先輸入想執行的創作目標' });
    }

    const disabledSet = new Set(
      Object.entries(overrides)
        .filter(([, cfg]) => cfg && cfg.enabled === false)
        .map(([id]) => id as StudioAgentId)
    );

    let rationale = '依您手動選取的代理順序依序執行與交接。';
    let planSteps: Array<{ agentId: StudioAgentId; task: string }> = [];

    if (mode === 'manual' && selectedAgentIds.length > 0) {
      planSteps = selectedAgentIds
        .filter((id) => AGENT_MAP.has(id) && !disabledSet.has(id))
        .slice(0, 5)
        .map((id) => ({
          agentId: id,
          task: goal.trim(),
        }));
    } else {
      const availableSpecs = STUDIO_AGENTS.filter(
        (a) => a.id !== 'showrunner' && !disabledSet.has(a.id)
      );
      const roster = availableSpecs
        .map((a) => `- ${a.id}: ${a.name}（${a.roleTitle}）`)
        .join('\n');

      const plannerRaw = await runTextAI({
        config: {
          ...(config || {}),
          model:
            config?.provider === 'gemini' || !config?.provider
              ? overrides.showrunner?.model || 'gemini-3.5-flash-lite'
              : config?.model,
        },
        systemInstruction:
          '你是總編導協調代理。請根據目標挑選 1 到 3 位最適合依序協作的專責代理，並為每位撰寫明確可執行的子任務。只回傳合法 JSON。',
        prompt: `專案脈絡：\n${projectContext || '（無）'}\n\n可用專責代理：\n${roster}\n\n使用者目標：${goal.trim()}\n\n請回傳 JSON：\n{ "rationale": "一句話說明為何選擇此協作順序", "steps": [{ "agentId": "代理ID", "task": "明確子任務" }] }`,
        expectJson: true,
      });

      const parsed = JSON.parse(extractJsonBlock(plannerRaw)) as {
        rationale?: string;
        steps?: Array<{ agentId?: string; task?: string }>;
      };
      rationale = parsed.rationale || '由總編導協調代理依任務性質自動規劃分工。';
      planSteps = (parsed.steps || [])
        .filter(
          (s): s is { agentId: StudioAgentId; task: string } =>
            Boolean(s.agentId) &&
            AGENT_MAP.has(s.agentId as StudioAgentId) &&
            !disabledSet.has(s.agentId as StudioAgentId)
        )
        .slice(0, 4);
    }

    if (planSteps.length === 0) {
      planSteps = [{ agentId: 'scriptwriter', task: goal.trim() }];
    }

    const executedSteps: Array<{
      agentId: StudioAgentId;
      agentName: string;
      task: string;
      model: string;
      output: string;
      durationMs: number;
    }> = [];

    let handoffBuffer = '';

    for (const step of planSteps) {
      const spec = getAgentSpec(step.agentId);
      const ov = overrides[step.agentId];
      const effectiveModel =
        config?.provider === 'gemini' || !config?.provider
          ? ov?.model?.trim() || spec.defaultModel
          : ov?.model?.trim() || config?.model;
      const sysInst = `${ov?.systemInstruction?.trim() || spec.defaultSystemInstruction}
${projectContext ? `\n【目前開啟專案脈絡】\n${projectContext}` : ''}`;

      const started = Date.now();
      const output = await runTextAI({
        config: { ...(config || {}), model: effectiveModel },
        systemInstruction: sysInst,
        prompt: `${
          handoffBuffer ? `【前一棒代理交接結果】\n${handoffBuffer.slice(0, 4000)}\n\n` : ''
        }【本次總目標】${goal.trim()}\n【你負責的子任務】${step.task}`,
      });

      executedSteps.push({
        agentId: spec.id,
        agentName: spec.name,
        task: step.task,
        model: effectiveModel || spec.defaultModel,
        output,
        durationMs: Date.now() - started,
      });
      handoffBuffer += `\n\n### ${spec.name} 輸出：\n${output}`;
    }

    res.json({
      ok: true,
      trace: {
        id: `trace_${Date.now()}`,
        goal: goal.trim(),
        mode,
        rationale,
        planSteps,
        executedSteps,
        createdAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    res.status(502).json({ error: formatErrorMessage(err) });
  }
});

// ---------- 7. Built-in AI Director Chat (#4, Multi-Agent Streaming SSE) ----------
app.post('/api/ai/chat', async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');

  const sendEvent = (event: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  try {
    const {
      messages = [],
      projectContext = '',
      agentId = 'auto',
      agentOverrides = {},
      config,
    } = req.body as {
      messages: Array<{ role: 'user' | 'assistant'; content: string }>;
      projectContext?: string;
      agentId?: StudioAgentId | 'auto';
      agentOverrides?: Partial<
        Record<StudioAgentId, { enabled?: boolean; model?: string; systemInstruction?: string }>
      >;
      config?: CustomAIConfigPayload;
    };

    const lastUserMessage =
      [...messages].reverse().find((m) => m.role === 'user')?.content || '';

    let routedId: StudioAgentId = 'showrunner';
    if (agentId && agentId !== 'auto' && AGENT_MAP.has(agentId)) {
      routedId = agentId;
    } else if (lastUserMessage) {
      // Lightweight router classification via Showrunner
      try {
        const routerRaw = await runTextAI({
          config: {
            ...(config || {}),
            model:
              config?.provider === 'gemini' || !config?.provider
                ? 'gemini-3.5-flash-lite'
                : config?.model,
          },
          systemInstruction:
            '你是短劇工作室路由分類器。請根據訊息判斷最適合回答的代理 ID，僅回覆一個 ID 字串：showrunner | scriptwriter | storyboarder | art_director | localization | continuity_qc。',
          prompt: lastUserMessage.slice(0, 600),
        });
        const match = routerRaw
          .toLowerCase()
          .match(/\b(scriptwriter|storyboarder|art_director|localization|continuity_qc|showrunner)\b/);
        if (match && AGENT_MAP.has(match[1] as StudioAgentId)) {
          routedId = match[1] as StudioAgentId;
        }
      } catch {
        routedId = 'showrunner';
      }
    }

    const spec = getAgentSpec(routedId);
    const ov = agentOverrides[spec.id];
    sendEvent({ type: 'agent_routed', agentId: spec.id, agentName: spec.name });

    const systemInstruction = `${ov?.systemInstruction?.trim() || spec.defaultSystemInstruction}
${projectContext ? `\n【目前開啟專案脈絡】\n${projectContext}` : ''}`;

    const provider = config?.provider || 'gemini';

    if (provider === 'openai-compatible' || provider === 'ollama') {
      const baseRaw =
        config?.baseUrl?.trim() ||
        (provider === 'ollama' ? 'http://127.0.0.1:11434/v1' : '');
      if (!baseRaw) throw new Error('請先設定自訂 AI Base URL');
      const baseUrl = validateExternalUrl(baseRaw);
      const endpoint = `${baseUrl.toString().replace(/\/+$/, '')}/chat/completions`;
      const model =
        ov?.model?.trim() ||
        config?.model?.trim() ||
        (provider === 'ollama' ? 'qwen2.5:14b' : 'gpt-4o-mini');

      const timeoutMs = resolveTimeoutMs(config?.timeoutMs);
      await fetchOpenAICompatibleCompletion({
        endpoint,
        headers: buildCustomAIHeaders(config?.customHeaders, config?.apiToken),
        model,
        messages: [{ role: 'system', content: systemInstruction }, ...messages],
        provider,
        idleTimeoutMs: timeoutMs,
        onDelta: (delta) => sendEvent({ type: 'delta', text: delta }),
      });
      sendEvent({ type: 'done' });
      return res.end();
    }

    if (!geminiApiKey) {
      throw new Error('尚未偵測到伺服器端 GEMINI_API_KEY');
    }

    const requestedModel = ov?.model?.trim() || config?.model?.trim() || spec.defaultModel;
    const model = ALLOWED_GEMINI_TEXT_MODELS.has(requestedModel)
      ? requestedModel
      : 'gemini-helium';

    // Stateless multi-turn step replay per Interactions API guidelines
    const historyBlocks = messages.map((m) =>
      m.role === 'user'
        ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.content }] }
        : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.content }] }
    );

    const stream = await ai.interactions.create({
      model,
      system_instruction: systemInstruction,
      input: historyBlocks,
      stream: true,
      store: false,
    } as Parameters<typeof ai.interactions.create>[0]);

    for await (const event of stream as unknown as AsyncIterable<{
      event_type?: string;
      delta?: { type?: string; text?: string };
    }>) {
      if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
        sendEvent({ type: 'delta', text: event.delta.text });
      }
    }
    sendEvent({ type: 'done' });
    res.end();
  } catch (err) {
    sendEvent({ type: 'error', error: formatErrorMessage(err) });
    res.end();
  }
});

// ---------- 8. Multilingual TTS Dubbing (#13, gemini-3.8-flash-lite-tts / flash-tts) ----------
app.post('/api/ai/tts', async (req: Request, res: Response) => {
  try {
    const {
      text,
      language = 'zh-TW',
      voice = 'Kore',
      style = 'Natural expressive cinema drama voice acting',
      ttsModel = 'gemini-3.8-flash-lite-tts',
      speakers,
    } = req.body as {
      text: string;
      language?: string;
      voice?: string;
      style?: string;
      ttsModel?: string;
      speakers?: Array<{ speaker: string; voice: string; text: string; style?: string }>;
    };

    if (!geminiApiKey) {
      return res.status(503).json({ error: '尚未偵測到伺服器端 GEMINI_API_KEY，無法生成語音' });
    }

    const validModel = ALLOWED_GEMINI_TTS_MODELS.has(ttsModel)
      ? ttsModel
      : 'gemini-3.8-flash-lite-tts';

    // Dual-speaker screenplay mode
    if (Array.isArray(speakers) && speakers.length > 0 && validModel === 'gemini-3.8-flash-tts') {
      const uniqueSpeakers = Array.from(
        new Map(speakers.map((s) => [s.speaker, s.voice || 'Kore'])).entries()
      ).map(([speaker, v]) => ({ speaker, voice: v }));

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-tts',
        input: speakers.map((line) => ({
          type: 'text',
          text: `${line.speaker}: ${line.text}`,
          annotations: [
            {
              type: 'speech_metadata',
              speaker: line.speaker,
              style: line.style || style,
            },
          ],
        })),
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: {
            speakers: uniqueSpeakers,
          },
        },
        store: false,
      } as Parameters<typeof audioAi.interactions.create>[0]);

      const audio = (interaction as { output_audio?: { data?: string; mime_type?: string } })
        .output_audio;
      if (!audio?.data) {
        throw new Error('TTS 未回傳音訊資料');
      }
      return res.json({
        ok: true,
        mimeType: audio.mime_type || 'audio/wav',
        audioBase64: audio.data,
        model: validModel,
      });
    }

    if (!text?.trim()) {
      return res.status(400).json({ error: '請提供需要配音的台詞內容' });
    }

    const interaction = await audioAi.interactions.create({
      model: validModel,
      input: [
        {
          type: 'text',
          text: text.trim(),
          annotations: [
            {
              type: 'speech_metadata',
              style: style || 'Natural expressive drama actor delivery',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language,
            voice: ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'].includes(voice) ? voice : 'Kore',
          },
        ],
      },
      store: false,
    } as Parameters<typeof audioAi.interactions.create>[0]);

    const audio = (interaction as { output_audio?: { data?: string; mime_type?: string } })
      .output_audio;
    if (!audio?.data) {
      throw new Error('TTS 未回傳音訊資料');
    }
    res.json({
      ok: true,
      mimeType: audio.mime_type || 'audio/wav',
      audioBase64: audio.data,
      model: validModel,
    });
  } catch (err) {
    res.status(502).json({ error: formatErrorMessage(err) });
  }
});

// ---------- 9. External ComfyUI Proxy (#12) ----------
app.post('/api/comfyui/status', async (req: Request, res: Response) => {
  try {
    const { serverUrl } = req.body as { serverUrl: string };
    const base = validateExternalUrl(serverUrl || '').toString().replace(/\/+$/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const [statsResp, queueResp] = await Promise.all([
        fetch(`${base}/system_stats`, { signal: controller.signal }),
        fetch(`${base}/queue`, { signal: controller.signal }).catch(() => null),
      ]);
      if (!statsResp.ok) {
        throw new Error(`ComfyUI 回應錯誤 (${statsResp.status})`);
      }
      const stats = await statsResp.json();
      const queue = queueResp && queueResp.ok ? await queueResp.json() : null;
      res.json({ ok: true, serverUrl: base, stats, queue });
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    res.status(502).json({ ok: false, error: formatErrorMessage(err) });
  }
});

app.post('/api/comfyui/upload-image', async (req: Request, res: Response) => {
  try {
    const { serverUrl, filename, dataUrl } = req.body as {
      serverUrl: string;
      filename: string;
      dataUrl: string;
    };
    const base = validateExternalUrl(serverUrl || '').toString().replace(/\/+$/, '');
    const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || '');
    if (!match) {
      return res.status(400).json({ error: '無效的圖片格式' });
    }
    const mimeType = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    const form = new FormData();
    form.append('image', new Blob([buffer], { type: mimeType }), filename || 'reference.png');
    form.append('overwrite', 'true');

    const resp = await fetch(`${base}/upload/image`, { method: 'POST', body: form });
    if (!resp.ok) {
      throw new Error(`上傳參考圖至 ComfyUI 失敗 (${resp.status})`);
    }
    const result = await resp.json();
    res.json({ ok: true, result });
  } catch (err) {
    res.status(502).json({ ok: false, error: formatErrorMessage(err) });
  }
});

app.post('/api/comfyui/run', async (req: Request, res: Response) => {
  try {
    const { serverUrl, workflow, clientId } = req.body as {
      serverUrl: string;
      workflow: Record<string, unknown>;
      clientId?: string;
    };
    const base = validateExternalUrl(serverUrl || '').toString().replace(/\/+$/, '');
    if (!workflow || typeof workflow !== 'object') {
      return res.status(400).json({ error: 'Workflow JSON 格式錯誤' });
    }
    const resp = await fetch(`${base}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: workflow,
        client_id: clientId || 'cine-draft-studio',
      }),
    });
    const text = await resp.text();
    if (!resp.ok) {
      throw new Error(`ComfyUI 執行失敗 (${resp.status}): ${text.slice(0, 400)}`);
    }
    res.json({ ok: true, result: JSON.parse(text) });
  } catch (err) {
    res.status(502).json({ ok: false, error: formatErrorMessage(err) });
  }
});

app.post('/api/comfyui/history', async (req: Request, res: Response) => {
  try {
    const { serverUrl, promptId } = req.body as { serverUrl: string; promptId: string };
    const base = validateExternalUrl(serverUrl || '').toString().replace(/\/+$/, '');
    if (!promptId || !/^[a-zA-Z0-9_-]+$/.test(promptId)) {
      return res.status(400).json({ error: '無效的 promptId' });
    }
    const resp = await fetch(`${base}/history/${encodeURIComponent(promptId)}`);
    if (!resp.ok) {
      throw new Error(`查詢 ComfyUI 結果失敗 (${resp.status})`);
    }
    const data = (await resp.json()) as Record<string, unknown>;
    res.json({ ok: true, entry: data[promptId] || null });
  } catch (err) {
    res.status(502).json({ ok: false, error: formatErrorMessage(err) });
  }
});

app.get('/api/comfyui/view', async (req: Request, res: Response) => {
  try {
    const serverUrl = String(req.query.serverUrl || '');
    const filename = String(req.query.filename || '');
    const subfolder = String(req.query.subfolder || '');
    const type = String(req.query.type || 'output');
    if (!serverUrl || !filename) {
      return res.status(400).json({ error: '缺少必要參數' });
    }
    const base = validateExternalUrl(serverUrl).toString().replace(/\/+$/, '');
    const qs = new URLSearchParams({ filename, subfolder, type });
    const upstream = await fetch(`${base}/view?${qs.toString()}`);
    if (!upstream.ok) {
      return res.status(upstream.status).send('Failed to fetch ComfyUI media');
    }
    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.send(buf);
  } catch (err) {
    res.status(502).json({ error: formatErrorMessage(err) });
  }
});

// ---------- Vite Dev / Static Prod Server ----------
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-hmr-client-ws',
          apply: 'serve',
          enforce: 'post',
          transform(code: string, id: string) {
            if (id.includes('vite/dist/client/client.mjs') || id === '/@vite/client') {
              return code
                .replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket disabled in middleware mode */'
                )
                .replace('ws.send(JSON.stringify(data));', 'ws?.send(JSON.stringify(data));');
            }
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`CineDraft Studio server listening on http://0.0.0.0:${PORT}`);
  });
  // Allow long-running local AI streaming generations without Node cutting off the HTTP request
  httpServer.requestTimeout = 0;
  httpServer.headersTimeout = 0;
  httpServer.keepAliveTimeout = 65000;
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
