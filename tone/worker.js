importScripts('./core.js');
self.onmessage=e=>{try{const {regions,settings,force}=e.data;self.postMessage({result:ColorCore.compareRegions(regions,settings,force)});}catch(error){self.postMessage({error:String(error.message||error)});}};
