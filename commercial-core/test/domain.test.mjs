import test from 'node:test';
import assert from 'node:assert/strict';
import {Commercial,MemoryRepository,Fault} from '../src/domain.mjs';
import {commercialHandler} from '../src/handler.mjs';

const org='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222';
const user='33333333-3333-4333-8333-333333333333', contact='44444444-4444-4444-8444-444444444444';
const conversation='55555555-5555-4555-8555-555555555555';
const admin={orgId:org,userId:user,roles:['admin']};
const seller={...admin,roles:['comercial']};
const otherAdmin={...admin,orgId:other};
const rejects=(p,status)=>assert.rejects(p,e=>e instanceof Fault && e.status===status);
const fixture=()=>new Commercial(new MemoryRepository(),{verifyConversation:async(c,x,y)=>c.orgId===org&&x===contact&&y===conversation});
async function catalog(c) {
  const cat=await c.create(admin,'categories',{name:'Editorial'},'cat');
  const item=await c.create(admin,'items',{name:'Revisão',categoryId:cat.id,unit:'página',priceMode:'fixed_price',priceCents:250},'item');
  const template=await c.create(admin,'templates',{templateKey:'editorial',version:1,name:'Editorial',categoryId:cat.id,
    fields:[{key:'pages',label:'Páginas',type:'integer',required:true}]},'template');
  return {cat,item,template};
}
test('denies anonymous, non-commercial and cross-organization access',async()=>{
  const c=fixture(); const {cat}=await catalog(c);
  await rejects(c.get({},'categories',cat.id),401);
  await rejects(c.get({...admin,roles:['atendente']},'categories',cat.id),403);
  await rejects(c.get(otherAdmin,'categories',cat.id),404);
  await rejects(c.create(seller,'categories',{name:'X'},'x'),403);
  assert.deepEqual(await c.list(otherAdmin,'categories'),[]);
});
test('idempotency and concurrent duplicate protection',async()=>{
  const c=fixture();
  const results=await Promise.all(Array.from({length:8},()=>c.create(admin,'categories',{name:'A'},'same')));
  assert.equal(new Set(results.map(x=>x.id)).size,1);
  await rejects(c.create(admin,'categories',{name:'B'},'same'),409);
});
test('template versions are unique and declarative',async()=>{
  const c=fixture(); const {cat}=await catalog(c);
  await rejects(c.create(admin,'templates',{templateKey:'editorial',version:1,name:'X',categoryId:cat.id,fields:[]},'duplicate'),409);
  await rejects(c.create(admin,'templates',{templateKey:'x',version:1,name:'X',categoryId:cat.id,
    fields:[{key:'code',label:'Code',type:'javascript'}]},'bad'),400);
});
test('draft, immutable revision and server-owned pricing',async()=>{
  const c=fixture(); const {item,template}=await catalog(c);
  const op=await c.create(seller,'opportunities',{title:'Livro',contactId:contact,conversationId:conversation},'op');
  const quote=await c.create(seller,'quotes',{opportunityId:op.id},'quote');
  const input={quoteId:quote.id,templateId:template.id,revisionNo:1,answers:{pages:20},
    items:[{itemId:item.id,quantity:20,unitPriceCents:1}]};
  const rev=await c.create(seller,'revisions',input,'rev');
  assert.equal(rev.data.totalCents,5000);
  await rejects(c.create(seller,'revisions',input,'rev2'),409);
  await rejects(c.create(seller,'revisions',{...input,revisionNo:2,answers:{}},'missing'),400);
  await rejects(c.create(otherAdmin,'revisions',input,'other'),404);
  assert.equal(quote.data.status,'draft');
});
test('unverified contacts and manual prices are denied',async()=>{
  const c=fixture(); const {cat,template}=await catalog(c);
  await rejects(c.create(seller,'opportunities',{title:'X',contactId:contact,conversationId:null},'bad'),403);
  const item=await c.create(admin,'items',{name:'Manual',categoryId:cat.id,unit:'serviço',priceMode:'manual_review'},'manual');
  const op=await c.create(seller,'opportunities',{title:'X',contactId:contact,conversationId:conversation},'op');
  const q=await c.create(seller,'quotes',{opportunityId:op.id},'q');
  await rejects(c.create(seller,'revisions',{quoteId:q.id,templateId:template.id,revisionNo:1,
    answers:{pages:1},items:[{itemId:item.id,quantity:1,reviewedPriceCents:10}]},'r'),403);
});
test('chat draft retries recover without messaging or OS',async()=>{
  const c=fixture();
  const handler=commercialHandler({commercial:c,identity:{authenticate:async()=>seller,
    resolveConversation:async()=>({contactId:contact,conversationId:conversation})}});
  const req=()=>new Request('https://example.test/api/commercial/v1/conversations/'+conversation+'/quote-drafts',{
    method:'POST',headers:{authorization:'Bearer synthetic','idempotency-key':'chat-1'},body:JSON.stringify({title:'Pedido'})});
  const a=await handler(req()),b=await handler(req());
  assert.equal(a.status,201); assert.deepEqual(await a.json(),await b.json());
  assert.equal((await c.list(seller,'quotes')).length,1);
  assert.equal((await handler(new Request('https://example.test/api/commercial/v1/quotes'))).status,401);
});
test('POD prices require a future approved adapter',async()=>{
  const c=fixture(); const {cat,template}=await catalog(c);
  const item=await c.create(admin,'items',{name:'POD',categoryId:cat.id,unit:'exemplar',priceMode:'pod_engine'},'pod');
  const op=await c.create(seller,'opportunities',{title:'X',contactId:contact,conversationId:conversation},'op');
  const q=await c.create(seller,'quotes',{opportunityId:op.id},'q');
  await rejects(c.create(seller,'revisions',{quoteId:q.id,templateId:template.id,revisionNo:1,
    answers:{pages:1},items:[{itemId:item.id,quantity:1}]},'r'),409);
});
test('simultaneous chat requests and failure between writes recover with one draft',async()=>{
  const c=fixture(), original=c.repo.insert.bind(c.repo);
  let failOnce=true;
  c.repo.insert=async(kind,row)=>{
    if(kind==='quotes' && failOnce){ failOnce=false; throw new Fault(503,'offline'); }
    return original(kind,row);
  };
  const handler=commercialHandler({commercial:c,identity:{authenticate:async()=>seller,
    resolveConversation:async()=>({contactId:contact,conversationId:conversation})}});
  const req=()=>new Request('https://example.test/api/commercial/v1/conversations/'+conversation+'/quote-drafts',{
    method:'POST',headers:{authorization:'Bearer synthetic','idempotency-key':'retry'},body:JSON.stringify({title:'Livro'})});
  assert.equal((await handler(req())).status,503);
  const results=await Promise.all([handler(req()),handler(req())]);
  assert.deepEqual(results.map(r=>r.status),[201,201]);
  assert.deepEqual(await results[0].json(),await results[1].json());
  assert.equal((await c.list(seller,'opportunities')).length,1);
  assert.equal((await c.list(seller,'quotes')).length,1);
});
test('revoked conversation access also blocks reads and idempotent replay',async()=>{
  const c=fixture();
  const input={title:'Livro',contactId:contact,conversationId:conversation};
  const op=await c.create(seller,'opportunities',input,'op');
  const q=await c.create(seller,'quotes',{opportunityId:op.id},'q');
  c.verifyConversation=async()=>false;
  await rejects(c.get(seller,'opportunities',op.id),404);
  await rejects(c.get(seller,'quotes',q.id),404);
  await rejects(c.create(seller,'opportunities',input,'op'),403);
  assert.deepEqual(await c.list(seller,'quotes'),[]);
});
test('request limits and idempotency conflicts',async()=>{
  const c=fixture();
  const handler=commercialHandler({commercial:c,identity:{authenticate:async()=>admin}});
  const req=body=>new Request('https://example.test/api/commercial/v1/categories',{
    method:'POST',headers:{authorization:'Bearer synthetic','idempotency-key':'k'},body});
  assert.equal((await handler(req('x'.repeat(65537)))).status,413);
  assert.equal((await handler(req('{'))).status,400);
  assert.equal((await handler(req(JSON.stringify({name:'A'})))).status,201);
  assert.equal((await handler(req(JSON.stringify({name:'B'})))).status,409);
});
test('catalog contracts reject invalid prices, fields and revisions',async()=>{
  const c=fixture(); const {cat,item,template}=await catalog(c);
  await rejects(c.create(admin,'items',{name:'X',categoryId:cat.id,unit:'u',priceMode:'fixed_price',priceCents:-1},'negative'),400);
  await rejects(c.create(admin,'items',{name:'X',categoryId:cat.id,unit:'u',priceMode:'fixed_price',priceCents:1.5},'fraction'),400);
  await rejects(c.create(admin,'templates',{name:'X',categoryId:cat.id,templateKey:'x',version:1,
    fields:[{key:'constructor',label:'X',type:'text'}]},'reserved'),400);
  const op=await c.create(seller,'opportunities',{title:'X',contactId:contact,conversationId:conversation},'op');
  const q=await c.create(seller,'quotes',{opportunityId:op.id},'q');
  const revision={quoteId:q.id,templateId:template.id,revisionNo:1,answers:{pages:1},items:[{itemId:item.id,quantity:0}]};
  await rejects(c.create(seller,'revisions',revision,'zero'),400);
  await rejects(c.create(seller,'revisions',{...revision,answers:{pages:1,extra:true}},'extra'),400);
  await rejects(c.create(seller,'revisions',{...revision,items:Array(51).fill({itemId:item.id,quantity:1})},'large'),400);
});
