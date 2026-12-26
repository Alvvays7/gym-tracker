import { randomUUID } from 'node:crypto';
import {
  lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const dataVersion = 1;
const lockWaitMs = 2000;
const lockOwnerPattern = /^([1-9]\d{0,8})-[0-9a-f-]{36}$/;
const protocolVersions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const factInput = {
  type: 'object',
  properties: { fact: { type: 'string', minLength: 1 } },
  required: ['fact'],
  additionalProperties: false,
};
const tools = [
  {
    name: 'get_coach_context',
    description: 'Read the lasting coaching facts saved on this computer.',
    inputSchema: { type: 'object', additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'remember_fact',
    description: 'Save a short, lasting coaching fact the user asked to remember.',
    inputSchema: factInput,
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'forget_fact',
    description: 'Remove one fact by its exact saved text at the user’s request.',
    inputSchema: factInput,
    annotations: { destructiveHint: true, openWorldHint: false },
  },
];

function readData(dataDir) {
  const dataPath = join(dataDir, 'data.json');
  let entry;
  try {
    entry = lstatSync(dataPath);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  if (!entry.isFile()) throw new Error('~/.gym-coach/data.json must be a regular file.');

  const bytes = readFileSync(dataPath);
  const invalidData = 'Cannot read ~/.gym-coach/data.json because it is damaged or has an unsupported format.';
  let data;
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error(invalidData);
  }
  if (Number.isInteger(data?.version) && data.version > dataVersion) {
    throw new Error('Coaching memory uses a newer data format. Update the Gym Coach plugin to read or change it.');
  }
  const versioned = Object.hasOwn(data ?? {}, 'version');
  if (!Array.isArray(data?.facts) || Object.keys(data).length !== (versioned ? 2 : 1) ||
      (versioned && data.version !== dataVersion) ||
      !data.facts.every(fact => typeof fact === 'string')) {
    throw new Error(invalidData);
  }
  return data.facts;
}

function lockTicket(path) {
  try {
    const ticket = readdirSync(path).find(name => /^[1-9]\d*$/.test(name));
    return ticket ? BigInt(ticket) : 0n;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function ownerExited(pid) {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    if (error.code === 'ESRCH') return true;
    if (error.code === 'EPERM') return false;
    throw error;
  }
}

async function withDataLock(dataDir, update) {
  const lockDir = join(dataDir, 'data.lock');
  mkdirSync(lockDir, { mode: 0o700, recursive: true });
  const owner = `${process.pid}-${randomUUID()}`;
  const ownerPath = join(lockDir, owner);
  mkdirSync(ownerPath, { mode: 0o700 });

  try {
    const deadline = performance.now() + lockWaitMs;
    const contenders = () => readdirSync(lockDir).filter(name => name !== owner && lockOwnerPattern.test(name));

    // Publish a choosing entry first, then take a ticket greater than the tickets already published.
    let ticket = 1n;
    for (const other of contenders()) {
      const otherTicket = lockTicket(join(lockDir, other));
      if (otherTicket !== null && otherTicket >= ticket) ticket = otherTicket + 1n;
    }
    mkdirSync(join(ownerPath, String(ticket)));

    // Later arrivals see our ticket. Wait for current contenders to choose and for earlier tickets to leave.
    for (const other of contenders()) {
      const otherPath = join(lockDir, other);
      const pid = Number(other.match(lockOwnerPattern)[1]);
      while (true) {
        const otherTicket = lockTicket(otherPath);
        if (otherTicket === null) break;
        if (ownerExited(pid)) {
          // Each attempt has a unique path, so concurrent recovery cannot remove a replacement lock.
          rmSync(otherPath, { recursive: true, force: true });
          break;
        }
        if (otherTicket > ticket || (otherTicket === ticket && other > owner)) break;
        const remaining = deadline - performance.now();
        if (remaining <= 0) throw new Error('Coaching memory is locked. Try again shortly.');
        await delay(Math.min(25, remaining));
      }
    }
    return update(ownerPath);
  } finally {
    rmSync(ownerPath, { recursive: true, force: true });
  }
}

async function changeFact(dataDir, name, fact) {
  return withDataLock(dataDir, ownerPath => {
    const facts = readData(dataDir);
    const index = facts.indexOf(fact);
    const remember = name === 'remember_fact';
    if (remember && index !== -1) return { fact, added: false };
    if (!remember && index === -1) return { fact, removed: false };

    if (remember) facts.push(fact);
    else facts.splice(index, 1);

    const tempPath = join(ownerPath, 'data.json');
    const data = { version: dataVersion, facts };
    writeFileSync(tempPath, JSON.stringify(data, null, 2) + '\n', { mode: 0o600, flush: true });
    renameSync(tempPath, join(dataDir, 'data.json'));
    return remember ? { fact, added: true } : { fact, removed: true };
  });
}

function toolResult(value, isError = false) {
  return {
    content: [{ type: 'text', text: isError ? value : JSON.stringify(value) }],
    isError,
  };
}

async function callTool(dataDir, { name, arguments: args = {} }) {
  try {
    if (!args || typeof args !== 'object' || Array.isArray(args)) {
      throw new Error('Tool arguments must be an object.');
    }
    if (name === 'get_coach_context' && Object.keys(args).length === 0) {
      return toolResult({ facts: readData(dataDir) });
    }
    if ((name === 'remember_fact' || name === 'forget_fact') && Object.keys(args).length === 1 &&
        typeof args.fact === 'string' && args.fact.trim()) {
      const fact = name === 'remember_fact' ? args.fact.trim() : args.fact;
      return toolResult(await changeFact(dataDir, name, fact));
    }
    throw new Error('Unknown tool or invalid tool arguments.');
  } catch (error) {
    return toolResult(error.message, true);
  }
}

async function handleRequest(dataDir, line) {
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    return { id: null, error: { code: -32700, message: 'Parse error' } };
  }
  if (request?.jsonrpc !== '2.0' || typeof request.method !== 'string') {
    return { id: request?.id ?? null, error: { code: -32600, message: 'Invalid request' } };
  }
  const { id, method, params } = request;
  if (id === undefined) return;

  switch (method) {
    case 'initialize':
      return { id, result: {
        protocolVersion: protocolVersions.includes(params?.protocolVersion)
          ? params.protocolVersion : protocolVersions[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'gym-coach', version: '0.1.1' },
      } };
    case 'ping':
      return { id, result: {} };
    case 'tools/list':
      return { id, result: { tools } };
    case 'tools/call':
      return { id, result: await callTool(dataDir, params ?? {}) };
    default:
      return { id, error: { code: -32601, message: 'Method not found' } };
  }
}

export async function serve(dataDir, input = process.stdin, output = process.stdout) {
  const lines = createInterface({ input, crlfDelay: Infinity });
  for await (const line of lines) {
    const response = await handleRequest(dataDir, line);
    if (response) output.write(JSON.stringify({ jsonrpc: '2.0', ...response }) + '\n');
  }
}

function isServerEntryPoint(path) {
  if (!path) return false;
  try {
    return pathToFileURL(realpathSync(path)).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isServerEntryPoint(process.argv[1])) {
  await serve(join(homedir(), '.gym-coach'));
}
