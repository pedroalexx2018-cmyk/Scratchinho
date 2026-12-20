export const schema = `
  CREATE TABLE IF NOT EXISTS shared_projects (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, username TEXT NOT NULL,
    title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    project_url TEXT NOT NULL, thumbnail_url TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS projects_recent ON shared_projects (updated_at DESC, id);
  CREATE INDEX IF NOT EXISTS projects_user ON shared_projects (user_id, updated_at DESC, id);
`;

const json = (data, status=200) => Response.json(data, {status});
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const userId = request.headers.get('x-websim-user-id');
    const username = request.headers.get('x-websim-username');
    const signedIn = userId && request.headers.get('x-websim-user-is-anonymous') !== 'true';
    if (url.pathname === '/api/session') return json({user:signedIn ? {id:userId, username} : null});
    if (url.pathname === '/api/projects' && request.method === 'GET') {
      const mine = url.searchParams.get('mine') === '1';
      if (mine && !signedIn) return json({projects:[]});
      const before = Math.max(0, Number(url.searchParams.get('before')) || Date.now()+1);
      const sql = 'SELECT id, user_id, username, title, description, thumbnail_url, created_at, updated_at FROM shared_projects WHERE updated_at < ?' + (mine ? ' AND user_id = ?' : '') + ' ORDER BY updated_at DESC, id LIMIT 24';
      const args = mine ? [before,userId] : [before];
      const {results} = await env.DB.prepare(sql).bind(...args).all();
      return json({projects:results, next:results.length === 24 ? results.at(-1).updated_at : null});
    }
    const parts = url.pathname.split('/');
    const match = parts.length === 4 && parts[1] === 'api' && parts[2] === 'projects' && /^[a-zA-Z0-9-]{1,64}$/.test(parts[3]) ? [url.pathname, parts[3]] : null;
    if (match && request.method === 'GET') {
      const row = await env.DB.prepare('SELECT * FROM shared_projects WHERE id = ?').bind(match[1]).first();
      return row ? json(row) : json({error:'Project not found.'},404);
    }
    if ((url.pathname === '/api/projects' && request.method === 'POST') || (match && request.method === 'PUT')) {
      if (!signedIn) return json({error:'Sign in to Websim to share a project.'},401);
      let previous;
      if (match) {
        previous = await env.DB.prepare('SELECT user_id FROM shared_projects WHERE id = ?').bind(match[1]).first();
        if (!previous || previous.user_id !== userId) return json({error:'Only the creator can update this project.'},403);
      }
      if (Number(request.headers.get('content-length')) > 6*1024*1024) return json({error:'Shared projects must be under 5 MB.'},413);
      let data;
      try { data = await request.formData(); } catch { return json({error:'Expected a project upload.'},400); }
      const title = String(data.get('title') || '').trim().slice(0,100);
      const description = String(data.get('description') || '').trim().slice(0,4000);
      const file = data.get('project');
      if (!title || !file || typeof file.arrayBuffer !== 'function') return json({error:'A title and .sb3 file are required.'},400);
      if (file.size > 5*1024*1024 || file.size < 4) return json({error:'Shared projects must be under 5 MB.'},413);
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes[0] !== 80 || bytes[1] !== 75 || bytes[2] !== 3 || bytes[3] !== 4) return json({error:'Invalid .sb3 archive.'},400);
      const id = match ? match[1] : crypto.randomUUID();
      const stored = await env.BLOB.put(id+'.sb3',bytes,{contentType:'application/octet-stream'});
      let thumbnail = null;
      const image = data.get('thumbnail');
      if (image && typeof image.arrayBuffer === 'function' && image.size < 350000) {
        const png = new Uint8Array(await image.arrayBuffer());
        if (png[0] === 137 && png[1] === 80 && png[2] === 78 && png[3] === 71) thumbnail = (await env.BLOB.put(id+'.png',png,{contentType:'image/png'})).url;
      }
      const now = Date.now();
      if (match) await env.DB.prepare('UPDATE shared_projects SET title=?, description=?, project_url=?, thumbnail_url=?, updated_at=? WHERE id=? AND user_id=?').bind(title,description,stored.url,thumbnail,now,id,userId).run();
      else await env.DB.prepare('INSERT INTO shared_projects (id,user_id,username,title,description,project_url,thumbnail_url,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)').bind(id,userId,username || 'user',title,description,stored.url,thumbnail,now,now).run();
      return json({id},match ? 200 : 201);
    }
    return json({error:'Not found.'},404);
  }
};
