/* Ephemeral invitation reader. No storage, analytics, backend or service worker. */
(async function () {
  'use strict';
  const self = document.currentScript;
  const root = new URL('./', self.src);
  const {packet, path} = self.dataset;
  const channel = 'demo-page-v1';
  const local = location.protocol === 'file:';
  const bare = url => url.origin + url.pathname;
  const target = local ? '*' : location.origin;
  const gate = (state, title, text) => {
    document.body.dataset.gate = state;
    document.getElementById('gate-title').textContent = title;
    document.getElementById('gate-text').textContent = text;
  };
  const failed = () => gate('denied','Не вдалося відкрити портал',
    'Перевірте, чи посилання скопійовано повністю. Якщо воно не працює, попросіть нове запрошення.');
  const decode = s => Uint8Array.fromBase64 ? Uint8Array.fromBase64(s) :
    Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const readPacket = () => new Promise((resolve,reject) => {
    const script = document.createElement('script');
    const clear = () => { delete window.__demoPacket; script.remove(); };
    window.__demoPacket = value => {
      if (document.currentScript !== script) return;
      clear();
      resolve(value);
    };
    script.src = new URL('r/' + packet + '.js'+new URL(self.src).search, root).href;
    script.onerror = () => { clear(); reject(new Error('packet missing')); };
    script.onload = () => { clear(); reject(new Error('invalid packet structure')); };
    document.head.appendChild(script);
  });

  // File URLs have opaque origins. A transferred port only replies to the
  // requesting document, even if a frame navigates away while loading.
  function askHost() {
    return new Promise(resolve => {
      const pair = new MessageChannel();
      const timer = setTimeout(() => {pair.port1.close();resolve('');},4500);
      pair.port1.onmessage = event => {
        clearTimeout(timer);
        pair.port1.close();
        resolve(event.data);
      };
      parent.postMessage({channel,path},target,[pair.port2]);
    });
  }
  function serveFrames(token, pages) {
    addEventListener('message', event => {
      if ((event.origin !== location.origin && !(local && event.origin === 'null')) || event.data?.channel !== channel ||
          event.ports.length !== 1 || typeof event.data.path !== 'string') return;
      const frame = [...document.querySelectorAll('#frames iframe, #projectPool iframe')]
        .find(node => node.contentWindow === event.source);
      if (!frame || !event.data.path.startsWith('pack/')) return;
      const request = new URL(event.data.path,root);
      if (!pages.has(bare(request)) || bare(new URL(frame.src)) !== bare(request)) return;
      event.ports[0].postMessage(token);
      event.ports[0].close();
    });
  }

    // Private to this document. The public file tree only contains opaque packets.
  function editionAssets(key,files){
    const waiting=new WeakMap(), loaded=new Map(), requested=new WeakMap();
    const prefix=new URL('pack/radar/',root);
    const lookup=url=>{
      if(url.origin!==prefix.origin||url.protocol!==prefix.protocol||!url.pathname.startsWith(prefix.pathname))return;
      const name=decodeURIComponent(url.pathname.slice(prefix.pathname.length));
      return Object.hasOwn(files,name)?name:undefined;
    };
    window.__demoMedia=encoded=>waiting.get(document.currentScript)?.(encoded);
    function load(name){
      if(loaded.has(name))return loaded.get(name);
      const file=files[name];
      const task=new Promise((resolve,reject)=>{
        const tag=document.createElement('script');
        const finish=()=>{waiting.delete(tag);tag.remove()};
        waiting.set(tag,x=>{finish();resolve(x)});
        tag.onload=tag.onerror=()=>{finish();reject(new Error('File unavailable'))};
        tag.src=new URL('media/'+file.id+'.js',root).href;
        document.head.appendChild(tag);
      }).then(async encoded=>{
        const packet=decode(encoded);
        const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:packet.subarray(0,12),
          additionalData:new TextEncoder().encode('demo-asset-v1/pack/radar/'+name)},key,packet.subarray(12));
        return URL.createObjectURL(new Blob([plain],{type:file.type}));
      }).catch(e=>{loaded.delete(name);throw e});
      loaded.set(name,task);
      return task;
    }
    function picture(img){
      const src=img.dataset.figure;
      if(!src||requested.get(img)===src)return;
      requested.set(img,src);
      const url=new URL(src,document.baseURI),name=lookup(url);
      if(!name){if(url.protocol==='data:'||url.protocol==='blob:')img.src=src;return}
      load(name).then(uri=>{if(img.dataset.figure===src)img.src=uri}).catch(()=>{requested.delete(img);img.title='Повторіть відкриття зображення'});
    }
    function scan(el){
      if(el.matches?.('img[data-figure]'))picture(el);
      el.querySelectorAll?.('img[data-figure]').forEach(picture);
    }
    const observer=new MutationObserver(changes=>{
      for(const change of changes){
        if(change.type==='attributes')picture(change.target);
        else change.addedNodes.forEach(scan);
      }
    });
    observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['data-figure']});
    scan(document);
    load('assets/roles.png').then(uri=>document.documentElement.style.setProperty('--radar-roles','url("'+uri+'")')).catch(()=>{});
    return (dest,a)=>{
      const name=lookup(dest);if(!name)return false;
      const preview=!a.hasAttribute('download')&&/^(application\/pdf|image\/)/.test(files[name].type);
      const tab=preview?window.open('about:blank','_blank'):null;
      if(tab){tab.opener=null;tab.document.title='Green Radar';tab.document.body.textContent='Завантажуємо документ…'}
      const previous=a.style.cursor;a.style.cursor='progress';a.setAttribute('aria-busy','true');
      load(name).then(uri=>{
        if(tab&&!tab.closed&&files[name].type==='application/pdf'){
          const doc=tab.document, link=doc.createElement('a');
          doc.documentElement.lang='uk';
          const meta=doc.createElement('meta');meta.name='viewport';meta.content='width=device-width, initial-scale=1';doc.head.append(meta);
          doc.title=name.split('/').pop()+' · Green Radar';
          doc.body.style.cssText='display:flex;flex-direction:column;margin:0;height:100dvh;background:#f7f9f8;font:500 15px/1.5 system-ui';
          link.href=uri;link.download=name.split('/').pop();link.textContent='Завантажити PDF · '+link.download;
          link.style.cssText='padding:14px 20px;align-self:start;color:#175b40;overflow-wrap:anywhere';
          doc.body.replaceChildren(link);
          if(tab.navigator.pdfViewerEnabled!==false){
            const frame=doc.createElement('iframe');frame.title=doc.title;
            frame.style.cssText='border:0;width:100%;flex:1';frame.src=uri+dest.hash;
            doc.body.append(frame);
          }
        }else if(tab&&!tab.closed)tab.location.replace(uri+dest.hash);
        else if(!tab){
          const file=document.createElement('a');file.href=uri;
          file.download=a.download||name.split('/').pop();document.body.append(file);file.click();file.remove()
        }
      }).catch(()=>{if(tab&&!tab.closed)tab.close();alert('Не вдалося завантажити документ. Перевірте з’єднання та повторіть спробу.')})
        .finally(()=>{a.style.cursor=previous;a.removeAttribute('aria-busy')});
      return true
    };
  }


  function enableLinks(token,pages,download) {
    let timer;
    function notice() {
      let box = document.getElementById('demo-offline');
      if (!box) {
        box=document.createElement('div');
        box.id='demo-offline';
        box.setAttribute('role','status');
        box.style.cssText='position:fixed;z-index:2147483647;bottom:32px;left:50%;transform:translateX(-50%);width:max-content;max-width:90vw;border-radius:12px;padding:14px 18px;font:500 14px/20px Inter,system-ui;background:var(--gd-card);border:1px solid var(--gd-line-2);color:var(--gd-ink);text-align:center;pointer-events:none';
        box.textContent='Цей файл доступний у повному офлайн-комплекті.';
        document.body.append(box);
      }
      box.hidden=false;
      clearTimeout(timer);
      timer=setTimeout(()=>{box.hidden=true;},3800);
    }
    function follow(event) {
      if(event.defaultPrevented || event.button>1) return;
      const a=event.composedPath().find(node=>node instanceof Element && node.matches('a[href]'));
      if(!a || !a.getAttribute('href') || a.getAttribute('href').startsWith('#'))return;
      const dest=new URL(a.getAttribute('href'),document.baseURI);
      if (!['http:','https:','file:'].includes(dest.protocol))return;
      if(dest.protocol!==root.protocol || dest.host!==root.host || !dest.pathname.startsWith(root.pathname)){
        a.rel='noopener noreferrer';
        a.target='_blank';
        return;
      }
      if(dest.pathname===location.pathname && dest.search===location.search && dest.hash)return;
      event.preventDefault();
      if(download?.(dest,a))return;
      if(!pages.has(bare(dest))) { notice(); return; }
      // Never place an invitation in the DOM, request path or referrer.
      const hash=dest.hash.slice(1);
      dest.hash='k='+token+'&h='+encodeURIComponent(hash);
      if(a.target==='_blank'||event.ctrlKey||event.metaKey||event.shiftKey||event.button===1)
        window.open(dest.href,'_blank','noopener,noreferrer');
      else location.assign(dest.href);
    }
    // Existing in-portal navigation handlers have precedence.
    document.addEventListener('click',follow);
    document.addEventListener('auxclick',follow);
  }

  try {
    let token='';
    const hash=new URLSearchParams(location.hash.slice(1));
    if(hash.has('k')) {
      token=hash.get('k');
      const clean=new URL(location.href);
      clean.hash=hash.get('h')||'';
      history.replaceState(null,'',clean.href);
      if (!/^[\w-]{43}$/.test(token))return failed();
    } else if (top!==window && path.startsWith('pack/')) {
      token=await askHost();
    }
    if(!token) { document.body.dataset.gate='locked'; return; }
    if(!window.crypto?.subtle || !window.DecompressionStream)
      return gate('unsupported','Оновіть браузер','Відкрийте запрошення в сучасній версії Safari, Chrome, Edge або Firefox.');
    gate('opening','Відкриваємо портал','Завантажуємо дані для перегляду…');
    const key=await crypto.subtle.importKey('raw',decode(token.replace(/-/g,'+').replace(/_/g,'/')+'='),'AES-GCM',false,['decrypt']);
    const bytes=decode(await readPacket());
    const zipped=await crypto.subtle.decrypt({
      name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:new TextEncoder().encode(channel+'/'+path)
    },key,bytes.subarray(12));
    const stream=new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'));
    const {html,paths,files}=await new Response(stream).json();
    const pages=new Set(paths.map(p=>bare(new URL(p,root))));
    document.open();
    if (path==='Investments.html' && window===top) serveFrames(token,pages);
    document.write(html);
    document.close();
    enableLinks(token,pages,files?editionAssets(key,files):null);
  } catch {
    if (document.getElementById('gate-title'))failed();
  }
})();
