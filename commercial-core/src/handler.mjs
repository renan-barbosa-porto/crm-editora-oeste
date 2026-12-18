import { createHash } from 'node:crypto';
import { Fault } from './domain.mjs';

const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{
  'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'
}});
async function body(request) {
  if (!request.body) throw new Fault(400,'invalid_body');
  const reader=request.body.getReader();
  const chunks=[]; let size=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size>65536) { await reader.cancel(); throw new Fault(413,'body_too_large'); }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch(e) { if (e instanceof Fault) throw e; throw new Fault(400,'invalid_json'); }
}
export function commercialHandler({identity,commercial}) {
  return async request=>{
    try {
      const url=new URL(request.url);
      const match=/^Bearer (\S+)$/.exec(request.headers.get('authorization')||'');
      if (!match) throw new Fault(401,'unauthenticated');
      const ctx=await identity.authenticate(match[1]);
      const path=url.pathname;
      const base='/api/commercial/v1/';
      if (!path.startsWith(base)) throw new Fault(404,'not_found');
      const route=path.slice(base.length);
      const kinds='categories|items|templates|opportunities|quotes|revisions';
      const list=new RegExp('^('+kinds+')$').exec(route);
      const single=new RegExp('^('+kinds+')/([a-zA-Z0-9_-]+)$').exec(route);
      const chat=/^conversations\/([a-zA-Z0-9-]+)\/quote-drafts$/.exec(route);
      if (request.method==='GET' && list) {
        const page=Number(url.searchParams.get('page')||1),limit=Number(url.searchParams.get('limit')||20);
        return json(200,{items:await commercial.list(ctx,list[1],page,limit)});
      }
      if (request.method==='GET' && single) return json(200,await commercial.get(ctx,single[1],single[2]));
      if (request.method==='POST' && (list || chat)) {
        const key=request.headers.get('idempotency-key');
        if (!key || !/^[a-zA-Z0-9_.:-]{1,100}$/.test(key)) throw new Fault(400,'invalid_idempotency_key');
        const input=await body(request);
        if (chat) {
          const link=await identity.resolveConversation(ctx,chat[1]);
          if (!link) throw new Fault(403,'contact_unverified');
          const keyFor=s=>createHash('sha256').update([ctx.orgId,ctx.userId,chat[1],key,s].join(':')).digest('hex');
          const op=await commercial.create(ctx,'opportunities',{title:input.title,...link},keyFor('opportunity'));
          const quote=await commercial.create(ctx,'quotes',{opportunityId:op.id},keyFor('quote'));
          return json(201,{opportunityId:op.id,quoteId:quote.id});
        }
        return json(201,await commercial.create(ctx,list[1],input,key));
      }
      throw new Fault(404,'not_found');
    } catch(e) {
      return e instanceof Fault ? json(e.status,{error:e.code}) : json(503,{error:'service_unavailable'});
    }
  };
}
