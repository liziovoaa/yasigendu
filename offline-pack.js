const PACK_CACHE='yasigendu-voice-v1', packBtn=document.querySelector('#packBtn');
const packState=document.querySelector('#packState'),packProgress=document.querySelector('#packProgress');
const packFiles=[
 ['kokoro/model/onnx/model_quantized.onnx',92361116],['kokoro/vendor/ort-wasm-simd-threaded.jsep.wasm',21596019],
 ['kokoro/vendor/kokoro.js',2135146],['kokoro/vendor/ort-wasm-simd-threaded.jsep.mjs',44484],
 ['kokoro/model/voices/af_heart.bin',522240],['kokoro/model/voices/am_michael.bin',522240],
 ['kokoro/model/config.json',44],['kokoro/model/tokenizer.json',3497],['kokoro/model/tokenizer_config.json',113],
 ...['kokoro/worker.js','index.html','yasigendu.html','natural.js?v=pack1','offline-pack.js?v=1','题库数据.js','答案数据.js','中文译文.js'].map(p=>[p,0])
];
const supported=window.isSecureContext&&'serviceWorker' in navigator&&'caches' in window;
const registration=supported?navigator.serviceWorker.register('./voice-sw.js').catch(()=>null):Promise.resolve(null);
const marker=new URL('./kokoro/pack-ready-v1',location.href).href;
async function packAvailable(){
  if(!supported||!navigator.serviceWorker.controller)return false;
  try{return !!(await (await caches.open(PACK_CACHE)).match(marker))}catch{return false}
}
const packTotal=packFiles.reduce((n,[,s])=>n+s,0);
let download;
function readyUI(){packBtn.disabled=true;packBtn.textContent='离线美音包已就绪';packState.textContent='Heart / Michael';packProgress.hidden=true}
if(!supported){packBtn.disabled=true;packState.textContent='离线包需要在 HTTPS 或 localhost 打开'}
else packAvailable().then(ok=>{if(ok)readyUI()});
packBtn.onclick=async()=>{
 if(download){download.abort();return}
 download=new AbortController();const signal=download.signal;
 packBtn.textContent='取消下载';packProgress.hidden=false;packState.textContent='正在准备…';
 let completed=0;
 const show=(n)=>{const m=Math.min(n,packTotal);packProgress.max=packTotal;packProgress.value=m;packState.textContent=`${(m/1e6).toFixed(1)} / ${(packTotal/1e6).toFixed(1)} MB`};
 try{
   if(!await registration)throw Error('无法启用离线存储');
   await navigator.serviceWorker.ready;
   if(!navigator.serviceWorker.controller)await new Promise((ok,bad)=>{
     const timer=setTimeout(()=>{navigator.serviceWorker.removeEventListener('controllerchange',changed);bad(Error('请刷新页面后重试'))},8000);
     function changed(){clearTimeout(timer);ok()}navigator.serviceWorker.addEventListener('controllerchange',changed,{once:true});
   });
   const cache=await caches.open(PACK_CACHE);
   for(const [path,size] of packFiles){
     signal.throwIfAborted();const url=new URL(path,location.href).href;
     if(await cache.match(url)){completed+=size;show(completed);continue}
     const r=await fetch(url,{signal});if(!r.ok)throw Error(`下载失败 (${r.status})`);
     let received=0;
     const reader=r.body.getReader();
     const stream=new ReadableStream({
       async pull(c){try{const {done,value}=await reader.read();if(done){if(size&&size!==received)throw Error('文件不完整');c.close();return}
         received+=value.byteLength;show(completed+(size?received:0));c.enqueue(value)}catch(e){c.error(e)}},
       cancel:r=>reader.cancel(r)
     });
     await cache.put(url,new Response(stream,{headers:{'Content-Type':r.headers.get('Content-Type')||'application/octet-stream'}}));
     completed+=size;show(completed);
   }
   await cache.put(marker,new Response('1'));readyUI();
 }catch(e){packBtn.textContent='继续下载离线美音包';packState.textContent=signal.aborted?'已取消，保留已完成文件':`未完成：${e.message}`}
 finally{download=null}
};
