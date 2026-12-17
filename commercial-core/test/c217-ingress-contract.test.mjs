import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {allowedCommercialRoute,createCommercialGatewayGuard} from '../goja/gateway-policy.mjs';
const contract=JSON.parse(readFileSync(new URL('../pocketbase-runner/ingress_contract.json',import.meta.url)));
const cases=JSON.parse(readFileSync(new URL('../pocketbase-runner/ingress_cases.json',import.meta.url)));
test('C2.17 shared ingress contract',()=>{
  for(const [method,path,expected] of cases)assert.equal(allowedCommercialRoute(method,path),expected,method+' '+path);
});
test('C2.18 CORS response headers follow the canonical contract',()=>{
  const guard=createCommercialGatewayGuard(['https://crm.example.test']);
  const result=guard({method:'OPTIONS',raw:'/api/commercial/v1/quotes',
    origin:'https://crm.example.test',requestedMethod:'POST',
    requestedHeaders:contract.headers.join(', ')});
  const titleCase=name=>name.split('-').map(part=>part[0].toUpperCase()+part.slice(1)).join('-');
  assert.equal(result.status,204);
  assert.equal(result.headers['Access-Control-Allow-Headers'],contract.headers.map(titleCase).join(', '));
});
