'use strict';
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{
  const n=document.createElement(tag);
  if(text!=null)n.textContent=text;
  if(cls)n.className=cls;
  return n;
};
const limit=(n,min,max)=>Math.max(min,Math.min(max,n));
const emptySlot=()=>({file:null,rois:[null,null]});
let slots={focus:emptySlot(),defocus:emptySlot()},slot='focus',sample=true,same=false;
let image=null,rois=[null,null],target=0,drag=null,job=null,result=null,busy=false;
let threshold=.5,locked=false,confirmed=false,pending='library',force=false,kind=$('kind').value;
let noticeTimer,measureTimer,session=0;
const checks={camera:false,library:false,measured:false};
const ready=()=>Offline.status.ready && !navigator.onLine;
const allowed=()=>ready() && confirmed && locked;
const label=n=>n?'B':'A';
const controls=['take','choose','settings','limits','restore','demo','example','expand','adjust','erase'];
const format=n=>Number.isFinite(n)?n.toFixed(6):'—';
const signed=n=>(n>0?'+':'')+n.toFixed(2);
const tolerance=()=>String(Number(threshold.toFixed(2))===threshold?threshold.toFixed(2):threshold);
const code=rgb=>rgb?'#'+rgb.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('').toUpperCase():'';
function notice(text){
  clearTimeout(noticeTimer);
  $('notice').hidden=false;
  $('notice').textContent=text;
  noticeTimer=setTimeout(()=>$('notice').hidden=true,5500);
}

function connection(){
  const {ready:saved,waiting,error,offlineStart}=Offline.status;
  const offline=!navigator.onLine;
  $('connection').classList.toggle('ready',saved);
  $('connection').querySelector('span').textContent=saved?(offline?'オフライン':'保存済み'):waiting?'保存中':'保存を確認';
  $('cacheStep').classList.toggle('done',saved);
  $('netStep').classList.toggle('done',offline);
  $('cacheMessage').textContent=saved?'オフライン用の保存が完了しました。':waiting?'初回の保存中です。このままお待ちください。':error;
  $('retry').hidden=waiting || saved || offline;
  $('netMessage').textContent=offline?'現在オフラインです。':'まだオンラインです。通信を切ってこの画面に戻ってください。';
  $('confirm').disabled=!ready();
  $('continue').disabled=!ready()||!$('confirm').checked;
  $('continue').textContent=(locked?'':'許容値 '+tolerance()+' で固定して')+
    ({camera:'撮影する',library:'写真を選ぶ',restore:'復元する',resume:'測定を再開',check:'準備を完了'})[pending];
  $('editLimit').hidden=locked;
  $('checks').replaceChildren();
  for(const [name,ok] of [
    ['アプリの保存',saved],['オフラインで起動',offlineStart && saved],
    ['カメラから読み込み',checks.camera],['写真を選んで読み込み',checks.library],
    ['読み込んだ写真で判定',checks.measured]
  ]){
    const li=el('li',name,ok?'done':'');
    li.append(el('b',ok?'確認済み':'未確認'));
    $('checks').append(li);
  }
  sync();
}
function sync(){
  for(const id of controls)$(id).disabled=busy;
  $('camera').disabled=$('library').disabled=busy||!allowed();
  $('save').disabled=busy||!allowed()||!Object.values(slots).some(s=>s.file);
  $('export').disabled=busy||!allowed()||sample||!result;
  $('adjust').disabled=$('expand').disabled=busy||!image;
  $('demo').hidden=sample;
  $('sampleTag').hidden=!sample;
  $('example').hidden=!sample;
  $('limit').textContent=tolerance();
  $('empty').hidden=!!image;
  for(const i of [0,1]){
    const btn=$('pick'+label(i));
    btn.disabled=busy||!image;
    btn.setAttribute('aria-pressed',String(target===i));
    const hex=code(result?.[i?'product':'standard']?.rgb);
    btn.querySelector('small').textContent=hex||(rois[i]?'指定済み':'未指定');
    btn.querySelector('i').style.background=hex;
  }
  $('hint').textContent=busy?'読み込み中…':!image?'写真を選んでください':
    !sample&&!allowed()?'オフラインで測定を再開してください':
    $('mode').value==='draw'?'指でドラッグして枠を描きます':
    $('mode').value==='pan'?'拡大した写真を指で動かせます':
    rois.every(Boolean)?label(target)+' の位置をタップで変更できます':
    (target?'B 比較色':'A 標準色')+' の位置をタップ';
}
function openSetup(action){
  pending=action;
  $('setupTitle').textContent=action==='check'?'オフラインの準備':'写真を使う準備';
  $('confirm').checked=confirmed && ready();
  connection();
  if(!$('setup').open)$('setup').showModal();
}
function request(action){
  if(busy)return;
  if(!allowed() || action==='check')return openSetup(action);
  if(action==='restore')return restore();
  if(action==='resume')return calculate();
  // Keep the file picker on the same synchronous user gesture, including in Safari.
  const input=$(action);
  input.value='';
  input.click();
}
$('take').onclick=()=>request('camera');
$('choose').onclick=()=>request('library');
$('connection').onclick=()=>request('check');
$('confirm').onchange=connection;
$('continue').onclick=()=>{
  if(!ready()||!$('confirm').checked)return;
  confirmed=locked=true;
  $('setup').close();
  connection();
  if(!sample)calculate();
  if(pending!=='check'&&pending!=='resume')request(pending);
};
$('retry').onclick=()=>Offline.prepare(connection,true);
$('help').onclick=()=>{connection();$('guide').showModal();};
$('test').onclick=async()=>{
  $('test').disabled=true;
  $('testMessage').textContent='検証中…';
  try{
    const count=await Imaging.verify();
    $('testMessage').textContent='合格。人工PNGの読み込みと '+count.toLocaleString('ja-JP')+' 項目の計算を確認しました。';
  }catch(e){$('testMessage').textContent='確認できませんでした。'+e.message;}
  finally{$('test').disabled=false;}
};
function network(){
  if(navigator.onLine){
    if(confirmed)session++;
    confirmed=false;
    $('confirm').checked=false;
    if(!sample){
      drag=null;
      if($('editor').classList.contains('editing'))toggleEditor(false);
      reset('通信がオンになったため、測定を停止しました。');
      const resume=el('button','オフラインで再開','wide');
      resume.onclick=()=>request('resume');
      $('live').append(resume);
    }
    if(!Offline.status.ready&&!Offline.status.waiting)Offline.prepare(connection,true);
  }
  connection();
}
window.addEventListener('online',network);
window.addEventListener('offline',network);
window.addEventListener('pageshow',network);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)network();});
navigator.serviceWorker?.addEventListener('controllerchange',()=>{
  if(!Offline.status.waiting)Offline.prepare(connection);
});

function fitPhoto(){
  const view=$('viewport');
  const max=parseFloat(getComputedStyle(view).maxHeight)||innerHeight*.47;
  const width=image?Math.min(view.clientWidth,max*image.width/image.height):view.clientWidth;
  $('sheet').style.width=(width*Number($('zoom').value))+'px';
}
window.addEventListener('resize',fitPhoto);
function reset(message){
  clearTimeout(measureTimer);
  job?.cancel();
  job=result=null;
  $('live').replaceChildren(el('p',message));
  $('metrics').replaceChildren();
  $('data').replaceChildren();
  $('detail').hidden=true;
  sync();
}
function preview(){
  const c=$('photo');
  $('zoom').value=1;
  $('ratio').textContent='1.0×';
  $('mode').value='tap';
  c.style.touchAction='none';
  fitPhoto();
  $('viewport').scrollTo(0,0);
  if(image){
    const scale=Math.min(1,1600/Math.max(image.width,image.height));
    c.width=Math.max(1,Math.round(image.width*scale));
    c.height=Math.max(1,Math.round(image.height*scale));
    c.getContext('2d').drawImage(image.canvas,0,0,c.width,c.height);
    const smaller=Math.min(image.width,image.height);
    $('size').max=Math.min(smaller,1000);
    $('size').value=limit(Math.round(smaller*.12),20,360);
  }else{
    c.width=1200;c.height=750;
  }
  $('info').textContent=sample||!image?'':(slot==='focus'?'合焦':'デフォーカス')+'  ·  '+image.meta.format+
    '  ·  '+image.width+' × '+image.height+' px  ·  sRGB';
  target=rois[0]&&!rois[1]?1:0;
  position();
  calculate();
}
function showExample(match){
  if(busy)return;
  image?.close();
  same=match;
  sample=true;
  image=Imaging.example(match);
  rois=[[302,296,126,126],[774,296,126,126]];
  preview();
}
$('example').onclick=()=>showExample(!same);
$('demo').onclick=()=>{
  if(!window.confirm('画面上の写真と測定枠を消して見本に戻ります。端末に保存した記録は残ります。'))return;
  slots={focus:emptySlot(),defocus:emptySlot()};
  slot='focus';
  showExample(false);
};
async function loadPhoto(file,source,nextSlot=slot,newSlots=slots){
  if(!allowed()||busy)return false;
  const epoch=session;
  busy=true;
  sync();
  let decoded;
  try{
    if(file)decoded=await Imaging.decode(file);
    if(!allowed()||epoch!==session)throw Error('通信状態が変わったので読み込みを中止しました。');
    if(source){
      newSlots[nextSlot]={file,rois:[null,null]};
      checks[source]=true;
    }else if(decoded){
      for(const r of newSlots[nextSlot].rois)if(r)ColorCore.validateROI(r,decoded.width,decoded.height);
    }
    image?.close();
    image=decoded||null;
    decoded=null;
    slots=newSlots;
    slot=nextSlot;
    sample=false;
    rois=slots[slot].rois;
    preview();
    return true;
  }catch(e){
    decoded?.close();
    notice('写真を開けませんでした。'+e.message);
    return false;
  }finally{
    busy=false;
    connection();
  }
}
for(const id of ['camera','library'])$(id).onchange=e=>{
  const file=e.target.files?.[0];
  e.target.value='';
  if(!allowed())return notice('通信が切れていることを確認し、もう一度お試しください。');
  if(file)loadPhoto(file,id);
};

function position(){
  rois.forEach((r,i)=>{
    const mark=$('mark'+label(i));
    mark.hidden=!r||!image;
    if(mark.hidden)return;
    const [x,y,w,h]=r;
    Object.assign(mark.style,{left:x/image.width*100+'%',top:y/image.height*100+'%',
      width:w/image.width*100+'%',height:h/image.height*100+'%'});
    mark.classList.toggle('below',y/image.height*$('sheet').clientHeight<32);
  });
  const r=rois[target];
  ['x','y','w','h'].forEach((id,i)=>$(id).value=r?r[i]:'');
  if(r&&r[2]===r[3])$('size').value=r[2];
  $('length').textContent=$('size').value+' px';
  sync();
}
function square(x,y,size=Number($('size').value)){
  return [limit(Math.round(x-size/2),0,image.width-size),limit(Math.round(y-size/2),0,image.height-size),size,size];
}
function point(e){
  const rect=$('photo').getBoundingClientRect();
  return [limit(Math.round((e.clientX-rect.left)*image.width/rect.width),0,image.width-1),
          limit(Math.round((e.clientY-rect.top)*image.height/rect.height),0,image.height-1)];
}
for(const i of [0,1])$('pick'+label(i)).onclick=()=>{
  target=i; position();
};
function setFrame(r,advance=false){
  rois[target]=r;
  if(advance&&!rois[1-target])target=1-target;
  $('adjustError').textContent='';
  position();
  calculate();
}
function move(e){
  if(!drag||e.pointerId!==drag.id)return;
  const [x,y]=point(e);
  const {start:[x0,y0],rect:r,mode}=drag;
  if(mode==='draw'){
    rois[target]=[Math.min(x,x0),Math.min(y,y0),Math.abs(x-x0)+1,Math.abs(y-y0)+1];
  }else if(r){
    rois[target]=[limit(r[0]+x-x0,0,image.width-r[2]),limit(r[1]+y-y0,0,image.height-r[3]),r[2],r[3]];
  }else rois[target]=square(x,y);
  position();
}
$('photo').onpointerdown=e=>{
  if(!image||busy||drag||!e.isPrimary||$('mode').value==='pan')return;
  if(!sample&&!allowed())return openSetup('resume');
  e.preventDefault();
  const [x,y]=point(e);
  const mode=$('mode').value;
  const hit=rois.findIndex(r=>r && x>=r[0]&&y>=r[1]&&x<r[0]+r[2]&&y<r[1]+r[3]);
  if(mode==='tap' && hit!==-1 && rois.every(Boolean))target=hit;
  drag={id:e.pointerId,mode,start:[x,y],before:rois[target],rect:hit===target?rois[target]:null};
  $('photo').setPointerCapture(e.pointerId);
  reset('位置を調整しています。');
  move(e);
};
$('photo').onpointermove=move;
$('photo').onpointerup=e=>{
  if(!drag||e.pointerId!==drag.id)return;
  move(e);
  drag=null;
  setFrame(rois[target],true);
};
$('photo').onpointercancel=$('photo').onlostpointercapture=e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const restore=drag.before;
  drag=null;
  setFrame(restore);
};
function toggleEditor(open){
  $('editor').classList.toggle('editing',open);
  $('adjustments').hidden=!open;
  $('adjustError').textContent='';
  $('mode').value='tap';
  $('photo').style.touchAction='none';
  $('zoom').value=1;
  $('ratio').textContent='1.0×';
  fitPhoto();
  $('viewport').scrollTo(0,0);
  position();
}
$('expand').onclick=$('adjust').onclick=()=>{
  if(!sample&&!allowed())return openSetup('resume');
  toggleEditor(true);
};
$('finish').onclick=()=>toggleEditor(false);
$('clear').onclick=()=>{
  rois[0]=rois[1]=null;
  target=0;
  position();
  calculate();
};
$('apply').onclick=()=>{
  try{
    const r=['x','y','w','h'].map(id=>$(id).valueAsNumber);
    ColorCore.validateROI(r,image.width,image.height);
    if(r[2]*r[3]>1000000)throw Error('枠を100万画素以内にしてください。');
    setFrame(r,true);
  }catch(e){$('adjustError').textContent=e.message;}
};
$('size').oninput=()=>{
  const r=rois[target];
  $('length').textContent=$('size').value+' px';
  if(r)setFrame(square(r[0]+r[2]/2,r[1]+r[3]/2));
};
$('mode').onchange=()=>{
  $('photo').style.touchAction=$('mode').value==='pan'?'auto':'none';
  sync();
};
$('zoom').oninput=()=>{
  const n=Number($('zoom').value);
  $('ratio').textContent=Number(n.toFixed(2))+'×';
  fitPhoto();
  const r=rois[target];
  const box=$('viewport'),sheet=$('sheet');
  box.scrollTo((r?(r[0]+r[2]/2)/image.width:.5)*sheet.clientWidth-box.clientWidth/2,
               (r?(r[1]+r[3]/2)/image.height:.5)*sheet.clientHeight-box.clientHeight/2);
  position();
};

function calculate(){
  reset(image?'AとBの2か所を指定してください。':'写真を選ぶと判定を始められます。');
  if(!image||!rois.every(Boolean))return;
  if(!sample&&!allowed()){
    reset('オフラインの準備が必要です。');
    return;
  }
  $('live').textContent='色差を計算中…';
  measureTimer=setTimeout(async()=>{
    let current;
    try{
      current=job=Imaging.measure(image,rois,threshold,force);
      const r=await current.promise;
      if(current!==job||(!sample&&!allowed()))return;
      const valid=r.status!=='判定不能';
      if(valid&&!sample)checks.measured=true;
      result={...r,status:valid?(r.status==='出荷可'?'許容範囲内':'許容範囲外'):'判定不能',
              recordedAt:new Date().toISOString(),image:image.meta,slot,measurementKind:kind,
              rois:rois.map(r=>r.slice())};
      render(result);
    }catch(e){
      if(!current||current===job)reset(e.message);
    }finally{
      current?.cancel();
      if(current===job)job=null;
      sync();
    }
  },100);
}
function explain(r){
  if(r.gates.some(g=>g.id==='overlap'&&!g.pass))return 'AとBが重なっています。枠を離してください。';
  const reasons=[];
  for(const key of ['standard','product']){
    const a=r[key];
    if(!a)continue;
    const name=key==='standard'?'A':'B';
    const fails=id=>a.gates.some(g=>g.id===id&&!g.pass);
    if(fails('min_side')||fails('eligible')&&a.interior_pixels<256)reasons.push(name+' の枠をもう少し広げてください。');
    else if(fails('clipping'))reasons.push(name+' に白飛びか黒つぶれがあります。光の当たり方を変えてください。');
    else if(fails('gradient'))reasons.push(name+' に色ムラがあります。影や境目を避けてください。');
    else if(a.gates.some(g=>!g.pass&&g.severity==='error'))reasons.push(name+' の有効な画素が不足しています。均一な面を選んでください。');
  }
  return reasons.join(' ')||r.reasons.join(' ');
}
function table(rows){
  const t=el('table');
  for(const [key,value] of rows){
    const row=el('tr');
    const valueText=Array.isArray(value)?value.map(format).join(' / '):String(value??'—');
    row.append(el('th',key),el('td',valueText));
    t.append(row);
  }
  return t;
}
function render(r){
  const failed=r.status==='判定不能',pass=r.status==='許容範囲内';
  const row=el('div',null,'row');
  const score=r.delta_e_00;
  const number=el('strong',score==null?'—':score.toFixed(2),'value');
  const badge=el('span',null,'verdict '+(failed?'':pass?'in':'out'));
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use=document.createElementNS(icon.namespaceURI,'use');
  use.setAttribute('href',pass?'#i-check':'#i-warn');
  icon.append(use);
  badge.append(icon,r.status);
  row.append(number,el('small',failed&&score!=null?'参考 ΔE00':'ΔE00'),badge);
  const out=$('live');
  out.replaceChildren(row);
  if(failed)out.append(el('p',explain(r)));
  if(!failed){
    const [l,a,b]=r.delta_lab;
    const axes=[['暗い','明るい',l,'ΔL*'],['緑','赤',a,'Δa*'],['青','黄',b,'Δb*']];
    const changes=[];
    if(+Math.abs(l).toFixed(2))changes.push(l>0?'明るい':'暗い');
    if(Math.abs(a)>=Math.abs(b)){
      if(+Math.abs(a).toFixed(2))changes.push(a>0?'赤寄り':'緑寄り');
    }else if(+Math.abs(b).toFixed(2))changes.push(b>0?'黄寄り':'青寄り');
    const summary=changes.length?'BはAより'+changes.map((s,i)=>i<changes.length-1&&s.endsWith('い')?s.slice(0,-1)+'く':s).join('、')+'です。':
      score===0?'AとBの代表色は同じです。':'AとBの色差はごくわずかです。';
    out.append(el('p',summary));
    for(const [left,right,n,axis] of axes){
      const line=el('div',null,'axis');
      line.setAttribute('aria-label',axis+' '+signed(n));
      const track=el('i'),point=el('em');
      point.style.left=limit(50+n*5,0,100)+'%';
      track.append(point);
      line.append(el('span',left),track,el('span',right),el('b',signed(n)));
      $('metrics').append(line);
    }
    if(Number(score.toFixed(2))===Number(threshold.toFixed(2)) && score!==threshold){
      out.append(el('p','判定には丸める前の色差 '+format(score)+' を使用しました。'));
    }
  }
  if(r.warnings.length)out.append(el('p','画素に関する注意があります。詳細を確認してください。'));
  const data=$('data');
  data.append(table([['色差 ΔE00',format(score)],['許容値',tolerance()],['ΔL* / Δa* / Δb*',r.delta_lab]]));
  data.append(el('p','差はBからAを引いた値です。目盛りは中央が0、両端が±10で、範囲を超える値は端に表示します。'));
  for(const str of [...r.reasons,...r.warnings])data.append(el('p',str));
  for(const [key,title] of [['standard','A　標準色'],['product','B　比較色']]){
    const a=r[key];
    if(!a)continue;
    data.append(el('h3',title),table([
      ['RGB',a.rgb?.join(', ')],['Lab',a.lab],['XYZ',a.xyz],['左, 上, 幅, 高さ',a.roi.join(', ')],
      ['有効画素 / 内側',a.effective_pixels+' / '+a.interior_pixels],
      ['除外率',a.excluded_fraction==null?'—':(100*a.excluded_fraction).toFixed(2)+'%'],
      ['外れ値',a.outlier_pixels],['白黒クリップ',a.clipping_pixels],['透明・半透明',a.transparent_pixels],
      ['画素のばらつき P90',format(a.spread_p90_lab)],['四分割 最大差',format(a.gradient_lab)],['計算対象',a.reference_basis]
    ]));
    const sub=el('details');
    sub.append(el('summary',title+' の品質条件'),table(a.gates.map(g=>[g.label,
      (g.pass?'○ ':g.severity==='diagnostic'?'参考 ':'× ')+Number(g.value.toFixed(6))+' '+g.operator+' '+g.threshold])));
    data.append(sub);
  }
  $('detail').hidden=false;
}

function options(){
  $('threshold').value=tolerance();
  $('threshold').disabled=locked;
  $('lockText').textContent=locked?'測定中は固定です。変更するには、必要な結果を保存してアプリを再読み込みしてください。':
    '既定は0.50です。初めて写真を使うときに固定されます。';
  $('slot').value=slot;
  $('kind').value=kind;
  $('force').checked=force;
  $('optionsError').textContent='';
  $('options').showModal();
}
$('settings').onclick=$('limits').onclick=options;
$('editLimit').onclick=options;
$('accept').onclick=async()=>{
  const value=$('threshold').valueAsNumber;
  if(!locked&&(!Number.isFinite(value)||value<0||value>100)){
    $('optionsError').textContent='許容値は0～100で指定してください。';
    return;
  }
  const next=$('slot').value;
  if(!sample&&next!==slot&&!allowed()){
    $('optionsError').textContent='オフラインで測定を再開してから切り替えてください。';
    return;
  }
  if(!locked)threshold=value;
  kind=$('kind').value;
  force=$('force').checked;
  $('options').close();
  connection();
  if(!sample&&next!==slot){
    const loaded=await loadPhoto(slots[next].file,null,next);
    if(loaded)return;
  }else slot=next;
  if(sample||allowed())calculate();
};

function database(action,value){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('iro-tone-v2',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('photos');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('photos',action==='get'?'readonly':'readwrite');
      const store=tx.objectStore('photos');
      const req=action==='put'?store.put(value,'pair'):store[action]('pair');
      tx.oncomplete=()=>{db.close();resolve(req.result);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}
$('save').onclick=async()=>{
  if(!allowed()||busy||sample||!window.confirm('このアプリの保存記録1組を上書きしますか？'))return;
  const epoch=session;
  busy=true;
  sync();
  try{
    const records={};
    for(const [id,s] of Object.entries(slots)){
      if(s.file)records[id]={bytes:await s.file.arrayBuffer(),type:s.file.type,rois:s.rois};
    }
    if(epoch!==session||!allowed())throw Error('通信状態が変わりました。');
    await database('put',{records,slot,kind,result,threshold});
    notice('写真と枠を端末内に保存しました。');
  }catch(e){notice('保存できませんでした。'+e.message);}
  finally{busy=false;sync();}
};
async function restore(){
  if(!allowed()||busy)return;
  if(!sample&&!window.confirm('現在の写真を保存済みの写真に置き換えますか？'))return;
  const epoch=session;
  busy=true;
  sync();
  try{
    const v=await database('get');
    if(!v)return notice('保存記録がありません。');
    if(!allowed()||epoch!==session)return;
    const next={focus:emptySlot(),defocus:emptySlot()};
    for(const [id,s] of Object.entries(v.records)){
      next[id]={file:new File([s.bytes],'local',{type:s.type}),rois:s.rois};
    }
    const active=next[v.slot]?.file?v.slot:Object.keys(v.records)[0];
    busy=false;
    if(await loadPhoto(next[active].file,null,active,next)){
      kind=v.kind;
      notice('写真を復元しました。現在の許容値 '+tolerance()+' で再計算します。');
    }
  }catch(e){notice('復元できませんでした。'+e.message);}
  finally{busy=false;sync();}
}
$('restore').onclick=()=>request('restore');
$('erase').onclick=async()=>{
  if(!window.confirm('このアプリが端末に保存した1組を削除しますか？ 画面上の写真は残ります。'))return;
  try{await database('delete');notice('端末内の記録を削除しました。');}
  catch(e){notice('削除できませんでした。'+e.message);}
};
$('export').onclick=()=>{
  if(!result||!allowed()||sample)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
  const link=el('a');
  link.href=url;
  link.download='tone-'+Date.now()+'.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
};
showExample(false);
Offline.prepare(connection);
