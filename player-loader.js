import { importProject } from './project-codec.js';
import { setupFullscreen } from './player-fullscreen.js';
setupFullscreen();

// The UI, resize handling, stage and run controls come from the original
// December 12, 2017 standalone player.js, not from a hidden editor.
const status=document.getElementById('player-status');
const projectId=new URLSearchParams(location.search).get('project');
async function loadSharedProject() {
    if (!projectId) return;
    status.textContent='Opening project…';status.hidden=false;
    let attempts=0;
    while (!window.deltaVM?.runtime.targets.length && attempts++<200) await new Promise(resolve=>setTimeout(resolve,100));
    const vm=window.deltaVM;
    if (!vm?.runtime.targets.length) throw new Error('The player could not start. Reload to try again.');
    const metadata=await fetch('/api/projects/'+encodeURIComponent(projectId));
    const project=await metadata.json();
    if (!metadata.ok) throw new Error(project.error || 'Could not load the project.');
    const archive=await fetch(project.project_url);
    if (!archive.ok) throw new Error('Could not download the project.');
    const warnings=await importProject(vm,await archive.arrayBuffer());
    if (warnings.length) {
        status.textContent='Unsupported by this historical player: '+warnings.join(', ');
    } else status.hidden=true;
}
loadSharedProject().catch(error=>{
    status.textContent=error.message;status.classList.add('error');status.hidden=false;
});
// Resume suspended Web Audio on the visitor's first player interaction.
document.addEventListener('pointerdown',()=>{
    const context=window.deltaVM?.runtime.audioEngine?.audioContext;
    if (context?.state==='suspended') context.resume().catch(()=>{});
},true);
window.addEventListener('pagehide',()=>window.deltaVM?.stopAll());
