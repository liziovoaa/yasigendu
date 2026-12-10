const PACK_CACHE='yasigendu-voice-v1', packBtn=document.querySelector('#packBtn');
const packState=document.querySelector('#packState'),packProgress=document.querySelector('#packProgress');
const packFiles=[
 ['kokoro/model/onnx/model_quantized.onnx',92361116],['kokoro/vendor/ort-wasm-simd-threaded.jsep.wasm',21596019],
 ['kokoro/vendor/kokoro.js',2135146],['kokoro/vendor/ort-wasm-simd-threaded.jsep.mjs',44484],
 ['kokoro/model/voices/af_heart.bin',522240],['kokoro/model/voices/am_michael.bin',522240],
 ['kokoro/model/config.json',44],['kokoro/model/tokenizer.json',3497],['kokoro/model/tokenizer_config.json',113],
 ...['index.html','yasigendu.html','natural.js?v=stream5','offline-pack.js?v=5','题库数据.js','答案数据.js','中文译文.js'].map(p=>[p,0])
];
const supported=window.isSecureContext&&'serviceWorker' in navigator&&'caches' in window;
const registration=supported?navigator.serviceWorker.register('./voice-sw.js').catch(()=>null):Promise.resolve(null);
const marker=new URL('./kokoro/pack-ready-v1',location.href).href;
async function packAvailable(){
  if(!supported||!navigator.serviceWorker.controller)return false;
  try{return !!(await (await caches.open(PACK_CACHE)).match(marker))}catch{return false}
}
const packTotal=packFiles.reduce((n,[,s])=>n+s,0);
const modelPrefix='kokoro/model/';
const modelMirror='https://modelscope.cn/models/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/master/';
const runtimeMirror='https://modelscope.cn/models/liziovoc/yasigendu-voice-runtime/resolve/master/pack-v1/';
async function storeFile(cache,key,src,size,signal,progress,mirror){
 const controller=new AbortController(),abort=()=>controller.abort();
 signal.addEventListener('abort',abort,{once:true});
 let timer,received=0;
 const arm=()=>{clearTimeout(timer);if(mirror)timer=setTimeout(abort,20000)};
 try{
   signal.throwIfAborted();arm();
   const r=await fetch(src,{signal:controller.signal,credentials:'omit'});
   if(r.status!==200)throw Error(`下载失败 (${r.status})`);
   const reader=r.body.getReader();
   const stream=new ReadableStream({
     async pull(c){try{const {done,value}=await reader.read();if(done){clearTimeout(timer);if(size&&received!==size)throw Error('文件不完整');c.close();return}
       received+=value.byteLength;arm();progress(size?received:0);c.enqueue(value)}catch(e){c.error(e)}},
     cancel:reason=>reader.cancel(reason)
   });
   const ext=new URL(key).pathname.split('.').pop();
   const mime={js:'application/javascript',mjs:'application/javascript',html:'text/html; charset=utf-8',wasm:'application/wasm',json:'application/json'};
   await cache.put(key,new Response(stream,{headers:{'Content-Type':mime[ext]||'application/octet-stream'}}));
 }finally{clearTimeout(timer);signal.removeEventListener('abort',abort);controller.abort()}
}
let download;
function readyUI(){packBtn.disabled=true;packBtn.textContent='离线美音包已就绪';packState.textContent='Heart / Michael';packProgress.hidden=true}
if(!supported){packBtn.disabled=true;packState.textContent='离线包需要在 HTTPS 或 localhost 打开'}
else packAvailable().then(ok=>{if(ok)readyUI()});
packBtn.onclick=async()=>{
 if(download){download.abort();return}
 download=new AbortController();const signal=download.signal;
 packBtn.textContent='取消下载';packProgress.hidden=false;packState.textContent='正在准备…';
 let completed=0,source='';
 const show=(n)=>{const m=Math.min(n,packTotal);packProgress.max=packTotal;packProgress.value=m;packState.textContent=`${source} ${ (m/1e6).toFixed(1)} / ${(packTotal/1e6).toFixed(1)} MB`};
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
     const progress=n=>show(completed+n);
     if(!path.startsWith('kokoro/')){
       await storeFile(cache,url,url,size,signal,progress,false);
       continue;
     }
     const mirror=(path.startsWith(modelPrefix)?modelMirror+path.slice(modelPrefix.length):runtimeMirror+path.split('?')[0])+'?download=1';
     source='魔搭';progress(0);
    try{await storeFile(cache,url,mirror,size,signal,progress,true)}
    catch(e){
      if(signal.aborted)throw e;
      source='魔搭未完成，改用原站';progress(0);
      /* 兜底必须加查询串：Chrome 对无 query 的 .bin 直连会返回 204 空响应
         （判据是 URL 扩展名，与 Content-Type 无关），不加就永远拿不到音色文件。
         缓存 key 仍用无 query 的 url，保证后续请求能命中。 */
      try{await storeFile(cache,url,url+(url.includes('?')?'&':'?')+'v=1',size,signal,progress,false)}
      catch(e2){
        if(signal.aborted)throw e2;
        throw Error('网络中断，请让页面保持在前台，再点「继续下载离线美音包」');
      }
    }
     completed+=size;show(completed);
   }
   await cache.put(marker,new Response('1'));readyUI();
 }catch(e){packBtn.textContent='继续下载离线美音包';packState.textContent=signal.aborted?'已取消，保留已完成文件':`未完成：${e.message}`}
 finally{download=null}
};
