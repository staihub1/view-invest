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
    script.src = new URL('r/' + packet + '.js', root).href;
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

  function enableLinks(token,pages) {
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
      const a=event.target.closest?.('a[href]');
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
    const {html,paths}=await new Response(stream).json();
    const pages=new Set(paths.map(p=>bare(new URL(p,root))));
    document.open();
    if (path==='Investments.html' && window===top) serveFrames(token,pages);
    document.write(html);
    document.close();
    enableLinks(token,pages);
  } catch {
    if (document.getElementById('gate-title'))failed();
  }
})();
