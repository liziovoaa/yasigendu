const engine=document.querySelector('#engine');
let naturalWorker,engineBusy=false,engineTimer,hintTimer,naturalId=0,naturalBytes=0,blobUrl;
const media=new Audio(),retryAudio=document.createElement('button');
retryAudio.textContent='点此播放';retryAudio.hidden=true;statusTxt.after(retryAudio);
function mediaStart(){
  const id=naturalId,src=media.src;
  media.play().catch(e=>{
    if(id!==naturalId||media.src!==src||e.name==='AbortError'||paused)return;
    retryAudio.hidden=false;setStatus('播放未开始，请点「点此播放」');
  });
}
retryAudio.onclick=mediaStart;
const naturalCache=new Map();
const mobileSpeech=/Android|iPhone|iPod|iPad/i.test(navigator.userAgent)||
  (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let desktopNext;
function remember(key,parts){
  const size=parts.reduce((n,p)=>n+p.size,0);
  if(size>24*1024*1024||naturalCache.has(key))return;
  naturalCache.set(key,{parts,size});naturalBytes+=size;
  while(naturalBytes>24*1024*1024){
    const [k,v]=naturalCache.entries().next().value;
    naturalCache.delete(k);naturalBytes-=v.size;
  }
}
let bankIndex;
async function fixedClips(text){
  if(!bankIndex)bankIndex=fetch('bank-audio/index.json').then(r=>{
    if(!r.ok)throw Error(r.status);return r.json();
  }).catch(()=>{bankIndex=null;return {}});
  return (await bankIndex)[text.trim()];
}

/* ===== 语音引擎：代码内嵌，不再依赖外置 kokoro/worker.js =====
   外置 worker 受 Service Worker 的「缓存优先」策略管辖，改一版要么永远拿旧文件、
   要么逼用户重下 117MB。内嵌进 natural.js 后，natural.js 本身是网络优先的，
   改一次就生效，用户零下载。
   三个针对 iOS 的适配：
   1) 线程由 ORT 按实际可用能力选择；非跨源隔离页面默认单线程；
   2) 每句合成完立刻回传 —— 不让用户等整段；
   3) 主线程看门狗 —— worker 被系统静默回收时 onerror 不触发，必须自己兜。 */
const KOKORO_BASE=new URL('./kokoro/',location.href).href;
const ENGINE_IDLE_MS=45000;
const ENGINE_COLD_MS=240000;
const WORKER_SRC=`
const BASE='__KOKORO_BASE__';
const nativeFetch=self.fetch.bind(self);
self.fetch=(input,init)=>{
  const src=typeof input==='string'?input:(input&&input.url)||String(input);
  const prefix='https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/';
  if(src.indexOf(prefix)===0)return nativeFetch(BASE+'model/'+src.slice(prefix.length),init);
  return nativeFetch(input,init);
};
function wav16(x){
  const n=x.length,buf=new ArrayBuffer(44+n*2),v=new DataView(buf);
  const tag=(p,s)=>{for(let i=0;i<s.length;i++)v.setUint8(p+i,s.charCodeAt(i))};
  tag(0,'RIFF');v.setUint32(4,36+n*2,true);tag(8,'WAVE');tag(12,'fmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,24000,true);v.setUint32(28,48000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);
  tag(36,'data');v.setUint32(40,n*2,true);
  for(let i=0;i<n;i++){const s=Math.max(-1,Math.min(1,x[i]));v.setInt16(44+i*2,s*32767,true)}
  return new Blob([buf],{type:'audio/wav'});
}
/* 句级切分：首句越短，首字延迟越低。110 字符约等于 4~6 秒音频。 */
function split(t,cap){
  const out=[];
  const raw=t.match(/[^.!?\\n]+[.!?]*|[.!?]+/g)||[t];
  for(let s of raw){
    s=s.trim();if(!s)continue;
    if(s.length<=cap){out.push(s);continue}
    while(s.length>cap){
      const target=Math.min(cap,Math.ceil(s.length/Math.ceil(s.length/cap)));
      const gaps=[...s.matchAll(/\\s+/g)];
      if(!gaps.length)break;
      const within=gaps.filter(g=>g.index<=cap);
      const gap=(within.length?within:[gaps[0]]).reduce((a,b)=>
        Math.abs(a.index-target)<=Math.abs(b.index-target)?a:b);
      out.push(s.slice(0,gap.index));
      s=s.slice(gap.index+gap[0].length);
    }
    if(s)out.push(s);
  }
  return out.length?out:[t];
}
let engine;
onmessage=async({data:{text,voice,mobile}})=>{
  try{
    if(!engine){
      postMessage({note:'正在载入本机语音引擎…'});
      const mod=await import(BASE+'vendor/kokoro.js');
      mod.env.wasmPaths=BASE+'vendor/';
      engine=await mod.KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{
        dtype:'q8',device:'wasm',
        progress_callback:p=>{
          if(p&&p.status==='progress'&&p.file&&p.file.slice(-5)==='.onnx')postMessage({note:'正在加载模型 · '+Math.round(p.progress)+'%'});
        }
      });
    }
    const chunks=split(text,mobile?110:Infinity);
    for(let i=0;i<chunks.length;i++){
      postMessage({note:'正在合成 · '+(i+1)+' / '+chunks.length});
      const t0=performance.now();
      const r=await engine.generate(chunks[i],{voice});
      postMessage({wav:wav16(r.audio),idx:i,total:chunks.length,ms:Math.round(performance.now()-t0)});
    }
    postMessage({done:1});
  }catch(e){postMessage({error:(e&&e.message)||String(e)})}
};
`;

function spawnEngine(){
  const src=WORKER_SRC.split('__KOKORO_BASE__').join(KOKORO_BASE);
  const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
  const w=new Worker(url,{type:'module'});
  setTimeout(()=>{try{URL.revokeObjectURL(url)}catch(e){}},60000);
  return w;
}

/* 同一时刻只跑一个合成任务，所以直接占用 worker 的 onmessage */
function localStream(text,voice,h){
  const fresh=!naturalWorker;
  const w=naturalWorker||(naturalWorker=spawnEngine());
  let alive=true,warm=false;
  const stop=()=>{alive=false;clearTimeout(engineTimer);clearTimeout(hintTimer);engineBusy=false};
  const die=msg=>{
    if(!alive)return;
    stop();
    if(naturalWorker===w)naturalWorker=null;
    try{w.terminate()}catch(e){}
    /* kokoro.js 会把音色文件缓存进 kokoro-voices；万一存进去的是空响应，
       之后每次都会读到空的，永远报 "Tensor's size ... does not match"。
       这一下清掉，让下次重新取。 */
    if(/Tensor/i.test(msg)){try{caches.delete('kokoro-voices')}catch(e){}}
    h.error(msg);
  };
  /* 冷启动那一次要装载 92MB 模型并做首次图优化，实测桌面单线程就要几十秒，
     手机上只会更久 —— 所以首句给 4 分钟，之后才收紧到 45 秒 */
  const arm=()=>{
    clearTimeout(engineTimer);
    engineTimer=setTimeout(
      ()=>die(warm?'本机语音引擎 45 秒无响应，已停止':'首次合成超过 4 分钟仍未出声，已停止'),
      warm?ENGINE_IDLE_MS:ENGINE_COLD_MS);
  };
  w.onerror=e=>die((e&&e.message)||'语音引擎加载失败');
  w.onmessage=({data})=>{
    if(!alive)return;
    if(data.error)return die(data.error);
    if(data.wav)warm=true;
    arm();
    if(data.note)return h.note(data.note);
    if(data.wav)return h.part(data.wav,data.idx,data.total);
    if(data.done){stop();h.done()}
  };
  if(fresh)hintTimer=setTimeout(()=>{if(alive&&!warm)h.note('首次合成要先预热模型，可能要等 30–60 秒')},12000);
  engineBusy=true;arm();
  w.postMessage({text,voice,mobile:mobileSpeech});
}

function prepareDesktop(text,voice,id){
  const key=JSON.stringify([voice,text]);
  if(engineBusy||naturalCache.has(key))return;
  const job={key};desktopNext=job;
  job.ready=(async()=>{
    if(voice==='af_heart'){
      const clips=await fixedClips(text);
      if(navigator.onLine&&clips?.length)return;
    }
    if(!await packAvailable()||desktopNext!==job||id!==naturalId)return;
    const parts=[];
    return new Promise(resolve=>{
      job.cancel=resolve;
      localStream(text,voice,{note:()=>{},part:b=>parts.push(b),
        done:()=>{remember(key,parts);resolve(parts)},error:()=>resolve()});
    });
  })().catch(()=>undefined);
}

function naturalStop(){
  ++naturalId;
  desktopNext?.cancel?.();desktopNext=null;clearTimeout(hintTimer);
  media.onended=media.onplaying=media.onerror=media.onwaiting=null;
  media.pause();media.removeAttribute('src');media.load();retryAudio.hidden=true;
  if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=null}
  /* 只在合成途中才销毁引擎：空闲时保留，免得下次又重新装载 92MB 模型 */
  if(engineBusy){
    clearTimeout(engineTimer);engineBusy=false;
    if(naturalWorker){try{naturalWorker.terminate()}catch(e){}naturalWorker=null}
  }
}

async function naturalRead(text,done,nextText){
  const queued=desktopNext;
  // Discard a speculative lookup that has not reached the worker yet.
  if(queued&&!queued.cancel)desktopNext=null;
  const id=++naturalId,voice=engine.value,key=JSON.stringify([voice,text]);
  const rate=+rateEl.value||1;
  media.onended=media.onplaying=media.onerror=media.onwaiting=null;
  media.removeAttribute('src');media.load();
  if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=null}
  function fail(msg){if(id===naturalId){stopAll();setStatus('自然美音未能播放：'+msg+'。可切换系统音色重试。')}}
  let heard=false,canPrepare=false,startedNext=false;
  const prepare=()=>{
    if(!mobileSpeech&&heard&&canPrepare&&!startedNext&&nextText&&id===naturalId){
      startedNext=true;prepareDesktop(nextText,voice,id);
    }
  };
  const play=(src,ended=done)=>{
    if(id!==naturalId)return;
    if(src instanceof Blob){
      if(blobUrl)URL.revokeObjectURL(blobUrl);
      media.src=blobUrl=URL.createObjectURL(src);
    }else media.src=src;
    media.playbackRate=rate;
    media.onended=()=>{if(id===naturalId)ended(media.duration/rate)};
    media.onerror=()=>fail('无法读取音频，请检查网络后重试');
    media.onwaiting=()=>{if(id===naturalId&&!paused)setStatus('正在缓冲音频…')};
    media.onplaying=()=>{
      if(id!==naturalId||paused)return;
      retryAudio.hidden=true;setStatus('正在朗读 · '+(voice==='af_heart'?'Heart':'Michael'),true);
      heard=true;prepare();
    };
    if(!paused){setStatus('正在准备播放…');mediaStart()}
  };
  try{
    let prepared;
    if(queued){
      const result=await queued.ready;
      if(id!==naturalId)return;
      if(queued.key===key)prepared=result;
      if(desktopNext===queued)desktopNext=null;
    }
    if(voice==='af_heart'){
      const clips=await fixedClips(text);
      if(navigator.onLine&&Array.isArray(clips)&&clips.length){
        canPrepare=true;
        let duration=0;
        const next=i=>play('bank-audio/'+clips[i]+'.mp3',seconds=>{
          duration+=seconds;
          if(i+1<clips.length)next(i+1);else done(duration);
        });
        next(0);return;
      }
    }
    if(!await packAvailable()){
      if(id===naturalId){stopAll();setStatus('自定义自然美音需要离线包，请先点「下载离线美音包」。');packBtn.focus()}
      return;
    }
    if(id!==naturalId)return;

    const cached=prepared||naturalCache.get(key)?.parts;
    if(cached){
      canPrepare=true;let duration=0;
      const next=i=>play(cached[i],d=>{duration+=d;if(i+1<cached.length)next(i+1);else done(duration)});
      next(0);return;
    }

    const parts=[],all=[];
    let qi=0,busy=false,synthDone=false,played=0,reported=false;
    const finish=()=>{
      if(reported||!synthDone||busy||qi<parts.length)return;
      reported=true;
      if(id===naturalId)done(played);
    };
    /* 边收边播：第 1 句一到就出声，不再等整段攒完 */
    const pump=()=>{
      if(busy||qi>=parts.length){finish();return}
      const blob=parts[qi];parts[qi]=null;qi++;busy=true;
      play(blob,d=>{played+=d;busy=false;pump()});
    };
    localStream(text,voice,{
      note:n=>{if(id===naturalId&&!paused)setStatus(n,true)},
      part:(blob,idx,total)=>{
        if(id!==naturalId)return;
        all.push(blob);parts.push(blob);
        pump();
      },
      done:()=>{
        synthDone=true;
        if(id!==naturalId)return;
        remember(key,all);canPrepare=true;prepare();
        finish();
      },
      error:msg=>{synthDone=true;fail(msg)}
    });
  }catch(e){fail(e.message)}
}

function syncEngine(){
  voiceSel.hidden=!!engine.value;document.querySelector('#btnReload').hidden=!!engine.value;
  if(engine.value){voiceBadge.textContent='本机自然美音';voiceBadge.className='badge ok'}
}
try{engine.value=localStorage.getItem('natural-engine-v1')??'af_heart'}catch{engine.value='af_heart'}
engine.onchange=()=>{stopAll();try{localStorage.setItem('natural-engine-v1',engine.value)}catch{}
  if(!engine.value)fillVoices();syncEngine();
  setStatus(engine.value==='af_heart'?'Heart · 题库使用预录美音，自定义文本在设备上合成':engine.value?'Michael · 首次播放需加载本地模型':'已切换至系统音色');
};
syncEngine();
