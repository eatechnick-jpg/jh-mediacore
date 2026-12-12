(() => {
  const $ = id => document.getElementById(id);
  const video = $("media");
  const dbName = "JHMediaCore";
  const storeName = "media";
  let db, items = [], current = -1, objectUrl = null, deferredInstall = null, restoring = false;
  const fmt = n => { if (!Number.isFinite(n)) return "00:00"; const s=Math.floor(n); return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0"); };
  const message = text => { $("message").textContent = text; };
  const openDb = () => new Promise((resolve,reject) => {
    const req = indexedDB.open(dbName,1);
    req.onupgradeneeded = () => { const d=req.result; if(!d.objectStoreNames.contains(storeName)){const s=d.createObjectStore(storeName,{keyPath:"id",autoIncrement:true});s.createIndex("added","added");} };
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  });
  const tx = (mode, fn) => new Promise((resolve,reject) => { const t=db.transaction(storeName,mode); const s=t.objectStore(storeName); let result; try{result=fn(s);}catch(e){reject(e);return;} t.oncomplete=()=>resolve(result?.result);t.onerror=()=>reject(t.error); });
  const load = async () => { items = await tx("readonly",s=>s.getAll()) || []; items.sort((a,b)=>(a.order ?? a.id)-(b.order ?? b.id)); render(); };
  const saveState = () => { try { localStorage.setItem("jhmc-state",JSON.stringify({currentId:items[current]?.id??null,time:video.currentTime||0,wasPlaying:!video.paused})); } catch(e){} };
  const updateStorage = async () => {
    try {
      if (!navigator.storage?.estimate) { $("storageUsage").textContent = "Speicherinfo nicht verfügbar"; return; }
      const estimate = await navigator.storage.estimate();
      const used = estimate.usage || 0, quota = estimate.quota || 0;
      const mb = value => (value / 1048576).toFixed(0) + " MB";
      $("storageUsage").textContent = quota ? mb(used) + " / " + mb(quota) : mb(used) + " belegt";
      if (quota && used / quota > 0.85) message("Achtung: Browser-Speicher ist zu mehr als 85 % belegt. Bitte Backup erstellen.");
    } catch (_) { $("storageUsage").textContent = "Speicherinfo nicht verfügbar"; }
  };
  const bytesToBase64 = bytes => {
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    return btoa(binary);
  };
  const base64ToBytes = value => {
    const binary = atob(value), bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };
  const exportBackup = async () => {
    if (!items.length) { message("Keine Medien für ein Backup vorhanden."); return; }
    $("backupBtn").disabled = true;
    try {
      const records = [];
      for (const item of items) {
        const bytes = new Uint8Array(await item.blob.arrayBuffer());
        records.push({name:item.name,type:item.type,size:item.size,added:item.added,order:item.order,base64:bytesToBase64(bytes)});
      }
      const payload = {format:"JHMediaCoreBackup",version:1,created:new Date().toISOString(),items:records};
      const blob = new Blob([JSON.stringify(payload)],{type:"application/json"});
      const url = URL.createObjectURL(blob), link = document.createElement("a");
      link.href = url; link.download = "JH-MediaCore-Backup-" + new Date().toISOString().slice(0,10) + ".json";
      document.body.append(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),1500);
      message("Backup erstellt: " + records.length + " Medien. Datei sicher außerhalb des iPads speichern.");
    } catch (error) { message("Backup fehlgeschlagen: " + error.message); }
    finally { $("backupBtn").disabled = false; }
  };
  const importBackup = async file => {
    if (!file) return;
    $("restoreBtn").disabled = true;
    try {
      const payload = JSON.parse(await file.text());
      if (payload.format !== "JHMediaCoreBackup" || payload.version !== 1 || !Array.isArray(payload.items)) throw new Error("Ungültiges oder nicht unterstütztes Backup.");
      if (payload.items.length > 500) throw new Error("Backup enthält ungewöhnlich viele Einträge.");
      const restored = payload.items.map((entry,index) => {
        if (typeof entry.name !== "string" || typeof entry.base64 !== "string") throw new Error("Backup-Eintrag ist unvollständig.");
        const bytes = base64ToBytes(entry.base64);
        return {name:entry.name,type:entry.type || "application/octet-stream",size:bytes.byteLength,added:entry.added || Date.now(),order:items.length+index,blob:new Blob([bytes],{type:entry.type || "application/octet-stream"})};
      });
      const total = restored.reduce((sum,item)=>sum+item.size,0);
      if (!confirm("Backup mit " + restored.length + " Medien (" + (total/1048576).toFixed(1) + " MB) in die lokale Mediathek übernehmen? Vorhandene Medien bleiben erhalten.")) return;
      for (const item of restored) await tx("readwrite",store=>store.add(item));
      await load(); await updateStorage();
      message("Backup importiert: " + restored.length + " Medien. Vorhandene Einträge wurden nicht überschrieben.");
    } catch (error) { message("Backup-Import fehlgeschlagen: " + error.message); }
    finally { $("restoreBtn").disabled = false; $("backupInput").value = ""; }
  };
  const render = () => {
    $("mediaCount").textContent = items.length+" MEDIEN";
    const list=$("playlist"); list.replaceChildren();
    if(!items.length){const li=document.createElement("li");li.className="empty";li.innerHTML="Noch keine Medien importiert.<br>Wähle „Import“, um lokale Dateien hinzuzufügen.";list.append(li);return;}
    items.forEach((item,index)=>{const li=document.createElement("li");li.className="track"+(index===current?" active":"");li.draggable=true;const main=document.createElement("div");main.className="track-main";const title=document.createElement("strong");title.textContent=item.name;const meta=document.createElement("small");meta.textContent=(item.type.startsWith("video/")?"VIDEO":"AUDIO")+" · "+(item.size/1048576).toFixed(1)+" MB";main.append(title,meta);main.addEventListener("click",()=>select(index,true));const remove=document.createElement("button");remove.textContent="×";remove.setAttribute("aria-label","Medium entfernen");remove.addEventListener("click",e=>{e.stopPropagation();removeItem(index);});li.append(main,remove);li.addEventListener("dragstart",e=>{e.dataTransfer.setData("text/plain",String(index));li.classList.add("dragging");});li.addEventListener("dragend",()=>li.classList.remove("dragging"));li.addEventListener("dragover",e=>e.preventDefault());li.addEventListener("drop",e=>{e.preventDefault();const from=Number(e.dataTransfer.getData("text/plain"));const [m]=items.splice(from,1);items.splice(index,0,m);if(current===from)current=index;else if(from<current&&index>=current)current--;else if(from>current&&index<=current)current++;persistOrder().then(render);});list.append(li);});
  };
  const persistOrder = async()=>{items.forEach((item,index)=>item.order=index); await tx("readwrite",s=>{items.forEach(item=>s.put(item));});};
  const select = async(index,autoplay=false,restoreTime=0) => {
    if(index<0||index>=items.length)return;
    current=index;const item=items[index];if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(item.blob);if(restoreTime>0) video.addEventListener("loadedmetadata",()=>{if(Number.isFinite(video.duration)&&video.duration>0) video.currentTime=Math.min(restoreTime,Math.max(0,video.duration-0.25));},{once:true}); video.src=objectUrl; video.load(); $("placeholder").hidden=true;$("nowTitle").textContent=item.name;$("nowMeta").textContent=(item.type||"Unbekanntes Format")+" · "+(item.size/1048576).toFixed(1)+" MB";$("playState").textContent="LOADED";render();
    saveState();if(autoplay){try{await video.play();}catch(e){message("Wiedergabe durch Browser blockiert. Bitte Play drücken.");}}
  };
  const removeItem = async index => {const removed=items[index];await tx("readwrite",s=>s.delete(removed.id));items.splice(index,1);if(index===current){video.pause();video.removeAttribute("src");video.load();current=-1;$("placeholder").hidden=false;$("nowTitle").textContent="Kein Medium ausgewählt";}else if(index<current)current--;render();saveState();};
  const importFiles = async files => {let added=0;for(const file of files){if(!file.type.startsWith("video/")&&!file.type.startsWith("audio/"))continue;await tx("readwrite",s=>s.add({name:file.name,type:file.type,size:file.size,added:Date.now(),order:items.length+added,blob:file}));added++;}await load();await updateStorage();message(added?added+" Datei(en) lokal importiert.":"Keine unterstützten Audio-/Videodateien ausgewählt.");if(current<0&&items.length)select(0,false);};
  $("addBtn").addEventListener("click",()=>$("fileInput").click());
  $("backupBtn").addEventListener("click",()=>exportBackup());
  $("restoreBtn").addEventListener("click",()=>$("backupInput").click());
  $("backupInput").addEventListener("change",event=>importBackup(event.target.files?.[0]));
  $("fileInput").addEventListener("change",e=>{importFiles([...e.target.files]).catch(err=>message("Import fehlgeschlagen: "+err.message));e.target.value="";});
  $("clearBtn").addEventListener("click",async()=>{if(!items.length)return;if(!confirm("Alle Einträge aus der lokalen Mediathek entfernen?"))return;await tx("readwrite",s=>s.clear());items=[];current=-1;await updateStorage();video.pause();video.removeAttribute("src");video.load();$("placeholder").hidden=false;$("nowTitle").textContent="Kein Medium ausgewählt";render();saveState();message("Mediathek geleert. Bereits exportierte Originaldateien bleiben unberührt.");});
  $("playBtn").addEventListener("click",async()=>{if(current<0){if(items.length)await select(0,true);else message("Bitte zuerst Medien importieren.");return;}if(video.paused){try{await video.play();}catch(e){message("Format nicht abspielbar oder Wiedergabe blockiert: "+e.message);}}else video.pause();});
  $("prevBtn").addEventListener("click",()=>{if(items.length)select((current-1+items.length)%items.length,true);});
  $("nextBtn").addEventListener("click",()=>{if(items.length)select((current+1)%items.length,true);});
  $("outputModeBtn").addEventListener("click",()=>{document.body.classList.toggle("output-only");$("outputModeBtn").textContent=document.body.classList.contains("output-only")?"Bedienoberfläche anzeigen":"Nur LED-Ausgabe";});
  $("fullscreenBtn").addEventListener("click",()=>{const el=$("screen");if(el.requestFullscreen)el.requestFullscreen().catch(()=>{document.body.classList.add("output-only");message("Ausgabeansicht aktiviert. iPad spiegelt jetzt die reine HDMI-Ausgabe.");});else{document.body.classList.add("output-only");message("Ausgabeansicht aktiviert. iPad spiegelt jetzt die reine HDMI-Ausgabe.");}});
  $("seek").addEventListener("input",()=>{if(Number.isFinite(video.duration)&&video.duration>0)video.currentTime=(Number($("seek").value)/1000)*video.duration;});
  video.addEventListener("play",()=>{$("playBtn").textContent="Ⅱ";$("playState").textContent="PLAYING";saveState();startOutputLoop();});
  video.addEventListener("pause",()=>{$("playBtn").textContent="▶";$("playState").textContent="PAUSED";saveState();stopOutputLoop();});
  video.addEventListener("timeupdate",()=>{if(Number.isFinite(video.duration)&&video.duration>0){$("seek").value=String(Math.round(video.currentTime/video.duration*1000));$("durationLabel").textContent=fmt(video.currentTime)+" / "+fmt(video.duration);}saveState();if(video.paused)scheduleOutputDraw();});
  video.addEventListener("loadeddata",scheduleOutputDraw);
  video.addEventListener("seeked",scheduleOutputDraw);
  video.addEventListener("ended",async()=>{if($("loopToggle").checked){video.currentTime=0;try{await video.play();}catch(e){message("Loop pausiert – bitte Play drücken.");}}else if(items.length>1){select((current+1)%items.length,true);}});
  video.addEventListener("error",()=>{message("Dieses Dateiformat oder dieser Codec wird vom Browser nicht unterstützt.");$("playState").textContent="ERROR";});

  // Output mapping, fixed test patterns, playback speed and external cast targets.
  const testCanvas=$("testPattern"), testCtx=testCanvas.getContext("2d");
  const bounded=(value,min,max,fallback)=>{const n=Number(value);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback;};
  const drawTestPattern=()=>{
    const w=bounded($("mapWidth").value,1,7680,1536),h=bounded($("mapHeight").value,1,4320,384);
    testCanvas.width=w;testCanvas.height=h;
    const type=$("testType").value,ctx=testCtx;
    ctx.fillStyle="#000";ctx.fillRect(0,0,w,h);
    if(type==="black"){ctx.fillStyle="#000";ctx.fillRect(0,0,w,h);}
    else if(type==="white"||type==="red"||type==="green"||type==="blue"){ctx.fillStyle=({white:"#fff",red:"#f00",green:"#0f0",blue:"#00f"})[type];ctx.fillRect(0,0,w,h);}
    else if(type==="gray"){for(let i=0;i<16;i++){ctx.fillStyle="rgb("+Math.round(i*255/15)+","+Math.round(i*255/15)+","+Math.round(i*255/15)+")";ctx.fillRect(i*w/16,0,w/16+1,h);}}
    else if(type==="bars"){const colors=["#fff","#ff0","#0ff","#0f0","#f0f","#f00","#00f"];colors.forEach((c,i)=>{ctx.fillStyle=c;ctx.fillRect(i*w/7,0,w/7+1,h*.72);});for(let i=0;i<7;i++){ctx.fillStyle=["#000","#111","#222","#333","#444","#555","#666"][i];ctx.fillRect(i*w/7,h*.72,w/7+1,h*.28);}}
    else {ctx.strokeStyle="#19e6ff";ctx.lineWidth=Math.max(1,w/1200);for(let x=0;x<=w;x+=Math.max(1,Math.round(w/20))){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}for(let y=0;y<=h;y+=Math.max(1,Math.round(h/10))){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}ctx.strokeStyle="#ff315e";ctx.lineWidth=Math.max(2,w/500);ctx.beginPath();ctx.moveTo(w/2,0);ctx.lineTo(w/2,h);ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);ctx.stroke();ctx.strokeStyle="#fff";ctx.strokeRect(w*.01,h*.03,w*.98,h*.94);}
    ctx.fillStyle=type==="black"?"#fff":"#111";ctx.font="bold "+Math.max(12,Math.round(h*.045))+"px sans-serif";ctx.fillText(w+" × "+h+" · "+type.toUpperCase(),Math.max(8,w*.02),Math.max(18,h*.09));
  };
  const applyMapping=()=>{
    const w=bounded($("mapWidth").value,1,7680,1564),h=bounded($("mapHeight").value,1,4320,384);
    const sx=bounded($("scaleX").value,10,400,100)/100,sy=bounded($("scaleY").value,10,400,100)/100;
    const ox=bounded($("offsetX").value,-100,100,0),oy=bounded($("offsetY").value,-100,100,0);
    const screen=$("screen");screen.style.setProperty("--fit-mode",$("scaleMode").value);
    drawTestPattern();
    try{localStorage.setItem("jhmc-output-map",JSON.stringify({w,h,sx:sx*100,sy:sy*100,ox,oy,mode:$("scaleMode").value}));}catch(e){}
    scheduleOutputDraw();
    message("LED-Fenster "+w+" × "+h+" wird mittig in ein HDMI-Raster 1920 × 1080 komponiert. HDMI-Timing bleibt iPad-gesteuert.");
  };

  // Compose a standard 1920x1080 HDMI frame. LED pixels occupy a centered, adjustable viewport.
  const hdmiCanvas=$("outputCanvas"),hdmiCtx=hdmiCanvas.getContext("2d",{alpha:false});
  const HDMI_W=1920,HDMI_H=1080;
  let outputFrame=0;
  const drawOutput=()=>{
    const w=bounded($("mapWidth").value,1,7680,1536),h=bounded($("mapHeight").value,1,4320,384);
    const sx=bounded($("scaleX").value,10,400,100)/100,sy=bounded($("scaleY").value,10,400,100)/100;
    const ox=bounded($("offsetX").value,-100,100,0),oy=bounded($("offsetY").value,-100,100,0);
    const dw=w*sx,dh=h*sy;
    const dx=(HDMI_W-dw)/2+(ox/100)*HDMI_W,dy=(HDMI_H-dh)/2+(oy/100)*HDMI_H;
    hdmiCtx.fillStyle="#000";hdmiCtx.fillRect(0,0,HDMI_W,HDMI_H);
    const source=$("testEnabled").checked?testCanvas:video;
    const ready=$("testEnabled").checked?(testCanvas.width>0&&testCanvas.height>0):(video.readyState>=2&&video.videoWidth>0);
    if(ready){
      const sw=$("testEnabled").checked?testCanvas.width:video.videoWidth,sh=$("testEnabled").checked?testCanvas.height:video.videoHeight;
      const mode=$("scaleMode").value;let sx0=0,sy0=0,sw0=sw,sh0=sh;
      if(mode!=="fill"){
        const factor=mode==="cover"?Math.max(dw/sw,dh/sh):Math.min(dw/sw,dh/sh);
        sw0=dw/factor;sh0=dh/factor;sx0=(sw-sw0)/2;sy0=(sh-sh0)/2;
      }
      hdmiCtx.save();hdmiCtx.beginPath();hdmiCtx.rect(Math.max(0,dx),Math.max(0,dy),Math.max(0,Math.min(HDMI_W-dx,dw)),Math.max(0,Math.min(HDMI_H-dy,dh)));hdmiCtx.clip();
      try{hdmiCtx.drawImage(source,sx0,sy0,sw0,sh0,dx,dy,dw,dh);}catch(e){}
      hdmiCtx.restore();
    }
  };
  // Render once for still images and test patterns. Animate only while video is actually playing.
  const scheduleOutputDraw=()=>{
    if(outputFrame)cancelAnimationFrame(outputFrame);
    outputFrame=requestAnimationFrame(()=>{outputFrame=0;drawOutput();});
  };
  const stopOutputLoop=()=>{if(outputFrame)cancelAnimationFrame(outputFrame);outputFrame=0;scheduleOutputDraw();};
  const startOutputLoop=()=>{
    if(outputFrame||video.paused||document.hidden)return;
    const tick=()=>{
      if(video.paused||document.hidden){outputFrame=0;drawOutput();return;}
      drawOutput();outputFrame=requestAnimationFrame(tick);
    };
    outputFrame=requestAnimationFrame(tick);
  };
  drawOutput();

  const setSpeed=value=>{const speed=bounded(value,.25,2,1);video.playbackRate=speed;$("speedRange").value=String(speed);$("speedLabel").textContent=speed.toFixed(2)+"×";};
  $("testEnabled").addEventListener("change",()=>{testCanvas.hidden=!$("testEnabled").checked;if($("testEnabled").checked){drawTestPattern();$("placeholder").hidden=true;message("Festes Testbild aktiv. Auflösung: "+testCanvas.width+" × "+testCanvas.height);}else{$("placeholder").hidden=current>=0;message("Testbild deaktiviert.");}scheduleOutputDraw();});
  $("testType").addEventListener("change",()=>{drawTestPattern();scheduleOutputDraw();});
  $("signalPreset").addEventListener("change",()=>{const v=$("signalPreset").value;if(v!=="custom"){const [w,h]=v.split("x");$("mapWidth").value=w;$("mapHeight").value=h;applyMapping();}});
  $("applyMapping").addEventListener("click",applyMapping);
  document.querySelectorAll("[data-map]").forEach(button=>button.addEventListener("click",()=>{const [w,h]=button.dataset.map.split("x");$("mapWidth").value=w;$("mapHeight").value=h;$("signalPreset").value=button.dataset.map;applyMapping();}));
  $("speedRange").addEventListener("input",e=>setSpeed(e.target.value));
  $("slowerBtn").addEventListener("click",()=>setSpeed(video.playbackRate-.25));
  $("fasterBtn").addEventListener("click",()=>setSpeed(video.playbackRate+.25));
  $("normalSpeedBtn").addEventListener("click",()=>setSpeed(1));
  const syncLoop=()=>{const enabled=$("loopToggle").checked;$("loopBtn").textContent=enabled?"LOOP AN":"LOOP AUS";$("loopBtn").setAttribute("aria-pressed",String(enabled));$("loopBtn").setAttribute("aria-label",enabled?"Loop ausschalten":"Loop einschalten");try{localStorage.setItem("jhmc-loop",String(enabled));}catch(e){} };
  $("loopToggle").addEventListener("change",()=>{syncLoop();message($("loopToggle").checked?"Loop aktiviert – aktuelles Medium wiederholt sich endlos.":"Loop deaktiviert.");});
  $("loopBtn").addEventListener("click",()=>{$("loopToggle").checked=!$("loopToggle").checked;syncLoop();message($("loopToggle").checked?"Loop aktiviert – aktuelles Medium wiederholt sich endlos.":"Loop deaktiviert.");});
  try{const savedMap=JSON.parse(localStorage.getItem("jhmc-output-map")||"null");if(savedMap){$("mapWidth").value=savedMap.w;$("mapHeight").value=savedMap.h;$("scaleX").value=savedMap.sx;$("scaleY").value=savedMap.sy;$("offsetX").value=savedMap.ox;$("offsetY").value=savedMap.oy;$("scaleMode").value=savedMap.mode;}$("loopToggle").checked=localStorage.getItem("jhmc-loop")==="true";syncLoop();}catch(e){}
  applyMapping();
  $("airplayBtn").addEventListener("click",()=>{if(typeof video.webkitShowPlaybackTargetPicker==="function"){video.webkitShowPlaybackTargetPicker();}else message("AirPlay-Auswahl ist in diesem Browser nicht verfügbar.");});
  const setCastState=value=>$("castState").textContent=value;
  let castReady=false,castSession=null;
  window.__onGCastApiAvailable=available=>{
    if(!available){setCastState("CAST NICHT VERFÜGBAR");return;}
    try{cast.framework.CastContext.getInstance().setOptions({receiverApplicationId:chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,autoJoinPolicy:chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED});castReady=true;setCastState("CAST BEREIT");}catch(e){setCastState("CAST FEHLER");}
  };
  const castScript=document.createElement("script");castScript.src="https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";castScript.async=true;castScript.onerror=()=>setCastState("CAST SDK OFFLINE");document.head.append(castScript);
  $("castBtn").addEventListener("click",async()=>{
    const url=$("castUrl").value.trim();
    if(!url){message("Für Chromecast bitte eine direkte Stream-URL eintragen. Lokale iPad-Dateien sind nicht direkt erreichbar.");return;}
    try{const parsed=new URL(url);if(!["http:","https:"].includes(parsed.protocol))throw new Error("Nur HTTP(S)-URLs werden unterstützt.");if(!castReady)throw new Error("Chromecast-SDK nicht bereit. Cast benötigt Internet und einen unterstützten Chrome-Browser.");
      const context=cast.framework.CastContext.getInstance();const session=await context.requestSession();castSession=session;
      const mime=parsed.pathname.toLowerCase().endsWith(".webm")?"video/webm":parsed.pathname.toLowerCase().endsWith(".m3u8")?"application/x-mpegURL":"video/mp4";
      const info=new chrome.cast.media.MediaInfo(url,mime);info.streamType=chrome.cast.media.StreamType.BUFFERED;
      const request=new chrome.cast.media.LoadRequest(info);await session.loadMedia(request);setCastState("VERBUNDEN");message("Stream an Chromecast gesendet: "+parsed.host);
    }catch(error){setCastState("NICHT VERBUNDEN");message("Chromecast: "+(error.message||String(error)));}
  });
  $("castStopBtn").addEventListener("click",async()=>{try{const context=cast.framework.CastContext.getInstance();await context.endCurrentSession(true);castSession=null;setCastState("GETRENNT");}catch(e){setCastState("NICHT VERBUNDEN");}});

  window.addEventListener("beforeunload",saveState);
  window.addEventListener("pagehide",()=>{saveState();if(outputFrame)cancelAnimationFrame(outputFrame);outputFrame=0;});
  document.addEventListener("visibilitychange",()=>{if(document.hidden){if(outputFrame)cancelAnimationFrame(outputFrame);outputFrame=0;}else if(!video.paused)startOutputLoop();else scheduleOutputDraw();});
  window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstall=e;$("installBtn").hidden=false;});
  $("installBtn").addEventListener("click",async()=>{if(!deferredInstall)return;deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;$("installBtn").hidden=true;});
  const boot = async()=>{try{if(!("indexedDB" in window))throw new Error("IndexedDB nicht verfügbar");db=await openDb();await load();await updateStorage();$("storageState").textContent="LOCAL STORAGE";const state=JSON.parse(localStorage.getItem("jhmc-state")||"null");if(state?.currentId){const idx=items.findIndex(i=>i.id===state.currentId);if(idx>=0){restoring=true;await select(idx,false,state.time||0);message("Letzte Auswahl wiederhergestellt. Wiedergabe bitte manuell starten.");}}}catch(e){message("Lokaler Speicher nicht verfügbar: "+e.message);$("storageState").textContent="STORAGE ERROR";}};
  if("serviceWorker" in navigator && location.protocol!=="file:")navigator.serviceWorker.register("./sw.js").catch(()=>message("Offline-Cache konnte nicht registriert werden."));
  boot();
})();