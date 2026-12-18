import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedCommercialRoute, createCommercialGatewayGuard } from '../goja/gateway-policy.mjs';

// C.2.14 — Contract examples for a future real ingress implementation.
// These tests only exercise the reference policy; they do NOT attest to
// Traefik/EasyPanel configuration, network isolation, or live TLS.
const base = '/api/commercial/v1';
const origin = 'https://atendimento-hml.example.test';
const conversationId = '11111111-1111-4111-8111-111111111111';
const recordId = 'abcdefghijklmno';
const guard = createCommercialGatewayGuard([origin]);

test('C.2.14 reference contract: narrow permitted commercial requests', () => {
  const accepted = [
    ['GET', base + '/categories'],
    ['GET', base + '/quotes?page=1&limit=50'],
    ['GET', base + '/quotes/' + recordId],
    ['GET', base + '/revisions/' + recordId + '/pdf'],
    ['POST', base + '/categories'],
    ['POST', base + '/conversations/' + conversationId + '/quote-drafts'],
  ];
  for (const [method, raw] of accepted) {
    assert.equal(allowedCommercialRoute(method, raw), true, method + ' ' + raw);
    const decision = guard({ method, raw, origin });
    assert.equal(decision.forward, true, method + ' ' + raw);
    assert.equal(decision.status, 200);
    assert.equal(decision.headers['Cache-Control'], 'no-store');
  }
});

test('C.2.14 reference contract: deny unknown or ambiguous targets', () => {
  const rejected = [
    ['GET', '/_/'],
    ['GET', '/api/collections'],
    ['POST', '/api/backups'],
    ['GET', base + '/quotes/../../api/collections'],
    ['GET', base + '/quotes%2f..%2fapi%2fcollections'],
    ['GET', base + '//quotes'],
    ['GET', base + '/QUOTES'],
    ['GET', base + '/quotes?limit=51'],
    ['GET', base + '/quotes?page=1&page=2'],
    ['GET', base + '/quotes?contact_id=1'],
    ['POST', base + '/quotes?page=1'],
    ['PUT', base + '/quotes'],
    ['DELETE', base + '/quotes/' + recordId],
    ['GET', base + '/revisions/' + recordId + '/pdf?download=1'],
  ];
  for (const [method, raw] of rejected) {
    assert.equal(allowedCommercialRoute(method, raw), false, method + ' ' + raw);
    const decision = guard({ method, raw, origin });
    assert.equal(decision.forward, false, method + ' ' + raw);
  }
});

test('C.2.14 reference contract: reject untrusted origins and non-route preflight', () => {
  const route = base + '/quotes';
  const options = {
    method: 'OPTIONS', raw: route, origin,
    requestedMethod: 'POST',
    requestedHeaders: 'Authorization, Content-Type, Idempotency-Key',
  };
  const approved = guard(options);
  assert.equal(approved.status, 204);
  assert.equal(approved.forward, false, 'OPTIONS must never reach PocketBase');
  for (const candidate of [
    { ...options, origin: 'https://other.example.test' },
    { ...options, origin: 'null' },
    { ...options, requestedMethod: 'DELETE' },
    { ...options, requestedHeaders: 'x-pb-superuser' },
    { ...options, raw: '/api/collections' },
  ]) {
    const decision = guard(candidate);
    assert.equal(decision.forward, false);
    assert.equal(decision.status, 403);
  }
  assert.equal(guard({ method: 'GET', raw: route, origin: 'https://other.example.test' }).status, 403);
});
