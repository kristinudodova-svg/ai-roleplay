import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSystemPrompt, sanitizeMessages } from './character-service.js';
import { RateLimit } from './rate-limit.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'public');
const port = Number(process.env.PORT || 3000);
const apiKey = process.env.OPENAI_API_KEY;
const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const apiUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1/chat/completions';
const limiter = new RateLimit({ windowMs: 60_000, limit: 12 });

const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'], ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.svg', 'image/svg+xml']
]);

function json(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
  res.end(JSON.stringify(payload));
}

async function readJson(req, limit = 120_000) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > limit) throw new Error('PAYLOAD_TOO_LARGE');
  }
  return raw ? JSON.parse(raw) : {};
}

async function serveFile(res, filePath, method) {
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('Not file');
    const content = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': mimeTypes.get(path.extname(filePath)) || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(method === 'HEAD' ? undefined : content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return json(res, 200, { ok: true, aiConfigured: Boolean(apiKey) });
  }

  if (req.method === 'POST' && url.pathname === '/api/chat') {
    if (!apiKey) return json(res, 503, { error: 'Сервер не настроен: задайте переменную OPENAI_API_KEY.' });

    const forwarded = req.headers['x-forwarded-for'];
    const ip = (typeof forwarded === 'string' ? forwarded.split(',')[0] : req.socket.remoteAddress) || 'unknown';
    if (!limiter.check(ip)) return json(res, 429, { error: 'Слишком много запросов. Подождите минуту.' }, { 'Retry-After': '60' });

    try {
      const body = await readJson(req);
      const character = body.character || {};
      const profile = body.profile || {};
      const messages = sanitizeMessages(body.messages);

      if (!character.name || !messages.length || messages.at(-1).role !== 'user') {
        return json(res, 400, { error: 'Некорректные данные персонажа или диалога.' });
      }

      const upstream = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: buildSystemPrompt(character, profile) }, ...messages],
          temperature: 0.85,
          max_tokens: 500
        }),
        signal: AbortSignal.timeout(45_000)
      });

      const result = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        console.error('AI provider error:', upstream.status, result?.error?.message || 'Unknown error');
        return json(res, 502, { error: 'Поставщик ИИ не смог обработать запрос. Проверьте ключ и модель.' });
      }

      const reply = result?.choices?.[0]?.message?.content?.trim();
      if (!reply) return json(res, 502, { error: 'ИИ вернул пустой ответ.' });
      return json(res, 200, { reply });
    } catch (error) {
      if (error.name === 'TimeoutError') return json(res, 504, { error: 'ИИ не ответил вовремя. Повторите запрос.' });
      if (error.message === 'PAYLOAD_TOO_LARGE') return json(res, 413, { error: 'Запрос слишком большой.' });
      if (error instanceof SyntaxError) return json(res, 400, { error: 'Некорректный JSON.' });
      console.error(error);
      return json(res, 500, { error: 'Внутренняя ошибка сервера.' });
    }
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Метод не поддерживается.' });

  let relative = decodeURIComponent(url.pathname);
  if (relative === '/') relative = '/index.html';
  const filePath = path.resolve(publicDir, `.${relative}`);
  if (!filePath.startsWith(publicDir + path.sep)) return json(res, 403, { error: 'Доступ запрещён.' });
  return serveFile(res, filePath, req.method);
});

server.listen(port, () => console.log(`Миры запущены: http://localhost:${port}`));
