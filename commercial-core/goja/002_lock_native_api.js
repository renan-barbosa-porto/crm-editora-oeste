// Apply only to a NEW isolated Commercial Goja database, after 001.
migrate((app)=>{
  for(const name of ['categories','items','templates','opportunities','quotes','revisions']){
    const c=app.findCollectionByNameOrId('commercial_'+name);
    c.listRule=null;c.viewRule=null;c.createRule=null;c.updateRule=null;c.deleteRule=null;
    app.save(c);
  }
  const services=app.findCollectionByNameOrId('commercial_services');
  services.authRule="id = ''";
  services.listRule=null;services.viewRule=null;services.createRule=null;
  services.updateRule=null;services.deleteRule=null;services.manageRule=null;
  app.save(services);
});
