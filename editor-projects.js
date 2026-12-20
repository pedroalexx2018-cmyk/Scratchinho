import { importProject, exportProject } from './project-codec.js';

export function notify(message, error=false) {
    let toast=document.querySelector('.delta-toast');
    if (!toast) {toast=document.createElement('div');toast.className='delta-toast';toast.setAttribute('role','status');document.body.append(toast);}
    toast.textContent=message;toast.classList.toggle('error',error);toast.hidden=false;
    clearTimeout(toast.timer);toast.timer=setTimeout(()=>toast.hidden=true,error ? 15000 : 6000);
}
const download=(blob,title)=>{
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(title || 'Untitled').replace(/[<>:"/|?*]/g,'-')+'.sb3';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
const fetchJSON=async(url,options)=>{const r=await fetch(url,options);const data=await r.json();if(!r.ok)throw new Error(data.error || 'Request failed.');return data;};

const imageDetails = file => {
    const type = file.type.toLowerCase();
    const ext = file.name.split('.').pop().toLowerCase();
    if (type === 'image/png' || ext === 'png') return {format:'png',assetType:'ImageBitmap'};
    if (type === 'image/jpeg' || type === 'image/jpg' || ['jpg','jpeg'].includes(ext)) return {format:'jpg',assetType:'ImageBitmap'};
    if (type === 'image/svg+xml' || ext === 'svg') return {format:'svg',assetType:'ImageVector'};
    throw new Error('Choose a PNG, JPG, or SVG image.');
};
const readImageSize = file => new Promise((resolve,reject)=>{
    const url=URL.createObjectURL(file), image=new Image();
    image.onload=()=>{URL.revokeObjectURL(url);resolve({width:image.naturalWidth,height:image.naturalHeight});};
    image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('That image could not be opened.'));};
    image.src=url;
});
const randomAssetId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
async function addImageSprite(vm,file) {
    if(file.size>20*1024*1024)throw new Error('Images must be smaller than 20 MB.');
    if(typeof vm.addSprite2!=='function')throw new Error('Sprite importing is unavailable in this editor.');
    const {format,assetType}=imageDetails(file), {width,height}=await readImageSize(file);
    if(!width||!height)throw new Error('That image has no readable dimensions.');
    const assetId=randomAssetId(), bytes=new Uint8Array(await file.arrayBuffer());
    const storageType=assetType==='ImageVector' ? vm.runtime.storage.AssetType.ImageVector : vm.runtime.storage.AssetType.ImageBitmap;
    vm.runtime.storage.cache(storageType,format,bytes,assetId);
    const name=file.name.replace(/\.[^.]+$/,'').slice(0,100)||'Sprite';
    // addSprite2 is this historical VM's Scratch 2 sprite importer.
    const sprite={
        objName:name,
        costumes:[{costumeName:'costume1',baseLayerMD5:assetId+'.'+format,bitmapResolution:1,rotationCenterX:width/2,rotationCenterY:height/2}],
        sounds:[],scripts:[],currentCostumeIndex:0,scratchX:0,scratchY:0,scale:1,direction:90,
        rotationStyle:'normal',isDraggable:false,visible:true,spriteInfo:{},variables:[],lists:[]
    };
    await vm.addSprite2(JSON.stringify(sprite));
}

function encodeWav(audioBuffer) {
    const channels=Math.min(audioBuffer.numberOfChannels,2), rate=audioBuffer.sampleRate, frames=audioBuffer.length;
    const bytes=new Uint8Array(44+frames*channels*2), view=new DataView(bytes.buffer);
    const write=(offset,value)=>{for(let i=0;i<value.length;i++)bytes[offset+i]=value.charCodeAt(i);};
    write(0,'RIFF');view.setUint32(4,bytes.length-8,true);write(8,'WAVE');write(12,'fmt ');
    view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);
    view.setUint32(24,rate,true);view.setUint32(28,rate*channels*2,true);view.setUint16(32,channels*2,true);view.setUint16(34,16,true);write(36,'data');view.setUint32(40,bytes.length-44,true);
    const source=Array.from({length:channels},(_,channel)=>audioBuffer.getChannelData(channel));
    let offset=44;
    for(let frame=0;frame<frames;frame++)for(let channel=0;channel<channels;channel++){
        const sample=Math.max(-1,Math.min(1,source[channel][frame]));
        view.setInt16(offset,sample<0?sample*32768:sample*32767,true);offset+=2;
    }
    return bytes;
}
function createSoundRecorder(vm) {
    const button=document.createElement('button');
    button.type='button';button.className='delta-record-sound-choice';button.textContent='●  Record from microphone';
    button.addEventListener('click',()=>{
        document.querySelector('.sound-dropup')?.classList.remove('is-open');
        reset();dialog.showModal();
    });
    const dialog=document.createElement('dialog');dialog.className='delta-record-dialog';
    dialog.innerHTML='<form method="dialog"><button type="button" class="delta-record-close" aria-label="Close">×</button><h2>Record sound</h2><p class="delta-record-status" role="status" aria-live="polite">Allow microphone access, then record.</p><audio class="delta-record-preview" controls hidden></audio><div class="delta-record-actions"><button type="button" class="delta-record-start">Start recording</button><button type="button" class="delta-record-stop" disabled>Stop</button><button type="button" class="delta-record-add" disabled>Add sound</button></div></form>';
    document.body.append(dialog);
    const status=dialog.querySelector('.delta-record-status'),preview=dialog.querySelector('.delta-record-preview');
    const start=dialog.querySelector('.delta-record-start'),stop=dialog.querySelector('.delta-record-stop'),add=dialog.querySelector('.delta-record-add');
    let recorder=null,stream=null,chunks=[],recordedFile=null,previewURL='';
    const releaseStream=()=>{stream?.getTracks().forEach(track=>track.stop());stream=null;};
    function reset(){
        if(recorder&&recorder.state!=='inactive'){recorder.ondataavailable=null;recorder.onstop=null;try{recorder.stop();}catch{}}
        recorder=null;releaseStream();chunks=[];recordedFile=null;
        if(previewURL)URL.revokeObjectURL(previewURL);previewURL='';preview.removeAttribute('src');preview.hidden=true;
        status.textContent='Allow microphone access, then record.';start.disabled=false;stop.disabled=true;add.disabled=true;
    }
    start.addEventListener('click',async()=>{
        start.disabled=true;status.textContent='Waiting for microphone permission…';
        try {
            if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error('Microphone recording is not supported in this browser.');
            stream=await navigator.mediaDevices.getUserMedia({audio:true});
            const types=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'];
            const mimeType=types.find(type=>MediaRecorder.isTypeSupported?.(type));
            recorder=mimeType?new MediaRecorder(stream,{mimeType}):new MediaRecorder(stream);
            const activeRecorder=recorder;chunks=[];
            activeRecorder.ondataavailable=event=>{if(event.data?.size)chunks.push(event.data);};
            activeRecorder.onstop=()=>{
                if(recorder!==activeRecorder)return;
                releaseStream();
                const blob=new Blob(chunks,{type:activeRecorder.mimeType||'audio/webm'});
                if(!blob.size){status.textContent='No audio was captured. Try recording again.';start.disabled=false;stop.disabled=true;return;}
                const ext=blob.type.includes('ogg')?'ogg':blob.type.includes('mp4')?'m4a':'webm';
                recordedFile=new File([blob],'Microphone recording.'+ext,{type:blob.type});
                if(previewURL)URL.revokeObjectURL(previewURL);
                previewURL=URL.createObjectURL(recordedFile);preview.src=previewURL;preview.hidden=false;
                status.textContent='Recording ready. Listen, then add it to your sounds.';start.disabled=false;stop.disabled=true;add.disabled=false;
            };
            activeRecorder.start();status.textContent='Recording…';stop.disabled=false;
        } catch(error) {releaseStream();recorder=null;status.textContent=error.name==='NotAllowedError'?'Microphone access was blocked. Allow it in your browser, then try again.':(error.message||'Could not start microphone recording.');start.disabled=false;}
    });
    stop.addEventListener('click',()=>{if(recorder&&recorder.state==='recording'){status.textContent='Preparing recording…';stop.disabled=true;recorder.stop();}});
    add.addEventListener('click',async()=>{
        if(!recordedFile)return;
        add.disabled=true;status.textContent='Adding sound…';
        try{await addUploadedSound(vm,recordedFile);dialog.close();notify('Recording added to sounds.');}
        catch(error){status.textContent=error.message||'Could not add this recording.';add.disabled=false;}
    });
    dialog.querySelector('.delta-record-close').addEventListener('click',()=>dialog.close());
    dialog.addEventListener('close',reset);
    dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
    return button;
}

const BUILTIN_LIBRARY_ASSETS=[
    {name:'Green Flag',path:'static/blocks-media/green-flag.svg'},
    {name:'Stop Sign',path:'static/blocks-media/icons/control_stop.svg'}
];
async function addBuiltinLibraryAsset(vm,asset,mode) {
    const response=await fetch(asset.path);if(!response.ok)throw new Error('Could not load '+asset.name+'.');
    const file=new File([await response.blob()],asset.name+'.svg',{type:'image/svg+xml'});
    if(mode==='sprite')await addImageSprite(vm,file);else await addUploadedCostume(vm,file);
}
function makeLibraryCard(vm,asset,mode,grid) {
    const card=document.createElement('div');
    card.className='library-item_library-item_1DcMO delta-library-entry';
    card.dataset.deltaLibraryEntry=asset.name;card.setAttribute('role','button');card.tabIndex=0;
    card.setAttribute('aria-label',asset.name+(mode==='sprite'?' sprite':' costume'));
    const wrapper=document.createElement('div');wrapper.className='library-item_library-item-image-container-wrapper_x4EWB';
    const container=document.createElement('div');container.className='library-item_library-item-image-container_3dqjX';
    const image=document.createElement('img');image.className='library-item_library-item-image_2bORn';image.src=asset.path;image.alt=asset.name;
    const label=document.createElement('span');label.className='library-item_library-item-name_2qMXu';label.textContent=asset.name;
    container.append(image);wrapper.append(container);card.append(wrapper,label);
    const select=async()=>{
        if(card.dataset.busy)return;card.dataset.busy='true';card.setAttribute('aria-disabled','true');
        try {
            await addBuiltinLibraryAsset(vm,asset,mode);
            notify(asset.name+' added.');
            const modal=grid.closest('[aria-label]');
            modal?.querySelector('[class*="headerItemClose"] button, [class*="headerItemClose"] [role="button"]')?.click();
        } catch(error) {delete card.dataset.busy;card.removeAttribute('aria-disabled');notify(error.message||'Could not add '+asset.name+'.',true);}
    };
    card.addEventListener('click',select);
    card.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();select();}});
    return card;
}
function installBuiltinLibraryEntries(vm) {
    for(const [title,mode] of [['Sprite Library','sprite'],['Costume Library','costume']]) {
        const modal=document.querySelector('[aria-label="'+title+'"]');
        const grid=modal?.querySelector('[class*="libraryScrollGrid"]');
        if(!grid)continue;
        for(const asset of BUILTIN_LIBRARY_ASSETS) {
            if(!grid.querySelector('[data-delta-library-entry="'+asset.name+'"]'))grid.append(makeLibraryCard(vm,asset,mode,grid));
        }
    }
}

async function addUploadedCostume(vm,file) {
    if(file.size>20*1024*1024)throw new Error('Images must be smaller than 20 MB.');
    if(vm.editingTarget?.isStage)throw new Error('Select a sprite before adding a costume.');
    const {format,assetType}=imageDetails(file), {width,height}=await readImageSize(file);
    if(!width||!height)throw new Error('That image has no readable dimensions.');
    const id=randomAssetId(),bytes=new Uint8Array(await file.arrayBuffer()),storage=vm.runtime.storage;
    const storageType=assetType==='ImageVector'?storage.AssetType.ImageVector:storage.AssetType.ImageBitmap;
    storage.cache(storageType,format,bytes,id);
    const name=file.name.replace(/\.[^.]+$/,'').slice(0,100)||'Costume';
    await vm.addCostume(id+'.'+format,{name,rotationCenterX:width/2,rotationCenterY:height/2,bitmapResolution:1,skinId:null});
}
async function addUploadedSound(vm,file) {
    if(file.size>20*1024*1024)throw new Error('Sounds must be smaller than 20 MB.');
    if(!file.type.startsWith('audio/')&&!/\.(wav|mp3|ogg|m4a|webm|flac)$/i.test(file.name))throw new Error('Choose an audio file.');
    const Context=window.AudioContext||window.webkitAudioContext;
    if(!Context)throw new Error('Audio importing is not supported in this browser.');
    const context=new Context();
    try {
        const decoded=await context.decodeAudioData(await file.arrayBuffer());
        const bytes=encodeWav(decoded), id=randomAssetId();
        const storage=vm.runtime.storage;
        storage.builtinHelper.cache(storage.AssetType.Sound,storage.DataFormat.WAV,bytes,id);
        const name=file.name.replace(/\.[^.]+$/,'').slice(0,100)||'Sound';
        await vm.addSound({format:'',md5:id+'.wav',name});
    } catch(error) {
        throw new Error(error.message||'This audio file could not be imported.');
    } finally { context.close().catch(()=>{}); }
}

export async function setupEditorProjects() {
    const params=new URLSearchParams(location.search);
    if(params.has('player'))document.body.classList.add('delta-player');
    let attempts=0;
    while ((!window.deltaVM?.runtime.targets.length || !window.deltaScratchBlocks) && attempts++<200) await new Promise(r=>setTimeout(r,100));
    const vm=window.deltaVM;
    if (!vm?.runtime.targets.length) {notify('The editor could not start. Reload to try again.',true);return;}
    let title='Untitled',description='',shareId=null;
    const session=await fetchJSON('/api/session').catch(()=>({user:null}));
    const bar=document.querySelector('.menu-bar_menu-bar_JcuHF');
    const logo=document.querySelector('.menu-bar_logo-wrapper_2DyAU');
    if (logo) {logo.style.cursor='pointer';logo.title='Delta home';logo.addEventListener('click',()=>{location.href='index.html';});}
    const name=document.createElement('input');name.className='delta-project-title';name.value=title;name.setAttribute('aria-label','Project title');name.maxLength=100;
    name.addEventListener('input',()=>{title=name.value;});
    const costumeFile=document.createElement('input');costumeFile.type='file';costumeFile.accept='.png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml';costumeFile.hidden=true;document.body.append(costumeFile);
    costumeFile.addEventListener('change',async()=>{
        const image=costumeFile.files[0];if(!image)return;
        try{notify('Adding costume…');await addUploadedCostume(vm,image);notify('Costume added.');}
        catch(error){notify(error.message,true);}finally{costumeFile.value='';}
    });
    const uploadCostume=document.createElement('button');uploadCostume.type='button';uploadCostume.className='delta-upload-costume-button';uploadCostume.textContent='Upload costume';uploadCostume.title='Import an image as a costume';
    uploadCostume.addEventListener('click',()=>costumeFile.click());
    const installCostumeUpload=()=>{
        const selected=document.querySelector('[role="tab"][aria-selected="true"]');
        if(selected?.textContent.trim()!=='Costumes')return;
        const panel=document.querySelector('[role="tabpanel"]');
        if(!panel||panel.contains(uploadCostume))return;
        if(getComputedStyle(panel).position==='static')panel.style.position='relative';
        panel.append(uploadCostume);
    };
    installCostumeUpload();
    new MutationObserver(installCostumeUpload).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-selected']});
    const share=document.createElement('button');share.className='delta-share-button';share.textContent='Share';
    bar?.append(name,share);
    const file=document.createElement('input');file.type='file';file.accept='.sb3,.json';file.hidden=true;document.body.append(file);
    const spriteFile=document.createElement('input');spriteFile.type='file';spriteFile.accept='.png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml';spriteFile.hidden=true;document.body.append(spriteFile);
    spriteFile.addEventListener('change',async()=>{
        const image=spriteFile.files[0];if(!image)return;
        try{notify('Adding sprite…');await addImageSprite(vm,image);notify('Sprite added.');}
        catch(error){notify(error.message,true);}finally{spriteFile.value='';}
    });
    const uploadSprite=document.createElement('button');uploadSprite.type='button';uploadSprite.className='delta-upload-sprite';uploadSprite.textContent='↑';uploadSprite.setAttribute('aria-label','Upload sprite from your computer');uploadSprite.title='Upload sprite from your computer';
    uploadSprite.addEventListener('click',()=>spriteFile.click());
    const installSpriteUpload=()=>{
        const panel=document.querySelector('[class*="sprite-selector_sprite-selector"]');
        if(panel&&!panel.contains(uploadSprite))panel.append(uploadSprite);
    };
    installSpriteUpload();
    new MutationObserver(installSpriteUpload).observe(document.body,{childList:true,subtree:true});
    installBuiltinLibraryEntries(vm);
    new MutationObserver(()=>installBuiltinLibraryEntries(vm)).observe(document.body,{childList:true,subtree:true});
    const soundFile=document.createElement('input');soundFile.type='file';soundFile.accept='audio/*,.wav,.mp3,.ogg,.m4a,.webm,.flac';soundFile.hidden=true;document.body.append(soundFile);
    soundFile.addEventListener('change',async()=>{
        const audio=soundFile.files[0];if(!audio)return;
        try{notify('Adding sound…');await addUploadedSound(vm,audio);notify('Sound added.');}
        catch(error){notify(error.message,true);}finally{soundFile.value='';}
    });
    const uploadSound=document.createElement('button');uploadSound.type='button';uploadSound.className='delta-upload-sound-choice';uploadSound.textContent='↑  Upload from computer';
    uploadSound.addEventListener('click',()=>{document.querySelector('.sound-dropup')?.classList.remove('is-open');soundFile.click();});
    const recordSound=createSoundRecorder(vm);
    const installSoundUpload=()=>{
        document.querySelectorAll('.sound-dropup').forEach(group=>{
            if(!group.contains(uploadSound))group.append(uploadSound);
            if(!group.contains(recordSound))group.append(recordSound);
        });
    };
    installSoundUpload();
    new MutationObserver(installSoundUpload).observe(document.body,{childList:true,subtree:true});
    file.addEventListener('change',async()=>{
        if(!file.files[0])return;
        try {
            notify('Opening project…');
            const warnings=await importProject(vm,await file.files[0].arrayBuffer());
            title=file.files[0].name.replace(/[.](sb3|json)$/i,'');name.value=title;shareId=null;
            notify(warnings.length ? 'Opened. These blocks are not supported by this historical VM: '+warnings.join(', ') : 'Project opened.',!!warnings.length);
        }catch(error){notify(error.message,true);}finally{file.value='';}
    });
    document.addEventListener('click',async event=>{
        const item=event.target.closest('.menu-bar_menu-item_2lssx');
        if (!item) return;
        const label=item.textContent.trim();
        if(label !== 'Save' && label !== 'Load')return;
        event.preventDefault();event.stopImmediatePropagation();
        if(label==='Load'){file.click();return;}
        try {notify('Packing .sb3…');download(await exportProject(vm),title);notify('Saved as .sb3.');}catch(error){notify(error.message,true);}
    },true);

    const dialog=document.createElement('dialog');dialog.className='delta-share-dialog';
    dialog.innerHTML='<form><button type="button" class="delta-dialog-close" aria-label="Close">×</button><h2>Share your project</h2><label>Title<input name="title" required maxlength="100"></label><label>Instructions & credits<textarea name="description" rows="5" maxlength="4000" placeholder="How do you play? Who helped?"></textarea></label><p>Shared publicly in the Delta community. Maximum 5 MB.</p><p class="delta-share-status" role="status"></p><div class="delta-share-result" hidden><a target="_blank" rel="noopener">View project ↗</a><button type="button" class="delta-copy-link">Copy link</button></div><button class="delta-publish" type="submit">Share project</button></form>';
    document.body.append(dialog);
    dialog.querySelector('.delta-dialog-close').onclick=()=>dialog.close();
    share.onclick=()=>{
        dialog.querySelector('[name=title]').value=title;
        dialog.querySelector('[name=description]').value=description;
        dialog.querySelector('.delta-share-status').textContent=session.user ? '' : 'Sign in to Websim before sharing. You can still save .sb3 files locally.';
        dialog.querySelector('.delta-publish').disabled=!session.user;
        dialog.querySelector('.delta-publish').textContent=shareId ? 'Update shared project' : 'Share project';
        dialog.showModal();
    };
    let sharedURL='';
    dialog.querySelector('.delta-copy-link').onclick=async()=>{try{await navigator.clipboard.writeText(sharedURL);dialog.querySelector('.delta-share-status').textContent='Link copied.';}catch{dialog.querySelector('.delta-share-status').textContent=sharedURL;}};
    dialog.querySelector('form').onsubmit=async event=>{
        event.preventDefault();const submit=dialog.querySelector('.delta-publish'),status=dialog.querySelector('.delta-share-status');
        submit.disabled=true;status.textContent='Packing and uploading…';
        try {
            title=dialog.querySelector('[name=title]').value.trim();description=dialog.querySelector('[name=description]').value;name.value=title;
            const blob=await exportProject(vm);
            if(blob.size>5*1024*1024)throw new Error('Project is larger than 5 MB. Use Save to download it instead.');
            const data=new FormData();data.set('title',title);data.set('description',description);data.set('project',blob,'project.sb3');
            const renderer=vm.runtime.renderer;
            try {renderer.draw();const thumb=await new Promise(r=>renderer._gl.canvas.toBlob(r,'image/png'));if(thumb)data.set('thumbnail',thumb,'thumbnail.png');}catch{}
            const result=await fetchJSON('/api/projects'+(shareId?'/'+shareId:''),{method:shareId?'PUT':'POST',body:data});
            shareId=result.id;sharedURL=new URL('project.html?id='+shareId,location.href).href;
            const view=dialog.querySelector('.delta-share-result a');view.href=sharedURL;dialog.querySelector('.delta-share-result').hidden=false;
            status.textContent='Your project is shared!';share.textContent='Shared';submit.textContent='Update shared project';
        }catch(error){status.textContent=error.message;}finally{submit.disabled=false;}
    };
    if (params.get('project')) {
        try {
            notify('Opening shared project…');
            const project=await fetchJSON('/api/projects/'+encodeURIComponent(params.get('project')));
            const response=await fetch(project.project_url);if(!response.ok)throw new Error('Project download failed.');
            const warnings=await importProject(vm,await response.arrayBuffer());
            title=project.title;description=project.description;name.value=title;
            if(session.user?.id===project.user_id){shareId=project.id;share.textContent='Shared';}
            if(warnings.length)notify('Some blocks are unsupported: '+warnings.join(', '),true);else document.querySelector('.delta-toast')?.setAttribute('hidden','');
        }catch(error){notify(error.message,true);}
    }
}
