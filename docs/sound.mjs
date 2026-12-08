// 项目发起与策划：昼夜（zhouye5277@gmail.com）
const scores={
 ui:[[0,680,.055,.18]], pick:[[0,710,.075,.27],[.038,1000,.065,.15]],
 land:[[0,370,.09,.20]], match:[[0,587,.23,.40],[.065,740,.23,.32],[.14,880,.34,.30]],
 undo:[[0,784,.14,.32],[.085,587,.20,.32]],move:[[0,392,.15,.3],[.07,523,.18,.3],[.15,659,.23,.25]],
 shuffle:[[0,370,.13,.25],[.05,554,.14,.27],[.10,415,.14,.3],[.17,740,.26,.35]],
 danger:[[0,220,.20,.25],[.18,207.65,.24,.20]], won:[[0,523,.28,.3],[.13,659,.25,.34],[.24,784,.27,.34],[.40,1046,.65,.33]],
 lost:[[0,392,.32,.25],[.17,349,.35,.26],[.38,293.66,.65,.28]]
};
export class Sound{
 constructor(prefs){this.prefs=prefs;this.hidden=false;this.voices=new Set();}
 unlock(){
   if(!this.ctx){const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
     try{this.ctx=new Audio();this.effects=this.ctx.createGain();this.effects.connect(this.ctx.destination);
       this.music=this.ctx.createGain();this.music.connect(this.ctx.destination);}catch{return;}
   }
   if(this.ctx.state!=='running')this.ctx.resume().catch(()=>{});
   if(!this.loading&&!this.buffer&&this.prefs.music)this.load();
   this.sync();
 }
 async load(){
   this.loading=true;
   try{const r=await fetch(new URL('assets/soundings.m4a',import.meta.url));if(!r.ok)throw Error();
     this.buffer=await this.ctx.decodeAudioData(await r.arrayBuffer());this.sync();}
   catch{/* The next gesture can retry an interrupted download. */}finally{this.loading=false;}
 }
 sync(){
   if(!this.ctx)return;
   this.effects.gain.value=this.prefs.fx&&!this.hidden?.55:0;
   const play=this.prefs.music&&!this.hidden;
   this.music.gain.value=play?.39:0;
   if(play&&this.buffer&&!this.loop){this.loop=this.ctx.createBufferSource();this.loop.buffer=this.buffer;this.loop.loop=true;
     this.loop.connect(this.music);this.loop.start(0,(this.offset||0)%this.buffer.duration);this.started=this.ctx.currentTime;}
   if(!play&&this.loop){this.offset=(this.offset||0)+this.ctx.currentTime-this.started;this.loop.stop();this.loop.disconnect();this.loop=null;}
 }
 visibility(hidden){this.hidden=hidden;this.sync();if(hidden)this.ctx?.suspend().catch(()=>{});else if(this.ctx)this.unlock();}
 play(name,combo=1){
   if(!this.ctx||!this.prefs.fx||this.hidden)return;
   const pitch=name==='match'?2**(Math.min(5,combo-1)*2/12):1;
   for(const [delay,freq,duration,vol] of scores[name]||[]){
     const at=this.ctx.currentTime+delay;
     for(const [ratio,loud,decay] of [[1,1,1],[2.99,.13,.58]]){
       const osc=this.ctx.createOscillator(),gain=this.ctx.createGain();osc.frequency.value=freq*pitch*ratio;
       gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(vol*loud,at+.008);
       gain.gain.exponentialRampToValueAtTime(.0001,at+duration*decay+.01);
       osc.connect(gain);gain.connect(this.effects);osc.start(at);osc.stop(at+duration+.03);osc.onended=()=>{osc.disconnect();gain.disconnect();};
     }
   }
 }
 buzz(pattern){if(this.prefs.haptic&&typeof navigator.vibrate==='function')navigator.vibrate(pattern);}
}

