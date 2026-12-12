'use strict';
// The preview is never used as a source of measurement pixels.
const Imaging = (() => {
  function surface(width,height){
    const canvas=document.createElement('canvas');
    canvas.width=width;
    canvas.height=height;
    const ctx=canvas.getContext('2d',{colorSpace:'srgb',willReadFrequently:true});
    if(!ctx) throw Error('メモリが不足しています。不要なタブを閉じ、もう一度お試しください。');
    const attr=ctx.getContextAttributes?.().colorSpace;
    const read=(x,y,w,h)=>{
      const pixels=ctx.getImageData(x,y,w,h,{colorSpace:'srgb'});
      // Some Safari releases expose the readback color space but no context attributes.
      if((attr && attr!=='srgb') || pixels.colorSpace!=='srgb'){
        throw Error('sRGBの画素を確認できません。更新したSafariでお試しください。');
      }
      return pixels;
    };
    return {canvas,ctx,read,width,height,close(){canvas.width=canvas.height=1;}};
  }

  function formatOf(buffer){
    const b=new Uint8Array(buffer), view=new DataView(buffer);
    const ascii=(start,n)=>String.fromCharCode(...b.subarray(start,start+n));
    if(b[0]===255 && b[1]===216) return 'JPEG';
    if(b[0]===137 && ascii(1,3)==='PNG' && b.length>=24){
      if(view.getUint32(16)*view.getUint32(20)>16000000) throw Error('1,600万画素までの画像を選んでください。');
      for(let p=8;p+12<=b.length;p+=12+view.getUint32(p)){
        if(ascii(p+4,4)==='acTL') throw Error('アニメーションPNGは使用できません。');
      }
      return 'PNG';
    }
    if(ascii(4,4)==='ftyp' && /heic|heix|hevc|hevx|mif1/.test(ascii(8,32))) return 'HEIC';
    throw Error('JPEG、PNG、またはSafariで読み込めるHEICを選んでください。RAWは使用できません。');
  }

  async function decode(file){
    if(file.size>40*1024*1024) throw Error('40 MiB以下の写真を選んでください。');
    const bytes=await file.arrayBuffer(), format=formatOf(bytes);
    const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
      v=>v.toString(16).padStart(2,'0')).join('');
    const url=URL.createObjectURL(file), img=new Image();
    let d;
    try{
      await new Promise((resolve,reject)=>{
        img.onload=resolve;
        img.onerror=()=>reject(Error('この写真を読み込めません。端末内にあるJPEGまたはPNGをお試しください。'));
        img.src=url;
      });
      const width=img.naturalWidth, height=img.naturalHeight;
      if(width<20||height<20||width*height>16000000){
        throw Error('各辺20画素以上、1,600万画素以内の写真を選んでください。');
      }
      d=surface(width,height);
      d.ctx.drawImage(img,0,0);
      d.read(0,0,1,1);
      d.meta={width,height,format,colorSpace:'srgb',resized:false,bytes:file.size,sha256,
              orientation:'HTMLImageElement',decoder:'Browser managed sRGB Canvas, 8 bit'};
      return d;
    }catch(error){
      d?.close();
      throw error;
    }finally{
      URL.revokeObjectURL(url);
      img.removeAttribute('src');
    }
  }

  function example(same){
    const d=surface(1200,750), c=d.ctx;
    const paper=c.createLinearGradient(0,0,950,750);
    paper.addColorStop(0,'#eee9df');
    paper.addColorStop(1,'#cec6b9');
    c.fillStyle=paper;
    c.fillRect(0,0,1200,750);
    function card(x,y,w,h,tilt,color,label){
      c.save();
      c.translate(x,y);
      c.rotate(tilt*Math.PI/180);
      c.translate(-w/2,-h/2);
      c.fillStyle='#faf8f1';
      for(const [down,blur,alpha] of [[17,31,.22],[4,5,.18]]){
        c.shadowBlur=blur;
        c.shadowColor='rgba(55,37,22,'+alpha+')';
        c.shadowOffsetX=down*.46;
        c.shadowOffsetY=down;
        c.fillRect(0,0,w,h);
      }
      c.shadowColor='transparent';
      c.fillStyle=color;
      c.fillRect(0,0,w,label?h-84:h);
      if(label){
        c.fillStyle='#303531';
        c.font='bold 25px sans-serif';
        c.fillText('No. 0'+label,23,h-33);
        for(let i=0;i<13;i++){
          c.fillRect(w-113+7*i,h-51,(i%3===0?4:2),i%4===0?24:17);
        }
      }
      c.restore();
    }
    card(-60,510,420,860,-27,'#234b4b');
    card(28,450,380,906,-18,'#649c90');
    card(149,410,345,850,-12,'#e5b350');
    card(1190,260,300,860,27,'#bd8878');
    card(1085,315,330,910,19,'#794638');
    card(985,318,396,830,14,'#c97857');
    card(365,379,484,626,-9,'#ea9272',1);
    card(837,375,464,615,7,same?'#ea9272':'#dc745d',2);
    // Seeded paper grain lets the demo exercise the same median and quality tests.
    const pixels=c.getImageData(0,0,1200,750), v=pixels.data;
    let seed=149;
    for(let k=0;k<v.length;k+=4){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      const grain=(seed>>>29)-3.5;
      for(let j=k;j<k+3;j++)v[j]+=Math.round(grain*.86);
    }
    c.putImageData(pixels,0,0);
    d.meta={format:'人工見本',width:d.width,height:d.height};
    return d;
  }

  async function verify(){
    let count=0;
    function compare(a,b){
      if(Array.isArray(b)) return b.forEach((v,i)=>compare(a[i],v));
      if(!Number.isFinite(a)||Math.abs(a-b)>1e-9) throw Error('計算値が一致しません。');
      count++;
    }
    for(const v of SELFTEST.colors){
      compare(ColorCore.rgbToXYZ(v.rgb),v.xyz);
      compare(ColorCore.rgbToLab(v.rgb),v.lab);
    }
    for(const v of SELFTEST.pairs){
      const n=ColorCore.deltaE00(v.values.slice(0,3),v.values.slice(3,6));
      compare(n,v.pc);
      if(Math.abs(n-v.values[6])>.000051) throw Error('標準色差に不一致があります。');
    }
    const test=surface(100,50);
    test.ctx.fillStyle='rgb(100,120,140)';
    test.ctx.fillRect(0,0,100,50);
    const blob=await new Promise(r=>test.canvas.toBlob(r,'image/png'));
    test.close();
    if(!blob) throw Error('PNGを生成できません。');
    const image=await decode(new File([blob],'test.png',{type:'image/png'}));
    const data=image.read(0,0,100,50).data;
    image.close();
    compare(Array.from(data.subarray(0,3)),[100,120,140]);
    const result=ColorCore.compareImage({width:100,height:50,data},[[0,0,40,40],[50,0,40,40]]);
    compare(result.delta_e_00,0);
    if(result.status!=='出荷可') throw Error('同色の試験に失敗しました。');
    return count;
  }

  function measure(image,rois,threshold,force){
    const regions=rois.map(roi=>{
      ColorCore.validateROI(roi,image.width,image.height);
      const [x,y,width,height]=roi;
      if(width*height>1000000) throw Error('枠が大きすぎます。各枠を100万画素以内にしてください。');
      return {data:image.read(x,y,width,height).data,roi,width,height,
              imageWidth:image.width,imageHeight:image.height};
    });
    const settings={...ColorCore.DEFAULTS,threshold};
    let worker;
    const promise=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('計算に時間がかかっています。枠を小さくしてください。')),60000);
      worker=new Worker('./worker.js');
      worker.onmessage=e=>{
        clearTimeout(timer);
        e.data.error?reject(Error(e.data.error)):resolve(e.data.result);
      };
      worker.onerror=()=>{
        clearTimeout(timer);
        reject(Error('計算用のファイルを開けません。アプリを再度保存してください。'));
      };
      worker.postMessage({regions,settings,force},regions.map(r=>r.data.buffer));
      worker.cancel=()=>{ clearTimeout(timer); reject(Error('中止')); };
    });
    return {promise,cancel(){worker?.cancel();worker?.terminate();}};
  }
  return {decode,example,verify,measure};
})();
