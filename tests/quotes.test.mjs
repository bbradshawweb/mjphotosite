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
    SpreadsheetApp:{openById:id=>({getSheetByName:name=>id==='intake' && name==='Sheet1'?env.intake:sheet}),flush(){if(env.failFlush)throw Error();}},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='META_FAMILY_BOOK'?'intake':env.live?'yes':null})},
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
  vm.runInContext(read('quote-apps-script/MetaLeads.gs'),ctx);
  env.importMeta=ctx.importMetaFamily;
  env.submit=p=>ctx.doPost({postData:{contents:JSON.stringify(p)}});
  env.retry=ctx.retryNotifications;
  return env;
}

function metaFixture(b) {
  const headers=['id','form_id','full_name','email','when_would_you_like_to_take_family_photos?','ad_id','is_organic'];
  const row=['l:123456789012345678','f:1901338440997175','=Sample','lead@example.com','within_2_weeks','ad:987654321012345678','false'];
  const notes=[['']];
  b.intake={
    getDataRange:()=>({getDisplayValues:()=>[headers,row]}),
    getRange:()=>({getNotes:()=>notes,setNote:v=>notes[0][0]=v})
  };
  return {headers,row,notes};
}

test('Meta family leads reuse the inquiry workflow without duplicate notifications',()=>{
  const b=backend(),{notes}=metaFixture(b);
  b.importMeta();
  assert.equal(notes[0][0],'Imported meta:123456789012345678');
  notes[0][0]='';
  b.importMeta();
  b.importMeta();
  assert.equal(b.rows.length,2);
  assert.equal(b.rows[1][0],'=Sample');
  assert.equal(b.rows[1][7],'within 2 weeks');
  assert.equal(b.rows[1][25],'987654321012345678');
  assert.deepEqual(b.rows[1].slice(16,20),['Meta Instant Form','','meta','paid_social']);
  assert.equal(b.sent.length,1);
  assert.equal(b.sent[0].to,'mal.jane.photography@gmail.com');
  assert.equal(b.sent[0].replyTo,'lead@example.com');
});

test('Meta import respects the pause switch, ignores unrelated forms and fails closed on missing data',()=>{
  const b=backend(),{headers,row,notes}=metaFixture(b);
  b.live=false;
  b.importMeta();
  b.live=true;
  row[1]='f:1234';
  b.importMeta();
  row[1]='f:1901338440997175';
  row[3]='';
  assert.throws(()=>b.importMeta(),/incomplete/);
  headers.shift();
  assert.throws(()=>b.importMeta(),/headers/);
  assert.equal(notes[0][0],'');
  assert.equal(b.sent.length,0);
  assert.equal(b.rows.length,1);
});

test('Meta synthetic leads are labelled and reuse the existing email retry queue',()=>{
  const b=backend(),{row}=metaFixture(b);
  row[2]='<test lead: dummy data for full_name>';
  row[3]='test@meta.com';
  row[6]='TRUE';
  b.failMail=true;
  b.importMeta();
  assert.equal(b.rows[1][28],'Retry');
  assert.deepEqual(b.rows[1].slice(18,20),['test','organic_social']);
  b.failMail=false;
  b.importMeta();
  b.retry();
  assert.equal(b.sent.length,1);
  assert.match(b.sent[0].subject,/\[TEST\]/);
  assert.equal(b.sent[0].replyTo,'test@meta.com');
});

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
  assert.equal(page('/utah-county-family-photographer.html').mjEntryGuide,undefined);
  memory.clear();
  const guide='/utah-county-photo-locations.html';
  page(guide);
  page('/utah-county-engagement-photographer.html');
  const organic=page('/quote.html#couples');
  assert.equal(organic.mjEntryGuide,guide);
  assert.equal(organic.mjLandingPage,'/quote.html');
  assert.equal(organic.mjCampaignTags,undefined);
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

test('Orchid leads the package cards and links to a preselected couples quote',()=>{
  for (const page of ['index.html','packages.html']) {
    const card=read(page).match(/<article class="mj-session-card"[\s\S]*?<\/article>/)[0];
    assert.match(card,/>Orchid<.*Starting at \$200.*href="quote.html#couples"/s);
    assert.match(read(page),/class="mj-session-card mj-featured"[^>]*>.*Most Popular.*>Peony</s);
  }
  const listeners={},events=[];
  const pane={
    setAttribute(){},addEventListener:(type,fn)=>listeners[type]=fn,
    querySelectorAll:()=>[],querySelector:()=>null
  };
  const window={mjQuotes:{enabled:true,endpoint:'https://script.google.com/macros/s/test/exec'},
    crypto:{randomUUID},scrollTo(){},fbq:(_,name)=>events.push(name)};
  vm.runInNewContext(read('quote-form.js'),{
    window,performance,URLSearchParams,location:new URL('https://www.malloryjanephotography.com/quote.html?utm_source=meta#couples'),
    document:{createElement:()=>pane,querySelector:()=>({}),getElementById:()=>({replaceChildren(){}})}
  });
  assert.match(pane.innerHTML,/<h2>Orchid<\/h2>.*Couples, engagements &amp; proposals.*start at \$200.*name="people"/s);
  assert.deepEqual(events,[]);
  const target={name:'when',value:'January',setCustomValidity(){}};
  listeners.input({target});
  listeners.input({target});
  assert.deepEqual(events,['QuoteFormStarted']);
});

test('package cards, booking and quote pricing agree on fixed prices and photo minimums',()=>{
  const prices=['Starting at $200','$150','$200','$250','$350','$150'];
  const all=[...prices,'By quote'];
  const cards=page=>Array.from(read(page).matchAll(/<p class="mj-price">([^<]+)<\/p>/g),m=>m[1]);
  assert.deepEqual(cards('index.html'),prices.slice(0,3));
  assert.deepEqual(cards('packages.html'),all);
  assert.deepEqual(Array.from(read('book.html').matchAll(/<h2>[^<]+ — ([^<]+)<\/h2>/g),m=>m[1]),all);

  const listeners={};
  const pane={setAttribute(){},addEventListener:(type,fn)=>listeners[type]=fn,
    querySelectorAll:()=>[],querySelector:sel=>sel==='h1'?{focus(){}}:null};
  const window={mjQuotes:{enabled:true,endpoint:'/submit',test:true},crypto:{randomUUID},scrollTo(){}};
  vm.runInNewContext(read('quote-form.js'),{window,performance,URLSearchParams,location:new URL('http://127.0.0.1/quote.html'),
    document:{createElement:()=>pane,querySelector:()=>({}),getElementById:()=>({replaceChildren(){}})}});
  listeners.click({target:{closest:()=>({dataset:{rates:''}})}});
  const rates=Array.from(pane.innerHTML.matchAll(/<\/small><\/div>\s*<strong>(.*?)<\/strong>/g),
    m=>m[1].replace(/<[^>]+>/g,''));
  assert.deepEqual(rates,all);
  const photos=[20,12,25,35,50,15];
  for(const [i,source] of [read('index.html'),read('packages.html'),read('book.html'),pane.innerHTML].entries()) {
    assert.doesNotMatch(source,/\$575|\$199|Planned Proposal/);
    assert.deepEqual(Array.from(source.matchAll(/(\d+)\+ edited photos/g),m=>Number(m[1])),i===0?photos.slice(0,3):photos);
  }
});

test('portrait delivery is an estimate, distinct from rush and special event coverage',()=>{
  for(const page of ['index.html','packages.html','book.html','utah-county-family-photographer.html',
    'utah-county-engagement-photographer.html']){
    const copy=read(page).split('<main')[1].split('</main>')[0];
    assert.match(copy,/in as little as 4 days/i,page);
    assert.doesNotMatch(copy,/within (4|7) days/i,page);
  }
  const packages=read('packages.html');
  assert.match(packages,/3-day rush delivery.*\$75/i);
  assert.doesNotMatch(packages.split('id="events">')[1].split('</article>')[0],/4 days/);
});

test('Orchid never loads the proposal calendar or overwrites a scheduled booking',()=>{
  const html=read('book.html');
  const js=html.split('<script type="text/javascript">').at(-1).split('</script>')[0];
  const bookings=[],storage=new Map(),calendar={replaceChildren(){}},picker={addEventListener(){},querySelectorAll:()=>[]};
  const blurb={querySelector:()=>null},window={location:{hash:'#orchid'}};
  let ready;
  const context={window,localStorage:{setItem:(k,v)=>storage.set(k,v)},
    Cal:(action,options)=>{if(action==='inline') bookings.push(options);},
    document:{querySelector:q=>q==='#cal-inline'?calendar:picker,
      getElementById:id=>id==='cal-inline'?calendar:blurb,addEventListener:(_,fn)=>ready=fn}};
  vm.runInNewContext(js,context);
  ready();
  assert.equal(bookings.length,0);
  assert.equal(calendar.hidden,true);
  assert.match(blurb.innerHTML,/Starting at \$200.*quote.html#couples/s);
  context.selectPackage('proposal');
  assert.equal(window.location.hash,'orchid');
  assert.match(blurb.innerHTML,/quote.html#couples/);
  context.selectPackage('special-event');
  assert.match(blurb.innerHTML,/By quote.*href="quote.html"/s);
  assert.equal(bookings.length,0);
  context.selectPackage('lily');
  assert.equal(calendar.hidden,false);
  assert.match(blurb.innerHTML,/Lily — \$350/);
  assert.match(bookings[0].calLink,/90-minute-session/);
  context.selectPackage('orchid');
  assert.equal(bookings.length,1);
  assert.equal(storage.get('mj_selected_package_key'),'lily');
});

test('confirmation and Meta use the same price for current and legacy proposal reservations',()=>{
  const scripts=Array.from(read('confirmation.html').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g),m=>m[1]);
  for(const [label,price] of [['PLANNED PROPOSAL',575],['ORCHID PACKAGE (Proposal / Milestone)',575],
    ['ORCHID (Couples & Engagements)',0],['PEONY PACKAGE',200]]) {
    const payment={},events=[];
    const context=vm.createContext({URLSearchParams,window:{location:{search:'?Package='+encodeURIComponent(label)}},
      document:{getElementById:id=>id==='payment-copy'?payment:{}},fbq:(_,event,data)=>events.push([event,data.value])});
    vm.runInContext(scripts.find(s=>s.includes('const pkgFromQuery')),context);
    vm.runInContext(scripts.find(s=>s.includes('mj_schedule_fired')),context);
    assert.deepEqual(events,[['Schedule',price]]);
    assert.ok(payment.textContent.includes(price?'$'+price:'confirmed with you by quote'));
  }
});

test('family landing sends one Carnation inquiry with attribution and no page-load conversion',async()=>{
  const b=backend(), events=[], pixel=[], listeners={};
  const pane={setAttribute(){},addEventListener:(type,fn)=>listeners[type]=fn,
    querySelectorAll:()=>[],querySelector:sel=>sel==='h1'?{focus(){}}:null};
  const window={mjQuotes:{enabled:true,endpoint:'https://script.google.com/macros/s/test/exec'},
    mjCampaignTags:{utm_source:'fb',utm_content:'little-hands'},crypto:{randomUUID},scrollTo(){},
    mjEntryGuide:'/utah-county-family-photographer.html',
    fbq:(...args)=>pixel.push(args),
    gtag:(_,name,data)=>events.push([name,data])};
  const fields={first:'Test name',email:'family@example.com',method:'Email',website:''};
  vm.runInNewContext(read('quote-form.js'),{
    window,URLSearchParams,crypto:window.crypto,AbortController,setTimeout,clearTimeout,
    performance:{now:()=>events.length?4000:0},
    location:new URL('https://www.malloryjanephotography.com/quote.html?utm_source=fb&session=family'),
    document:{createElement:()=>pane,querySelector:()=>({}),getElementById:()=>({replaceChildren(){}})},
    FormData:class { *[Symbol.iterator]() {yield* Object.entries(fields);} },
    fetch:async(_,opts)=>({ok:true,json:async()=>b.submit(JSON.parse(opts.body))})
  });
  assert.match(pane.innerHTML,/Family photos.*\$150.*12\+ edited photos.*name="email"/s);
  assert.match(pane.innerHTML,/in as little as 4 days/);
  assert.match(pane.innerHTML,/Request my family quote.*No payment is due\./s);
  assert.doesNotMatch(pane.innerHTML,/data-session=/);
  assert.deepEqual(events,[]);
  assert.deepEqual(pixel,[]);
  for (const [name,value] of Object.entries(fields)) listeners.input({target:{name,value,setCustomValidity(){}}});
  const form={elements:{phone:{disabled:true}},querySelector:sel=>sel==='[type=submit]'?{}:null,setAttribute(){}};
  await listeners.submit({target:form,preventDefault(){}});
  assert.deepEqual(events.map(e=>e[0]),['quote_started','quote_session_selected','quote_contact_reached','generate_lead']);
  assert.ok(events.every(e=>e[1].quote_offer==='family_carnation'));
  assert.deepEqual(pixel.map(e=>e.slice(0,2)),[['trackCustom','QuoteFormStarted'],['trackCustom','QuoteFormEnded'],['track','Lead']]);
  assert.equal(pixel[2][2].quote_offer,'family_carnation');
  assert.ok(!JSON.stringify(pixel).includes(fields.email));
  assert.ok(!JSON.stringify(events).includes(fields.email));
  assert.equal(b.rows[1][3],'Family');
  assert.match(b.rows[1][12],/Carnation/);
  assert.equal(b.rows[1][17],'/quote.html');
  assert.equal(b.rows[1][21],'little-hands');
  assert.match(b.rows[1][27],/utm_entry_guide.*utah-county-family-photographer/);
  assert.equal(events.at(-1)[1].entry_guide,window.mjEntryGuide);
  assert.ok(!JSON.stringify(events).includes('utm_entry_guide'));
  assert.equal(b.sent.length,1);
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
    window:win,URLSearchParams,crypto:win.crypto,performance:{now:(()=>{let now=0;return ()=>now+=3000;})()},AbortController,setTimeout,clearTimeout,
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
  assert.match(pane.innerHTML,/>Orchid<.*>Couples<small>Engagements & proposals<\/small>.*>Family</s);
  listeners.click({target:{closest:()=>({dataset:{session:'1'}})}});
  assert.match(pane.innerHTML,/<h2>Family<\/h2>/);
  const submit=()=>listeners.submit({target:form,preventDefault(){}});
  await submit();
  await submit();
  assert.equal(b.rows.length,2);
  assert.equal(b.rows[1][16],'direct');
  assert.equal(b.rows[1][18],'meta');
  await submit();
  assert.ok(events.some(e=>e.includes('quote_submission_failed')));
  assert.ok(!events.some(e=>e.includes('QuoteFormEnded') || e.includes('Lead') || e.includes('generate_lead')));
  await Promise.all([submit(),submit()]);
  assert.equal(requests.length,3);
  assert.equal(requests[0].id,requests[1].id);
  assert.equal(requests[0].id,requests[2].id);
  assert.equal(b.rows.length,2);
  assert.equal(b.sent.length,1);
  for (const name of ['QuoteFormStarted','QuoteFormEnded','Lead','generate_lead','quote_submitted']) {
    assert.equal(events.filter(e=>e.includes(name)).length,1,name);
  }
  assert.ok(events.some(e=>e[2]?.utm_source==='meta'));
  assert.deepEqual(events.find(e=>e[1]==='Lead'),['track','Lead',events.find(e=>e[1]==='QuoteFormEnded')[2]]);
  assert.ok(!JSON.stringify(events).includes(requests[0].id));
  for(const key of ['email','phone','first','notes']) assert.ok(!JSON.stringify(events).includes(fields[key]));
});

test('embedded quotes report one standard Lead per verified submission and none for external clicks',()=>{
  const events=[], handlers={};
  const frame={src:'https://embed.fillout.com/t/test?fillout-embed-id=123',contentWindow:{}};
  const embed={dataset:{filloutId:'test'},querySelector:()=>frame};
  const listen=(type,fn)=>handlers[type]=fn;
  const document={getElementById:id=>id==='mjQuoteForm'?embed:{addEventListener:listen},createElement:()=>({}),head:{append(){}}};
  const window={location:{pathname:'/quote.html'},addEventListener:listen,fbq:(...args)=>events.push(args)};
  vm.runInNewContext(read('quote-analytics.js'),{document,window,URL});
  const msg={origin:'https://embed.fillout.com',source:frame.contentWindow,
    data:{type:'form_submit',embedId:'123',submissionUuid:'private-id',email:'private@example.com'}};
  handlers.click();
  handlers.message({...msg,source:{}});
  assert.deepEqual(events.map(e=>e[1]),['QuoteFormStarted']);
  handlers.message(msg);
  handlers.message(msg);
  assert.deepEqual(events.map(e=>e.slice(0,2)),[['trackCustom','QuoteFormStarted'],['trackCustom','QuoteFormEnded'],['track','Lead']]);
  assert.ok(!JSON.stringify(events).includes('private'));
});
