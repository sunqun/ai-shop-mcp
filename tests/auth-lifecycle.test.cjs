require('tsx/cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const http = require('node:http');
const axios = require('axios');
const { ServerConfigManager } = require('../src/user-config.ts');
const { RequestContextManager } = require('../src/request-context.ts');
const { getValidAccessToken } = require('../src/tools/context.ts');
const { ShopMcpServer } = require('../src/server.ts');

const pending = (sessionId) => ({ sessionId, codeVerifier: 'verifier', createdAt: Date.now() });
const tokenResult = (account) => ({ data: {
  access_token: account, refresh_token: `${account}-refresh`, expires_in: 3600,
} });
const expiredTokens = (account) => ({
  accessToken: account, refreshToken: `${account}-refresh`, tokenExpiresAt: 0,
});
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const refresh = (manager) => RequestContextManager.run('session', () => getValidAccessToken(manager));

test('concurrent refresh calls share one request and save rotated credentials', async (t) => {
  const manager = new ServerConfigManager();
  manager.openSession('session');
  manager.setTokens('session', expiredTokens('A'));
  const request = deferred();
  const post = t.mock.method(axios, 'post', () => request.promise);
  const first = refresh(manager);
  const second = refresh(manager);
  assert.equal(post.mock.callCount(), 1);
  request.resolve(tokenResult('A-new'));
  assert.deepEqual(await Promise.all([first, second]), ['A-new', 'A-new']);
  assert.equal(manager.getTokens('session').refreshToken, 'A-new-refresh');
});

test('an old refresh cannot overwrite or return credentials after account switch', async (t) => {
  const manager = new ServerConfigManager();
  manager.openSession('session');
  manager.setTokens('session', expiredTokens('A'));
  const request = deferred();
  t.mock.method(axios, 'post', () => request.promise);
  const first = refresh(manager);
  manager.setTokens('session', { accessToken: 'B', tokenExpiresAt: Date.now() + 3600000 });
  request.resolve(tokenResult('A-new'));
  await assert.rejects(first, { code: 'AUTHORIZATION_CHANGED' });
  assert.equal(manager.getTokens('session').accessToken, 'B');
});

test('failed refresh cannot fall back to the previous account', async (t) => {
  const manager = new ServerConfigManager();
  manager.openSession('session');
  manager.setTokens('session', expiredTokens('A'));
  const request = deferred();
  t.mock.method(axios, 'post', () => request.promise);
  const first = refresh(manager);
  manager.setTokens('session', { accessToken: 'B' });
  request.reject(new Error('network failure'));
  await assert.rejects(first, { code: 'AUTHORIZATION_CHANGED' });
});

test('refresh after disconnect cannot recreate credentials', async (t) => {
  const manager = new ServerConfigManager();
  manager.openSession('session');
  manager.setTokens('session', expiredTokens('A'));
  const request = deferred();
  t.mock.method(axios, 'post', () => request.promise);
  const first = refresh(manager);
  manager.closeSession('session');
  request.resolve(tokenResult('A-new'));
  await assert.rejects(first, { code: 'SESSION_CLOSED' });
  assert.deepEqual(manager.getTokens('session'), {});
  assert.equal(manager.setTokens('session', { accessToken: 'late' }), false);
});

test('a newer token version starts its own refresh without joining the old request', async (t) => {
  const manager = new ServerConfigManager();
  manager.openSession('session');
  manager.setTokens('session', expiredTokens('A'));
  const oldRequest = deferred();
  const newRequest = deferred();
  const post = t.mock.method(axios, 'post', (_url, body) =>
    body.refresh_token === 'A-refresh' ? oldRequest.promise : newRequest.promise);
  const first = refresh(manager);
  manager.setTokens('session', expiredTokens('B'));
  const second = refresh(manager);
  oldRequest.resolve(tokenResult('A-new'));
  await assert.rejects(first, { code: 'AUTHORIZATION_CHANGED' });
  const third = refresh(manager);
  assert.equal(post.mock.callCount(), 2);
  newRequest.resolve(tokenResult('B-new'));
  assert.deepEqual(await Promise.all([second, third]), ['B-new', 'B-new']);
});

test('only the latest authorization can finish, even after an older callback starts', () => {
  const manager = new ServerConfigManager();
  manager.openSession('session');
  manager.setPendingAuth('old', pending('session'));
  const old = manager.getPendingAuth('old');
  manager.removePendingAuth('old');
  manager.setPendingAuth('new', pending('session'));
  assert.equal(manager.completeAuthorization(old, { accessToken: 'A' }), false);
  const current = manager.getPendingAuth('new');
  assert.equal(manager.completeAuthorization(current, { accessToken: 'B' }), true);
  assert.equal(manager.completeAuthorization(current, { accessToken: 'A' }), false);
  assert.equal(manager.getTokens('session').accessToken, 'B');
});

test('abandoned authorizations are bounded and expired entries are swept', (t) => {
  const manager = new ServerConfigManager();
  manager.openSession('session');
  manager.openSession('other');
  for (let i = 0; i < 100; i++) manager.setPendingAuth(`state-${i}`, pending('session'));
  assert.equal(manager.pendingAuth.size, 1);
  assert.equal(manager.getPendingAuth('state-0'), null);
  const later = Date.now() + 11 * 60 * 1000;
  t.mock.method(Date, 'now', () => later);
  manager.setPendingAuth('other-state', pending('other'));
  assert.equal(manager.pendingAuth.size, 1);
  assert.equal(manager.getPendingAuth('state-99'), null);
  manager.closeSession('other');
  assert.equal(manager.pendingAuth.size, 0);
});

test('idle expired authorizations are reclaimed without a callback or new login', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.now() });
  const manager = new ServerConfigManager();
  manager.openSession('session');
  manager.setPendingAuth('abandoned', pending('session'));
  t.mock.timers.tick(11 * 60 * 1000);
  assert.equal(manager.pendingAuth.size, 0);
});

test('expired and previous-lifecycle callbacks cannot finish authorization', (t) => {
  const manager = new ServerConfigManager();
  manager.openSession('session');
  manager.setPendingAuth('old', pending('session'));
  const old = manager.getPendingAuth('old');
  manager.closeSession('session');
  manager.openSession('session');
  assert.equal(manager.completeAuthorization(old, { accessToken: 'old' }), false);
  manager.setPendingAuth('expired', pending('session'));
  const expired = manager.getPendingAuth('expired');
  const later = Date.now() + 11 * 60 * 1000;
  t.mock.method(Date, 'now', () => later);
  assert.equal(manager.completeAuthorization(expired, { accessToken: 'expired' }), false);
  assert.deepEqual(manager.getTokens('session'), {});
});

test('HTTP callback rejects tokens arriving after the SSE connection closes', async (t) => {
  const originalListen = http.Server.prototype.listen;
  let listener;
  t.mock.method(http.Server.prototype, 'listen', function (...args) {
    listener = this;
    args[0] = 0;
    return originalListen.apply(this, args);
  });
  const server = new ShopMcpServer();
  await server.startHttpServer();
  if (!listener.listening) await once(listener, 'listening');
  const base = `http://127.0.0.1:${listener.address().port}`;
  let reader;
  t.after(async () => {
    if (reader) await reader.cancel();
    listener.closeAllConnections();
    await new Promise(resolve => listener.close(resolve));
  });
  const stream = await fetch(`${base}/sse`);
  reader = stream.body.getReader();
  const initial = new TextDecoder().decode((await reader.read()).value);
  const endpoint = initial.match(/data: (.+)/)[1];
  const sessionId = new URL(endpoint, base).searchParams.get('sessionId');
  server.configManager.setPendingAuth('callback', pending(sessionId));
  const started = deferred();
  const request = deferred();
  t.mock.method(axios, 'post', () => { started.resolve(); return request.promise; });
  const response = fetch(`${base}/oauth/callback?state=callback&code=mock`);
  await started.promise;
  const transport = server.sessions.get(sessionId).transport;
  const closed = once(transport.res, 'close');
  await transport.close();
  await closed;
  request.resolve(tokenResult('late'));
  assert.equal((await response).status, 400);
  assert.equal(server.configManager.isSessionActive(sessionId), false);
  assert.deepEqual(server.configManager.getTokens(sessionId), {});
});
