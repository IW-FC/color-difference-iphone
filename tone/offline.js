'use strict';
const Offline=(()=>{
  const api=navigator.serviceWorker;
  const status={ready:false,waiting:false,error:'',offlineStart:!navigator.onLine && !!api?.controller};
  const workerURL=new URL('./sw.js',location.href).href;
  const current=()=>api?.controller?.scriptURL===workerURL?api.controller:null;
  function timeout(task,ms){
    let timer;
    return Promise.race([task,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('保存状態を確認できません。Safariで開いて再試行してください。')),ms);
    })]).finally(()=>clearTimeout(timer));
  }
  async function check(repair=false){
    const worker=current();
    if(!worker)return false;
    const version=await timeout(new Promise(resolve=>{
      const channel=new MessageChannel();
      channel.port1.onmessage=e=>{channel.port1.close();resolve(e.data);};
      worker.postMessage(repair?'repair':'check',[channel.port2]);
    }),repair?30000:5000);
    if(version && version!=='iro-tone-2.0.0')throw Error('アプリを更新しました。開き直してください。');
    return !!version;
  }
  async function prepare(notify,repair=false){
    if(status.waiting)return;
    status.waiting=true;
    status.error='';
    notify();
    try{
      if(!window.isSecureContext||!api)throw Error('この画面をSafariでHTTPSのアドレスから開いてください。');
      if(!await check()){
        if(!navigator.onLine)throw Error('初回の保存には通信が必要です。一度個人回線で開いてください。');
        if(!current()){
          const reg=await timeout(api.register('./sw.js',{scope:'./',updateViaCache:'none'}),20000);
          if(!current()){
            await timeout(new Promise((resolve,reject)=>{
              const onChange=()=>{if(current()){api.removeEventListener('controllerchange',onChange);resolve();}};
              api.addEventListener('controllerchange',onChange);
              const installing=reg.installing;
              installing?.addEventListener('statechange',()=>{
                if(installing.state==='redundant')reject(Error('保存できません。個人回線で再試行してください。'));
              });
              onChange();
            }),30000);
          }
        }
        if(!await check(repair))throw Error('保存が完了していません。個人回線で再試行してください。');
      }
      status.ready=true;
    }catch(e){
      status.ready=false;
      status.error=e.message;
    }finally{
      status.waiting=false;
      notify();
    }
  }
  return {status,prepare};
})();
