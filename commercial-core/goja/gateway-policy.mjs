// Reference policy for an existing gateway. No listener or deployment.
const kinds='categories|items|templates|opportunities|quotes|revisions';
const id='[a-z0-9]{15}';
const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const list=new RegExp('^/api/commercial/v1/('+kinds+')$');
const single=new RegExp('^/api/commercial/v1/('+kinds+')/('+id+')$');
const pdf=new RegExp('^/api/commercial/v1/revisions/('+id+')/pdf$');
const chat=new RegExp('^/api/commercial/v1/conversations/('+uuid+')/quote-drafts$','i');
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
