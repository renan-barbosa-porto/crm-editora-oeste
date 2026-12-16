import { createHash } from 'node:crypto';

export class Fault extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const fail = (status, code) => { throw new Fault(status, code); };
export const uuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const id = v => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v) ? v : fail(400,'invalid_id');
const str = (v, max=200) => typeof v === 'string' && v.trim().length > 0 && v.length <= max ? v.trim() : fail(400,'invalid_text');
const integer = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max ? v : fail(400,'invalid_number');
const object = v => v && typeof v === 'object' && !Array.isArray(v) ? v : fail(400,'invalid_object');
function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));
  return v;
}
const hash = v => createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
export function authorize(ctx, capability='commercial.read') {
  if (!ctx?.userId || !uuid(ctx.userId)) fail(401,'unauthenticated');
  if (!uuid(ctx.orgId) || !Array.isArray(ctx.roles) ||
      !ctx.roles.some(r=>r === 'admin' || r === 'comercial')) fail(403,'forbidden');
  if (capability === 'commercial.catalog.manage' && !ctx.roles.includes('admin')) fail(403,'forbidden');
}
const kinds = new Set(['categories','items','templates','opportunities','quotes','revisions']);
const fieldTypes = new Set(['text','number','integer','choice','boolean','date']);
function fields(input) {
  if (!Array.isArray(input) || input.length > 40) fail(400,'invalid_fields');
  const seen = new Set();
  return input.map(f=>{
    object(f);
    const key = str(f.key,40);
    if (['constructor','prototype','__proto__'].includes(key) || !/^[a-z][a-z0-9_]*$/.test(key) || seen.has(key) || !fieldTypes.has(f.type)) fail(400,'invalid_field');
    seen.add(key);
    const result = {key, label:str(f.label,100), type:f.type, required:f.required === true};
    if (f.type === 'choice') {
      if (!Array.isArray(f.options) || !f.options.length || f.options.length > 50) fail(400,'invalid_options');
      result.options = [...new Set(f.options.map(x=>str(x,100)))];
    }
    return result;
  });
}
function answers(schema, input) {
  object(input);
  if (Object.keys(input).some(k=>!schema.some(f=>f.key===k))) fail(400,'unknown_field');
  const out = {};
  for (const f of schema) {
    const v=input[f.key];
    if (v === undefined || v === null || v === '') { if (f.required) fail(400,'missing_field'); continue; }
    if (f.type === 'text') out[f.key]=str(v,1000);
    else if (f.type === 'integer') out[f.key]=integer(v,0,100000000);
    else if (f.type === 'number' && typeof v === 'number' && Number.isFinite(v) && Math.abs(v)<=1e8) out[f.key]=v;
    else if (f.type === 'boolean' && typeof v === 'boolean') out[f.key]=v;
    else if (f.type === 'choice' && f.options.includes(v)) out[f.key]=v;
    else if (f.type === 'date' && typeof v==='string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v) out[f.key]=v;
    else fail(400,'invalid_answer');
  }
  return out;
}
export class Commercial {
  constructor(repo, { verifyConversation = async()=>false }={}) { this.repo=repo; this.verifyConversation=verifyConversation; }
  async get(ctx, kind, recordId) {
    authorize(ctx);
    if (!kinds.has(kind)) fail(400,'invalid_kind');
    const r=await this.repo.get(kind,ctx.orgId,id(recordId));
    if (!r || r.orgId!==ctx.orgId) fail(404,'not_found');
    await this.checkRecordAccess(ctx,kind,r);
    return r;
  }
  async checkRecordAccess(ctx,kind,r) {
    if (kind==='opportunities') {
      if (!await this.verifyConversation(ctx,r.data.contactId,r.data.conversationId)) fail(404,'not_found');
    } else if (kind==='quotes') {
      await this.get(ctx,'opportunities',r.data.opportunityId);
    } else if (kind==='revisions') {
      await this.get(ctx,'quotes',r.data.quoteId);
    }
  }
  async list(ctx, kind, page=1, limit=20) {
    authorize(ctx);
    if (!kinds.has(kind)) fail(400,'invalid_kind');
    const rows=await this.repo.list(kind,ctx.orgId,integer(page,1,100000),integer(limit,1,50));
    const visible=[];
    for (const row of rows) {
      try { await this.checkRecordAccess(ctx,kind,row); visible.push(row); }
      catch (e) { if (e instanceof Fault && e.status===404) continue; throw e; }
    }
    return visible;
  }
  async create(ctx, kind, input, key) {
    authorize(ctx, ['categories','items','templates'].includes(kind) ? 'commercial.catalog.manage' : 'commercial.write');
    if (!kinds.has(kind)) fail(400,'invalid_kind');
    object(input);
    key=str(key,120);
    if (!/^[a-zA-Z0-9_.:-]+$/.test(key)) fail(400,'invalid_idempotency_key');
    const fingerprint=hash({actor:ctx.userId,input});
    // Recheck contact access even on a replay after permissions change.
    if (kind==='opportunities') {
      if (!uuid(input.contactId) || !uuid(input.conversationId) ||
          !await this.verifyConversation(ctx,input.contactId,input.conversationId)) fail(403,'contact_unverified');
    }
    const previous=await this.repo.byKey(kind,ctx.orgId,key);
    if (previous) {
      if (previous.fingerprint!==fingerprint) fail(409,'idempotency_conflict');
      await this.checkRecordAccess(ctx,kind,previous);
      return previous;
    }
    let data;
    if (kind==='categories') {
      if (input.parentId) await this.get(ctx,'categories',input.parentId);
      data={name:str(input.name),parentId:input.parentId||null,active:true};
    } else if (kind==='items') {
      await this.get(ctx,'categories',input.categoryId);
      if (!['fixed_price','manual_review','pod_engine'].includes(input.priceMode)) fail(400,'invalid_price_mode');
      data={name:str(input.name),categoryId:input.categoryId,unit:str(input.unit,40),priceMode:input.priceMode,active:true,
        priceCents:input.priceMode==='fixed_price'?integer(input.priceCents,0,100000000):null};
    } else if (kind==='templates') {
      await this.get(ctx,'categories',input.categoryId);
      data={templateKey:str(input.templateKey,80),version:integer(input.version,1,1000000),name:str(input.name),categoryId:input.categoryId,fields:fields(input.fields)};
    } else if (kind==='opportunities') {
      if (!uuid(input.contactId)) fail(400,'invalid_contact');
      if (input.conversationId && !uuid(input.conversationId)) fail(400,'invalid_conversation');
      data={title:str(input.title),contactId:input.contactId,conversationId:input.conversationId||null,ownerId:ctx.userId,stage:'new'};
    } else if (kind==='quotes') {
      const op=await this.get(ctx,'opportunities',input.opportunityId);
      data={opportunityId:op.id,contactId:op.data.contactId,status:'draft',ownerId:ctx.userId};
    } else {
      const quote=await this.get(ctx,'quotes',input.quoteId);
      const template=await this.get(ctx,'templates',input.templateId);
      if (quote.data.status!=='draft') fail(409,'quote_locked');
      const values=answers(template.data.fields,input.answers||{});
      if (!Array.isArray(input.items) || !input.items.length || input.items.length>50) fail(400,'invalid_items');
      let total=0;
      const items=[];
      for (const line of input.items) {
        object(line);
        const item=await this.get(ctx,'items',line.itemId);
        const quantity=integer(line.quantity,1,100000);
        if (item.data.priceMode==='pod_engine') fail(409,'pod_adapter_required');
        let price=item.data.priceCents;
        if (item.data.priceMode==='manual_review') {
          if (!ctx.roles.includes('admin')) fail(403,'manual_review_requires_admin');
          price=integer(line.reviewedPriceCents,0,100000000);
        }
        const subtotal=integer(price*quantity,0,100000000000);
        total+=subtotal;
        integer(total,0,100000000000);
        items.push({itemId:item.id,name:item.data.name,unit:item.data.unit,quantity,unitPriceCents:price,subtotalCents:subtotal,priceMode:item.data.priceMode});
      }
      data={quoteId:quote.id,revisionNo:integer(input.revisionNo,1,1000000),templateId:template.id,templateVersion:template.data.version,answers:values,items,totalCents:total};
    }
    const naturalKey=kind==='templates' ? JSON.stringify([data.templateKey,data.version])
      : kind==='revisions' ? JSON.stringify([data.quoteId,data.revisionNo]) : '';
    const record={orgId:ctx.orgId,key,naturalKey,fingerprint,actorId:ctx.userId,data};
    try { return await this.repo.insert(kind,record); }
    catch (e) {
      if (e.status!==409) throw e;
      const winner=await this.repo.byKey(kind,ctx.orgId,key);
      if (!winner || winner.fingerprint!==fingerprint) fail(409,'idempotency_conflict');
      await this.checkRecordAccess(ctx,kind,winner);
      return winner;
    }
  }
}
export class MemoryRepository {
  constructor(){ this.rows=new Map(); this.sequence=0; }
  async get(kind,org,id){ const r=this.rows.get(kind+':'+id); return r?.orgId===org?structuredClone(r):null; }
  async byKey(kind,org,key){ return structuredClone([...this.rows.values()].find(r=>r.kind===kind&&r.orgId===org&&r.key===key)||null); }
  async insert(kind,r){
    if ([...this.rows.values()].some(x=>x.kind===kind&&x.orgId===r.orgId&&(x.key===r.key || (r.naturalKey && x.naturalKey===r.naturalKey)))) fail(409,'duplicate');
    const row={...structuredClone(r),kind,id:String(++this.sequence)};
    this.rows.set(kind+':'+row.id,row); return structuredClone(row);
  }
  async list(kind,org,page,limit){
    return [...this.rows.values()].filter(r=>r.kind===kind&&r.orgId===org).slice((page-1)*limit,page*limit).map(r=>structuredClone(r));
  }
}
