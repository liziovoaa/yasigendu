const engine=document.querySelector('#engine');
let naturalWorker,naturalId=0,naturalSession=0,naturalPending,lookahead,naturalBytes=0,blobUrl;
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
  ++naturalId;++naturalSession;lookahead=null;
  bankRequest?.abort();bankRequest=null;
  media.onended=media.onplaying=media.onerror=media.onwaiting=null;
  media.pause();media.removeAttribute('src');media.load();retryAudio.hidden=true;
  if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=null}
  if(naturalPending){naturalWorker.terminate();naturalWorker=null;naturalPending();naturalPending=null}
}
function prepareNatural(text,voice){
  const session=naturalSession,key=JSON.stringify([voice,text]),job={};
  job.result=(async()=>{
    if(naturalCache.has(key))return {buf:naturalCache.get(key)};
    if(voice==='af_heart'){
      const clips=await fixedClips(text);
      if(navigator.onLine&&Array.isArray(clips)&&clips.length)return {clips};
    }
    if(!await packAvailable())return {missing:true};
    if(session!==naturalSession)return {};
    const worker=naturalWorker??=new Worker('kokoro/worker.js',{type:'module'});
    job.note='正在从本机加载语音引擎…';job.notify?.(job.note);
    const buf=await new Promise((resolve,reject)=>{
      naturalPending=()=>reject(new Error('已取消'));
      worker.onerror=e=>{
        if(worker!==naturalWorker)return;
        worker.terminate();naturalWorker=null;naturalPending=null;reject(new Error(e.message));
      };
      worker.onmessage=({data})=>{
        if(session!==naturalSession)return;
        if(data.note){job.note=data.note;job.notify?.(data.note);return}
        naturalPending=null;
        if(data.error)reject(new Error(data.error));else resolve(data.wav);
      };
      worker.postMessage({text,voice});
    });
    if(session!==naturalSession)return {};
    naturalCache.set(key,buf);naturalBytes+=buf.size;
    while(naturalBytes>24*1024*1024){const [k,b]=naturalCache.entries().next().value;naturalCache.delete(k);naturalBytes-=b.size}
    return {buf};
  })().catch(error=>({error}));
  return job;
}
async function naturalRead(text,done,nextText){
  const id=++naturalId,voice=engine.value,key=JSON.stringify([voice,text]);
  const rate=+rateEl.value||1;
  media.onended=media.onplaying=media.onerror=media.onwaiting=null;
  media.removeAttribute('src');media.load();
  if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=null}
  let started=false;
  const play=(src,ended=done)=>{
    if(id!==naturalId)return;
    media.src=src instanceof Blob?(blobUrl=URL.createObjectURL(src)):src;
    media.playbackRate=rate;
    media.onended=()=>{if(id===naturalId)ended(media.duration/rate)};
    media.onerror=()=>fail('无法读取音频，请检查网络后重试');
    media.onwaiting=()=>{if(id===naturalId&&!paused)setStatus('正在缓冲音频…')};
    media.onplaying=()=>{if(id===naturalId&&!paused){
      retryAudio.hidden=true;setStatus('正在朗读 · '+(voice==='af_heart'?'Heart':'Michael'),true);
      if(!started&&nextText){started=true;lookahead={key:JSON.stringify([voice,nextText]),job:prepareNatural(nextText,voice)}}
    }};
    if(!paused){setStatus('正在准备播放…');mediaStart()}
  };
  function fail(msg){if(id===naturalId){stopAll();setStatus('自然美音未能播放：'+msg+'。可切换系统音色重试。')}}
  try{
    const queued=lookahead;lookahead=null;
    if(queued&&queued.key!==key)await queued.job.result;
    if(id!==naturalId)return;
    const job=queued?.key===key?queued.job:prepareNatural(text,voice);
    job.notify=note=>{if(id===naturalId&&!paused)setStatus(note,true)};
    if(job.note)job.notify(job.note);
    const {clips,buf,missing,error}=await job.result;
    job.notify=null;
    if(id!==naturalId)return;
    if(error)throw error;
    if(clips){
        let duration=0;
        const next=i=>play('bank-audio/'+clips[i]+'.mp3',seconds=>{
          duration+=seconds;if(i+1<clips.length)next(i+1);else done(duration);
        });
        next(0);return;
    }
    if(missing){
      if(id===naturalId){stopAll();setStatus('自定义自然美音需要离线包，请先点「下载离线美音包」。');packBtn.focus()}
      return;
    }
    play(buf);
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
