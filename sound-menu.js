const groupSelector = '.selector_new-buttons_2qHDd';
const soundIcon = 'e291bffc965fa1ca8f828ccb2000829a.svg';

function closeMenus(except) {
    document.querySelectorAll('.sound-dropup').forEach(group => {
        if (group === except) return;
        group.classList.remove('is-open');
        group.querySelector('.sound-dropup-toggle')?.setAttribute('aria-expanded', 'false');
    });
}

export function enhanceSoundMenus() {
    document.querySelectorAll(groupSelector).forEach(group => {
        if (group.classList.contains('sound-dropup')) return;
        const sound = group.querySelector('img[src$="' + soundIcon + '"]');
        if (!sound) return;
        const choices = [...group.querySelectorAll('.icon-button_container_278u5')];
        if (choices.length !== 2) return;
        group.classList.add('sound-dropup');
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'sound-dropup-toggle';
        toggle.setAttribute('aria-label', 'Add sound');
        toggle.title = 'Add sound';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-haspopup', 'true');
        toggle.addEventListener('click', () => {
            closeMenus(group);
            const open = group.classList.toggle('is-open');
            toggle.setAttribute('aria-expanded', String(open));
        });
        toggle.addEventListener('keydown', event => {
            if (event.key === 'ArrowUp') {
                event.preventDefault();
                closeMenus(group);
                group.classList.add('is-open');
                toggle.setAttribute('aria-expanded', 'true');
                choices[0].focus();
            }
        });
        choices.forEach(choice => choice.addEventListener('click', () => closeMenus()));
        group.append(toggle);
    });
}

document.addEventListener('click', event => {
    if (!event.target.closest('.sound-dropup')) closeMenus();
});
document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
        const open = document.querySelector('.sound-dropup.is-open');
        closeMenus();
        open?.querySelector('.sound-dropup-toggle')?.focus();
    }
});
