import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const code = read('quote-apps-script/Code.gs');
const headers = ["Name","Status","Received (MT)","Session","Contact by","Email","Phone","Preferred dates","Group size","Location preference","Location","ZIP code","Session notes","Quoted price","Booked revenue","Follow-up notes","Form","Landing page","Source","Medium","Campaign","Content","Term","Campaign ID","Ad set ID","Ad ID","Placement","Other campaign tags","Notification","Attempts","Request ID"];
const fixture = () => ({
  id:randomUUID(),test:false,first:'Test Quote',email:'quote-test@example.com',phone:'801-555-0101',
  method:'Text',session:'Family',people:'4',location:'Help me choose',place:'',zip:'84057',
  notes:'=1+1',when:'January',form:'banner',landing:'/packages.html',tags:{utm_source:'test',ad_id:'123456789012345678',utm_other:'x'},
  website:'',elapsed:4000
});

function backend() {
  let locked=false;
  const rows=[headers.slice()], sent=[];
  const env={rows,sent,quota:20,live:true};
  const sheet={
    getRange(n,col,h=1,w=1) {
      const getValues=()=>rows.slice(n-5,n-5+h).map(r=>r.slice(col-2,col-2+w));
      return {
        getValues, getValue:()=>getValues()[0][0],
        setValues([input]){
          assert.ok(locked);
          if(env.failWrite) throw Error();
          assert.equal(input.length,w);
          const row=rows[n-5] ||= [];
          input.forEach((v,i)=>{
            assert.ok(typeof v!=='string'||!v.startsWith('='));
            row[col-2+i]=typeof v==='string'?v.replace(/^'/,''):v;
          });
        }
      };
    },
    getLastRow:()=>rows.length+4,getMaxRows:()=>1000,getParent:()=>({getUrl:()=>''}),getSheetId:()=>123
  };
  const ctx=vm.createContext({
    SpreadsheetApp:{openById:()=>({getSheetByName:()=>sheet}),flush(){if(env.failFlush)throw Error();}},
    PropertiesService:{getScriptProperties:()=>({getProperty:()=>env.live?'yes':null})},
    LockService:{getScriptLock:()=>({waitLock(){assert.ok(!locked);locked=true;},releaseLock(){locked=false;}})},
    Utilities:{formatDate:()=> 'Jan 1'},
    ContentService:{createTextOutput:text=>({setMimeType:()=>JSON.parse(text)}),MimeType:{JSON:'json'}},
    MailApp:{getRemainingDailyQuota:()=>env.quota,sendEmail(m){
      assert.equal(rows.at(-1)[28],'Check delivery');
      if (env.failMail) throw Error();
      sent.push(m);
    }}
  });
  vm.runInContext(code,ctx);
  env.submit=p=>ctx.doPost({postData:{contents:JSON.stringify(p)}});
  env.retry=ctx.retryNotifications;
  return env;
}

test('saves once and routes all details only to Mallory with customer Reply-To',()=>{
  const b=backend(),p=fixture();
  assert.deepEqual(b.submit(p),{ok:true,test:false,id:p.id});
  assert.equal(b.submit(p).ok,true);
  assert.equal(b.rows.length,2);
  assert.equal(b.rows[1][12],p.notes);
  assert.equal(b.rows[1][25],p.tags.ad_id);
  assert.equal(b.rows[1][28],'Sent');
  assert.equal(b.sent.length,1);
  assert.equal(b.sent[0].to,'mal.jane.photography@gmail.com');
  assert.equal(b.sent[0].replyTo,p.email);
  for (const key of ['first','email','phone','method','session','location','zip','notes','when','form','landing']) {
    assert.ok(b.sent[0].body.includes(p[key]),key);
  }
});

test('filters spam, malformed fields, spoofed mail headers and non-campaign data',()=>{
  const b=backend();
  for (const change of [{website:'bot'},{elapsed:1},{method:'Fax'},{email:'one@example.org\nCc: me@example.com'},
    {email:'user@example.com,other@example.com'},{phone:''},{session:'Unknown'},{people:'0'},{notes:'a'.repeat(2501)},
    {location:'I have a place in mind'},{tags:{fbclid:'click'}},{landing:'/gallery.html'},{test:true}]) {
    assert.equal(b.submit({...fixture(),...change}).ok,false);
  }
  assert.equal(b.rows.length,1);
  for(let i=0;i<3;i++) assert.ok(b.submit(fixture()).ok);
  assert.equal(b.submit(fixture()).error,'busy');
});

test('write or flush failure never confirms a conversion or sends an alert',()=>{
  for(const issue of ['failWrite','failFlush']) {
    const b=backend();
    b[issue]=true;
    assert.equal(b.submit(fixture()).ok,false);
    assert.equal(b.sent.length,0);
  }
  const b=backend();
  b.rows[0][1]='Bad header';
  assert.equal(b.submit(fixture()).ok,false);
});

test('mail failure still saves, retries separately, and stops after four attempts',()=>{
  const b=backend();
  b.failMail=true;
  const p=fixture();
  assert.ok(b.submit(p).ok);
  assert.equal(b.rows[1][28],'Retry');
  assert.ok(b.submit(p).ok);
  assert.equal(b.rows[1][29],1);
  b.failMail=false;
  b.retry(); b.retry();
  assert.equal(b.sent.length,1);
  assert.equal(b.rows[1][28],'Sent');
  b.failMail=true;
  b.submit(fixture());
  for(let i=0;i<5;i++) b.retry();
  assert.deepEqual(b.rows[2].slice(28,30),['Needs review',4]);
});

test('quota exhaustion keeps a pending request, then recovers',()=>{
  const b=backend();
  b.quota=0;
  assert.ok(b.submit(fixture()).ok);
  assert.equal(b.rows[1][28],'Pending');
  b.quota=5; b.retry();
  assert.equal(b.sent.length,1);
});

test('test mode accepts only the designated fictional inquiry, once',()=>{
  const b=backend();
  b.live=false;
  const p={...fixture(),test:true,id:'146ad15f-5f57-40fa-b550-33478cf83024'};
  assert.equal(b.submit(fixture()).ok,false);
  assert.equal(b.submit({...p,email:'another@example.com'}).ok,false);
  assert.equal(b.submit(p).ok,true);
  assert.equal(b.submit(p).ok,true);
  assert.equal(b.sent.length,1);
  assert.match(b.sent[0].subject,/^\[TEST\]/);
  b.live=true;
  assert.equal(b.submit({...p,test:false}).ok,false);
});

test('landing path and tagged links survive navigation without exporting click IDs to analytics',()=>{
  const memory=new Map();
  const sessionStorage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
  function page(path) {
    const window={location:new URL('https://www.malloryjanephotography.com'+path)};
    vm.runInNewContext(read('campaign-attribution.js'),{window,sessionStorage,URL,URLSearchParams,
      document:{getElementById:()=>null,querySelectorAll:()=>[]}
    });
    return window;
  }
  page('/packages.html?utm_source=meta&ad_id=10&fbclid=test');
  const next=page('/quote.html');
  assert.equal(next.mjLandingPage,'/packages.html');
  assert.equal(next.mjCampaignTags.utm_source,'meta');
  assert.equal(next.mjCampaignTags.ad_id,'10');
  assert.ok(!('fbclid' in next.mjCampaignTags));
  assert.match(next.mjTaggedLink('/'),/fbclid=test/);
});

test('an absent deployment leaves Fillout in place and the native banner off',()=>{
  for(const enabled of [true,false]) {
    const ctx={location:new URL('https://www.malloryjanephotography.com/quote.html'),window:{crypto:{randomUUID},mjQuotes:{enabled,endpoint:''}},document:{getElementById:()=>({})}};
    vm.runInNewContext(read('quote-form.js'),ctx);
  }
  assert.match(read('quote.html'),/data-fillout-id="pUmsze72DCus"/);
  assert.match(read('quote-analytics.js'),/https:\/\/server.fillout.com/);
});

test('ordinary local and staging URLs never use the production endpoint',()=>{
  for (const url of ['http://127.0.0.1:8000/quote.html','https://example.com/quote.html']) {
    const window={crypto:{randomUUID},mjQuotes:{enabled:true,endpoint:'https://script.google.com/macros/s/test/exec'}};
    vm.runInNewContext(read('quote-form.js'),{window,location:new URL(url)});
  }
});

test('Fillout loads only when its original embed is still on the page',()=>{
  const loaded=[];
  for (const legacy of [false,true]) {
    const document={
      getElementById:()=>legacy?{addEventListener(){}}:null,
      createElement:()=>({}),head:{append:s=>loaded.push(s.src)}
    };
    vm.runInNewContext(read('quote-analytics.js'),{document,window:{addEventListener(){}}});
    assert.equal(loaded.length,Number(legacy));
  }
});

test('native receipt gates conversions, retries use the same ID, and event payloads exclude contact details',async()=>{
  const b=backend();
  const events=[],requests=[],listeners={};
  const fake=()=>({setAttribute(){},addEventListener(){},focus(){},append(){},remove(){}});
  const pane={setAttribute(){},
    addEventListener:(type,fn)=>listeners[type]=fn, querySelectorAll:()=>[],
    querySelector:sel=>sel==='h1'||sel==='.brand'?fake():null
  };
  const form={elements:{phone:{disabled:true}},querySelector:fake,append(){},setAttribute(){}};
  const fields=fixture();
  const win={
    mjQuotes:{enabled:true,endpoint:'https://script.google.com/macros/s/test/exec'},
    mjCampaignTags:{utm_source:'meta'},crypto:{randomUUID},scrollTo(){},
    gtag:(...args)=>events.push(args),fbq:(...args)=>events.push(args),clarity:(...args)=>events.push(args)
  };
  const ctx={
    window:win,crypto:win.crypto,performance:{now:(()=>{let now=0;return ()=>now+=3000;})()},AbortController,setTimeout,clearTimeout,
    location:new URL('https://www.malloryjanephotography.com/quote.html'),
    document:{createElement:tag=>tag==='div'?pane:fake(),querySelector:fake,getElementById:()=>({replaceChildren(){}})},
    FormData:class { *[Symbol.iterator]() {yield* Object.entries({...fields,method:'Email'});} },
    fetch:async(url,opts)=>{
      const p=JSON.parse(opts.body);
      requests.push(p);
      const receipt=b.submit(p);
      if (requests.length===1) throw Error('Connection dropped after saving');
      return {ok:true,json:async()=>requests.length===2?{...receipt,id:'wrong'}:receipt};
    }
  };
  vm.runInNewContext(read('quote-form.js'),ctx);
  listeners.click({target:{closest:()=>({dataset:{session:'0'}})}});
  const submit=()=>listeners.submit({target:form,preventDefault(){}});
  await submit();
  await submit();
  assert.equal(b.rows.length,2);
  assert.equal(b.rows[1][16],'direct');
  assert.equal(b.rows[1][18],'meta');
  await submit();
  assert.ok(events.some(e=>e.includes('quote_submission_failed')));
  assert.ok(!events.some(e=>e.includes('QuoteFormEnded') || e.includes('generate_lead')));
  await Promise.all([submit(),submit()]);
  assert.equal(requests.length,3);
  assert.equal(requests[0].id,requests[1].id);
  assert.equal(requests[0].id,requests[2].id);
  assert.equal(b.rows.length,2);
  assert.equal(b.sent.length,1);
  for (const name of ['QuoteFormStarted','QuoteFormEnded','generate_lead','quote_submitted']) {
    assert.equal(events.filter(e=>e.includes(name)).length,1,name);
  }
  assert.ok(events.some(e=>e[2]?.utm_source==='meta'));
  for(const key of ['email','phone','first','notes']) assert.ok(!JSON.stringify(events).includes(fields[key]));
});
