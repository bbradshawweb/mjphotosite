'use strict';

(() => {
  const options = window.mjQuotes || {};
  const preview = location.hostname === '127.0.0.1' && options.test === true;
  // Never route ordinary local or staging previews to the business inbox.
  const production = location.protocol === 'https:' &&
    ['www.malloryjanephotography.com','malloryjanephotography.com'].includes(location.hostname);
  if (!preview && !production) return;
  const direct = document.getElementById('mjQuoteForm');
  const insideBanner = !direct;
  const canPost = /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/.test(options.endpoint) ||
    (preview && options.endpoint === '/submit');
  if (!options.enabled || !canPost || !window.crypto?.randomUUID ||
      (insideBanner && !window.HTMLDialogElement)) return;

  const method = insideBanner ? 'banner' : 'direct';
  const familyOffer = !insideBanner && new URLSearchParams(location.search).get('session')==='family';
  const start = performance.now();
  const fallback = document.getElementById('mjQuoteFallback')?.href || 'https://forms.fillout.com/t/pUmsze72DCus';
  const pane = document.createElement('div');
  pane.id = 'quote';
  pane.setAttribute('data-clarity-mask','true');
  const images = {logo:'assets/brand/logo.png',mallory:'assets/portfolio/web/mallory.jpg'};
  const visitKey = 'mj_quote_visit';
  let pending = false;
  let lastRequest;
  let started = false;

  function track(event) {
    if (preview) return;
    const details = {...window.mjCampaignTags, form_name:'quote', quote_method:method};
    if (window.mjEntryGuide) details.entry_guide=window.mjEntryGuide;
    if (familyOffer) details.quote_offer='family_carnation';
    // A blocked or broken analytics SDK must never affect submission or retries.
    try { window.gtag?.('event',event === 'quote_submitted' ? 'generate_lead' : event,details); } catch {}
    try { window.clarity?.('event',event); } catch {}
    const meta = {quote_started:'QuoteFormStarted',quote_submitted:'QuoteFormEnded'}[event];
    if (meta) {
      const payload = {...details,page:location.pathname};
      try { window.fbq?.('trackCustom',meta,payload); } catch {}
      if (event === 'quote_submitted') {
        try { window.fbq?.('track','Lead',payload); } catch {}
      }
    }
  }

  function visit() {
    try { return JSON.parse(sessionStorage.getItem(visitKey)) || {}; }
    catch { return {}; }
  }
  function remember(value) {
    try { sessionStorage.setItem(visitKey, JSON.stringify(value)); } catch {}
  }

  const sessions = [
    {name:'Couples', packageName:'Orchid', subtitle:'Engagements & proposals', image:'orchid', position:'50% 34%'},
    {name:'Family', image:'peony', position:'50% 39%'},
    {name:'Headshots', image:'headshots', position:'50% 24%'},
    {name:'School dance', image:'dance', position:'50% 42%'},
    {name:'Wedding', image:'portfolio-5', position:'50% 38%'},
    {name:'Just for fun', image:'lily', position:'50% 45%'},
    {name:'Something else', image:'portfolio-7', position:'50% 48%'}
  ];
  const packages = [
    {name:'Orchid', price:'$200', starting:true, description:'Couples, engagements & proposals · Flexible timing · 20+ edited photos'},
    {name:'Carnation', price:'$150', description:'Quick portraits · 30 minutes · 12+ edited photos'},
    {name:'Peony', price:'$200', description:'Classic family portraits · 45 minutes · 25+ edited photos'},
    {name:'Iris', price:'$250', description:'Individual & group portraits · 60 minutes · 35+ edited photos'},
    {name:'Lily', price:'$350', description:'Extended families · 90 minutes · 50+ edited photos'},
    {name:'Headshots', price:'$150', description:'Up to 2 outfits · 30 minutes · 15+ edited photos'},
    {name:'Dances & special events', description:'School dances, weddings & celebrations'}
  ];
  const arrow = '<span class="arrow" aria-hidden="true">→</span>';
  const blank = () => ({step:familyOffer?3:1,session:familyOffer?'Family':'',method:'Email',location:'Help me choose'});
  let state=blank();
  let ratesOpen=false;
  const session = () => sessions.find(item=>item.name===state.session) || sessions[0];
  function isGroupPhoto(item) {
    return ['peony','portfolio-9','dance','lily','iris'].includes(item.image);
  }
  function cover(item) {
    return `<img alt="" class="cover ${isGroupPhoto(item)?'wide':''}" src="assets/portfolio/web/${item.image}.jpg" style="object-position:${item.position}">`;
  }
  function progress(step) {
    const names = ['Session','Details','Contact'];
    return '<div class="track">'+names.map((label,i)=>{
      const active = i < step;
      const line = i ? `<i class="${active?'past':''}"></i>` : '';
      return `${line}<span class="${active?'here':''}" ${i+1===step?'aria-current="step"':''}><b>${i+1<step?'✓':i+1}</b>${label}</span>`;
    }).join('')+'</div>';
  }
  function gallery() {
    const cards = sessions.slice(0,6).map((item,i)=>`
      <button class="tile" data-session="${i}">
        ${cover(item)}
        ${item.packageName ? `<span class="package-name">${item.packageName}</span>` : ''}
        <span>${item.name}${item.subtitle ? `<small>${item.subtitle}</small>` : ''}</span>${arrow}
      </button>`).join('');
    return `<section class="gallery">
      ${progress(1)}
      <div class="intro"><h1>What are we <em>photographing?</em></h1>
      <p>Your all-inclusive quote covers your session, edited photos, and a private online gallery you can share.</p></div>
      <div class="grid">${cards}</div>
      <button class="other under" data-session="6">I have something else in mind</button>
    </section>`;
  }
  function rateList() {
    return `<section class="rates">
      <button class="back" data-rates>← Back to your quote</button>
      <h1>Session pricing</h1>
      ${packages.map(item=>`<div class="rate">
        <div><strong>${item.name}</strong><small>${item.description}</small></div>
        <strong>${item.starting ? '<span>Starting at</span> ' : ''}${item.price || 'By quote'}</strong>
      </div>`).join('')}
      <p>Portrait galleries can be ready in as little as 4 days. Orchid pricing depends on group size, location, session length and planning. I’ll confirm your total before you book.</p>
    </section>`;
  }
  function dropdown(label,key,options,placeholder='') {
    return `<label>${label}<select name="${key}" required>
      ${placeholder?'<option value="">'+placeholder+'</option>':''}
      ${options.map(text=>`<option>${text}</option>`).join('')}
    </select></label>`;
  }
  function locationFields() {
    const question = dropdown('Location','location',['Help me choose','I have a place in mind','Still deciding']);
    return `${question}<label data-place>Where should we meet?<input name="place" maxlength="200" pattern=".*\\S.*" placeholder="City, park or venue"></label>`;
  }
  function timing() {
    return '<label>When? <span>Optional</span><input name="when" maxlength="120" placeholder="Date or time frame"></label>';
  }
  function groupSize() {
    return '<label>Group size <span>Optional</span><input name="people" type="number" min="1" max="9999" inputmode="numeric" placeholder="How many?"></label>';
  }
  function extraInfo() {
    const prompt = state.session==='Wedding'?'Venue, timing or moments you’d love to capture':
      state.session==='Couples'?'Engagement, surprise proposal or other plans':'Ideas, deadlines or other details';
    return `<label>Anything else? <span>Optional</span><textarea name="notes" maxlength="2500" rows="2" placeholder="${prompt}"></textarea></label>`;
  }
  function details() {
    const showPeople = ['Couples','Family','School dance','Just for fun','Something else'].includes(state.session);
    const timingRow = showPeople ? `<div class="twins">${timing()}${groupSize()}</div>` : timing();
    return `${timingRow}${locationFields()}<label>ZIP code <span>Optional</span><input name="zip" inputmode="numeric" pattern="[0-9]{5}(-[0-9]{4})?" maxlength="10" autocomplete="postal-code"></label>${extraInfo()}`;
  }
  function contact() {
    return `<label>Name<input name="first" maxlength="100" required pattern=".*\\S.*" placeholder="Your name" autocomplete="name"></label>
    <fieldset><legend>How should I reach you?</legend>
      <div class="choices">${['Email','Text','Call'].map(method=>`
        <label><input type="radio" name="method" value="${method}"><span>${method}</span></label>`).join('')}
      </div>
    </fieldset>
    <label class="trap" aria-hidden="true">Leave empty<input name="website" tabindex="-1" autocomplete="off"></label>
    <label data-email>Email address<input name="email" type="email" placeholder="you@example.com" autocomplete="email" maxlength="254" required></label>
    <label data-tel>Phone number<input name="phone" type="tel" placeholder="(801) 555-0123" autocomplete="tel" maxlength="35"></label>`;
  }
  function actions(back,forward) {
    return `<div class="actions">${back?'<button type="button" class="back" data-back>← Back</button>':''}
      <button class="primary" type="submit">${forward?'Continue':'Request my quote'}${arrow}</button>
    </div>${forward?'':'<p class="caption">I’ll use your contact details to follow up about your session.</p>'}`;
  }
  function familyLanding() {
    const offer=packages.find(item=>item.name==='Carnation');
    return `<section class="family-offer">
      <div class="family-photo">
        <img src="assets/portfolio/web/portfolio-9.jpg" fetchpriority="high"
          alt="Parents holding their children together in a golden autumn field" width="2000" height="1333">
      </div>
      <div class="family-copy">
        <p class="family-kicker">Utah County · Carnation session</p>
        <h1>Family photos <em>${offer.price}</em></h1>
        <p class="family-includes">30 minutes · One location · 12+ edited photos</p>
        <p>I’ll help you pick a spot and guide you through a few easy poses, with time to play in between. Your private gallery can be ready to download and share in as little as 4 days.</p>
        <form method="post" data-clarity-mask="true">
          <h2>Check availability</h2>
          ${contact()}
          <details><summary>Add a date or group size (optional)</summary>
            <div class="twins">${timing()}${groupSize()}</div>
          </details>
          <button class="primary" type="submit">Request my family quote${arrow}</button>
          <p class="caption"><strong>No payment is due.</strong> You’re not booking yet.<br>I’ll reply with available dates.</p>
        </form>
      </div>
    </section>`;
  }
  function guided() {
    if (familyOffer) return familyLanding();
    const step = state.step;
    if (step===1) return gallery();
    const info = step===2;
    const selected = session();
    const hint = selected.name==='Couples'
      ? 'Orchid sessions start at $200 for 20+ edited photos. Your gallery can be ready in as little as 4 days. Your quote depends on group size, location, session length and planning.'
      : ['Family','Headshots'].includes(selected.name)
        ? 'Your edited gallery can be ready in as little as 4 days. If you have a deadline, let me know below.'
        : 'It’s fine if you’re still figuring out the details.';
    return `<section class="builder">
      <figure class="portrait">${cover(selected)}<figcaption>
        <h2>${selected.packageName || selected.name}</h2>
        ${selected.subtitle ? `<p>${selected.name}, engagements &amp; proposals</p>` : ''}
      </figcaption></figure>
      <section class="fields">
        ${progress(step)}
        <h1>${info?'Tell me about your plans':'Where can I send your quote?'}</h1>
        ${info?`<p>${hint}</p>`:''}
        <form method="post" data-clarity-mask="true">${info?details():contact()}${actions(true,info)}</form>
      </section>
    </section>`;
  }
  function result() {
    return `<section class="result">
      <img src="${images.mallory}" style="object-position:50% 32%" alt="Mallory">
      <h1>Thank you, <em data-name></em>!</h1>
      <p>${preview ? "Test complete. No customer follow-up is needed." :
        "Your request is in. Mallory will follow up by " + (state.method==="Call"?"phone":state.method.toLowerCase()) + " with pricing and availability."}</p>
      <button class="primary" data-reset>Request another quote${arrow}</button>
    </section>`;
  }
  function syncFields(pane) {
    const values=state;
    const email = values.method==='Email';
    for (const [key,visible] of [['tel',!email],['place',values.location==='I have a place in mind']]) {
      const label = pane.querySelector('[data-'+key+']');
      if (!label) continue;
      label.hidden=!visible;
      const field=label.querySelector('input');
      field.disabled=!visible;
      field.required=visible;
    }
  }

  function render(moveFocus=true) {
    const content=ratesOpen ? rateList() : state.done ? result() : guided();
    pane.innerHTML=`<header>
      <a class="brand" href="/" aria-label="Mallory Jane Photography home">
        <img alt="" src="${images.logo}"><div>Mallory Jane<small>Photography</small></div>
      </a>
      <button class="pricing" data-rates>${ratesOpen?'Back to quote':'See pricing'}</button>
      ${insideBanner?'<button class="close" aria-label="Close quote" data-close>×</button>':''}
    </header>${content}`;
    const name=pane.querySelector('[data-name]');
    if (name) name.textContent=state.first.trim();
    for(const field of pane.querySelectorAll('[name]')) {
      if(field.type==='radio') field.checked=state.method===field.value;
      else if(state[field.name]!==undefined) field.value=state[field.name];
    }
    syncFields(pane);
    const home=pane.querySelector('.brand');
    if (window.mjTaggedLink) home.href=window.mjTaggedLink(home.href);
    if(insideBanner) pane.closest('dialog').scrollTop=0;
    else window.scrollTo(0,0);
    if(moveFocus) {
      const title=pane.querySelector('h1');
      title.tabIndex=-1;
      title.focus({preventScroll:true});
    }
  }
  function startSession() {
    if (started) return;
    started=true;
    track('quote_started');
    track('quote_session_selected');
    if (familyOffer) track('quote_contact_reached');
  }
  pane.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(pending || !button || (button.type==='submit' && button.form)) return;
    const command=button.dataset;
    if('close' in command) {pane.closest('dialog').close();return;}
    if('reset' in command) {state=blank();ratesOpen=false;lastRequest=null;started=false;}
    else if('rates' in command) ratesOpen=!ratesOpen;
    else if ('session' in command) {
      const chosen=sessions[command.session].name;
      if (chosen!==state.session) state.people='';
      state.session=chosen;
      state.step=2;
      if (started) track('quote_session_selected');
      else startSession();
    }
    else if('back' in command) state.step--;
    else return;
    render();
  });
  pane.addEventListener('input',event=>{
    const field=event.target;
    if(!field.name || pending) return;
    if(state.step===2 || (familyOffer && field.name!=='website')) startSession();
    state[field.name]=field.value;
    field.setCustomValidity('');
    if(field.name==='method'||field.name==='location') syncFields(pane);
  });

  function payload() {
    const keys=['first','email','phone','session','method','location','when','people','place','zip','notes','website'];
    const data=Object.fromEntries(keys.map(key=>[key,(state[key] || '').trim()]));
    if (data.method==='Email') data.phone='';
    if (data.location!=='I have a place in mind') data.place='';
    data.form=method;
    if (familyOffer) data.notes='Carnation family session · $150 · 30 minutes';
    data.landing=window.mjLandingPage || location.pathname;
    // Keep attribution within the endpoint's size limit even on heavily tagged links.
    // The live Sheet accepts custom utm_* fields. Keep this internal field out of URLs and GA acquisition data.
    const entry=window.mjEntryGuide ? {utm_entry_guide:window.mjEntryGuide} : {};
    const tags=Object.entries({...entry,...window.mjCampaignTags}).slice(0,20);
    while (JSON.stringify(tags).length>8000) tags.pop();
    data.tags=Object.fromEntries(tags);
    data.test=preview;
    if (preview && options.google) {
      // The live integration test can only transmit this synthetic fixture.
      Object.assign(data,{first:'Test Quote',email:'quote-test@example.com',phone:'801-555-0101',
        method:'Text',when:'January',people:'4',location:'Help me choose',place:'',zip:'84057',
        notes:'Website integration test only. No reply needed.',tags:{utm_source:'test',utm_medium:'qa',utm_campaign:'website-test',ad_id:'123456789012345678'}});
    }
    const contents=JSON.stringify(data);
    if (lastRequest?.contents!==contents) {
      lastRequest={contents,id:preview && options.google ? '146ad15f-5f57-40fa-b550-33478cf83024' : crypto.randomUUID()};
    }
    return {...data,id:lastRequest.id,elapsed:Math.round(performance.now()-start)};
  }

  async function send(data) {
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),30000);
    try {
      // Simple POST avoids a CORS preflight. Only a matching, readable receipt counts.
      const response=await fetch(options.endpoint,{
        method:'POST', body:JSON.stringify(data), credentials:'omit', redirect:'follow',
        referrerPolicy:'no-referrer', signal:controller.signal
      });
      if (!response.ok) throw Error('unavailable');
      const receipt=await response.json();
      if (receipt.ok!==true || receipt.id!==data.id || receipt.test!==data.test) {
        throw Error(receipt.error==='invalid' ? 'invalid' : 'unconfirmed');
      }
    } finally { clearTimeout(timeout); }
  }

  function sending(form,busy) {
    pending=busy;
    form.setAttribute('aria-busy',String(busy));
    pane.querySelectorAll('button, input, select, textarea').forEach(el=>el.disabled=busy);
    if (!busy) syncFields(pane);
    form.querySelector('[type=submit]').textContent=busy?'Sending…':'Try again';
  }

  function showError(form,invalid) {
    const warning=document.createElement('p');
    warning.setAttribute('role','alert');
    warning.tabIndex=-1;
    warning.textContent=invalid ? 'Please check your details and try again or ' :
      'We couldn’t confirm your request. Try again with the same details or ';
    const link=document.createElement('a');
    link.href=window.mjTaggedLink ? window.mjTaggedLink(fallback) : fallback;
    link.textContent='use the backup form';
    link.addEventListener('click',()=>track('quote_form_external_click'));
    warning.append(link,'.');
    form.append(warning);
    warning.focus();
  }

  pane.addEventListener('submit',async event=>{
    event.preventDefault();
    if (pending || state.done) return;
    const form=event.target;
    for (const [key,value] of new FormData(form)) state[key]=value;
    if (state.step===2) {
      startSession();
      track('quote_details_completed');
      state.step=3;
      render();
      track('quote_contact_reached');
      return;
    }
    if (familyOffer) startSession();
    const phone=form.elements.phone;
    if (!phone.disabled && !/^\d{7,15}$/.test(phone.value.replace(/[\s()+.\-]/g,''))) {
      phone.setCustomValidity('Enter a phone number with 7 to 15 digits.');
      phone.reportValidity();
      return;
    }
    form.querySelector('[role=alert]')?.remove();
    const data=payload();
    sending(form,true);
    try { await send(data); }
    catch (err) {
      sending(form,false);
      track('quote_submission_failed');
      showError(form,err.message==='invalid');
      return;
    }
    pending=false;
    state={done:true,first:state.first,method:state.method};
    lastRequest=null;
    remember({dismissed:true});
    track('quote_submitted');
    render();
  });

  function setupBanner() {
    let elapsed=Number(visit().elapsed) || 0;
    let since=null;
    let timer;
    const template=document.createElement('template');
    template.innerHTML=`<aside hidden id="prompt" aria-label="Photography quote">
    <img src="assets/portfolio/web/portfolio-9.jpg" alt="">
    <div><h2>One all-inclusive quote</h2><p>Your session, edited photos, and a private online gallery you can share.</p></div>
    <button class="invite" aria-haspopup="dialog" aria-controls="quote-panel">Start my quote <span aria-hidden="true">→</span></button>
    <button id="dismiss" aria-label="Dismiss quote banner">×</button>
  </aside>
  <dialog id="quote-panel" aria-label="Request a photography quote"></dialog>`;
    const bar=template.content.querySelector('aside');
    const dialog=template.content.querySelector('dialog');
    dialog.replaceChildren(pane);
    document.body.append(template.content);
    function pause() {
      clearTimeout(timer);
      if (since!==null) elapsed+=performance.now()-since;
      since=null;
      if (!visit().dismissed) remember({elapsed});
    }
    function resume() {
      if (visit().dismissed) { bar.hidden=true; return; }
      if (document.hidden || since!==null || !bar.hidden || dialog.open) return;
      elapsed=Math.max(elapsed,Number(visit().elapsed)||0);
      since=performance.now();
      timer=setTimeout(()=>{
        pause();
        if (document.hidden || visit().dismissed) return;
        bar.hidden=false;
        track('quote_banner_shown');
      },Math.max(0,15000-elapsed));
    }
    function dismiss(open) {
      pause();
      remember({dismissed:true});
      bar.hidden=true;
      track(open?'quote_banner_opened':'quote_banner_dismissed');
    }
    bar.querySelector('#dismiss').addEventListener('click',()=>dismiss(false));
    bar.querySelector('.invite').addEventListener('click',()=>{
      dismiss(true);
      dialog.showModal();
      render();
    });
    dialog.addEventListener('cancel',e=>{if (pending) e.preventDefault();});
    dialog.addEventListener('close',()=>{
      const link=document.querySelector('.mj-nav-quote');
      link?.focus({preventScroll:true});
    });
    dialog.addEventListener('click',event=>{
      if (event.target!==dialog || pending) return;
      const b=dialog.getBoundingClientRect();
      if(event.clientX<b.left || event.clientX>b.right || event.clientY<b.top || event.clientY>b.bottom) dialog.close();
    });
    document.addEventListener('keydown',e=>{if (e.key==='Escape' && !bar.hidden) dismiss(false);});
    document.addEventListener('visibilitychange',()=>document.hidden?pause():resume());
    window.addEventListener('pagehide',pause);
    window.addEventListener('pageshow',resume);
    resume();
  }

  if (insideBanner) {
    if (!visit().dismissed) setupBanner();
  } else {
    // A direct Orchid link preselects Couples. Wait for interaction before tracking a start.
    if (familyOffer) {
      document.title='Utah County Family Photos | $150 | Mallory Jane Photography';
    } else if (location.hash==='#couples') {
      state.session='Couples';
      state.step=2;
    }
    render(false);
    const main=document.getElementById('main');
    main.className='mj-native-quote';
    main.replaceChildren(pane);
    document.querySelector('.mj-header').hidden=true;
    remember({dismissed:true});
  }
})();
