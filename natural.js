const engine=document.querySelector('#engine');
let naturalWorker,naturalId=0,naturalPending,naturalBytes=0,blobUrl;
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
let bankIndex,bankRequest;
async function fixedClips(text){
  if(!bankIndex)bankIndex=fetch('bank-audio/index.json').then(r=>{
    if(!r.ok)throw Error(r.status);return r.json();
  }).catch(()=>{bankIndex=null;return {}});
  return (await bankIndex)[text.trim()];
}
function naturalStop(){
  ++naturalId;
  bankRequest?.abort();bankRequest=null;
  media.onended=media.onplaying=media.onerror=media.onwaiting=null;
  media.pause();media.removeAttribute('src');media.load();retryAudio.hidden=true;
  if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=null}
  if(naturalPending){naturalWorker.terminate();naturalWorker=null;naturalPending=false}
}
async function naturalRead(text,done){
  const id=++naturalId,voice=engine.value,key=JSON.stringify([voice,text]);
  const rate=+rateEl.value||1;
  const play=(src,ended=done)=>{
    if(id!==naturalId)return;
    media.src=src instanceof Blob?(blobUrl=URL.createObjectURL(src)):src;
    media.playbackRate=rate;
    media.onended=()=>{if(id===naturalId)ended(media.duration/rate)};
    media.onerror=()=>fail('无法读取音频，请检查网络后重试');
    media.onwaiting=()=>{if(id===naturalId&&!paused)setStatus('正在缓冲音频…')};
    media.onplaying=()=>{if(id===naturalId&&!paused){retryAudio.hidden=true;setStatus('正在朗读 · '+(voice==='af_heart'?'Heart':'Michael'),true)}};
    if(!paused){setStatus('正在准备播放…');mediaStart()}
  };
  function fail(msg){if(id===naturalId){stopAll();setStatus('自然美音未能播放：'+msg+'。可切换系统音色重试。')}}
  try{
    if(naturalCache.has(key)){play(naturalCache.get(key));return}
    if(voice==='af_heart'){
      const clips=await fixedClips(text);
      if(id!==naturalId)return;
      if(navigator.onLine&&Array.isArray(clips)&&clips.length){
        let duration=0;
        const next=i=>play('bank-audio/'+clips[i]+'.mp3',seconds=>{
          duration+=seconds;if(i+1<clips.length)next(i+1);else done(duration);
        });
        next(0);return;
      }
    }
    if(!await packAvailable()){
      if(id===naturalId){stopAll();setStatus('自定义自然美音需要离线包，请先点「下载离线美音包」。');packBtn.focus()}
      return;
    }
    if(id!==naturalId)return;
    setStatus('正在从本机加载语音引擎…',true);
    naturalWorker??=new Worker('kokoro/worker.js',{type:'module'});naturalPending=true;
    naturalWorker.onerror=e=>fail(e.message);
    naturalWorker.onmessage=async({data})=>{
      if(id!==naturalId)return;
      if(data.note){if(!paused)setStatus(data.note,true);return}
      if(data.error){fail(data.error);return}
      naturalPending=false;
      try{const buf=data.wav;
        if(id!==naturalId)return;
        naturalCache.set(key,buf);naturalBytes+=buf.size;
        while(naturalBytes>24*1024*1024){const [k,b]=naturalCache.entries().next().value;naturalCache.delete(k);naturalBytes-=b.size}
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
try{engine.value=localStorage.getItem('natural-engine-v1')??'af_heart'}catch{engine.value='af_heart'}
engine.onchange=()=>{stopAll();try{localStorage.setItem('natural-engine-v1',engine.value)}catch{}
  if(!engine.value)fillVoices();syncEngine();
  setStatus(engine.value==='af_heart'?'Heart · 题库使用预录美音，自定义文本在设备上合成':engine.value?'Michael · 首次播放需加载本地模型':'已切换至系统音色');
};
syncEngine();
