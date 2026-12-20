/* Camera access is requested only when a script explicitly turns video on. */
window.DeltaVideo = class DeltaVideo {
    constructor(runtime) {
        this.runtime = runtime;
        this.transparency = 50;
        this.motion = 0;
        this.direction = 0;
        this.generation = 0;
        this.skin = null;
        this.drawable = null;
        this.frame = document.createElement('canvas');
        this.frame.width = 480;
        this.frame.height = 360;
        this.context = this.frame.getContext('2d', {willReadFrequently:true});
        this.analysis = document.createElement('canvas');
        this.analysis.width = 48;
        this.analysis.height = 36;
        this.analysisContext = this.analysis.getContext('2d', {willReadFrequently:true});
    }
    async toggle(mode) {
        mode = String(mode).toUpperCase();
        if (mode === 'OFF') { this.stop(); return; }
        this.flipped = mode === 'ONFLIPPED';
        if (this.stream) return;
        if (this.pending) return this.pending;
        const generation = ++this.generation;
        this.pending = (async () => {
            try {
                if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is unavailable in this browser.');
                const stream = await navigator.mediaDevices.getUserMedia({video:true, audio:false});
                if (generation !== this.generation) { stream.getTracks().forEach(t => t.stop()); return; }
                this.stream = stream;
                this.video = document.createElement('video');
                this.video.muted = true;
                this.video.playsInline = true;
                this.video.srcObject = stream;
                await this.video.play();
                if (generation !== this.generation) return;
                this.interval = setInterval(() => this.update(), 67);
                this.update();
            } catch (error) {
                this.stop();
                this.runtime.emit('SAY', this.runtime.getEditingTarget(), 'say', 'Camera: ' + error.message);
            } finally { this.pending = null; }
        })();
        return this.pending;
    }
    update() {
        if (!this.video?.videoWidth) return;
        const ctx = this.context;
        ctx.save();
        if (!this.flipped) { ctx.translate(480, 0); ctx.scale(-1, 1); }
        ctx.drawImage(this.video, 0, 0, 480, 360);
        ctx.restore();
        const ac = this.analysisContext;
        ac.drawImage(this.frame, 0, 0, 48, 36);
        const data = ac.getImageData(0, 0, 48, 36).data;
        let activity = 0, x = 0, y = 0, changed = 0;
        if (this.previous) {
            for (let i = 0; i < data.length; i += 4) {
                const diff = (Math.abs(data[i]-this.previous[i]) + Math.abs(data[i+1]-this.previous[i+1]) + Math.abs(data[i+2]-this.previous[i+2])) / 3;
                if (diff > 20) {
                    activity += diff; changed++;
                    x += (i / 4 % 48) * diff;
                    y += Math.floor(i / 4 / 48) * diff;
                }
            }
        }
        this.motion = Math.min(100, Math.round(changed / (48*36) * 200));
        if (activity > 0) {
            const center = [x/activity, y/activity];
            if (this.center) {
                const dx = center[0] - this.center[0], dy = center[1] - this.center[1];
                if (Math.hypot(dx,dy) > .1) this.direction = Math.round(Math.atan2(dx,-dy)*180/Math.PI);
            }
            this.center = center;
        }
        this.previous = data;
        const renderer = this.runtime.renderer;
        if (!renderer) return;
        if (this.skin === null) {
            this.skin = renderer.createBitmapSkin(this.frame, 1, [240,180]);
            this.drawable = renderer.createDrawable();
            renderer.updateDrawableProperties(this.drawable, {skinId:this.skin, position:[0,0], scale:[100,100], direction:90, visible:true, ghost:this.transparency});
            renderer.setDrawableOrder(this.drawable, 1);
        } else {
            renderer._allSkins[this.skin].setBitmap(this.frame, 1, [240,180]);
        }
        this.runtime.requestRedraw();
    }
    setTransparency(value) {
        this.transparency = Math.max(0, Math.min(100, Number(value) || 0));
        if (this.drawable !== null) this.runtime.renderer.updateDrawableProperties(this.drawable, {ghost:this.transparency});
        this.runtime.requestRedraw();
    }
    read(kind) { return String(kind).toUpperCase() === 'DIRECTION' ? this.direction : this.motion; }
    stop() {
        this.generation++;
        clearInterval(this.interval);
        this.stream?.getTracks().forEach(track => track.stop());
        this.stream = null;
        if (this.video) { this.video.pause(); this.video.srcObject = null; }
        if (this.drawable !== null) this.runtime.renderer?.destroyDrawable(this.drawable);
        if (this.skin !== null) this.runtime.renderer?.destroySkin(this.skin);
        this.skin = this.drawable = null;
        this.previous = this.center = null;
        this.motion = this.direction = 0;
        this.runtime.requestRedraw();
    }
};
