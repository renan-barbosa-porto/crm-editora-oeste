// Candidate for a NEW, isolated commercial PocketBase only. Never load into POD or legacy CRM.
// PocketBase applies migrations automatically at serve. Keep this file outside pb_migrations.
migrate((app) => {
  const service = "@request.auth.collectionName = 'commercial_services' && @request.auth.id != '' && @request.auth.organization_id != '' && organization_id = @request.auth.organization_id";
  const auth = new Collection({name:'commercial_services',type:'auth',
    listRule:null,viewRule:null,createRule:null,updateRule:null,deleteRule:null,
    manageRule:null,authRule:"verified = true",
    fields:[{type:'text',name:'organization_id',required:true,max:36}]});
  app.save(auth);
  for (const name of ['categories','items','templates','opportunities','quotes','revisions']) {
    const collection=new Collection({name:'commercial_'+name,type:'base',
      listRule:service,viewRule:service,createRule:service,updateRule:null,deleteRule:null,
      fields:[
        ({type:'text',name:'organization_id',required:true,max:36}),
        ({type:'text',name:'request_key',required:true,max:120}),
        ({type:'text',name:'natural_key',max:200}),
        ({type:'text',name:'fingerprint',required:true,max:64}),
        ({type:'text',name:'actor_id',required:true,max:36}),
        ({type:'json',name:'payload',required:true,maxSize:262144}),
        ({type:'autodate',name:'created',onCreate:true}),
        ({type:'autodate',name:'updated',onCreate:true,onUpdate:true})
      ],
      indexes:[
        'CREATE UNIQUE INDEX idx_'+name+'_request ON commercial_'+name+' (organization_id, request_key)',
        "CREATE UNIQUE INDEX idx_"+name+"_natural ON commercial_"+name+" (organization_id, natural_key) WHERE natural_key != ''"
      ]
    });
    app.save(collection);
  }
});
