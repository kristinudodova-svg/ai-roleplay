import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3000);
const apiKey = process.env.OPENAI_API_KEY;
const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const apiUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1/chat/completions';

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/api/chat') {
    if (!apiKey) return send(res, 503, { error: 'Сервер не настроен: добавьте OPENAI_API_KEY.' });
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 100_000) return send(res, 413, { error: 'Запрос слишком большой.' });
    }
    try {
      const body = JSON.parse(raw);
      const { character = {}, profile = {}, messages = [] } = body;
      if (!Array.isArray(messages) || messages.length > 30) return send(res, 400, { error: 'Некорректная история диалога.' });
      const safe = (value, max = 5000) => String(value || '').slice(0, max);
      const system = `Ты — персонаж для доброжелательной ролевой игры на русском языке. Оставайся в роли и отвечай живо, последовательно и не слишком длинно. Не управляй действиями и мыслями пользователя; оставляй ему возможность выбирать.\n\nПерсонаж: ${safe(character.name, 100)}\nЖанр: ${safe(character.genre, 100)}\nХарактер и манера речи: ${safe(character.personality)}\nИстория: ${safe(character.history)}\nНачальная сцена: ${safe(character.scene)}\n\nПользователь: ${safe(profile.name, 100) || 'не указал имя'}\nО себе пользователя: ${safe(profile.bio, 500)}\nПродолжай историю в соответствии с контекстом диалога.`;
      const chatMessages = messages.filter(m => ['user', 'assistant'].includes(m?.role)).slice(-24).map(m => ({ role: m.role, content: safe(m.content, 6000) }));
      if (!chatMessages.length || chatMessages.at(-1).role !== 'user') return send(res, 400, { error: 'Добавьте сообщение пользователя.' });
      const upstream = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: [{ role: 'system', content: system }, ...chatMessages], temperature: 0.85, max_tokens: 500 })
      });
      const result = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        console.error('AI provider error:', upstream.status, result?.error?.message || 'Unknown error');
        return send(res, 502, { error: 'Поставщик ИИ не смог обработать запрос. Проверьте ключ и настройки модели.' });
      }
      const reply = result?.choices?.[0]?.message?.content;
      if (!reply) return send(res, 502, { error: 'Поставщик ИИ вернул пустой ответ.' });
      return send(res, 200, { reply });
    } catch (error) {
      console.error('Chat endpoint error:', error);
      return send(res, 400, { error: 'Не удалось обработать запрос.' });
    }
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Метод не поддерживается.' });
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const requested = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const file = path.resolve(root, requested);
  if (!file.startsWith(root + path.sep)) return send(res, 403, { error: 'Доступ запрещён.' });
  try {
    const content = await readFile(file);
    const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8' };
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});

server.listen(port, () => console.log(`AI Roleplay запущен: http://localhost:${port}`));
