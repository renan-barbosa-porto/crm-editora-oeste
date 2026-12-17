// Reference policy for an existing gateway. No listener or deployment.
const kinds='categories|items|templates|opportunities|quotes|revisions';
const id='[a-z0-9]{15}';
const uuid='[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}';
const list=new RegExp('^/api/commercial/v1/('+kinds+')$');
const single=new RegExp('^/api/commercial/v1/('+kinds+')/('+id+')$');
const pdf=new RegExp('^/api/commercial/v1/revisions/('+id+')/pdf$');
const chat=new RegExp('^/api/commercial/v1/conversations/('+uuid+')/quote-drafts$');
export function allowedCommercialRoute(method,raw) {
  // Reject encoded paths, ambiguous separators, traversal and absolute targets.
  if(typeof raw!=='string'||!raw.startsWith('/')||raw.includes('%')||raw.includes('\\')||
    raw.includes('#')||raw.includes('//')||raw.includes('..'))return false;
  const [path,query,...extra]=raw.split('?');
  if(extra.length)return false;
  const isList=list.test(path);
  if(!(method==='GET'&&(isList||single.test(path)||pdf.test(path)) ||
       method==='POST'&&(isList||chat.test(path))))return false;
  if(query!==undefined) {
    if(method!=='GET'||!isList)return false;
    const params=new URLSearchParams(query),seen=new Set();
    for(const [key,value] of params){
      if(!['page','limit'].includes(key)||seen.has(key)||!/^\d+$/.test(value))return false;
      const n=Number(value);
      if(!Number.isSafeInteger(n)||n<1||n>(key==='limit'?50:100000))return false;
      seen.add(key);
    }
  }
  return true;
}


// Reference edge decision only. The caller owns TLS, forwarding, timeouts,
// body limits, rate limits and network isolation. Never forward a preflight.
export function createCommercialGatewayGuard(origins) {
  if(!Array.isArray(origins)||!origins.length)throw new Error('Exact HTTPS origins required');
  const allowed=new Set(origins.map(value=>{
    let u;try{u=new URL(value);}catch{throw new Error('Exact HTTPS origin required');}
    if(u.protocol!=='https:'||u.origin!==value)throw new Error('Exact HTTPS origin required');
    return value;
  }));
  const permittedHeaders=new Set(['authorization','content-type','idempotency-key']);
  return ({method,raw,origin,requestedMethod,requestedHeaders=''})=>{
    const headers={'Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
    if(origin!==undefined && !allowed.has(origin))return {status:403,forward:false,headers};
    if(origin)headers['Access-Control-Allow-Origin']=origin;
    if(method==='OPTIONS'){
      const names=String(requestedHeaders).split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
      headers.Vary='Origin, Access-Control-Request-Method, Access-Control-Request-Headers';
      if(!origin||!allowedCommercialRoute(requestedMethod,raw)||names.some(x=>!permittedHeaders.has(x)))
        return {status:403,forward:false,headers};
      headers['Access-Control-Allow-Methods']=requestedMethod;
      headers['Access-Control-Allow-Headers']='Authorization, Content-Type, Idempotency-Key';
      return {status:204,forward:false,headers};
    }
    if(!allowedCommercialRoute(method,raw))return {status:404,forward:false,headers};
    return {status:200,forward:true,headers};
  };
}
