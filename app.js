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
  $("fullscreenBtn").addEventListener("click",()=>{const el=$("screen");if(el.requestFullscreen)el.requestFullscreen().catch(()=>message("Vollbild wird von diesem Browser nicht unterstützt."));else message("Vollbild wird von diesem Browser nicht unterstützt.");});
  $("seek").addEventListener("input",()=>{if(Number.isFinite(video.duration)&&video.duration>0)video.currentTime=(Number($("seek").value)/1000)*video.duration;});
  video.addEventListener("play",()=>{$("playBtn").textContent="Ⅱ";$("playState").textContent="PLAYING";saveState();});
  video.addEventListener("pause",()=>{$("playBtn").textContent="▶";$("playState").textContent="PAUSED";saveState();});
  video.addEventListener("timeupdate",()=>{if(Number.isFinite(video.duration)&&video.duration>0){$("seek").value=String(Math.round(video.currentTime/video.duration*1000));$("durationLabel").textContent=fmt(video.currentTime)+" / "+fmt(video.duration);}saveState();});
  video.addEventListener("ended",()=>{if(items.length>1)select((current+1)%items.length,true);});
  video.addEventListener("error",()=>{message("Dieses Dateiformat oder dieser Codec wird vom Browser nicht unterstützt.");$("playState").textContent="ERROR";});
  window.addEventListener("beforeunload",saveState);
  window.addEventListener("pagehide",saveState);
  window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstall=e;$("installBtn").hidden=false;});
  $("installBtn").addEventListener("click",async()=>{if(!deferredInstall)return;deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;$("installBtn").hidden=true;});
  const boot = async()=>{try{if(!("indexedDB" in window))throw new Error("IndexedDB nicht verfügbar");db=await openDb();await load();await updateStorage();$("storageState").textContent="LOCAL STORAGE";const state=JSON.parse(localStorage.getItem("jhmc-state")||"null");if(state?.currentId){const idx=items.findIndex(i=>i.id===state.currentId);if(idx>=0){restoring=true;await select(idx,false,state.time||0);message("Letzte Auswahl wiederhergestellt. Wiedergabe bitte manuell starten.");}}}catch(e){message("Lokaler Speicher nicht verfügbar: "+e.message);$("storageState").textContent="STORAGE ERROR";}};
  if("serviceWorker" in navigator && location.protocol!=="file:")navigator.serviceWorker.register("./sw.js").catch(()=>message("Offline-Cache konnte nicht registriert werden."));
  boot();
})();