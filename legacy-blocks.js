/* Restored opcodes from this editor's bundled Scratch Blocks definitions. */
(() => {
    const number = (name, value) => '<value name="' + name + '"><shadow type="math_number"><field name="NUM">' + value + '</field></shadow></value>';
    const menu = (name, type, field, value) => '<value name="' + name + '"><shadow type="' + type + '"><field name="' + field + '">' + value + '</field></shadow></value>';
    const block = (type, inputs = '') => '<block type="' + type + '">' + inputs + '</block>';
    const drum = menu('DRUM', 'sound_drums_menu', 'DRUM', 1);
    const instrument = menu('INSTRUMENT', 'sound_instruments_menu', 'INSTRUMENT', 1);
    const musicXML = '<sep gap="36"/>' + [
        block('sound_playdrumforbeats', drum + number('BEATS', .25)),
        block('sound_restforbeats', number('BEATS', .25)),
        block('sound_playnoteforbeats', number('NOTE', 60) + number('BEATS', .5)),
        block('sound_setinstrumentto', instrument),
        block('sound_changetempoby', number('TEMPO', 20)),
        block('sound_settempotobpm', number('TEMPO', 60)), block('sound_tempo')
    ].join('');
    const sensingXML = '<sep gap="36"/>' + block('sensing_username') +
        block('sensing_videoon', menu('VIDEOONMENU1', 'sensing_videoonmenuone', 'VIDEOONMENU1', 'MOTION') + menu('VIDEOONMENU2', 'sensing_videoonmenutwo', 'VIDEOONMENU2', 'STAGE')) +
        block('sensing_videotoggle', menu('VIDEOTOGGLEMENU', 'sensing_videotogglemenu', 'VIDEOTOGGLEMENU', 'ON')) +
        block('sensing_setvideotransparency', number('TRANSPARENCY', 50));
    const penXML = '<category name="Pen" colour="#0fBD8C" secondaryColour="#0B8E69">' + [
        block('pen_clear'), block('pen_stamp'), block('pen_pendown'), block('pen_penup'),
        block('pen_setpencolortocolor', '<value name="COLOR"><shadow type="colour_picker"><field name="COLOUR">#0000ff</field></shadow></value>'),
        block('pen_changepencolorby', number('COLOR', 10)), block('pen_setpencolortonum', number('COLOR', 0)),
        block('pen_changepenshadeby', number('SHADE', 10)), block('pen_setpenshadeto', number('SHADE', 50)),
        block('pen_changepensizeby', number('SIZE', 1)), block('pen_setpensizeto', number('SIZE', 1)),
        block('pen_changepentransparencyby', number('TRANSPARENCY', 10)), block('pen_setpentransparencyto', number('TRANSPARENCY', 0))
    ].join('') + '</category>';
    window.deltaRestoreToolbox = xml => {
        // Only add entries once; this function also runs on sprite/stage changes.
        const add = (name, content) => {
            const start = xml.indexOf('<category name="' + name + '"');
            if (start < 0) return;
            const end = xml.indexOf('</category>', start);
            xml = xml.slice(0, end) + content + xml.slice(end);
        };
        if (!xml.includes('type="sound_playdrumforbeats"')) add('Sound', musicXML);
        if (!xml.includes('type="sensing_username"')) add('Sensing', sensingXML);
        if (!xml.includes('name="Pen"')) xml = xml.replace('</xml>', penXML + '</xml>');
        return xml;
    };

    window.deltaInstallVM = vm => {
        if (vm.deltaLegacy) return;
        const runtime = vm.runtime;
        const {Pen, Music} = window.deltaVendor;
        const pen = new Pen(runtime);
        // Use the bundled, locally hosted instrument samples and original music engine.
        // Catch unavailable audio without turning a block into an unhandled rejection.
        Music.prototype._loadSound = function(path, index, buffers) {
            const context = this.runtime.audioEngine?.audioContext;
            if (!context) return Promise.resolve();
            return fetch('static/extension-assets/scratch3_music/' + path + '.mp3')
                .then(response => { if (!response.ok) throw new Error('Missing music sample: ' + path); return response.arrayBuffer(); })
                .then(data => context.decodeAudioData(data))
                .then(buffer => { buffers[index] = buffer; })
                .catch(error => console.warn(error.message));
        };
        const music = new Music(runtime);
        const originalDrum = music._playDrumNum;
        music._playDrumNum = function(util, index) {
            if (this._drumBuffers[index]) return originalDrum.call(this, util, index);
        };
        const primitives = runtime._primitives;
        const bind = (opcode, object, method, remap) => {
            primitives[opcode] = (args, util) => object[method](remap ? remap(args) : args, util);
        };
        const penMethods = {
            pen_clear:'clear', pen_stamp:'stamp', pen_pendown:'penDown', pen_penup:'penUp',
            pen_setpencolortocolor:'setPenColorToColor', pen_changepenshadeby:'changePenShadeBy',
            pen_setpenshadeto:'setPenShadeToNumber', pen_changepensizeby:'changePenSizeBy', pen_setpensizeto:'setPenSizeTo'
        };
        Object.entries(penMethods).forEach(([opcode, method]) => bind(opcode, pen, method));
        bind('pen_changepencolorby', pen, 'changePenHueBy', a => ({HUE:a.COLOR}));
        bind('pen_setpencolortonum', pen, 'setPenHueToNumber', a => ({HUE:a.COLOR}));
        bind('pen_changepentransparencyby', pen, 'changePenColorParamBy', a => ({COLOR_PARAM:'transparency', VALUE:a.TRANSPARENCY}));
        bind('pen_setpentransparencyto', pen, 'setPenColorParamTo', a => ({COLOR_PARAM:'transparency', VALUE:a.TRANSPARENCY}));
        const musicMethods = {
            sound_playdrumforbeats:'playDrumForBeats', sound_restforbeats:'restForBeats', sound_playnoteforbeats:'playNoteForBeats',
            sound_setinstrumentto:'setInstrument', sound_changetempoby:'changeTempo', sound_settempotobpm:'setTempo', sound_tempo:'getTempo'
        };
        Object.entries(musicMethods).forEach(([opcode, method]) => bind(opcode, music, method));
        let username = '';
        if (window.websim?.getUser) window.websim.getUser().then(user => { username = user?.username === 'anonymous' ? '' : user?.username || ''; }).catch(() => {});
        primitives.sensing_username = () => username;
        runtime.monitorBlockInfo.sound_tempo = {};
        runtime.monitorBlockInfo.sensing_username = {};
        runtime.monitorBlockInfo.sensing_videoon = {};

        // The 2017 VM had no implementation for the show/hide data commands.
        function monitor(args, util, list, visible) {
            const field = list ? 'LIST' : 'VARIABLE';
            const ref = args[field];
            if (!ref) return;
            const variable = util.target.lookupVariableById(ref.id);
            if (!variable) return;
            const stage = runtime.getTargetForStage();
            const owner = stage?.variables[ref.id] ? stage : util.target;
            const blocks = runtime.monitorBlocks;
            if (!blocks.getBlock(ref.id)) blocks.createBlock({
                id:ref.id, opcode:list ? 'data_listcontents' : 'data_variable',
                inputs:{}, fields:{[field]:{name:field, id:ref.id, value:variable.name}},
                next:null, parent:null, topLevel:true, shadow:false, isMonitored:false,
                targetId:owner.isStage ? null : owner.id
            });
            blocks.changeBlock({id:ref.id, element:'checkbox', value:visible}, runtime);
            // changeBlock's generic category metadata does not know variable ownership.
            blocks.getBlock(ref.id).targetId = owner.isStage ? null : owner.id;
            const entry = runtime._monitorState.get(ref.id);
            if (entry) runtime.requestUpdateMonitor(entry
                .set('targetId', owner.isStage ? null : owner.id)
                .set('spriteName', owner.isStage ? null : owner.getName()));
        }
        primitives.data_showvariable = (a,u) => monitor(a,u,false,true);
        primitives.data_hidevariable = (a,u) => monitor(a,u,false,false);
        primitives.data_showlist = (a,u) => monitor(a,u,true,true);
        primitives.data_hidelist = (a,u) => monitor(a,u,true,false);
        const video = new window.DeltaVideo(runtime);
        primitives.sensing_videotoggle = a => video.toggle(a.VIDEOTOGGLEMENU);
        primitives.sensing_setvideotransparency = a => video.setTransparency(a.TRANSPARENCY);
        primitives.sensing_videoon = a => video.read(a.VIDEOONMENU1);
        runtime.on('PROJECT_STOP_ALL', () => video.stop());
        window.addEventListener('pagehide', () => video.stop());
        vm.deltaLegacy = {pen, music, video};
        window.deltaVM = vm;
    };
})();
