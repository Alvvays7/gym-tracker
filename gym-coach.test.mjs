import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { lstatSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const pluginFolder = fileURLToPath(new URL('./plugin/', import.meta.url));
const serverUrl = new URL('./plugin/gym-coach.mjs', import.meta.url);
const serverScript = `import { serve } from ${JSON.stringify(serverUrl.href)}; await serve(process.argv[1]);`;
const initialize = { id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } };
const initialized = { method: 'notifications/initialized' };
const listTools = { method: 'tools/list' };
const getContext = { method: 'tools/call', params: { name: 'get_coach_context' } };
const save = fact => ({ method: 'tools/call', params: { name: 'remember_fact', arguments: { fact } } });
const forget = fact => ({ method: 'tools/call', params: { name: 'forget_fact', arguments: { fact } } });

function wire(message) {
  return JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n';
}

function testDirectory(t) {
  const folder = mkdtempSync(join(tmpdir(), 'gym-coach-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

function runSession(dataDir, ...requests) {
  const messages = [
    initialize,
    initialized,
    ...requests.map((request, index) => ({ id: index + 2, ...request })),
  ];
  const { stdout, stderr, status, error } = spawnSync(process.execPath, [
    '--input-type=module', '--eval', serverScript, dataDir,
  ], {
    encoding: 'utf8',
    input: messages.map(wire).join(''),
    timeout: 5000,
  });
  assert.ifError(error);
  assert.equal(status, 0, stderr);
  assert.equal(stderr, '');
  const replies = stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(replies.map(reply => reply.id), [1, ...requests.map((_, index) => index + 2)]);
  assert.ok(replies.every(reply => reply.jsonrpc === '2.0' && reply.result));
  const [handshake, ...results] = replies.map(reply => reply.result);
  assert.equal(handshake.protocolVersion, '2025-11-25');
  assert.deepEqual(handshake.capabilities, { tools: {} });
  return results;
}

async function startSession(t, dataDir) {
  const child = spawn(process.execPath, ['--input-type=module', '--eval', serverScript, dataDir]);
  t.after(() => child.kill());
  const exit = once(child, 'close');
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  child.stdin.write(wire(initialize) + wire(initialized));
  const handshake = JSON.parse((await lines.next()).value);
  assert.equal(handshake.result.serverInfo.version, '0.1.1');

  return async request => {
    child.stdin.end(wire({ id: 2, ...request }));
    const reply = JSON.parse((await lines.next()).value);
    const [code] = await exit;
    assert.equal(code, 0, stderr);
    assert.equal(stderr, '');
    assert.equal(reply.id, 2);
    return reply.result;
  };
}

function content(result) {
  assert.equal(result.isError, false);
  assert.equal(result.content[0].type, 'text');
  return JSON.parse(result.content[0].text);
}

test('marketplaces select a package containing only the plugin files', () => {
  const files = readdirSync(pluginFolder, { recursive: true })
    .filter(path => lstatSync(join(pluginFolder, path)).isFile())
    .map(path => path.split(sep).join('/')).sort();
  assert.deepEqual(files, [
    '.claude-plugin/plugin.json', 'gym-coach.mjs', 'mcp.json', 'plugin.json', 'skills/gym-coach/SKILL.md',
  ]);
  const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
  assert.equal(read('./.agents/plugins/marketplace.json').plugins[0].source.path, './plugin');
  assert.equal(read('./.claude-plugin/marketplace.json').plugins[0].source, './plugin');
  assert.equal(read('./plugin/plugin.json').version, '0.1.1');
  assert.equal(read('./plugin/.claude-plugin/plugin.json').version, '0.1.1');
});

function startEntryPoint(path, home) {
  const result = spawnSync(process.execPath, [path], {
    encoding: 'utf8',
    env: { ...process.env, HOME: home, USERPROFILE: home },
    input: [initialize, initialized, { id: 2, ...listTools }].map(wire).join(''),
    timeout: 5000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  return result.stdout.trim().split('\n').map(line => JSON.parse(line));
}

test('the direct server entry point starts and lists exactly the three coaching tools', t => {
  const [handshake, listed] = startEntryPoint(fileURLToPath(serverUrl), testDirectory(t));
  assert.equal(handshake.result.serverInfo.version, '0.1.1');
  assert.deepEqual(listed.result.tools.map(tool => tool.name), [
    'get_coach_context', 'remember_fact', 'forget_fact',
  ]);
});

test('the server starts through a symlink to its entry point', t => {
  const home = testDirectory(t);
  const link = join(home, 'gym-coach.mjs');
  symlinkSync(fileURLToPath(serverUrl), link);
  const [handshake, listed] = startEntryPoint(link, home);
  assert.equal(handshake.result.serverInfo.name, 'gym-coach');
  assert.equal(listed.result.tools[0].name, 'get_coach_context');
});

test('a missing data file reads as empty and the first save creates it', t => {
  const dataDir = join(testDirectory(t), '.gym-coach');
  const path = join(dataDir, 'data.json');
  assert.deepEqual(content(runSession(dataDir, getContext)[0]), { facts: [] });
  assert.throws(() => readFileSync(path), { code: 'ENOENT' });
  const fact = 'I have a pair of dumbbells.';
  assert.deepEqual(content(runSession(dataDir, save(fact))[0]), { fact, added: true });
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), { version: 1, facts: [fact] });
});

test('new sessions read saved facts, append, and skip duplicates', t => {
  const dataDir = testDirectory(t);
  const first = 'I train on Saturdays.';
  const second = 'I prefer rowing.';
  runSession(dataDir, save(first));
  const [before, duplicate, added] = runSession(dataDir, getContext, save(` ${first} `), save(second));
  assert.deepEqual(content(before), { facts: [first] });
  assert.deepEqual(content(duplicate), { fact: first, added: false });
  assert.deepEqual(content(added), { fact: second, added: true });
  assert.deepEqual(content(runSession(dataDir, getContext)[0]), { facts: [first, second] });
});

test('damaged and unsupported data files are preserved byte for byte', t => {
  const dataDir = testDirectory(t);
  const path = join(dataDir, 'data.json');
  const damagedFiles = [
    Buffer.from('{"facts":['),
    Buffer.from('{"facts":"other data"}'),
    Buffer.from('{"facts":[],"otherData":["keep me"]}'),
    Buffer.concat([Buffer.from('{"facts":["'), Buffer.from([255]), Buffer.from('"]}')]),
  ];
  for (const original of damagedFiles) {
    writeFileSync(path, original);
    for (const result of runSession(dataDir, getContext, save('New fact'), forget('Old fact'))) {
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, /damaged or has an unsupported format/);
    }
    assert.deepEqual(readFileSync(path), original);
  }
});

test('unversioned memory reads unchanged and keeps its facts on the first update', t => {
  const dataDir = testDirectory(t);
  const path = join(dataDir, 'data.json');
  const original = '{ "facts": ["I train on Saturdays."] }\n';
  writeFileSync(path, original);
  assert.deepEqual(content(runSession(dataDir, getContext)[0]), { facts: ['I train on Saturdays.'] });
  assert.equal(readFileSync(path, 'utf8'), original);
  assert.equal(content(runSession(dataDir, save('I prefer rowing.'))[0]).added, true);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), {
    version: 1, facts: ['I train on Saturdays.', 'I prefer rowing.'],
  });
});

test('newer memory versions ask for an update and are never written', t => {
  const dataDir = testDirectory(t);
  const path = join(dataDir, 'data.json');
  const original = '{ "version": 2, "facts": ["I train on Saturdays."], "other": [] }\n';
  writeFileSync(path, original);
  for (const result of runSession(dataDir, getContext, save('New fact'), forget('I train on Saturdays.'))) {
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /Update the Gym Coach plugin/);
  }
  assert.equal(readFileSync(path, 'utf8'), original);
});

test('forget removes only one exact match and keeps other facts', t => {
  const dataDir = testDirectory(t);
  const fact = 'I prefer rowing.';
  const similar = 'I prefer rowing on Tuesdays.';
  const path = join(dataDir, 'data.json');
  writeFileSync(path, JSON.stringify({ version: 1, facts: [fact, similar, fact] }));
  const [spaced, changed, after] = runSession(dataDir, forget(` ${fact}`), forget(fact), getContext);
  assert.deepEqual(content(spaced), { fact: ` ${fact}`, removed: false });
  assert.deepEqual(content(changed), { fact, removed: true });
  assert.deepEqual(content(after), { facts: [similar, fact] });
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), { version: 1, facts: [similar, fact] });
});

test('a save waits for a live writer to release the lock', { timeout: 5000 }, async t => {
  const dataDir = testDirectory(t);
  const first = 'I train on Saturdays.';
  const second = 'I prefer rowing.';
  runSession(dataDir, save(first));
  const lock = join(dataDir, 'data.lock', `${process.pid}-${randomUUID()}`);
  mkdirSync(join(lock, '1'), { recursive: true });

  const send = await startSession(t, dataDir);
  const pending = send(save(second));
  await delay(150);
  assert.deepEqual(JSON.parse(readFileSync(join(dataDir, 'data.json'), 'utf8')).facts, [first]);
  rmSync(lock, { recursive: true });
  assert.deepEqual(content(await pending), { fact: second, added: true });
  assert.deepEqual(content(runSession(dataDir, getContext)[0]), { facts: [first, second] });
});

test('a live writer still holding the lock after two seconds is left alone', { timeout: 5500 }, async t => {
  const dataDir = testDirectory(t);
  const first = 'I train on Saturdays.';
  runSession(dataDir, save(first));
  const lock = join(dataDir, 'data.lock', `${process.pid}-${randomUUID()}`);
  mkdirSync(join(lock, '1'), { recursive: true });
  const send = await startSession(t, dataDir);
  const started = performance.now();
  const result = await send(forget(first));
  assert.ok(performance.now() - started >= 1900);
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /locked/);
  assert.deepEqual(readdirSync(lock), ['1']);
  assert.deepEqual(content(runSession(dataDir, getContext)[0]), { facts: [first] });
});

test('eight separate processes can save concurrently without losing a fact', { timeout: 5000 }, async t => {
  const dataDir = testDirectory(t);
  const sessions = await Promise.all(Array.from({ length: 8 }, () => startSession(t, dataDir)));
  const facts = sessions.map((_, index) => `Training preference ${index + 1}`);
  const results = await Promise.all(sessions.map((send, index) => send(save(facts[index]))));
  assert.deepEqual(results.map(content), facts.map(fact => ({ fact, added: true })));
  const context = content(runSession(dataDir, getContext)[0]);
  assert.deepEqual(context.facts.sort(), facts.sort());
});

test('a crashed writer’s abandoned lock and unfinished write are cleared safely', { timeout: 5000 }, async t => {
  const dataDir = testDirectory(t);
  const first = 'I train on Saturdays.';
  const second = 'I prefer rowing.';
  runSession(dataDir, save(first));
  const token = randomUUID();
  const lockDir = join(dataDir, 'data.lock');
  const script = `
    import { mkdirSync, writeFileSync } from 'node:fs';
    import { join } from 'node:path';
    const ownerPath = join(process.argv[1], process.pid + '-' + process.argv[2]);
    mkdirSync(join(ownerPath, '1'), { recursive: true });
    writeFileSync(join(ownerPath, 'data.json'), '{"version":1,"facts":[');
    process.stdout.write('ready');
    process.stdin.resume();
  `;
  const writer = spawn(process.execPath, ['--input-type=module', '--eval', script, lockDir, token]);
  t.after(() => writer.kill());
  const exited = once(writer, 'exit');
  await once(writer.stdout, 'data');
  assert.equal(writer.kill('SIGKILL'), true);
  assert.deepEqual(await exited, [null, 'SIGKILL']);
  assert.deepEqual(readdirSync(lockDir), [`${writer.pid}-${token}`]);

  const [saved, after] = runSession(dataDir, save(second), getContext);
  assert.deepEqual(content(saved), { fact: second, added: true });
  assert.deepEqual(content(after), { facts: [first, second] });
  assert.deepEqual(readdirSync(lockDir), []);
});

test('invalid facts are rejected before creating the data file', t => {
  const dataDir = testDirectory(t);
  for (const result of runSession(dataDir, save('  '), save(42), forget(42))) {
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /invalid tool arguments/);
  }
  assert.throws(() => readFileSync(join(dataDir, 'data.json')), { code: 'ENOENT' });
});
