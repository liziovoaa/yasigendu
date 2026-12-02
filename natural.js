const engine=document.querySelector('#engine');
let naturalWorker,naturalId=0,naturalSource,naturalPending,naturalBytes=0;
const naturalCache=new Map();
function naturalStop(){
  ++naturalId;
  if(naturalSource){naturalSource.onended=null;naturalSource.stop();naturalSource.disconnect();naturalSource=null}
  if(naturalPending){naturalWorker.terminate();naturalWorker=null;naturalPending=false}
}
async function naturalRead(text,done){
  const id=++naturalId,voice=engine.value,key=JSON.stringify([voice,text]);
  const ctx=getAudioCtx(),rate=+rateEl.value||1;
  const play=buffer=>{
    if(id!==naturalId)return;
    const source=ctx.createBufferSource();source.buffer=buffer;source.playbackRate.value=rate;
    source.connect(ctx.destination);naturalSource=source;
    source.onended=()=>{if(id!==naturalId)return;naturalSource=null;source.disconnect();done(buffer.duration/rate)};
    source.start();if(!paused)setStatus('正在朗读 · '+(voice==='af_heart'?'Heart':'Michael'),true);
  };
  function fail(msg){if(id===naturalId){stopAll();setStatus('自然美音未能播放：'+msg+'。可切换系统音色重试。')}}
  try{
    if(naturalCache.has(key)){play(naturalCache.get(key));return}
    setStatus('首次加载自然美音约 115 MB，文本仅在本机合成…',true);
    naturalWorker??=new Worker('kokoro/worker.js',{type:'module'});naturalPending=true;
    naturalWorker.onerror=e=>fail(e.message);
    naturalWorker.onmessage=async({data})=>{
      if(id!==naturalId)return;
      if(data.note){if(!paused)setStatus(data.note,true);return}
      if(data.error){fail(data.error);return}
      naturalPending=false;
      try{const buf=await ctx.decodeAudioData(await data.wav.arrayBuffer());
        if(id!==naturalId)return;
        naturalCache.set(key,buf);naturalBytes+=buf.length*4;
        while(naturalBytes>24*1024*1024){const [k,b]=naturalCache.entries().next().value;naturalCache.delete(k);naturalBytes-=b.length*4}
        play(buf);
      }catch(e){fail(e.message)}
    };
    naturalWorker.postMessage({text,voice});
  }catch(e){fail(e.message)}
}
function syncEngine(){
  voiceSel.hidden=!!engine.value;document.querySelector('#btnReload').hidden=!!engine.value;
  if(engine.value){voiceBadge.textContent='本机自然美音';voiceBadge.className='badge ok'}
}
try{engine.value=localStorage.getItem('natural-engine-v1')||''}catch{}
engine.onchange=()=>{stopAll();try{localStorage.setItem('natural-engine-v1',engine.value)}catch{}
  if(!engine.value)fillVoices();syncEngine();
  setStatus(engine.value?'已选自然美音 · 首次播放需加载约 115 MB，建议使用 Wi-Fi':'已切换至系统音色');
};
syncEngine();
