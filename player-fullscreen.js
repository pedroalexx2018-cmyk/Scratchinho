// Extend the historical player's controls without remounting its VM or stage.
export function setupFullscreen() {
    const button=document.getElementById('player-fullscreen');
    const icon=button.querySelector('img');
    let restoreEmbed=null;
    const nativeElement=()=>document.fullscreenElement || document.webkitFullscreenElement;
    const isFullscreen=()=>!!nativeElement() || !!restoreEmbed;
    function sync() {
        const active=isFullscreen();
        const label=active ? 'Exit fullscreen' : 'Enter fullscreen';
        button.title=label;button.setAttribute('aria-label',label);button.setAttribute('aria-pressed',String(active));
        icon.src=active ? 'www/exit-fullscreen.svg' : 'www/fullscreen.svg';
        // The original player fits its stage to a centered 4:3 rectangle, with
        // 40 pixels reserved for controls. Keep this button in that same bar.
        const width=Math.max(0,Math.min(window.innerWidth,(window.innerHeight-40)*4/3));
        button.style.left=(window.innerWidth/2+width/2-36)+'px';
    }
    function resize() {
        window.dispatchEvent(new Event('resize'));
        sync();
    }
    function escape(event) {
        if (event.key==='Escape' && restoreEmbed) {
            event.preventDefault();exit();
        }
    }
    function expandEmbed() {
        // Some embedded browsers deny the Fullscreen API. In that case, expand
        // our same-origin project iframe into presentation view instead.
        try {
            const frame=window.frameElement;
            if (!frame || window.parent===window) return false;
            const parentDocument=window.parent.document;
            const oldStyle=frame.getAttribute('style');
            const bodyOverflow=parentDocument.body.style.overflow;
            const rootOverflow=parentDocument.documentElement.style.overflow;
            frame.style.cssText+=';position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;z-index:2147483000!important;border:0!important;border-radius:0!important;background:white!important;';
            parentDocument.body.style.overflow='hidden';
            parentDocument.documentElement.style.overflow='hidden';
            parentDocument.addEventListener('keydown',escape);
            restoreEmbed=()=>{
                if(oldStyle===null)frame.removeAttribute('style');else frame.setAttribute('style',oldStyle);
                parentDocument.body.style.overflow=bodyOverflow;
                parentDocument.documentElement.style.overflow=rootOverflow;
                parentDocument.removeEventListener('keydown',escape);
            };
            resize();return true;
        } catch { return false; }
    }
    async function exit() {
        if (restoreEmbed) {
            const restore=restoreEmbed;restoreEmbed=null;restore();resize();
        } else if (nativeElement()) {
            if(document.exitFullscreen)await document.exitFullscreen();
            else if(document.webkitExitFullscreen)document.webkitExitFullscreen();
        }
        sync();button.focus({preventScroll:true});
    }
    button.addEventListener('click',async()=>{
        if(button.disabled)return;
        button.disabled=true;
        try {
            if(isFullscreen()) {await exit();return;}
            const root=document.documentElement;
            let entered=false;
            try {
                if(root.requestFullscreen) {await root.requestFullscreen();entered=true;}
                else if(root.webkitRequestFullscreen) {root.webkitRequestFullscreen();entered=true;}
            } catch { /* Use same-origin presentation view below. */ }
            if(!entered && !expandEmbed()) {
                const status=document.getElementById('player-status');
                status.textContent='Fullscreen is unavailable in this browser or embed.';
                status.classList.add('error');status.hidden=false;
            }
        } finally {button.disabled=false;sync();}
    });
    document.addEventListener('fullscreenchange',()=>{resize();button.focus({preventScroll:true});});
    document.addEventListener('webkitfullscreenchange',resize);
    document.addEventListener('keydown',escape);
    window.addEventListener('resize',sync);
    window.addEventListener('pagehide',()=>{if(restoreEmbed){restoreEmbed();restoreEmbed=null;}});
    sync();
}
