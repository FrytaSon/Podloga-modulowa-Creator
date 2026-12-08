import {CONFIG} from './config.js';
export const TILE_M = CONFIG.tileCm / 100;
export function layoutDimensions(project){return project.fit==='cut'?{width:project.width,length:project.length}:{width:Math.round(project.cols*TILE_M*100)/100,length:Math.round(project.rows*TILE_M*100)/100}}
export const COLOR_IDS = CONFIG.colors.map(c=>c.id);
export const PATTERNS = [{id:'solid',name:'Jednolita'},{id:'checker',name:'Szachownica'},{id:'stripes',name:'Pasy'},{id:'border',name:'Obwódka'},{id:'track',name:'Tor / garaż'},{id:'diagonal',name:'Przekątne'},{id:'zones',name:'Dwie strefy'},{id:'cross',name:'Krzyż'}];
export const number = value => Number(String(value).trim().replace(',', '.'));
export const money = cents => (cents / 100).toLocaleString('pl-PL',{style:'currency',currency:'PLN'});
export function dimensions(width,length){
  width=number(width);length=number(length);
  if(!Number.isFinite(width)||!Number.isFinite(length)||width<.1||length<.1||width>CONFIG.maxRoomMeters||length>CONFIG.maxRoomMeters)throw Error('Wpisz wymiary od 0,10 do '+CONFIG.maxRoomMeters+' m.');
  width=Math.round(width*100)/100;length=Math.round(length*100)/100;
  return {width,length,cols:Math.ceil(width/TILE_M-1e-9),rows:Math.ceil(length/TILE_M-1e-9)};
}
export function patternColor(pattern,c,r,cols,rows,base,accent){
  const border=c===0||r===0||c===cols-1||r===rows-1;
  const center=Math.floor(cols/2);
  switch(pattern){
    case 'checker':return (c+r)%2?accent:base;
    case 'stripes':return Math.floor(c/2)%2?accent:base;
    case 'border':return border?accent:base;
    case 'track':return c===Math.max(0,center-Math.max(1,Math.floor(cols/3)))||c===Math.min(cols-1,center+Math.max(1,Math.floor(cols/3)))?accent:base;
    case 'diagonal':return (c+r)%5<2?accent:base;
    case 'zones':return c>=Math.ceil(cols/2)?accent:base;
    case 'cross':return c===center||r===Math.floor(rows/2)?accent:base;
    default:return base;
  }
}
export function createProject(width=6,length=4,pattern='track',base='black',accent='yellow'){
  const d=dimensions(width,length);
  return {version:1,fit:'full',name:'Mój projekt podłogi',...d,base,accent,pattern,reserve:0,tiles:Array.from({length:d.cols*d.rows},(_,i)=>patternColor(pattern,i%d.cols,Math.floor(i/d.cols),d.cols,d.rows,base,accent))};
}
export function validateProject(input){
  if(!input||input.version!==1)throw Error('Nieobsługiwany format projektu.');
  const d=dimensions(input.width,input.length);
  if(input.cols!==d.cols||input.rows!==d.rows||!Array.isArray(input.tiles)||input.tiles.length!==d.cols*d.rows||input.tiles.some(x=>x!==null&&!COLOR_IDS.includes(x)))throw Error('Nieprawidłowa siatka lub kolory projektu.');
  if(![0,5,10,15].includes(input.reserve))throw Error('Nieprawidłowy zapas montażowy.');
  if(input.fit!==undefined&&!['full','cut'].includes(input.fit))throw Error('Nieprawidłowy tryb dopasowania płytek.');
  const fit=input.fit??'full';
  const base=COLOR_IDS.includes(input.base)?input.base:'black',accent=COLOR_IDS.includes(input.accent)?input.accent:'yellow';
  return {...d,version:1,fit,name:typeof input.name==='string'?input.name.slice(0,80):'Mój projekt podłogi',base,accent,pattern:PATTERNS.some(x=>x.id===input.pattern)?input.pattern:'solid',reserve:input.reserve,tiles:input.tiles.slice()};
}
export function resizeProject(project,width,length,preserve=true){
  const d=dimensions(width,length);const next={...project,...d};
  next.tiles=Array.from({length:d.cols*d.rows},(_,i)=>{const c=i%d.cols,r=Math.floor(i/d.cols);return preserve&&c<project.cols&&r<project.rows?project.tiles[r*project.cols+c]:patternColor(project.pattern,c,r,d.cols,d.rows,project.base,project.accent)});
  return next;
}
export function applyPattern(project,pattern,base,accent){
  return {...project,pattern,base,accent,tiles:project.tiles.map((value,i)=>value===null?null:patternColor(pattern,i%project.cols,Math.floor(i/project.cols),project.cols,project.rows,base,accent))};
}
export function lineCells(start,end,cols,rows){
  let [x,y]=start,[tx,ty]=end;const result=[];const dx=Math.abs(tx-x),dy=-Math.abs(ty-y);const sx=x<tx?1:-1,sy=y<ty?1:-1;let error=dx+dy;
  while(true){if(x>=0&&y>=0&&x<cols&&y<rows)result.push(y*cols+x);if(x===tx&&y===ty)break;const doubled=2*error;if(doubled>=dy){error+=dy;x+=sx}if(doubled<=dx){error+=dx;y+=sy}}
  return result;
}
export function floodFill(tiles,index,color,cols,rows){
  if(index<0||index>=tiles.length)return false;const old=tiles[index];if(old===color)return false;const stack=[index];tiles[index]=color;
  while(stack.length){const i=stack.pop(),c=i%cols,r=Math.floor(i/cols);const neighbors=[];if(c)neighbors.push(i-1);if(c<cols-1)neighbors.push(i+1);if(r)neighbors.push(i-cols);if(r<rows-1)neighbors.push(i+cols);for(const n of neighbors)if(tiles[n]===old){tiles[n]=color;stack.push(n)}}
  return true;
}
export function estimate(project){
  const layout=layoutDimensions(project);
  const counts=Object.fromEntries(COLOR_IDS.map(id=>[id,0]));let area=0,cut=0;
  project.tiles.forEach((id,i)=>{if(id===null)return;counts[id]++;const c=i%project.cols,r=Math.floor(i/project.cols);const w=Math.min(TILE_M,layout.width-c*TILE_M),h=Math.min(TILE_M,layout.length-r*TILE_M);area+=w*h;if(w<TILE_M-1e-8||h<TILE_M-1e-8)cut++});
  const active=Object.values(counts).reduce((a,b)=>a+b,0);const extra=Math.max(0,Math.ceil(active*project.reserve/100-1e-9));const reserve=Object.fromEntries(COLOR_IDS.map(id=>[id,0]));
  if(active&&extra){let assigned=0;const remainders=COLOR_IDS.map(id=>{const exact=counts[id]*extra/active;reserve[id]=Math.floor(exact);assigned+=reserve[id];return {id,remainder:exact-Math.floor(exact)}}).sort((a,b)=>b.remainder-a.remainder);for(let i=0;i<extra-assigned;i++)reserve[remainders[i].id]++}
  const totalTiles=active+extra;const parcels=Math.ceil(totalTiles/CONFIG.tilesPerParcel);const tileCents=totalTiles*CONFIG.tileGrossCents;const shippingCents=parcels*CONFIG.shippingCents;
  const items=CONFIG.colors.filter(c=>counts[c.id]||reserve[c.id]).map(c=>({...c,placed:counts[c.id],reserve:reserve[c.id],quantity:counts[c.id]+reserve[c.id],cents:(counts[c.id]+reserve[c.id])*CONFIG.tileGrossCents}));
  return {active,excluded:project.tiles.length-active,extra,totalTiles,parcels,tileCents,shippingCents,totalCents:tileCents+shippingCents,netTileCents:totalTiles*CONFIG.tileNetCents,layout,area:Math.round(area*10000)/10000,roomArea:Math.round(project.width*project.length*10000)/10000,cut,items};
}
