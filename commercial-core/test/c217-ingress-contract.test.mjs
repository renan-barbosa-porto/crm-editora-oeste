import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {allowedCommercialRoute} from '../goja/gateway-policy.mjs';
const cases=JSON.parse(readFileSync(new URL('../pocketbase-runner/ingress_cases.json',import.meta.url)));
test('C2.17 shared ingress contract',()=>{
  for(const [method,path,expected] of cases)assert.equal(allowedCommercialRoute(method,path),expected,method+' '+path);
});
