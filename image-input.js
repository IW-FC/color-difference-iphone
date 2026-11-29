/* Input is separate from numerical analysis. Browser color-management converts into explicit sRGB. */
window.ImageInput={async decode(file){
 if(file.size>40*1024*1024)throw Error('40 MB以下の画像を選択してください');
 const bytes=await file.arrayBuffer(),u=new Uint8Array(bytes);let format='';
 if(u[0]===255&&u[1]===216)format='JPEG';else if(u[0]===137&&u[1]===80&&u[2]===78&&u[3]===71)format='PNG';else if(String.fromCharCode(...u.slice(4,8))==='ftyp'&&/heic|heix|hevc|hevx|mif1/.test(String.fromCharCode(...u.slice(8,40))))format='HEIC';
 if(!format)throw Error('JPEG / PNG / Safariで復号可能なHEICを選択してください。RAW非対応です');
 if(format==='PNG'){const dv=new DataView(bytes);if(u.length<24)throw Error('PNGが不正です');if(dv.getUint32(16)*dv.getUint32(20)>16000000)throw Error('1,600万画素上限です。自動縮小しません');for(let p=8;p+12<=u.length;){const n=dv.getUint32(p),kind=String.fromCharCode(...u.slice(p+4,p+8));if(kind==='acTL')throw Error('アニメーションPNGは非対応です');p+=12+n;}}
 const url=URL.createObjectURL(file),img=new Image();try{await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('画像を復号できません。写真アプリからJPEG/PNGを用意してください'));img.src=url;});
 const w=img.naturalWidth,h=img.naturalHeight;if(w*h>16000000)throw Error('端末メモリ保護のため1,600万画素までです。自動縮小しません');
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d',{colorSpace:'srgb',willReadFrequently:true});
 if(!ctx||ctx.getContextAttributes?.().colorSpace!=='srgb')throw Error('sRGB Canvasを確認できません。対応Safariへ更新してください');
 ctx.drawImage(img,0,0);const test=ctx.getImageData(0,0,1,1,{colorSpace:'srgb'});if(test.colorSpace!=='srgb')throw Error('取得RGBのsRGB色空間を確認できません');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 return {canvas,ctx,width:w,height:h,meta:{name:file.name,format,bytes:file.size,sha256:hash,width:w,height:h,colorSpace:'srgb',decoder:'Safari/browser managed Canvas → sRGB 8-bit',orientation:'HTMLImageElement EXIF auto orientation',resized:false,profileValidation:'Browser dependent; not identical to Pillow/ImageCms',userAgent:navigator.userAgent}};
 }finally{URL.revokeObjectURL(url);}
}};
