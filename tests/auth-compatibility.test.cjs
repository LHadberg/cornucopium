const { test } = require('node:test');
const assert = require('node:assert/strict');
const { build } = require('esbuild');

test('Discord callbacks accept the Discord issuer and reject other issuers', async () => {
  const result = await build({
    entryPoints: ['src/server/auth/config.ts'], bundle: true, format: 'esm', write: false,
    plugins: [{
      name: 'isolate-auth-config',
      setup(build) {
        build.onResolve({ filter: /^(~\/server\/db|@auth\/prisma-adapter|next-auth)$/ }, args => ({ path: args.path, namespace: 'stub' }));
        build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const db = {}; export const PrismaAdapter = () => ({});' }));
      },
    }],
  });
  assert.ok(result.outputFiles[0]);
  const { authConfig } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
  const entry = authConfig.providers[0];
  const defaults = typeof entry === 'function' ? entry() : entry;
  const provider = { ...defaults, ...defaults.options };
  const { validateAuthResponse } = await import('oauth4webapi');
  // Match Auth.js's metadata fallback for providers with explicit endpoints.
  const server = { issuer: provider.issuer ?? 'https://authjs.dev' };
  const client = { client_id: 'fixture' };
  const response = (/** @type {string} */ iss) => new URLSearchParams({ code: 'fixture-code', state: 'fixture-state', iss });
  assert.equal(validateAuthResponse(server, client, response('https://discord.com'), 'fixture-state').get('code'), 'fixture-code');
  assert.throws(() => validateAuthResponse(server, client, response('https://untrusted.example'), 'fixture-state'), /unexpected "iss"/);
  assert.throws(() => validateAuthResponse(server, client, response('https://discord.com'), 'wrong-state'), /state/);
});
