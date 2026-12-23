// Loopback acceptance preview. Serve only the public quote pages and their assets.
// No external marketing scripts, no production traffic and no real mail by default.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('../',import.meta.url));
const assets=process.env.MJ_PREVIEW_ASSET_ROOT || base;
const port=process.argv.includes('--google-test')?49452:process.argv.includes('--packages')?49453:49451;
const host='127.0.0.1';
const test=process.argv.includes('--google-test');
const types={'.jpg':'image/jpeg','.png':'image/png','.js':'text/javascript','.css':'text/css','.html':'text/html'};
const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.headers.host!==host+':'+port) {res.writeHead(403);res.end();return;}
  try {
    const url=new URL(req.url,'http://'+host);
    const path=url.pathname.slice(1)||'index.html';
    if(path==='submit' && req.method==='POST' && !test) {
      let body='';
      for await(const chunk of req) {body+=chunk;if(body.length>20000) throw Error();}
      const payload=JSON.parse(body);
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify({ok:payload.test===true,test:true,id:payload.id}));return;
    }
    if(!/^(?:index\.html|packages\.html|book\.html|quote\.html|privacy\.html|utah-county-(?:(?:family|engagement)-photographer|photo-locations)\.html|preview-book\.js|(?:quote-(?:form|analytics|config)|campaign-attribution|home-carousel)\.js|(?:site|quote|guides)\.css|assets\/(?:brand|portfolio\/web)\/[\w.-]+\.(?:jpg|png))$/.test(path)) throw Error();
    const ext=extname(path);
    res.setHeader('Content-Type',types[ext]+(ext==='.jpg'||ext==='.png'?'':'; charset=utf-8'));
    // Exercise the real picker without loading Cal, storing a booking or reserving a slot.
    if(path==='preview-book.js') {
      const book=await readFile(resolve(base,'book.html'),'utf8');
      const picker=book.match(/<script type="text\/javascript">\s*(const PACKAGE_FIELD_IDENTIFIER[\s\S]*?)<\/script>/);
      if(!picker) throw Error();
      res.end('const localStorage={setItem(){}}; function Cal(action, options){'+
        'if(action==="inline"){const el=document.querySelector("#cal-inline");'+
        'el.style.cssText="min-height:0;padding:32px;text-align:center";'+
        'el.textContent="Calendar disabled in preview · "+options.config.Package;}}'+picker[1]);
      return;
    }
    let file=await readFile(resolve(path.startsWith('assets/')?assets:base,path));
    if(ext==='.html') {
      file=file.toString().replace(/<noscript>[\s\S]*?<\/noscript>/g,'')
        .replace(/<script\b([^>]*)>[\s\S]*?<\/script>/g,(tag,attrs)=>/src="(?:quote-|campaign-|home-)/.test(attrs)?tag:'')
        .replace(/<link [^>]*href="https:[^>]+>/g,'')
        .replace('<body>','<body><p style="text-align:center;background:#542d46;color:white;padding:7px;margin:0">'+(test?'Google test · Fictional details only':'Local preview · No email or tracking')+'</p>');
      if(path==='book.html') file=file.replace('</body>','<script defer src="preview-book.js"></script></body>');
      res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'"+(test?" https://script.google.com https://script.googleusercontent.com":"")+"; form-action 'none'; frame-ancestors 'none'");
    }
    if(path==='quote-config.js') {
      if (test && !/endpoint:\s*'https:\/\/script.google.com\//.test(file.toString())) throw Error();
      const endpoint=test ? file.toString().match(/endpoint:\s*'([^']*)'/)[1] : '/submit';
      file='window.mjQuotes='+JSON.stringify({enabled:true,endpoint,test:true,google:test})+';';
    }
    res.end(file);
  } catch {res.writeHead(404);res.end('Not found');}
});
server.listen(port,host,()=>console.log('http://127.0.0.1:'+port+'/quote.html'));
