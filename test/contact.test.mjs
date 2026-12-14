import test from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../src/index.js';
function setup(){const values=new Map(),puts=[];return {values,puts,env:{BREVO_API_KEY:'test-secret-only',FROM_EMAIL:'owner@example.com',FROM_NAME:'Owner',TO_EMAIL:'owner@example.com',LEADS:{get:async k=>values.get(k),put:async(k,v,options)=>{values.set(k,v);puts.push({k,options})}}}}}
const request=()=>new Request('https://contact.aladdinpop.com/',{method:'POST',headers:{origin:'https://booking.aladdinpop.com','content-type':'application/json','cf-connecting-ip':'192.0.2.1'},body:JSON.stringify({name:'Synthetic test',email:'synthetic@example.com',message:'Synthetic project enquiry',site:'bookwell'})});
test('stores the real enquiry before mail and keeps it when provider throws',async t=>{const s=setup(),original=globalThis.fetch;t.after(()=>globalThis.fetch=original);globalThis.fetch=async()=>{assert.ok([...s.values.keys()].some(k=>k.startsWith('lead:')));throw Error('synthetic mail failure')};const response=await handle(request(),s.env),result=await response.json();assert.equal(response.status,200);assert.equal(result.queued,true);const lead=JSON.parse(s.values.get('lead:'+result.id));assert.equal(lead.email,'synthetic@example.com');assert.equal(lead.mailed,false);assert.ok(s.puts.filter(x=>x.k.startsWith('lead:')).every(x=>!x.options?.expirationTtl));});
test('existing Brevo secret sends owner notification and auto reply after storage',async t=>{const s=setup(),original=globalThis.fetch;t.after(()=>globalThis.fetch=original);const deliveries=[];globalThis.fetch=async(url,options)=>{assert.ok([...s.values.keys()].some(k=>k.startsWith('lead:')));assert.equal(options.headers['api-key'],'test-secret-only');deliveries.push(JSON.parse(options.body));return new Response('{}',{status:201})};const result=await(await handle(request(),s.env)).json();assert.equal(result.queued,false);assert.equal(deliveries.length,2);const lead=JSON.parse(s.values.get('lead:'+result.id));assert.equal(lead.mailed,true);assert.equal(lead.auto_replied,true)});
test('missing mail key retains the enquiry without claiming notification',async()=>{const s=setup();delete s.env.BREVO_API_KEY;const result=await(await handle(request(),s.env)).json();assert.equal(result.queued,true);assert.ok(s.values.has('lead:'+result.id))});

for (const origin of ['https://bookwell.aladdinpop.com','https://booking.aladdinpop.com','https://aladdinpop.com']) {
  test(`marketing preflight allows ${origin} without storage or mail`, async()=>{
    const response=await handle(new Request('https://contact.aladdinpop.com/',{method:'OPTIONS',headers:{origin}}),{});
    assert.equal(response.status,204);
    assert.equal(response.headers.get('access-control-allow-origin'),origin);
    assert.equal(response.headers.get('vary'),'Origin');
  });
}
for (const origin of ['https://app.bookwell.aladdinpop.com','https://api.bookwell.aladdinpop.com','https://bookwell.aladdinpop.com.evil.example','https://bookwell.aladdinpop.com:444','http://bookwell.aladdinpop.com']) {
  test(`rejects unapproved origin ${origin} before processing`,async()=>{
    for (const method of ['OPTIONS','POST']) {
      const response=await handle(new Request('https://contact.aladdinpop.com/',{method,headers:{origin}}),{});
      assert.equal(response.status,403);
      assert.equal(response.headers.get('access-control-allow-origin'),null);
    }
  });
}
