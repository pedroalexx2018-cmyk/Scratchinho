import { enhanceSoundMenus } from './sound-menu.js';
import { setupEditorProjects } from './editor-projects.js';
setupEditorProjects().catch(error => console.error(error));

// The historical webpack entry mounts the original Scratch editor.
window.onbeforeunload = null;

// Preserve names and tooltips when controls become icon-only.
function labelControls() {
    const logo = document.querySelector('.menu-bar_logo-wrapper_2DyAU');
    if (logo && !logo.querySelector('.delta-label')) {
        const label = document.createElement('span');
        label.className = 'delta-label';
        label.textContent = 'Delta';
        logo.append(label);
    }
    document.querySelectorAll('.icon-button_container_278u5').forEach(button => {
        const label = button.querySelector('.icon-button_title_36ChS')?.textContent.trim();
        if (!label) return;
        if (button.getAttribute('aria-label') !== label) {
            button.setAttribute('aria-label', label);
            button.title = label;
        }
        button.tabIndex = 0;
    });
    enhanceSoundMenus();
}
labelControls();
new MutationObserver(labelControls).observe(document.body, {childList: true, subtree: true, characterData: true});
document.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.icon-button_container_278u5')) {
        event.preventDefault();
        event.target.click();
    }
});
