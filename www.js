const params=new URLSearchParams(location.search);
const request=async url=>{const response=await fetch(url);const data=await response.json();if(!response.ok)throw new Error(data.error || 'Could not load projects.');return data;};
function author(username) {
    const link=document.createElement('a');link.className='author';link.href='https://websim.com/@'+encodeURIComponent(username);link.target='_blank';link.rel='noopener';
    const avatar=document.createElement('img');avatar.src='https://images.websim.com/avatar/'+encodeURIComponent(username);avatar.alt='';
    link.append(avatar,document.createTextNode('@'+username));return link;
}
async function session() {
    try {const data=await request('/api/session');const host=document.querySelector('#session');if(data.user)host.append(author(data.user.username));else{const link=document.createElement('a');link.href='https://websim.com';link.target='_blank';link.rel='noopener';link.textContent='Sign in on Websim';host.append(link);}}catch{}
}
session();
const search=document.querySelector('#search');
search?.addEventListener('submit',event=>{event.preventDefault();location.href='index.html?view=explore&q='+encodeURIComponent(new FormData(search).get('q'));});
if(document.querySelector('#home')) {
    const mode=params.get('view'),query=(params.get('q') || '').trim();
    const mine=mode==='mine';let next=null,all=[];
    if(mode || query)document.querySelector('#intro').hidden=true;
    document.querySelector('#section-title').textContent=query ? 'Search: '+query : mine ? 'My Shared Projects' : mode==='explore' ? 'Explore Projects' : 'Shared Projects';
    if(query)search.elements.q.value=query;
    const status=document.querySelector('#list-status'),container=document.querySelector('#projects'),more=document.querySelector('#load-more');
    function render() {
        const projects=all.filter(p=>!query || (p.title+' '+p.username+' '+p.description).toLowerCase().includes(query.toLowerCase()));
        container.replaceChildren();
        for(const project of projects) {
            const card=document.createElement('article');card.className='project-card';
            const link=document.createElement('a');link.href='project.html?id='+encodeURIComponent(project.id);
            const image=document.createElement('img');image.className='thumbnail';image.src=project.thumbnail_url || 'www/cat.svg';image.alt=project.title;image.loading='lazy';
            const title=document.createElement('span');title.className='title';title.textContent=project.title;
            link.append(image,title);card.append(link,author(project.username));container.append(card);
        }
        document.querySelector('#project-count').textContent=projects.length ? projects.length+' project'+(projects.length===1?'':'s') : '';
        status.hidden=projects.length>0;
        if(!projects.length) {
            status.replaceChildren(document.createTextNode(query ? 'No matching projects in the loaded results.' : mine ? 'Your shared projects will appear here. ' : 'A new place for your ideas. Share the first project! '));
            if(!query){const create=document.createElement('a');create.href='editor.html';create.textContent='Create a project →';status.append(create);}
        }
        more.hidden=!next;
    }
    async function load() {
        more.disabled=true;
        try {const data=await request('/api/projects?mine='+(mine?'1':'0')+(next?'&before='+next:''));all.push(...data.projects);next=data.next;render();}
        catch(error){status.hidden=false;status.textContent=error.message;}
        finally{more.disabled=false;}
    }
    more.onclick=load;load();
}
if(document.querySelector('#project-view')) {
    (async()=>{
        const status=document.querySelector('#project-status');
        try {
            const id=params.get('id');if(!id)throw new Error('No project selected.');
            const project=await request('/api/projects/'+encodeURIComponent(id));
            document.title=project.title.slice(0,30);
            document.querySelector('#project-title').textContent=project.title;
            document.querySelector('#project-author').append(author(project.username));
            document.querySelector('#description').textContent=project.description || 'No instructions yet.';
            document.querySelector('#project-date').textContent='Shared '+new Date(project.created_at).toLocaleDateString();
            document.querySelector('#see-inside').href='editor.html?project='+encodeURIComponent(id);
            document.querySelector('#player').src='player.html?project='+encodeURIComponent(id);
            const url=new URL('project.html?id='+id,location.href).href;
            document.querySelector('#project-link').value=url;
            document.querySelector('#copy-project-link').onclick=async()=>{try{await navigator.clipboard.writeText(url);document.querySelector('#copy-status').textContent='Copied!';}catch{document.querySelector('#project-link').select();document.querySelector('#copy-status').textContent='Select and copy the link.';}};
            document.querySelector('#download-project').onclick=async()=>{
                const button=document.querySelector('#download-project');button.disabled=true;
                try{const response=await fetch(project.project_url);if(!response.ok)throw new Error('Download failed.');const a=document.createElement('a');a.href=URL.createObjectURL(await response.blob());a.download=project.title+'.sb3';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}catch(error){document.querySelector('#copy-status').textContent=error.message;}finally{button.disabled=false;}
            };
            status.hidden=true;document.querySelector('#project-content').hidden=false;
        }catch(error){status.textContent=error.message;}
    })();
}
