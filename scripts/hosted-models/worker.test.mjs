import {test} from "node:test";
import assert from "node:assert/strict";
import {zipSync,strToU8} from "fflate";
import {models} from "./worker.mjs";

test("private submission, recovery, preview and key removal", async t=>{
 const objects=new Map();
 const env={X_DDE_MODEL_VAULT:crypto.randomUUID(),RELAY_FILES:{
  async put(k,v,opts={}){
   if(opts.onlyIf?.etagDoesNotMatch && objects.has(k))return null;
   const entry={key:k,etag:"etag",body:v,customMetadata:opts.customMetadata,arrayBuffer:async()=>v.buffer,json:async()=>JSON.parse(v)};
   objects.set(k,entry);return entry;
  },
  get:k=>objects.get(k),head:k=>objects.get(k),delete:k=>objects.delete(k),
  list:({prefix})=>({objects:[...objects.values()].filter(o=>o.key.startsWith(prefix))})
 }};
 const secret=crypto.randomUUID(), id=crypto.randomUUID();
 let submitted=0;
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  assert.equal(init.headers.Authorization,"Bearer "+secret);
  assert.equal(init.redirect,"error");
  if(url.endsWith("quota"))return Response.json({data:{remaining:2}});
  if(url.endsWith("submit")){
   submitted++;
   assert.equal(JSON.parse(init.body).task_info.sequences[0].proteinChain.sequence,"ACD");
   return Response.json({data:{task_id:"task-1"}});
  }
  if(url.endsWith("task?id=task-1"))return Response.json({data:{status:"Finished"}});
  assert.ok(url.endsWith("archive?id=task-1"));
  return new Response(zipSync({"folder/a.cif":strToU8("data_test"),"ignore.txt":strToU8("metadata")}));
 });
 const origin="https://example.test";
 const send=(path,method="GET",data,owner="alice",from=origin)=>models(new Request(origin+"/api/models/anewfold/"+path,{method,headers:{"content-type":"application/json",origin:from,"oai-authenticated-user-id":owner,"idempotency-key":id},body:data&&JSON.stringify(data)}),env);
 const input={name:"fold",sequence:"ACD"};
 assert.equal((await send("jobs","POST",input)).status,401);
 assert.equal((await send("key","PUT",{key:secret},"alice","https://bad.test")).status,403);
 assert.equal((await send("key","PUT",{key:secret})).status,200);
 assert.ok(!new TextDecoder().decode([...objects.values()][0].body).includes(secret));
 assert.equal((await send("jobs","POST",{...input,sequence:"!"})).status,400);
 for(let i=0;i<2;i++)assert.equal((await (await send("jobs","POST",input)).json()).remote,"task-1");
 assert.equal(submitted,1);
 assert.equal((await send(id+"/archive")).status,409);
 assert.equal((await send(id+"/status","GET",null,"bob")).status,404);
 assert.equal((await (await send(id+"/status")).json()).status,"Finished");
 assert.deepEqual(await (await send(id+"/preview")).json(),["folder/a.cif"]);
 assert.equal(await (await send(id+"/structure?index=0")).text(),"data_test");
 assert.equal((await send(id+"/archive")).headers.get("content-type"),"application/zip");
 assert.equal((await send("key","DELETE")).status,200);
 assert.equal((await send("quota")).status,401);
});
