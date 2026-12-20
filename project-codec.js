import { unzipSync, zipSync, strFromU8, strToU8 } from './vendor/fflate.js';

const clone = value => JSON.parse(JSON.stringify(value));
const primitiveTypes = {4:'math_number',5:'math_positive_number',6:'math_whole_number',7:'math_integer',8:'math_angle',9:'colour_picker',10:'text',11:'event_broadcast_menu',12:'data_variable',13:'data_listcontents'};
const aliases = {
    music_playDrumForBeats:'sound_playdrumforbeats', music_restForBeats:'sound_restforbeats',
    music_playNoteForBeats:'sound_playnoteforbeats', music_setInstrument:'sound_setinstrumentto',
    music_setTempo:'sound_settempotobpm', music_changeTempo:'sound_changetempoby', music_getTempo:'sound_tempo',
    music_menu_DRUM:'sound_drums_menu', music_menu_INSTRUMENT:'sound_instruments_menu',
    pen_clear:'pen_clear',pen_stamp:'pen_stamp',pen_penDown:'pen_pendown',pen_penUp:'pen_penup',
    pen_setPenColorToColor:'pen_setpencolortocolor',pen_changePenSizeBy:'pen_changepensizeby',pen_setPenSizeTo:'pen_setpensizeto',
    videoSensing_videoOn:'sensing_videoon',videoSensing_videoToggle:'sensing_videotoggle',videoSensing_setVideoTransparency:'sensing_setvideotransparency',
    videoSensing_menu_ATTRIBUTE:'sensing_videoonmenuone',videoSensing_menu_SUBJECT:'sensing_videoonmenutwo',videoSensing_menu_VIDEO_STATE:'sensing_videotogglemenu'
};
const reverseAliases = Object.fromEntries(Object.entries(aliases).map(([a,b])=>[b,a]));
const xmlSafeOpcode = op => String(op).replaceAll('.', '_');

export function modernToLegacy(project) {
    if (!Array.isArray(project.targets) || !project.targets.some(t=>t.isStage)) throw new Error('This file does not contain a Scratch 3 stage.');
    const result = {targets:[],meta:{semver:'3.0.0',agent:'Delta'}};
    for (const source of project.targets) {
        const target = {...clone(source),blocks:{},variables:{}};
        for (const [id,v] of Object.entries(source.variables || {})) target.variables[id] = Array.isArray(v) ? {id,name:v[0],value:v[1],type:'',isPersistent:false} : v;
        for (const [id,v] of Object.entries(source.lists || {})) target.variables[id] = {id,name:v[0],value:v[1],type:'list',isPersistent:false};
        for (const [id,name] of Object.entries(source.broadcasts || {})) target.variables[id] = {id,name,value:name,type:'broadcast_msg',isPersistent:false};
        delete target.lists;
        const addPrimitive = (value,parent,idHint) => {
            const type = Number(value[0]);
            const opcode = primitiveTypes[type] || 'text';
            const id = idHint || 'delta-' + crypto.randomUUID();
            const field = type === 9 ? 'COLOUR' : type === 10 ? 'TEXT' : type === 11 ? 'BROADCAST_OPTION' : type === 12 ? 'VARIABLE' : type === 13 ? 'LIST' : 'NUM';
            const data = {name:field,value:value[1]};
            if (type >= 11) data.id = value[2];
            target.blocks[id] = {id,opcode,inputs:{},fields:{[field]:data},parent:parent || null,next:null,shadow:type < 12,topLevel:!parent};
            if (!parent && type >= 12) { target.blocks[id].x = value[3] || 0; target.blocks[id].y = value[4] || 0; }
            return id;
        };
        for (const [id,raw] of Object.entries(source.blocks || {})) {
            if (Array.isArray(raw)) { addPrimitive(raw,null,id); continue; }
            // Old Delta JSON exports already contain expanded inputs and fields.
            if (raw.id && Object.values(raw.inputs || {}).every(v=>!Array.isArray(v))) {
                const expanded=clone(raw);
                expanded.opcode=aliases[raw.opcode] || aliases[xmlSafeOpcode(raw.opcode)] || xmlSafeOpcode(raw.opcode);
                target.blocks[id] = expanded; continue;
            }
            const block = {...clone(raw),id,opcode:aliases[raw.opcode] || xmlSafeOpcode(raw.opcode),inputs:{},fields:{}};
            for (const [name,entry] of Object.entries(raw.fields || {})) block.fields[name] = Array.isArray(entry) ? {name,value:entry[0],...(entry[1] ? {id:entry[1]} : {})} : entry;
            for (const [name,entry] of Object.entries(raw.inputs || {})) {
                if (!Array.isArray(entry)) { block.inputs[name] = clone(entry); continue; }
                const resolve = value => Array.isArray(value) ? addPrimitive(value,id) : value || null;
                const connected = resolve(entry[1]);
                block.inputs[name] = {name,block:connected,shadow:entry[0] === 1 ? connected : entry[0] === 3 ? resolve(entry[2]) : null};
            }
            if (raw.opcode === 'looks_costumenumbername') block.opcode = raw.fields.NUMBER_NAME?.[0] === 'name' ? 'delta_costumename' : 'looks_costumeorder';
            if (raw.opcode === 'looks_backdropnumbername') block.opcode = raw.fields.NUMBER_NAME?.[0] === 'name' ? 'looks_backdropname' : 'looks_backdroporder';
            if (raw.opcode === 'looks_gotofrontback') block.opcode = raw.fields.FRONT_BACK?.[0] === 'back' ? 'delta_gotoback' : 'looks_gotofront';
            if (raw.opcode === 'looks_goforwardbackwardlayers') {
                block.opcode = raw.fields.FORWARD_BACKWARD?.[0] === 'forward' ? 'delta_forwardlayers' : 'looks_gobacklayers';
                if (block.inputs.NUM) block.inputs.NUM.name = 'NUM';
            }
            if (raw.opcode.startsWith('videoSensing_')) {
                const renames = {ATTRIBUTE:'VIDEOONMENU1',SUBJECT:'VIDEOONMENU2',VIDEO_STATE:'VIDEOTOGGLEMENU'};
                for (const [from,to] of Object.entries(renames)) {
                    if (block.inputs[from]) { block.inputs[to] = {...block.inputs[from],name:to}; delete block.inputs[from]; }
                    if (block.fields[from]) { const value = String(block.fields[from].value).toUpperCase().replaceAll(' ',''); block.fields[to] = {name:to,value:value === 'THISSPRITE' ? 'STAGE' : value}; delete block.fields[from]; }
                }
            }
            target.blocks[id] = block;
        }
        target.costumes = (source.costumes || []).map(c=>({...c,assetId:c.assetId || c.md5ext?.split('.')[0],dataFormat:c.dataFormat || c.md5ext?.split('.').at(-1)}));
        target.sounds = (source.sounds || []).map(c=>({...c,format:c.format === 'adpcm' ? 'adpcm' : '',md5:c.md5ext || c.md5 || c.assetId+'.'+c.dataFormat}));
        result.targets.push(target);
    }
    return result;
}

export function legacyToModern(project) {
    const extensions = new Set();
    const targets = project.targets.map((source,index) => {
        const target = {...clone(source),variables:{},lists:{},broadcasts:{},blocks:{},comments:{},layerOrder:index,volume:source.volume ?? 100};
        delete target.id; delete target.costume; delete target.costumeCount;
        for (const [id,v] of Object.entries(source.variables || {})) {
            if (v.type === 'list') target.lists[id] = [v.name,v.value];
            else if (v.type === 'broadcast_msg') target.broadcasts[id] = v.name;
            else target.variables[id] = [v.name,v.value];
        }
        for (const [id,old] of Object.entries(source.blocks || {})) {
            const block = {...clone(old),inputs:{},fields:{}};
            delete block.id; delete block.children; delete block.isMonitored; delete block.targetId;
            for (const [name,v] of Object.entries(old.fields || {})) block.fields[name] = v.id ? [v.value,v.id] : [v.value,null];
            for (const [name,v] of Object.entries(old.inputs || {})) block.inputs[name] = v.block === v.shadow && v.shadow ? [1,v.block] : v.shadow ? [3,v.block,v.shadow] : [2,v.block];
            block.opcode = reverseAliases[old.opcode] || old.opcode;
            if (old.opcode.startsWith('pen_') && !reverseAliases[old.opcode]) {
                const penMap = {pen_changepencolorby:['pen_changePenHueBy','COLOR','HUE'],pen_setpencolortonum:['pen_setPenHueToNumber','COLOR','HUE'],pen_changepenshadeby:['pen_changePenShadeBy'],pen_setpenshadeto:['pen_setPenShadeToNumber'],pen_changepentransparencyby:['pen_changePenColorParamBy','TRANSPARENCY','VALUE'],pen_setpentransparencyto:['pen_setPenColorParamTo','TRANSPARENCY','VALUE']};
                const map = penMap[old.opcode];
                if (map) { block.opcode=map[0]; if(map[1] && block.inputs[map[1]]) {block.inputs[map[2]]=block.inputs[map[1]];delete block.inputs[map[1]];} }
                if (old.opcode.includes('transparency')) {
                    const menuId = id+'-transparency';
                    target.blocks[menuId] = {opcode:'pen_menu_colorParam',next:null,parent:id,inputs:{},fields:{colorParam:['transparency',null]},shadow:true,topLevel:false};
                    block.inputs.COLOR_PARAM = [1,menuId];
                }
            }
            if (['looks_costumeorder','delta_costumename','looks_backdroporder','looks_backdropname'].includes(old.opcode)) {
                block.opcode = old.opcode.includes('backdrop') ? 'looks_backdropnumbername' : 'looks_costumenumbername';
                block.fields = {NUMBER_NAME:[old.opcode.includes('name') ? 'name' : 'number',null]};
            }
            if (['looks_gotofront','delta_gotoback'].includes(old.opcode)) { block.opcode='looks_gotofrontback';block.fields={FRONT_BACK:[old.opcode === 'delta_gotoback' ? 'back' : 'front',null]}; }
            if (['looks_gobacklayers','delta_forwardlayers'].includes(old.opcode)) {block.opcode='looks_goforwardbackwardlayers';block.fields={FORWARD_BACKWARD:[old.opcode === 'delta_forwardlayers' ? 'forward' : 'backward',null]};}
            if (block.opcode.startsWith('videoSensing_')) {
                const rename = {VIDEOONMENU1:'ATTRIBUTE',VIDEOONMENU2:'SUBJECT',VIDEOTOGGLEMENU:'VIDEO_STATE'};
                for (const [from,to] of Object.entries(rename)) {
                    if (block.inputs[from]) {block.inputs[to]=block.inputs[from];delete block.inputs[from];}
                    if (block.fields[from]) {block.fields[to]=[String(block.fields[from][0]).toLowerCase().replace('onflipped','on-flipped'),null];delete block.fields[from];}
                }
            }
            if (block.opcode.includes('.')) block.opcode=block.opcode.replace('.', '_');
            const extension = block.opcode.split('_')[0];
            if (['music','pen','videoSensing','wedo2'].includes(extension)) extensions.add(extension);
            target.blocks[id] = block;
        }
        target.costumes = (source.costumes || []).map(c=>({name:c.name,assetId:c.assetId,dataFormat:c.dataFormat || c.md5ext?.split('.').at(-1) || 'svg',md5ext:c.assetId+'.'+(c.dataFormat || c.md5ext?.split('.').at(-1) || 'svg'),bitmapResolution:c.bitmapResolution || 1,rotationCenterX:c.rotationCenterX,rotationCenterY:c.rotationCenterY}));
        target.sounds = (source.sounds || []).map(c=>({name:c.name,format:c.format === 'adpcm' ? 'adpcm' : '',assetId:c.assetId || c.md5?.split('.')[0],dataFormat:c.dataFormat || c.md5?.split('.').at(-1) || 'wav',md5ext:c.md5 || c.assetId+'.'+c.dataFormat,rate:c.rate,sampleCount:c.sampleCount}));
        if (source.isStage) { target.tempo = window.deltaVM?.deltaLegacy?.music.tempo || 60;target.videoTransparency=50;target.videoState='off'; }
        return target;
    });
    return {targets,monitors:[],extensions:[...extensions],meta:{semver:'3.0.0',vm:'Delta',agent:'Scratch Delta'}};
}

function registerCompatibility(vm, blocks) {
    const runtime = vm.runtime;
    const p = runtime._primitives;
    const pen = vm.deltaLegacy.pen;
    const methods = {pen_changePenColorParamBy:'changePenColorParamBy',pen_setPenColorParamTo:'setPenColorParamTo',pen_changePenHueBy:'changePenHueBy',pen_setPenHueToNumber:'setPenHueToNumber',pen_changePenShadeBy:'changePenShadeBy',pen_setPenShadeToNumber:'setPenShadeToNumber'};
    for (const [opcode,method] of Object.entries(methods)) p[opcode]=(a,u)=>pen[method](a,u);
    p.delta_costumename=(a,u)=>u.target.getCostumes()[u.target.currentCostume]?.name || '';
    p.delta_gotoback=(a,u)=>{runtime.renderer?.setDrawableOrder(u.target.drawableID,1);runtime.requestRedraw();};
    p.delta_forwardlayers=(a,u)=>{runtime.renderer?.setDrawableOrder(u.target.drawableID,Number(a.NUM)||0,true,1);runtime.requestRedraw();};
    const unknown = new Set();
    for (const target of blocks.targets) for (const b of Object.values(target.blocks)) {
        if (window.deltaScratchBlocks && !window.deltaScratchBlocks.Blocks[b.opcode]) {
            // Keep unfamiliar blocks visible and serializable, never execute extension URLs.
            const inputs=Object.keys(b.inputs || {}), fields=Object.entries(b.fields || {});
            const args=fields.map(([name,f])=>({type:'field_input',name,text:String(f.value)})).concat(inputs.map(name=>({type:'input_value',name})));
            const isReporter=b.opcode === 'delta_costumename' || b.opcode === 'pen_menu_colorParam';
            window.deltaScratchBlocks.Blocks[b.opcode]={init(){this.jsonInit({message0:b.opcode.replaceAll('_',' ') + args.map((a,i)=>' %'+(i+1)).join(''),args0:args,colour:'#9966ff',colourSecondary:'#855cd6',colourTertiary:'#774dcb',...(isReporter ? {output:'String',outputShape:2} : {previousStatement:null,nextStatement:null})});}};
        }
        if (!p[b.opcode] && !runtime._hats[b.opcode] && !b.shadow && !b.opcode.startsWith('procedures_') && !b.opcode.startsWith('argument_')) unknown.add(b.opcode);
    }
    return [...unknown];
}

export async function importProject(vm, buffer) {
    const bytes = new Uint8Array(buffer);
    if (bytes.byteLength > 25*1024*1024) throw new Error('Import limit: 25 MB.');
    let project;
    if (bytes[0] === 80 && bytes[1] === 75) {
        let total=0;
        const files = unzipSync(bytes,{filter:entry=>{
            total += entry.originalSize;
            if (total > 60*1024*1024) throw new Error('Expanded project is too large.');
            return entry.name === 'project.json' || /^[a-f0-9]{32}[.][a-zA-Z0-9]+$/.test(entry.name);
        }});
        if (!files['project.json']) throw new Error('The archive has no project.json.');
        project = JSON.parse(strFromU8(files['project.json']));
        if (!project.targets) throw new Error('This is an .sb2 project. Import its original JSON using the legacy loader.');
        for (const target of project.targets) {
            for (const c of target.costumes || []) {
                const name=c.md5ext || c.assetId+'.'+c.dataFormat;
                if (files[name]) vm.runtime.storage.cache((c.dataFormat || name.split('.').at(-1)) === 'svg' ? vm.runtime.storage.AssetType.ImageVector : vm.runtime.storage.AssetType.ImageBitmap,c.dataFormat || name.split('.').at(-1),files[name],c.assetId || name.split('.')[0]);
            }
            for (const c of target.sounds || []) {
                const name=c.md5ext || c.md5 || c.assetId+'.'+c.dataFormat;
                if (files[name]) vm.runtime.storage.cache(vm.runtime.storage.AssetType.Sound,c.dataFormat || name.split('.').at(-1),files[name],c.assetId || name.split('.')[0]);
            }
        }
    } else project=JSON.parse(strFromU8(bytes));
    if (!project.targets) { await vm.loadProject(JSON.stringify(project));return []; }
    const legacy=modernToLegacy(project);
    const unsupported=registerCompatibility(vm,legacy);
    // The source VM clears before parsing, so validate/convert the entire archive first.
    await vm.loadProject(JSON.stringify(legacy));
    const stage=project.targets.find(t=>t.isStage);
    if (stage?.tempo) vm.deltaLegacy.music.setTempo({TEMPO:stage.tempo});
    project.targets.forEach((source,i)=>{
        const target=vm.runtime.targets[i];
        if (!target) return;
        if (source.draggable !== undefined) target.draggable=!!source.draggable;
        if (source.volume !== undefined) vm.runtime._primitives.sound_setvolumeto({VOLUME:source.volume},{target,runtime:vm.runtime});
    });
    return unsupported;
}

export async function exportProject(vm) {
    const modern=legacyToModern(JSON.parse(vm.toJSON()));
    const files={'project.json':strToU8(JSON.stringify(modern))};
    for (const target of modern.targets) for (const asset of [...target.costumes,...target.sounds]) {
        const cached=vm.runtime.storage.get(asset.assetId);
        const bytes=cached?.data || (await vm.runtime.storage.load(asset.dataFormat === 'svg' ? vm.runtime.storage.AssetType.ImageVector : target.sounds.includes(asset) ? vm.runtime.storage.AssetType.Sound : vm.runtime.storage.AssetType.ImageBitmap,asset.assetId,asset.dataFormat))?.data;
        if (!bytes) throw new Error('Could not export asset: '+asset.name);
        files[asset.md5ext]=bytes;
    }
    return new Blob([zipSync(files,{level:6})],{type:'application/octet-stream'});
}
