// Candidate only. Copy both files into an isolated pb_hooks directory for testing.
routerAdd('GET','/api/commercial/v1/{kind}',function(e) {
  return require(__hooks+'/commercial-lib.js').handle(e,'list');
},$apis.bodyLimit(65536));
routerAdd('GET','/api/commercial/v1/{kind}/{id}',function(e) {
  return require(__hooks+'/commercial-lib.js').handle(e,'get');
},$apis.bodyLimit(65536));
routerAdd('POST','/api/commercial/v1/{kind}',function(e) {
  return require(__hooks+'/commercial-lib.js').handle(e,'create');
},$apis.bodyLimit(65536));
routerAdd('POST','/api/commercial/v1/conversations/{conversationId}/quote-drafts',function(e) {
  return require(__hooks+'/commercial-lib.js').handle(e,'chat');
},$apis.bodyLimit(65536));
routerAdd('GET','/api/commercial/v1/revisions/{id}/pdf',function(e) {
  return require(__hooks+'/commercial-lib.js').handle(e,'pdf');
},$apis.bodyLimit(65536));
