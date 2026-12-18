import { createServer } from 'node:http';

// Bind privately behind the TLS gateway. No listener is started by importing this file.
export function createCommercialServer({handler, origins=[], maxBody=65536,
  timeoutMs=10000, maxConcurrent=16, ratePerMinute=120, maxClients=2048,
  readiness=async()=>true}={}) {
  if (typeof handler!=='function' || !Array.isArray(origins) ||
      ![maxBody,timeoutMs,maxConcurrent,ratePerMinute,maxClients].every(n=>Number.isSafeInteger(n)&&n>0))
    throw new Error('Invalid server configuration');
  const allowed=new Set(origins.map(o=>{
    const u=new URL(o);
    if(u.protocol!=='https:' || u.origin!==o) throw new Error('Exact HTTPS origin required');
    return o;
  }));
  const clients=new Map();
  let active=0;
  const server=createServer({requestTimeout:timeoutMs,headersTimeout:Math.min(timeoutMs,5000),
    maxHeaderSize:8192},async(req,res)=>{
    const origin=req.headers.origin;
    const headers={'Content-Type':'application/json','Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff','Vary':'Origin'};
    if(origin && allowed.has(origin)) headers['Access-Control-Allow-Origin']=origin;
    const send=(status,data,extra={})=>{
      if(res.headersSent || res.destroyed) return;
      res.writeHead(status,{...headers,...extra});
      res.end(status===204?'':JSON.stringify(data));
    };
    if(origin && !allowed.has(origin)) return send(403,{error:'origin_denied'});
    if(req.method==='OPTIONS') {
      const method=req.headers['access-control-request-method'];
      const requested=String(req.headers['access-control-request-headers']||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
      if(!origin || !['GET','POST'].includes(method) ||
          requested.some(h=>!['authorization','content-type','idempotency-key'].includes(h)))
        return send(403,{error:'preflight_denied'});
      return send(204,null,{'Access-Control-Allow-Methods':'GET, POST',
        'Access-Control-Allow-Headers':'Authorization, Content-Type, Idempotency-Key','Access-Control-Max-Age':'300'});
    }
    const path=(req.url||'').split('?')[0];
    if(req.method==='GET' && path==='/health/live') return send(200,{status:'ok'});
    if(active>=maxConcurrent) return send(503,{error:'busy'},{'Retry-After':'1'});
    const now=Date.now(), minute=Math.floor(now/60000);
    for(const [k,v] of clients) if(v.minute!==minute) clients.delete(k);
    // Trust only the socket peer. Configure per-user limits at the trusted gateway.
    const ip=req.socket.remoteAddress||'unknown';
    let entry=clients.get(ip);
    if(!entry) {
      if(clients.size>=maxClients) return send(429,{error:'rate_limited'},{'Retry-After':'60'});
      entry={minute,count:0}; clients.set(ip,entry);
    }
    if(++entry.count>ratePerMinute) return send(429,{error:'rate_limited'},{'Retry-After':'60'});
    if(Number(req.headers['content-length']||0)>maxBody) {
      send(413,{error:'body_too_large'},{Connection:'close'}); return;
    }
    active++;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      controller.abort();
      send(504,{error:'request_timeout'},{Connection:'close'});
      req.destroy();
    },timeoutMs);
    timer.unref();
    try {
      if(req.method==='GET' && path==='/health/ready') {
        const ready=await Promise.race([readiness(controller.signal),
          new Promise(resolve=>controller.signal.addEventListener('abort',()=>resolve(false),{once:true}))]);
        return send(ready?200:503,{status:ready?'ready':'unavailable'});
      }
      if(!['GET','POST'].includes(req.method) || !path.startsWith('/api/commercial/v1/'))
        return send(404,{error:'not_found'});
      const chunks=[]; let size=0;
      for await (const chunk of req) {
        size+=chunk.length;
        if(size>maxBody) { send(413,{error:'body_too_large'},{Connection:'close'}); return; }
        chunks.push(chunk);
      }
      const h=new Headers();
      for(const key of ['authorization','content-type','idempotency-key'])
        if(typeof req.headers[key]==='string') h.set(key,req.headers[key]);
      const request=new Request('https://commercial.invalid'+req.url,{
        method:req.method,headers:h,signal:controller.signal,
        ...(req.method==='POST'?{body:Buffer.concat(chunks)}:{})});
      const response=await Promise.race([handler(request),
        new Promise((_,reject)=>controller.signal.addEventListener('abort',()=>reject(new Error('timeout')),{once:true}))]);
      const body=await response.text();
      if(!res.headersSent && !res.destroyed) {
        res.writeHead(response.status,headers); res.end(body);
      }
    } catch {
      send(controller.signal.aborted?504:503,{error:'service_unavailable'},{Connection:'close'});
    } finally { clearTimeout(timer); active--; }
  });
  server.maxRequestsPerSocket=100;
  server.keepAliveTimeout=5000;
  return server;
}
