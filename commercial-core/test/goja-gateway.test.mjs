import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedCommercialRoute as allow} from '../goja/gateway-policy.mjs';
test('gateway permits only explicit commercial routes and bounded query',()=>{
  const id='abc123def456789',uuid='11111111-1111-4111-8111-111111111111';
  assert.equal(allow('GET','/api/commercial/v1/categories?page=1&limit=50'),true);
  assert.equal(allow('POST','/api/commercial/v1/quotes'),true);
  assert.equal(allow('POST','/api/commercial/v1/conversations/'+uuid+'/quote-drafts'),true);
  assert.equal(allow('GET','/api/commercial/v1/revisions/'+id+'/pdf'),true);
  for(const path of ['/api/collections/commercial_quotes/records','/_/','/api/admins',
    '/api/collections/_superusers/auth-with-password','/api/commercial/v1/categories?fields=*',
    '/api/commercial/v1/categories?limit=51','/api/commercial/v1/categories?limit=1&limit=2',
    '/api/commercial/v1/%2e%2e/collections','/api/commercial/v1//categories',
    '/api/commercial/v1/categories?limit=%31','/api/commercial/v1/categories/../quotes'])
    assert.equal(allow('GET',path),false,path);
  assert.equal(allow('DELETE','/api/commercial/v1/quotes'),false);
  assert.equal(allow('POST','/api/commercial/v1/quotes/'+id),false);
});
