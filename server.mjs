import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { requestCoachReply, requestMealEstimate } from './photo-provider.js';

const port = Number(process.argv[2] ?? 8000);
const originHosts = new Set(['127.0.0.1:' + port, 'localhost:' + port]);
const allowed = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/workout.html': ['workout.html', 'text/html; charset=utf-8'],
  '/favicon.png': ['favicon.png', 'image/png'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/coach.css': ['coach.css', 'text/css; charset=utf-8'],
  '/storage.js': ['storage.js', 'text/javascript; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/coach-app.js': ['coach-app.js', 'text/javascript; charset=utf-8'],
  '/coach-input.js': ['coach-input.js', 'text/javascript; charset=utf-8'],
  '/coach-ai.js': ['coach-ai.js', 'text/javascript; charset=utf-8'],
  '/plugin/lib/meal-foods.js': ['plugin/lib/meal-foods.js', 'text/javascript; charset=utf-8'],
  '/photo-handoff.js': ['photo-handoff.js', 'text/javascript; charset=utf-8'],
  '/photo-provider.js': ['photo-provider.js', 'text/javascript; charset=utf-8'],
  '/plugin/lib/workout-log.js': ['plugin/lib/workout-log.js', 'text/javascript; charset=utf-8'],
  '/plugin/lib/progress.js': ['plugin/lib/progress.js', 'text/javascript; charset=utf-8'],
  '/progress-view.js': ['progress-view.js', 'text/javascript; charset=utf-8'],
  '/barcode.js': ['barcode.js', 'text/javascript; charset=utf-8'],
  '/barcode-view.js': ['barcode-view.js', 'text/javascript; charset=utf-8'],
  '/plugin/lib/product-lookup.js': ['plugin/lib/product-lookup.js', 'text/javascript; charset=utf-8'],
  '/plugin/lib/barcode-number.js': ['plugin/lib/barcode-number.js', 'text/javascript; charset=utf-8'],
  '/plugin/lib/check-in.js': ['plugin/lib/check-in.js', 'text/javascript; charset=utf-8'],
  '/plugin/lib/goal.js': ['plugin/lib/goal.js', 'text/javascript; charset=utf-8'],
  '/plugin/lib/planner.js': ['plugin/lib/planner.js', 'text/javascript; charset=utf-8'],
};
const sessions = new Map();
const halfDay = 12 * 60 * 60 * 1000;
const models = { openai: process.env.GYM_TRACKER_OPENAI_MODEL, gemini: process.env.GYM_TRACKER_GEMINI_MODEL };

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

function getSession(request, response, create = false) {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (session.expiresAt <= now) sessions.delete(id);
  }
  const id = request.headers.cookie?.match(/(?:^|;\s*)gym_coach=([a-f0-9-]{36})(?:;|$)/)?.[1];
  const session = sessions.get(id);
  if (session) return session;
  if (!create) return null;
  if (sessions.size >= 64) throw new RequestError(429, 'Too many desktop connections. Restart the server and try again.');
  const newId = randomUUID();
  const created = { provider: null, apiKey: null, expiresAt: now + halfDay, requesting: false };
  sessions.set(newId, created);
  response.setHeader('Set-Cookie', 'gym_coach=' + newId + '; Path=/api/; HttpOnly; SameSite=Strict');
  return created;
}

async function readJson(request, maxBytes) {
  if (!request.headers['content-type']?.startsWith('application/json')) {
    throw new RequestError(415, 'Send JSON.');
  }
  let bytes = 0;
  const chunks = [];
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw new RequestError(413, 'That photo is too large.');
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {
    // Return a generic validation error below without logging input.
  }
  throw new RequestError(400, 'Invalid request.');
}

async function askProvider(session, request, data) {
  if (!session?.apiKey) throw new RequestError(401, 'Connect your provider in AI setup first.');
  if (session.requesting) throw new RequestError(429, 'Wait for your current request to finish.');
  session.requesting = true;
  try {
    return await request({
      ...data, provider: session.provider, apiKey: session.apiKey, model: models[session.provider],
    });
  } catch (error) {
    throw new RequestError(502, error.message);
  } finally {
    session.requesting = false;
  }
}

function mealRequest(data) {
  const fix = data.fix && typeof data.fix === 'object' ? data.fix : null;
  if (fix && (typeof fix.text !== 'string' || !fix.text.trim() || !Array.isArray(fix.items))) {
    throw new RequestError(400, 'Type what to change first.');
  }
  const text = typeof data.text === 'string' && data.text.trim() ? data.text : null;
  const label = data.label === true;
  if (!(!label && (fix || text) && data.image == null)
    && (typeof data.image !== 'string' || !/^data:image\/jpeg;base64,[a-z\d+/]+={0,2}$/i.test(data.image))) {
    throw new RequestError(400, 'Choose a supported meal photo.');
  }
  return { image: data.image, note: typeof data.note === 'string' ? data.note : '', text, fix, label };
}

function coachMessages({ system, messages }) {
  const valid = typeof system === 'string' && Array.isArray(messages) && messages.length > 0
    && messages.every((message) => ['user', 'assistant'].includes(message?.role) && typeof message.text === 'string');
  if (!valid) throw new RequestError(400, 'Type a message first.');
  return { system, messages: messages.map(({ role, text }) => ({ role, text })) };
}

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self' https://world.openfoodfacts.org; img-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'");
  try {
    if (!originHosts.has(request.headers.host)) throw new RequestError(403, 'Use the local desktop URL.');
    if (!request.url.startsWith('/')) throw new RequestError(400, 'Invalid URL.');
    const origin = 'http://' + request.headers.host;
    const { pathname } = new URL(request.url, origin);

    if (request.method === 'GET' && pathname === '/api/status') {
      json(response, 200, { provider: getSession(request, response)?.provider ?? null });
      return;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/')) {
      if (request.headers.origin !== origin) throw new RequestError(403, 'Use the desktop app to connect.');
      if (pathname === '/api/provider') {
        const data = await readJson(request, 4096);
        if (data.disconnect) {
          const current = getSession(request, response);
          if (current) Object.assign(current, { provider: null, apiKey: null });
          json(response, 200, { provider: null });
          return;
        }
        if (!['openai', 'gemini'].includes(data.provider) || typeof data.apiKey !== 'string'
          || !/^[!-~]{8,2048}$/.test(data.apiKey)) {
          throw new RequestError(400, 'Choose a provider and enter a valid API key.');
        }
        const session = getSession(request, response, true);
        Object.assign(session, { provider: data.provider, apiKey: data.apiKey });
        json(response, 200, { provider: session.provider });
        return;
      }

      if (pathname === '/api/meal-photo') {
        const session = getSession(request, response);
        const data = await readJson(request, 2_000_000);
        json(response, 200, await askProvider(session, requestMealEstimate, mealRequest(data)));
        return;
      }

      if (pathname === '/api/coach') {
        const session = getSession(request, response);
        const data = await readJson(request, 500_000);
        json(response, 200, await askProvider(session, requestCoachReply, coachMessages(data)));
        return;
      }
    }

    const entry = Object.hasOwn(allowed, pathname) ? allowed[pathname] : null;
    if (!['GET', 'HEAD'].includes(request.method) || !entry) throw new RequestError(404, 'Page not found.');
    const [file, contentType] = entry;
    const content = await readFile(new URL(file, import.meta.url));
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.length,
      'Cache-Control': 'no-cache',
    });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch (error) {
    json(response, error instanceof RequestError ? error.status : 500,
      { message: error instanceof RequestError ? error.message : 'The desktop server encountered an error.' });
  }
});

server.requestTimeout = 35_000;
server.listen(port, '127.0.0.1', () => console.log('Gym Tracker desktop: http://127.0.0.1:' + port + '/'));
