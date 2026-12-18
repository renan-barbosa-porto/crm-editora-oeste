// PocketBase JSVM module. All security decisions are made per request.
const kinds=['categories','items','templates','opportunities','quotes','revisions'];
const types=['text','number','integer','choice','boolean','date'];
function fail(status,code){throw {commercialFault:true,status:status,code:code};}
function uuid(v){return typeof v==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);}
function obj(v){if(!v||typeof v!=='object'||Array.isArray(v))fail(400,'invalid_object');return v;}
function str(v,max){if(typeof v!=='string'||!v.trim()||v.length>(max||200))fail(400,'invalid_text');return v.trim();}
function num(v,min,max){if(!Number.isSafeInteger(v)||v<min||v>max)fail(400,'invalid_number');return v;}
function id(v){if(typeof v!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(v))fail(400,'invalid_id');return v;}
function canonical(v){
  if(Array.isArray(v))return v.map(canonical);
  if(v && typeof v==='object'){
    const o=Object.create(null);
    Object.keys(v).sort().forEach(k=>{o[k]=canonical(v[k]);});return o;
  }
  return v;
}
function hash(v){return $security.sha256(JSON.stringify(canonical(v)));}
function auth(e){
  // Stock PocketBase follows redirects with sensitive headers. Require the
  // Comercial runner, which disables redirects before JSVM initialization.
  if(typeof $commercialRunner!=='function'||$commercialRunner()!=='no-redirect-v1')
    fail(503,'identity_unavailable');
  const token=String(e.request.header.get('Authorization')||'');
  if(token.length>8200||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))
    fail(401,'unauthenticated');
  const origin=$os.getenv('COMMERCIAL_SUPABASE_ORIGIN');
  const key=$os.getenv('COMMERCIAL_SUPABASE_PUBLISHABLE_KEY');
  if(!origin||!/^https:\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?$/.test(origin)||!key)
    fail(503,'identity_unavailable');
  const headers={Authorization:token,apikey:key,'Content-Type':'application/json'};
  // Bound fan-out when listing records tied to many conversations. Exhaustion
  // fails the entire request closed instead of returning a misleading partial list.
  const deadline=Date.now()+10000, links=Object.create(null);
  let calls=0;
  function call(path,method){
    if(++calls>64||Date.now()>=deadline)fail(503,'identity_budget_exceeded');
    let r;
    try{r=$http.send({url:origin+path,method:method||'GET',headers:headers,
      ...(method==='POST'?{body:'{}'}:{}),timeout:5});}
    catch(_){fail(503,'identity_unavailable');}
    if(r.statusCode===401)fail(401,'unauthenticated');
    if(r.statusCode===403)fail(403,'forbidden');
    if(r.statusCode!==200)fail(503,'identity_unavailable');
    return r.json;
  }
  const c=call('/rest/v1/rpc/commercial_access_context','POST');
  if(!c||!uuid(c.userId)||!uuid(c.orgId)||!uuid(c.sessionId)||!Array.isArray(c.roles)||
    !c.roles.length||c.roles.some(r=>r!=='admin'&&r!=='comercial'))fail(403,'forbidden');
  function resolveUncached(conversation){
    if(!uuid(conversation))return null;
    const rows=call('/rest/v1/conversations?select=id,contact_id,instance_id&id=eq.'+conversation);
    const row=Array.isArray(rows)&&rows[0];
    if(!row||row.id!==conversation||!uuid(row.contact_id)||!uuid(row.instance_id))return null;
    const perms=call('/rest/v1/user_instance_permissions?select=user_id,instance_id,organization_id&user_id=eq.'+
      c.userId+'&instance_id=eq.'+row.instance_id+'&organization_id=eq.'+c.orgId);
    if(!Array.isArray(perms)||!perms.some(p=>p.user_id===c.userId&&p.instance_id===row.instance_id&&p.organization_id===c.orgId))return null;
    let current=row.contact_id;const seen=[];
    for(let i=0;i<8;i++){
      if(!uuid(current)||seen.includes(current))return null;
      seen.push(current);
      const contacts=call('/rest/v1/whatsapp_contacts?select=id,instance_id,merged_into,is_canonical&id=eq.'+current);
      const contact=Array.isArray(contacts)&&contacts[0];
      if(!contact||contact.id!==current||contact.instance_id!==row.instance_id)return null;
      if(!contact.merged_into)return contact.is_canonical===true?{contactId:current,conversationId:conversation}:null;
      current=contact.merged_into;
    }
    return null;
  }
  function resolve(conversation){
    if(!uuid(conversation))return null;
    if(!Object.prototype.hasOwnProperty.call(links,conversation))
      links[conversation]=resolveUncached(conversation);
    return links[conversation];
  }
  return {ctx:c,resolve:resolve};
}
function unpack(r){
  if(!r)return null;
  // JSVM exposes JSON fields as Go JSONRaw. Read its string representation.
  const data=JSON.parse(r.getString('payload'));
  return {id:r.id,orgId:r.getString('organization_id'),key:r.getString('request_key'),
    naturalKey:r.getString('natural_key')||'',fingerprint:r.getString('fingerprint'),
    actorId:r.getString('actor_id'),data:data};
}
function collection(kind){if(!kinds.includes(kind))fail(400,'invalid_kind');return 'commercial_'+kind;}
function find(kind,org,field,value){
  const col=collection(kind);
  const rows=$app.findRecordsByFilter(col,'organization_id = {:org} && '+field+' = {:value}',
    '',1,0,{org:org,value:value});
  return rows.length?unpack(rows[0]):null;
}
function get(a,kind,rid){
  const r=find(kind,a.ctx.orgId,'id',id(rid));
  if(!r)fail(404,'not_found');
  access(a,kind,r);return r;
}
function access(a,kind,r){
  if(kind==='opportunities'){
    const link=a.resolve(r.data.conversationId);
    if(!link||link.contactId!==r.data.contactId)fail(404,'not_found');
  }else if(kind==='quotes')get(a,'opportunities',r.data.opportunityId);
  else if(kind==='revisions')get(a,'quotes',r.data.quoteId);
}
function fields(input){
  if(!Array.isArray(input)||input.length>40)fail(400,'invalid_fields');
  const seen=[];
  return input.map(f=>{
    obj(f);const key=str(f.key,40);
    if(!/^[a-z][a-z0-9_]*$/.test(key)||['constructor','prototype','__proto__'].includes(key)||seen.includes(key)||!types.includes(f.type))fail(400,'invalid_field');
    seen.push(key);const out={key:key,label:str(f.label,100),type:f.type,required:f.required===true};
    if(f.type==='choice'){
      if(!Array.isArray(f.options)||!f.options.length||f.options.length>50)fail(400,'invalid_options');
      out.options=[...new Set(f.options.map(x=>str(x,100)))];
    }
    return out;
  });
}
function answers(schema,input){
  obj(input);
  if(Object.keys(input).some(k=>!schema.some(f=>f.key===k)))fail(400,'unknown_field');
  const out={};
  for(const f of schema){
    const v=Object.prototype.hasOwnProperty.call(input,f.key)?input[f.key]:undefined;
    if(v===undefined||v===null||v===''){if(f.required)fail(400,'missing_field');continue;}
    if(f.type==='text')out[f.key]=str(v,1000);
    else if(f.type==='integer')out[f.key]=num(v,0,100000000);
    else if(f.type==='number'&&typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e8)out[f.key]=v;
    else if(f.type==='boolean'&&typeof v==='boolean')out[f.key]=v;
    else if(f.type==='choice'&&f.options.includes(v))out[f.key]=v;
    else if(f.type==='date'&&typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&
      !Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v)out[f.key]=v;
    else fail(400,'invalid_answer');
  }
  return out;
}
function create(a,kind,input,key){
  collection(kind);obj(input);
  const ctx=a.ctx;
  if(['categories','items','templates'].includes(kind)&&!ctx.roles.includes('admin'))fail(403,'forbidden');
  if(typeof key!=='string'||!/^[a-zA-Z0-9_.:-]{1,100}$/.test(key))fail(400,'invalid_idempotency_key');
  if(kind==='opportunities'){
    const link=a.resolve(input.conversationId);
    if(!link||link.contactId!==input.contactId)fail(403,'contact_unverified');
  }
  const fp=hash({actor:ctx.userId,input:input});
  const prev=find(kind,ctx.orgId,'request_key',key);
  if(prev){
    if(prev.fingerprint!==fp)fail(409,'idempotency_conflict');
    access(a,kind,prev);return prev;
  }
  let data;
  if(kind==='categories'){
    if(input.parentId)get(a,'categories',input.parentId);
    data={name:str(input.name),parentId:input.parentId||null,active:true};
  }else if(kind==='items'){
    get(a,'categories',input.categoryId);
    if(!['fixed_price','manual_review','pod_engine'].includes(input.priceMode))fail(400,'invalid_price_mode');
    data={name:str(input.name),categoryId:input.categoryId,unit:str(input.unit,40),priceMode:input.priceMode,
      active:true,priceCents:input.priceMode==='fixed_price'?num(input.priceCents,0,100000000):null};
  }else if(kind==='templates'){
    get(a,'categories',input.categoryId);
    data={templateKey:str(input.templateKey,80),version:num(input.version,1,1000000),name:str(input.name),
      categoryId:input.categoryId,fields:fields(input.fields)};
  }else if(kind==='opportunities'){
    data={title:str(input.title),contactId:input.contactId,conversationId:input.conversationId,ownerId:ctx.userId,stage:'new'};
  }else if(kind==='quotes'){
    const op=get(a,'opportunities',input.opportunityId);
    data={opportunityId:op.id,contactId:op.data.contactId,status:'draft',ownerId:ctx.userId};
  }else{
    const quote=get(a,'quotes',input.quoteId),tpl=get(a,'templates',input.templateId);
    if(quote.data.status!=='draft')fail(409,'quote_locked');
    const values=answers(tpl.data.fields,input.answers||{});
    if(!Array.isArray(input.items)||!input.items.length||input.items.length>50)fail(400,'invalid_items');
    let total=0;const items=[];
    for(const line of input.items){
      obj(line);const item=get(a,'items',line.itemId),quantity=num(line.quantity,1,100000);
      if(item.data.priceMode==='pod_engine')fail(409,'pod_adapter_required');
      let price=item.data.priceCents;
      if(item.data.priceMode==='manual_review'){
        if(!ctx.roles.includes('admin'))fail(403,'manual_review_requires_admin');
        price=num(line.reviewedPriceCents,0,100000000);
      }
      const subtotal=num(price*quantity,0,100000000000);
      total=num(total+subtotal,0,100000000000);
      items.push({itemId:item.id,name:item.data.name,unit:item.data.unit,quantity:quantity,
        unitPriceCents:price,subtotalCents:subtotal,priceMode:item.data.priceMode});
    }
    data={quoteId:quote.id,revisionNo:num(input.revisionNo,1,1000000),templateId:tpl.id,
      templateVersion:tpl.data.version,answers:values,items:items,totalCents:total};
  }
  const natural=kind==='templates'?JSON.stringify([data.templateKey,data.version]):
    kind==='revisions'?JSON.stringify([data.quoteId,data.revisionNo]):'';
  const record=new Record($app.findCollectionByNameOrId(collection(kind)));
  record.set('organization_id',ctx.orgId);record.set('request_key',key);record.set('natural_key',natural);
  record.set('fingerprint',fp);record.set('actor_id',ctx.userId);record.set('payload',data);
  try{$app.save(record);}
  catch(_){
    const winner=find(kind,ctx.orgId,'request_key',key);
    if(!winner){
      if(natural && find(kind,ctx.orgId,'natural_key',natural))fail(409,'duplicate');
      fail(503,'storage_unavailable');
    }
    if(winner.fingerprint!==fp)fail(409,'idempotency_conflict');
    access(a,kind,winner);return winner;
  }
  return {id:record.id,orgId:ctx.orgId,key:key,naturalKey:natural,fingerprint:fp,actorId:ctx.userId,data:data};
}
// Small, deterministic ASCII PDF, rendered only on request. Browser/font fidelity
// and official brand assets require a separate visual approval.
function pdf(rev){
  function ascii(s){return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e]/g,'?')
    .replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');}
  const d=rev.data;
  const lines=['Editora Oeste','Proposta - revisao '+d.revisionNo,''];
  d.items.forEach(x=>lines.push(x.name+'  '+x.quantity+' x '+(x.unitPriceCents/100).toFixed(2)+' = '+(x.subtotalCents/100).toFixed(2)));
  lines.push('','Total R$ '+(d.totalCents/100).toFixed(2),'Editora Oeste');
  // Paginate long proposals to keep every line visible.
  const pages=[];
  for(let i=0;i<lines.length;i+=45)pages.push(lines.slice(i,i+45));
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids=[];
  pages.forEach(ls=>{
    const pageId=objects.length+1,streamId=pageId+1;kids.push(pageId+' 0 R');
    let stream='BT /F1 11 Tf 45 790 Td 15 TL\n';
    ls.forEach((l,i)=>{if(i)stream+='T* ';stream+='('+ascii(l.slice(0,120))+') Tj\n';});
    stream+='ET';
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents '+streamId+' 0 R >>');
    objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
  });
  objects[1]='<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+pages.length+' >>';
  let out='%PDF-1.4\n',offsets=[0];
  objects.forEach((o,i)=>{offsets.push(out.length);out+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});
  const start=out.length;
  out+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n';
  offsets.slice(1).forEach(n=>{out+=String(n).padStart(10,'0')+' 00000 n \n';});
  out+='trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';
  return out.split('').map(c=>c.charCodeAt(0));
}
function handle(e,action){
  e.response.header().set('Cache-Control','no-store');
  e.response.header().set('X-Content-Type-Options','nosniff');
  try{
    const a=auth(e),kind=e.request.pathValue('kind');
    if(action==='list'){
      collection(kind);
      const q=e.request.url.query(),page=num(Number(q.get('page')||1),1,100000),limit=num(Number(q.get('limit')||20),1,50);
      const rows=$app.findRecordsByFilter(collection(kind),'organization_id = {:org}','-created,id',limit,(page-1)*limit,{org:a.ctx.orgId});
      const visible=[];
      rows.forEach(r=>{const row=unpack(r);try{access(a,kind,row);visible.push(row);}catch(err){if(!err.commercialFault||err.status!==404)throw err;}});
      return e.json(200,{items:visible});
    }
    if(action==='get')return e.json(200,get(a,kind,e.request.pathValue('id')));
    if(action==='pdf'){
      const r=get(a,'revisions',e.request.pathValue('id'));
      e.response.header().set('Content-Disposition','attachment; filename="proposta.pdf"');
      return e.blob(200,'application/pdf',pdf(r));
    }
    const input=obj(e.requestInfo().body),key=String(e.request.header.get('Idempotency-Key')||'');
    if(action==='chat'){
      if(!/^[a-zA-Z0-9_.:-]{1,100}$/.test(key))fail(400,'invalid_idempotency_key');
      const cid=e.request.pathValue('conversationId'),link=a.resolve(cid);
      if(!link)fail(403,'contact_unverified');
      const k=s=>hashRaw([a.ctx.orgId,a.ctx.userId,cid,key,s].join(':'));
      const op=create(a,'opportunities',{title:input.title,...link},k('opportunity'));
      const quote=create(a,'quotes',{opportunityId:op.id},k('quote'));
      return e.json(201,{opportunityId:op.id,quoteId:quote.id});
    }
    return e.json(201,create(a,kind,input,key));
  }catch(err){
    if(err&&err.commercialFault)return e.json(err.status,{error:err.code});
    return e.json(503,{error:'service_unavailable'});
  }
}
function hashRaw(s){return $security.sha256(s);}
module.exports={handle:handle};
