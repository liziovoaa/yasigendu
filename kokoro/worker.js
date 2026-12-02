// Keep the runtime and voice requests on the same origin as the model.
const nativeFetch=self.fetch.bind(self);
self.fetch=(input,init)=>{
 const src=typeof input==='string'?input:input.url||String(input);
 const prefix='https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/';
 return nativeFetch(src.startsWith(prefix)?new URL('./model/'+src.slice(prefix.length),self.location.href):input,init);
};
let engine;
onmessage=async({data:{text,voice}})=>{
 try{
 const start=performance.now();
 const {KokoroTTS,env}=await import('./vendor/kokoro.js');
 env.wasmPaths=new URL('./vendor/',self.location.href).href;
 engine??=await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{
   dtype:'q8',device:'wasm',progress_callback:p=>{
     if(p.status==='progress'&&p.file.endsWith('.onnx'))postMessage({note:`正在加载模型 · ${Math.round(p.progress)}%`});
   }
 });
 const chunks=text.match(/[^.!?\n]+[.!?]*|[.!?]+/g)||[text],parts=[];
 for(let i=0;i<chunks.length;i++){
   if(!chunks[i].trim())continue;
   postMessage({note:`正在合成 · ${i+1} / ${chunks.length}`});
   parts.push((await engine.generate(chunks[i].trim(),{voice})).audio);
 }
 const gap=3600,n=parts.reduce((s,p)=>s+p.length,0)+gap*(parts.length-1);
 const buf=new ArrayBuffer(44+n*2),v=new DataView(buf);
 const tag=(p,s)=>[...s].forEach((c,i)=>v.setUint8(p+i,c.charCodeAt(0)));
 tag(0,'RIFF');v.setUint32(4,36+n*2,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,24000,true);v.setUint32(28,48000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,n*2,true);
 let at=44;for(const p of parts){for(const x of p){v.setInt16(at,Math.max(-1,Math.min(1,x))*32767,true);at+=2}at+=gap*2}
 postMessage({wav:new Blob([buf],{type:'audio/wav'}),seconds:((performance.now()-start)/1000).toFixed(1)});
 }catch(e){postMessage({error:e.message||String(e)})}
};
