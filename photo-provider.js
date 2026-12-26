import { readCoachReply } from './coach-ai.js';
import { mealFixPrompt, mealPhotoPrompt, mealTextPrompt, nutritionLabelPrompt, readMealEstimate, readNutritionLabel } from './photo-handoff.js';

const maxTokens = 4000;
const timeout = 60_000;
const base64 = (image) => image.slice(image.indexOf(',') + 1);
const joinText = (parts) => parts?.filter((part) => part.text && !part.thought).map((part) => part.text).join('');

// Each provider accepts requests sent directly from a browser with the user's own key.
// Messages take turns between user and assistant. An image goes with the last message.
export const photoProviders = {
  openrouter: {
    name: 'OpenRouter',
    keyUrl: 'https://openrouter.ai/settings/keys',
    note: 'Uses OpenRouter’s free models, which have a daily limit. Free providers may store what you send or use it for training.',
    model: 'openrouter/free',
    request: (key, model, { system, messages, image }) => ({
      url: 'https://openrouter.ai/api/v1/chat/completions',
      headers: { Authorization: 'Bearer ' + key },
      body: {
        model,
        max_tokens: maxTokens,
        messages: [
          ...(system ? [{ role: 'system', content: system }] : []),
          ...messages.map(({ role, text }, index) => ({
            role,
            content: image && index === messages.length - 1
              ? [{ type: 'text', text }, { type: 'image_url', image_url: { url: image } }] : text,
          })),
        ],
      },
    }),
    read: (data) => data.choices?.[0]?.message?.content,
  },
  gemini: {
    name: 'Google Gemini',
    keyUrl: 'https://aistudio.google.com/apikey',
    note: 'Google’s rates and data terms apply to what you send.',
    model: 'gemini-3.5-flash-lite',
    request: (key, model, { system, messages, image }) => ({
      url: 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
      headers: { 'x-goog-api-key': key },
      body: {
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents: messages.map(({ role, text }, index) => ({
          role: role === 'assistant' ? 'model' : 'user',
          parts: [
            { text },
            ...(image && index === messages.length - 1
              ? [{ inlineData: { mimeType: 'image/jpeg', data: base64(image) } }] : []),
          ],
        })),
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: maxTokens },
      },
    }),
    read: (data) => joinText(data.candidates?.[0]?.content?.parts),
  },
  anthropic: {
    name: 'Claude',
    keyUrl: 'https://platform.claude.com/settings/keys',
    note: 'Needs a Claude API key. A Claude chat subscription doesn’t include one. API charges apply.',
    model: 'claude-haiku-5-5',
    request: (key, model, { system, messages, image }) => ({
      url: 'https://api.anthropic.com/v1/messages',
      headers: {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: {
        model,
        max_tokens: maxTokens,
        ...(system ? { system } : {}),
        messages: messages.map(({ role, text }, index) => ({
          role,
          content: [
            ...(image && index === messages.length - 1
              ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64(image) } }] : []),
            { type: 'text', text },
          ],
        })),
      },
    }),
    read: (data) => joinText(data.content),
  },
  openai: {
    name: 'OpenAI',
    keyUrl: 'https://platform.openai.com/api-keys',
    note: 'Needs an OpenAI API key. A ChatGPT subscription doesn’t include one. API charges apply.',
    model: 'gpt-5-mini',
    request: (key, model, { system, messages, image }) => ({
      url: 'https://api.openai.com/v1/responses',
      headers: { Authorization: 'Bearer ' + key },
      body: {
        model,
        store: false,
        max_output_tokens: maxTokens,
        ...(system ? { instructions: system } : {}),
        input: messages.map(({ role, text }, index) => ({
          role,
          content: image && index === messages.length - 1
            ? [{ type: 'input_text', text }, { type: 'input_image', image_url: image }] : text,
        })),
        text: { format: { type: 'json_object' } },
      },
    }),
    read: (data) => joinText(data.output?.flatMap((item) => item.content ?? [])
      .filter((part) => part.type === 'output_text')),
  },
};

export function readApiKey(value) {
  const key = value.trim();
  if (!/^[!-~]{8,2048}$/.test(key)) throw new Error('Paste the whole API key, without spaces.');
  return key;
}

function problem(provider, status, detail) {
  const { name } = photoProviders[provider];
  if (provider === 'openrouter' && status === 404) {
    return 'OpenRouter found no free model it can use. Check that free models are allowed in your OpenRouter privacy settings.';
  }
  // Gemini answers an invalid key with a 400.
  if ([401, 403].includes(status) || detail.includes('API_KEY_INVALID')) return name + ' rejected the key. Check it in AI setup.';
  if ([402, 429].includes(status)) return name + ' reported a usage limit. Wait a bit or check your account.';
  if (status >= 500) return name + ' is having trouble right now.';
  return name + ' couldn’t process this request.';
}

async function complete({ provider, apiKey, model, system, messages, image }) {
  const { name, request, read, model: defaultModel } = photoProviders[provider];
  const { url, headers, body } = request(apiKey, model ?? defaultModel, { system, messages, image });
  let response;
  let data;
  let detail = '';
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(timeout),
    });
    if (response.ok) data = await response.json();
    else detail = await response.text();
  } catch (error) {
    throw new Error(error.name === 'TimeoutError'
      ? name + ' took too long to answer.'
      : 'I couldn’t reach ' + name + '. Check your connection.');
  }
  if (!response.ok) throw new Error(problem(provider, response.status, detail));
  const reply = read(data);
  return typeof reply === 'string' ? reply : '';
}

export async function requestMealEstimate({ note, text, fix, label, ...connection }) {
  const prompt = (label && nutritionLabelPrompt) || (fix && mealFixPrompt(fix)) || (text && mealTextPrompt(text)) || mealPhotoPrompt(note);
  const reply = await complete({ ...connection, messages: [{ role: 'user', text: prompt }] });
  if (label) return readNutritionLabel(reply);
  try {
    const estimate = readMealEstimate(reply);
    if (!fix || estimate.items.length) return estimate;
  } catch {
    // Explain unreadable replies and empty corrections the same way below.
  }
  throw new Error(photoProviders[connection.provider].name + ' didn’t return a usable '
    + (fix ? 'food list.' : 'calorie estimate.'));
}

export async function requestCoachReply(connection) {
  const reply = await complete(connection);
  try {
    return readCoachReply(reply);
  } catch {
    throw new Error(photoProviders[connection.provider].name + ' didn’t return a usable answer.');
  }
}
