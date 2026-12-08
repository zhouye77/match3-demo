// 项目发起与策划：昼夜（zhouye5277@gmail.com）
export const names = ['赤海星','扇贝','海马','水母','龙虾','神仙鱼','海扇','海龟','鹦鹉螺'];
export const levels = [
  {name:'浅湾拾贝',en:'Sunlit Shoal',depth:'12',difficulty:'入门',seed:19073,kinds:7, pattern:2,
   layers:[['11111','11111','11111','11111'],['1111','1001','1111']]},
  {name:'珊瑚回廊',en:'Coral Passage',depth:'68',difficulty:'进阶',seed:80281,kinds:8,pattern:3,
   layers:[['11111','11111','11111','11111','11111'],['1111','1111','1111','1111'],['101','111','101']]},
  {name:'深蓝回声',en:'Midnight Drift',depth:'240',difficulty:'挑战',seed:169391,kinds:9,pattern:4,
   layers:[['111111','111111','111111','111111','111111'],['11111','11111','11111','11111'],['1111','1111','1111'],['111','111'],['1']]}
];
function rng(seed) {
  return () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
}
function mix(list,rand) {
  for(let i=list.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[list[i],list[j]]=[list[j],list[i]];}
  return list;
}
function geometry(level) {
  const tiles=[];
  level.layers.forEach((rows,z)=>rows.forEach((row,iy)=>[...row].forEach((c,ix)=>{
    if(c==='1') tiles.push({id:tiles.length,x:ix-(row.length-1)/2,y:iy-(rows.length-1)/2,z});
  })));
  for(const t of tiles) t.above=tiles.filter(u=>u.z>t.z&&Math.abs(u.x-t.x)<.98&&Math.abs(u.y-t.y)<.98).map(u=>u.id);
  return tiles;
}
function openOrder(tiles,rand) {
  const left=new Set(tiles.map(t=>t.id)),order=[];
  while(left.size){const free=tiles.filter(t=>left.has(t.id)&&!t.above.some(id=>left.has(id)));
    const next=free[Math.floor(rand()*free.length)].id;order.push(next);left.delete(next);}
  return order;
}
// Interleave complete sets along a verified legal removal order. Each window
// empties the tray. Even the four-species pattern holds at most six unmatched.
const motifs=[[],[0,0,0],[0,1,0,1,0,1],[0,1,2,1,0,2,0,2,1],[0,1,2,3,0,1,0,2,3,1,2,3]];
export function blueprint(index) {
  const level=levels[index],tiles=geometry(level),rand=rng(level.seed),solution=openOrder(tiles,rand);
  const groups=[];while(groups.length<tiles.length/3) groups.push(...mix(Array.from({length:level.kinds},(_,i)=>i),rand));
  groups.length=tiles.length/3;
  let at=0;
  while(groups.length){
    const group=groups.splice(0,level.pattern);
    for(const i of motifs[group.length]) tiles[solution[at++]].kind=group[i];
  }
  return {tiles,solution};
}
export function newGame(level) {
  const {tiles}=blueprint(level);
  return {version:1,level,kinds:tiles.map(t=>t.kind),zones:tiles.map(()=>'board'),tray:[],reserve:[],matched:0,
    tools:{undo:1,move:1,shuffle:1},previous:null,status:'playing',turn:0};
}
export function available(s,t){return s.zones[t.id]==='board'&&!t.above.some(id=>s.zones[id]==='board');}
function snapshot(s) {return {zones:[...s.zones],tray:[...s.tray],reserve:[...s.reserve],matched:s.matched};}
export function pick(s,tiles,id) {
  const t=tiles[id]; if(s.status!=='playing'||!t||!(s.zones[id]==='reserve'||available(s,t)))return null;
  s.previous=snapshot(s);s.turn++;
  s.reserve=s.reserve.filter(x=>x!==id);
  let pos=s.tray.length;
  for(let i=0;i<s.tray.length;i++)if(s.kinds[s.tray[i]]===s.kinds[id])pos=i+1;
  s.tray.splice(pos,0,id);s.zones[id]='tray';
  const beforeClear=[...s.tray],matched=s.tray.filter(x=>s.kinds[x]===s.kinds[id]);
  if(matched.length===3){
    for(const x of matched)s.zones[x]='done';
    s.tray=s.tray.filter(x=>!matched.includes(x));s.matched+=3;
  }else matched.length=0;
  if(s.matched===tiles.length)s.status='won';else if(s.tray.length===7)s.status='lost';
  return {pos,beforeClear,matched};
}
export function canUse(s,type) {
  if(s.status!=='playing'||!s.tools[type])return false;
  if(type==='undo')return !!s.previous;
  if(type==='move')return s.tray.length>0;
  return type==='shuffle'&&new Set(s.kinds.filter((_,i)=>s.zones[i]==='board')).size>1;
}
export function useTool(s,type){
  if(!canUse(s,type))return false;
  if(type==='undo')Object.assign(s,s.previous);
  if(type==='move'){const moved=s.tray.splice(0,3);moved.forEach(id=>s.zones[id]='reserve');s.reserve.push(...moved);}
  if(type==='shuffle'){
    const ids=s.zones.flatMap((z,i)=>z==='board'?[i]:[]),old=ids.map(i=>s.kinds[i]);
    const next=mix([...old],rng(levels[s.level].seed+s.turn*57+7));
    if(next.every((k,i)=>k===old[i]))next.push(next.shift());
    ids.forEach((id,i)=>s.kinds[id]=next[i]);
  }
  s.previous=null;s.tools[type]--;s.turn++;return true;
}
export function validSave(s){
  if(!s||s.version!==1||!Number.isInteger(s.level)||!levels[s.level]||s.status!=='playing')return false;
  const n=blueprint(s.level).tiles.length;
  function consistent(v){
    if(!Array.isArray(v?.zones)||v.zones.length!==n||!Array.isArray(v.tray)||v.tray.length>6||
       !Array.isArray(v.reserve)||v.reserve.length>3||!Number.isInteger(v.matched)||v.matched%3!==0)return false;
    return v.zones.every(z=>['board','reserve','tray','done'].includes(z))&&
      ['tray','reserve'].every(z=>new Set(v[z]).size===v[z].length&&v[z].every(id=>Number.isInteger(id)&&v.zones[id]===z)&&v.zones.filter(t=>t===z).length===v[z].length)&&
      v.zones.filter(t=>t==='done').length===v.matched;
  }
  return consistent(s)&&Array.isArray(s.kinds)&&s.kinds.length===n&&s.kinds.every(k=>Number.isInteger(k)&&k>=0&&k<levels[s.level].kinds)&&
    ['undo','move','shuffle'].every(k=>[0,1].includes(s.tools?.[k]))&&Number.isSafeInteger(s.turn)&&s.turn>=0&&(!s.previous||consistent(s.previous));
}

