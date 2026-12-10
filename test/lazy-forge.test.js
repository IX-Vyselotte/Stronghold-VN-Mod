import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLazyToolRoutes } from '../server/http/lazyTools.js';

const prefix = '/api/operator-forge';
const parts = { rawPath: `${prefix}/meta`, query: '' };
const response = () => ({
  status: null, body: null,
  writeHead(status) { this.status = status; },
  end(body) { this.body = JSON.parse(String(body)); },
});

test('normal game requests and neighboring paths never load Forge dependencies', async () => {
  let calls = 0;
  const route = createLazyToolRoutes({ prefix, load: async () => { calls++; throw new Error('must not import'); } });
  for (const rawPath of ['/', '/healthz', '/ws', '/data/chess.json', '/api/operator-forge-other/meta']) {
    assert.equal(await route({}, response(), { rawPath, query: '' }), false);
  }
  assert.equal(calls, 0);
});

test('concurrent Forge requests share one import and retain the route factory options', async () => {
  let calls = 0;
  const options = { onApplied() {} };
  const route = createLazyToolRoutes({ prefix, options, load: async () => {
    calls++;
    return (received) => {
      assert.equal(received, options);
      return (req, res, receivedParts) => {
        assert.equal(receivedParts, parts);
        res.writeHead(200);
        res.end('{"ok":true}');
        return true;
      };
    };
  } });
  const responses = [response(), response()];
  assert.deepEqual(await Promise.all(responses.map((res) => route({}, res, parts))), [true, true]);
  assert.equal(calls, 1);
  assert.ok(responses.every((res) => res.status === 200 && res.body.ok));
});

test('missing Forge dependencies return 503 once loaded without affecting game routes', async () => {
  let loads = 0;
  const warnings = [];
  const route = createLazyToolRoutes({ prefix, options: { log: { warn: (message) => warnings.push(message) } }, load: async () => {
    loads++;
    throw Object.assign(new Error('Cannot find module shared/attribute-blocks.js'), { code: 'ERR_MODULE_NOT_FOUND' });
  } });
  for (const method of ['GET', 'POST']) {
    const res = response();
    assert.equal(await route({ method }, res, parts), true);
    assert.equal(res.status, 503);
    assert.equal(res.body.ok, false);
    assert.equal(res.body.code, 'FORGE_UNAVAILABLE');
    assert.match(res.body.detail, /attribute-blocks/);
  }
  assert.equal(loads, 1);
  assert.equal(warnings.length, 1);
  assert.equal(await route({}, response(), { rawPath: '/healthz', query: '' }), false);
});

test('other Forge import errors still reach the existing server error handler', async () => {
  const error = new SyntaxError('invalid Forge module');
  const route = createLazyToolRoutes({ prefix, load: async () => { throw error; } });
  await assert.rejects(route({}, response(), parts), (caught) => caught === error);
});
