/* Port of PC 1.0.4 color_difference.py and roi_analysis.py. No image decoder or I/O. */
(function(root){
'use strict';
const VERSION='iphone-1.0.0-pc1.0.4';
const DEFAULTS=Object.freeze({threshold:.5,border_fraction:.05,min_side:20,min_pixels:256,min_valid_fraction:.7,clip_low:2,clip_high:253,max_clip_fraction:.1,outlier_floor_lab:3,outlier_mad_multiplier:3.5,max_spread_p90_lab:4,max_gradient_lab:3});
function rgbToXYZ(rgb){const v=rgb.map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});return [.4124564*v[0]+.3575761*v[1]+.1804375*v[2],.2126729*v[0]+.7151522*v[1]+.0721750*v[2],.0193339*v[0]+.1191920*v[1]+.9503041*v[2]];}
function xyzToLab(xyz){const d=6/29,f=xyz.map((x,i)=>{x/=[.95047,1,1.08883][i];return x>d**3?Math.cbrt(x):x/(3*d*d)+4/29;});return [116*f[1]-16,500*(f[0]-f[1]),200*(f[1]-f[2])];}
const rgbToLab=rgb=>xyzToLab(rgbToXYZ(rgb));
function deltaE00(lab1,lab2){let [L1,a1,b1]=lab1,[L2,a2,b2]=lab2;if(![L1,a1,b1,L2,a2,b2].every(Number.isFinite))throw Error('Lab値が不正です');
let c1=Math.hypot(a1,b1),c2=Math.hypot(a2,b2),c=(c1+c2)/2,g=.5*(1-Math.sqrt(c**7/(c**7+25**7)));a1*=1+g;a2*=1+g;c1=Math.hypot(a1,b1);c2=Math.hypot(a2,b2);
const deg=x=>x*180/Math.PI,rad=x=>x*Math.PI/180,cos=x=>Math.cos(rad(x));
let h1=c1?(deg(Math.atan2(b1,a1))+360)%360:0,h2=c2?(deg(Math.atan2(b2,a2))+360)%360:0,dl=L2-L1,dc=c2-c1,dh=h2-h1;
if(c1*c2===0)dh=0;else if(dh>180)dh-=360;else if(dh< -180)dh+=360;
dh=2*Math.sqrt(c1*c2)*Math.sin(rad(dh/2));const l=(L1+L2)/2;c=(c1+c2)/2;let h;
if(c1*c2===0)h=h1+h2;else if(Math.abs(h1-h2)<=180)h=(h1+h2)/2;else if(h1+h2<360)h=(h1+h2+360)/2;else h=(h1+h2-360)/2;
const t=1-.17*cos(h-30)+.24*cos(2*h)+.32*cos(3*h+6)-.20*cos(4*h-63),sl=1+.015*(l-50)**2/Math.sqrt(20+(l-50)**2),sc=1+.045*c,sh=1+.015*c*t,rt=-2*Math.sqrt(c**7/(c**7+25**7))*Math.sin(rad(60*Math.exp(-(((h-275)/25)**2))));
return Math.sqrt(Math.max(0,(dl/sl)**2+(dc/sc)**2+(dh/sh)**2+rt*(dc/sc)*(dh/sh)));}
function quantile(values,q){if(!values.length)return null;const a=Float64Array.from(values).sort(),p=(a.length-1)*q,i=Math.floor(p);return a[i]+(a[Math.ceil(p)]-a[i])*(p-i);}
const median=a=>quantile(a,.5),distance=(a,b)=>Math.sqrt(a.reduce((s,x,i)=>s+(x-b[i])**2,0));
function validateSettings(s){const keys=Object.keys(DEFAULTS);if(keys.some(k=>typeof s[k]!=='number'||!Number.isFinite(s[k])))throw Error('設定値が不正です');if(!(s.threshold>=0&&s.threshold<=100&&s.border_fraction>=0&&s.border_fraction<.4&&s.min_side>=2&&s.min_pixels>=1&&s.min_valid_fraction>0&&s.min_valid_fraction<=1&&s.max_clip_fraction>=0&&s.max_clip_fraction<1&&s.clip_low>=0&&s.clip_low<s.clip_high&&s.clip_high<=255&&keys.slice(-4).every(k=>s[k]>0)))throw Error('設定値が範囲外です');}
function validateROI(r,width,height){if(!Array.isArray(r)||r.length!==4||!r.every(Number.isInteger)||r[0]<0||r[1]<0||r[2]<=0||r[3]<=0||r[0]+r[2]>width||r[1]+r[3]>height)throw Error('測定領域が不正・画像範囲外です');}
const overlaps=(a,b)=>Math.max(a[0],b[0])<Math.min(a[0]+a[2],b[0]+b[2])&&Math.max(a[1],b[1])<Math.min(a[1]+a[3],b[1]+b[3]);
function gate(a,id,label,value,threshold,op,pass,severity='error'){a.gates.push({id,label,value,threshold,operator:op,pass,severity});}
function analyzeRegion(region,s,force=false){
const {data,width:w,height:h}=region;
if(!data||data.length!==w*h*4)throw Error('RGBA画素数が一致しません');
const a={roi:region.roi,roi_pixels:w*h,interior_pixels:0,border_pixels:0,effective_pixels:0,excluded_pixels:0,excluded_fraction:null,clipping_pixels:0,channel_endpoint_pixels:0,transparent_pixels:0,outlier_pixels:0,spread_p90_lab:null,gradient_lab:null,quadrant_labs:[],gates:[],rgb:null,xyz:null,lab:null,reference_basis:null,legacy_available:false};
gate(a,'min_side','ROI最小辺',Math.min(w,h),s.min_side,'>=',Math.min(w,h)>=s.min_side);
const bx=Math.max(1,Math.ceil(w*s.border_fraction)),by=Math.max(1,Math.ceil(h*s.border_fraction)),ww=w-2*bx,hh=h-2*by;
gate(a,'interior','外周除外後の領域',Math.max(0,ww)*Math.max(0,hh),1,'>=',ww>0&&hh>0);
if(ww<=0||hh<=0)return a;
const n=ww*hh;a.interior_pixels=n;a.border_pixels=w*h-n;
const rgb=new Uint8Array(n*3),labs=new Float64Array(n*3),eligible=new Uint8Array(n),valid=new Uint8Array(n);
const channels=[[],[],[]],opaqueChannels=[[],[],[]];let high=0,low=0;
for(let y=0;y<hh;y++)for(let x=0;x<ww;x++){
 const i=y*ww+x,p=((y+by)*w+x+bx)*4,r=[data[p],data[p+1],data[p+2]],alpha=data[p+3];rgb.set(r,i*3);
 const hi=r.every(v=>v>=s.clip_high),lo=r.every(v=>v<=s.clip_low);high+=+hi;low+=+lo;a.clipping_pixels+=+(hi||lo);a.channel_endpoint_pixels+=+r.some(v=>v<=s.clip_low||v>=s.clip_high);a.transparent_pixels+=+(alpha!==255);
 if(alpha===255)r.forEach((v,j)=>opaqueChannels[j].push(v));
 if(alpha===255&&!hi&&!lo){eligible[i]=1;const lab=rgbToLab(r);labs.set(lab,i*3);lab.forEach((v,j)=>channels[j].push(v));}
}
a.high_fraction=high/n;a.low_fraction=low/n;a.channel_endpoint_fraction=a.channel_endpoint_pixels/n;
gate(a,'clipping','ほぼ白・ほぼ黒の画素率',a.clipping_pixels/n,s.max_clip_fraction,'<=',a.clipping_pixels/n<=s.max_clip_fraction);
const eligibleCount=channels[0].length;a.eligible_pixels=eligibleCount;
gate(a,'eligible','外れ値除外前の有効画素',eligibleCount,s.min_pixels,'>=',eligibleCount>=s.min_pixels);
const distances=[];let center=null;
if(eligibleCount){center=channels.map(median);for(let i=0;i<n;i++)if(eligible[i])distances.push(distance(Array.from(labs.subarray(i*3,i*3+3)),center));
 a.spread_p90_lab=quantile(distances,.9);const med=median(distances),mad=median(distances.map(v=>Math.abs(v-med)));a.outlier_limit=Math.max(s.outlier_floor_lab,med+s.outlier_mad_multiplier*1.4826*mad);
 let j=0;for(let i=0;i<n;i++)if(eligible[i]){if(distances[j++]<=a.outlier_limit)valid[i]=1;else a.outlier_pixels++;}
 gate(a,'spread','画素ばらつきP90 ΔE76（診断のみ）',a.spread_p90_lab,s.max_spread_p90_lab,'<=',a.spread_p90_lab<=s.max_spread_p90_lab,'diagnostic');
}
const vc=[[],[],[]],ec=[[],[],[]];for(let i=0;i<n;i++){for(let j=0;j<3;j++){if(valid[i])vc[j].push(rgb[i*3+j]);if(eligible[i])ec[j].push(rgb[i*3+j]);}}
a.effective_pixels=vc[0].length;a.excluded_pixels=n-a.effective_pixels;a.excluded_fraction=a.excluded_pixels/n;
gate(a,'effective','外れ値除外後の有効画素',a.effective_pixels,s.min_pixels,'>=',a.effective_pixels>=s.min_pixels);
gate(a,'valid_fraction','有効画素率',a.effective_pixels/n,s.min_valid_fraction,'>=',a.effective_pixels/n>=s.min_valid_fraction);
const mx=Math.floor(ww/2),my=Math.floor(hh/2),bounds=[[0,0,mx,my],[mx,0,ww,my],[0,my,mx,hh],[mx,my,ww,hh]];
bounds.forEach(([x0,y0,x1,y1],q)=>{const c=[[],[],[]];for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=y*ww+x;if(eligible[i])for(let j=0;j<3;j++)c[j].push(rgb[i*3+j]);}const min=Math.max(4,(x1-x0)*(y1-y0)*.5);gate(a,'quadrant_'+q,'四分割 '+(q+1)+' 有効画素',c[0].length,min,'>=',c[0].length>=min);a.quadrant_labs.push(c[0].length?rgbToLab(c.map(median)):null);});
if(a.quadrant_labs.every(Boolean)){a.gradient_lab=Math.max(...a.quadrant_labs.flatMap(x=>a.quadrant_labs.map(y=>distance(x,y))));gate(a,'gradient','四分割代表色の最大差 ΔE76',a.gradient_lab,s.max_gradient_lab,'<=',a.gradient_lab<=s.max_gradient_lab);}
// PC 1.0.4 returns representative colors on gradient failure, but not earlier failures.
a.legacy_available=a.gates.every(g=>g.severity!=='error'||g.id==='gradient'||g.pass);
let chosen=null;
if(a.legacy_available||force){if(vc[0].length){chosen=vc;a.reference_basis='外れ値除外後RGB中央値';}else if(force&&ec[0].length){chosen=ec;a.reference_basis='強制：外れ値除外前RGB中央値';}else if(force&&opaqueChannels[0].length){chosen=opaqueChannels;a.reference_basis='強制：白黒クリップを含む不透明画素RGB中央値';}}
if(chosen){a.rgb=chosen.map(median);a.xyz=rgbToXYZ(a.rgb);a.lab=xyzToLab(a.xyz);}
return a;
}
function compareRegions(regions,s=DEFAULTS,force=false){const result={version:VERSION,settings:{...s},status:'判定不能',reasons:[],warnings:[],gates:[],delta_e_00:null,delta_lab:null,reference_only:false,forced:!!force};
try{validateSettings(s);if(!Array.isArray(regions)||regions.length!==2)throw Error('2つのROIが必要です');
for(const r of regions){validateROI(r.roi,r.imageWidth,r.imageHeight);if(r.width!==r.roi[2]||r.height!==r.roi[3])throw Error('ROI座標と画素配列の寸法が一致しません');}
const overlap=overlaps(regions[0].roi,regions[1].roi);result.gates.push({id:'overlap',label:'ROI重複',value:overlap,threshold:false,operator:'==',pass:!overlap,severity:'error'});
if(overlap){result.reasons.push('標準側と今回品側のROIが重複しています');if(!force)return result;}
regions.forEach((r,i)=>{const a=analyzeRegion(r,s,force),key=i?'product':'standard',label=i?'今回品':'標準側';result[key]=a;for(const g of a.gates){if(!g.pass&&g.severity==='error')result.reasons.push(`${label}：${g.label} ${g.value}（条件 ${g.operator} ${g.threshold}）`);if(!g.pass&&g.severity==='diagnostic')result.warnings.push(`${label}：画素ばらつきは診断値です。単独では停止しません。`);}if(a.channel_endpoint_fraction>s.max_clip_fraction)result.warnings.push(label+'：RGBの一部成分が端値です。元画像・撮影時の情報欠落は判別できません。');});
if(result.standard.lab&&result.product.lab){result.delta_lab=result.product.lab.map((v,i)=>v-result.standard.lab[i]);result.delta_e_00=deltaE00(result.standard.lab,result.product.lab);result.reference_only=!!result.reasons.length;result.status=result.reasons.length?'判定不能':result.delta_e_00<=s.threshold?'出荷可':'出荷不可';}
}catch(e){result.reasons.push(e.message);result.status='判定不能';}return result;}
function compareImage(image,rois,s=DEFAULTS,force=false){try{validateSettings(s);if(!rois||rois.length!==2)throw Error('2つのROIが必要です');const regions=rois.map(r=>{validateROI(r,image.width,image.height);const [x,y,w,h]=r,data=new Uint8ClampedArray(w*h*4);for(let j=0;j<h;j++)data.set(image.data.subarray(((y+j)*image.width+x)*4,((y+j)*image.width+x+w)*4),j*w*4);return {data,width:w,height:h,roi:r,imageWidth:image.width,imageHeight:image.height};});return compareRegions(regions,s,force);}catch(e){return {status:'判定不能',reasons:[e.message],delta_e_00:null,reference_only:false};}}
const api={VERSION,DEFAULTS,rgbToXYZ,xyzToLab,rgbToLab,deltaE00,quantile,validateSettings,validateROI,analyzeRegion,compareRegions,compareImage};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ColorCore=api;
})(typeof self!=='undefined'?self:globalThis);
