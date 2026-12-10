(() => {
  const $ = (id) => document.getElementById(id);
  const SUPABASE_URL = 'https://xscqdlkhaoejmnwlcvwe.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_wq6P-Fdt5QDDosAG7ybtzQ_CsXIO116';
  const state = { baseUrl: 'https://apex-prime-ai.onrender.com', token: '', refreshToken: '', sessionId: '', sessions: [], busy: false };
  const views = ['chat', 'agents', 'tasks', 'memory', 'connections'];
  const authKey = 'apex-prime-auth-session';
  const dialog = $('settings-dialog');
  const escapeText = (value) => String(value ?? '');
  const toast = (message) => {
    const el = $('toast'); el.textContent = message; el.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 2800);
  };
  const apiUrl = () => state.baseUrl.replace(/\/$/, '');
  const api = async (path, options = {}) => {
    if (!state.baseUrl || !state.token) throw new Error('Sign in to APEX PRIME first.');
    const response = await fetch(apiUrl() + path, {
      ...options, redirect: 'error',
      headers: { accept: 'application/json', authorization: 'Bearer ' + state.token, ...(options.body ? { 'content-type': 'application/json' } : {}), ...options.headers },
    });
    let data;
    try { data = await response.json(); } catch { throw new Error('The API returned an invalid response.'); }
    if (!response.ok) throw new Error(data?.error?.message || 'API request failed (' + response.status + ').');
    return data;
  };
  const setConnection = (online, label) => {
    $('status-dot').classList.toggle('online', online);
    $('connection-label').textContent = label;
  };
  const showView = (name) => {
    views.forEach((view) => {
      $('view-' + view).classList.toggle('active', view === name);
      document.querySelector('[data-view="' + view + '"]').classList.toggle('active', view === name);
    });
    $('view-title').textContent = ({ chat: 'AI Chat', agents: 'Agents', tasks: 'Tasks', memory: 'Memory', connections: 'Connections' })[name];
    $('sidebar').classList.remove('open');
    if (name === 'tasks') loadTasks();
    if (name === 'memory') loadMemories();
  };
  const addMessage = (role, content, pending = false) => {
    $('welcome').style.display = 'none';
    $('messages').classList.add('visible');
    const row = document.createElement('article'); row.className = 'message ' + role + (pending ? ' pending' : '');
    const avatar = document.createElement('div'); avatar.className = 'message-avatar'; avatar.textContent = role === 'user' ? 'YOU' : 'AP';
    const body = document.createElement('div'); body.className = 'message-body'; body.textContent = escapeText(content);
    row.append(avatar, body); $('messages').append(row); $('messages').scrollTop = $('messages').scrollHeight;
    return { row, body };
  };
  const resetChat = () => {
    state.sessionId = ''; $('messages').replaceChildren(); $('messages').classList.remove('visible'); $('welcome').style.display = '';
    document.querySelectorAll('.session-button').forEach((button) => button.classList.remove('selected'));
  };
  const renderSessions = () => {
    const list = $('session-list'); list.replaceChildren();
    if (!state.sessions.length) { const empty = document.createElement('p'); empty.className = 'muted small'; empty.textContent = state.token ? 'No conversations yet.' : 'Connect your cloud API to load conversations.'; list.append(empty); return; }
    state.sessions.forEach((session) => {
      const button = document.createElement('button'); button.className = 'session-button' + (session.id === state.sessionId ? ' selected' : '');
      button.textContent = session.title || 'New conversation'; button.title = button.textContent;
      button.addEventListener('click', () => openSession(session.id)); list.append(button);
    });
  };
  const loadSessions = async () => {
    const data = await api('/api/v1/sessions'); state.sessions = data.sessions || []; renderSessions();
  };
  const openSession = async (id) => {
    try {
      state.sessionId = id; const data = await api('/api/v1/sessions/' + encodeURIComponent(id));
      const history = await api('/api/v1/sessions/' + encodeURIComponent(id) + '/messages');
      $('messages').replaceChildren(); $('messages').classList.add('visible'); $('welcome').style.display = 'none';
      (history.messages || []).forEach((message) => addMessage(message.role === 'user' ? 'user' : 'assistant', message.content));
      renderSessions(); showView('chat');
    } catch (error) { toast(error.message); }
  };
  const newSession = async () => {
    if (!state.token) { dialog.showModal(); return; }
    try {
      const data = await api('/api/v1/sessions', { method: 'POST', body: JSON.stringify({ title: 'New conversation' }) });
      state.sessionId = data.session.id; state.sessions.unshift(data.session); renderSessions(); resetChat(); state.sessionId = data.session.id; renderSessions(); showView('chat'); $('prompt').focus();
    } catch (error) { toast(error.message); }
  };
  const sendMessage = async (content) => {
    const text = content.trim(); if (!text || state.busy) return;
    if (!state.token) { dialog.showModal(); toast('Sign in before chatting.'); return; }
    if (!state.sessionId) {
      const created = await api('/api/v1/sessions', { method: 'POST', body: JSON.stringify({ title: text.slice(0, 56) }) });
      state.sessionId = created.session.id; state.sessions.unshift(created.session); renderSessions();
    }
    addMessage('user', text); $('prompt').value = ''; $('prompt').style.height = 'auto';
    state.busy = true; $('send-button').disabled = true;
    const pending = addMessage('assistant', 'Thinking…', true);
    try {
      const data = await api('/api/v1/chat', { method: 'POST', body: JSON.stringify({ sessionId: state.sessionId, content: text }) });
      pending.body.textContent = data.message.content; pending.row.classList.remove('pending');
      await loadSessions();
    } catch (error) {
      pending.body.textContent = error.message; pending.row.classList.remove('pending');
    } finally { state.busy = false; $('send-button').disabled = false; $('prompt').focus(); }
  };
  const loadMemories = async () => {
    const list=$('memory-list'); if(!list) return; list.replaceChildren();
    try {
      const data=await api('/api/v1/memories');
      const items=data.memories||[];
      if(!items.length){const p=document.createElement('p');p.className='muted';p.textContent='No saved memories yet.';list.append(p);return;}
      items.forEach(item=>{
        const row=document.createElement('article');row.className='task-row';
        const content=document.createElement('span');content.textContent=item.content;
        const remove=document.createElement('button');remove.className='text-button';remove.textContent='Delete';
        remove.addEventListener('click',async()=>{try{await api('/api/v1/memories/'+encodeURIComponent(item.id),{method:'DELETE'});loadMemories();}catch(e){toast(e.message);}});
        row.append(content,remove);list.append(row);
      });
    } catch(e){const p=document.createElement('p');p.className='muted';p.textContent=e.message;list.append(p);}
  };
  const saveMemory = async () => {
    const input=$('memory-input'), content=input.value.trim(); if(!content)return;
    try{await api('/api/v1/memories',{method:'POST',body:JSON.stringify({content})});input.value='';loadMemories();toast('Memory saved to your account.');}
    catch(e){toast(e.message);}
  };
  const loadTasks = async () => {
    const list = $('task-list'); list.replaceChildren();
    try {
      const data = await api('/api/v1/tasks'); const tasks = data.tasks || [];
      if (!tasks.length) { const empty = document.createElement('p'); empty.className = 'muted'; empty.textContent = 'No cloud tasks yet.'; list.append(empty); return; }
      tasks.slice().reverse().forEach((task) => {
        const row = document.createElement('div'); row.className = 'task-row';
        const name = document.createElement('span'); name.textContent = task.kind + ' · ' + task.id.slice(0, 8);
        const status = document.createElement('span'); status.className = 'task-state'; status.textContent = task.status.replace('_', ' ');
        row.append(name, status); list.append(row);
      });
    } catch (error) { const message = document.createElement('p'); message.className = 'muted'; message.textContent = error.message; list.append(message); }
  };
  const authRequest = async (path, body) => {
    const response = await fetch(SUPABASE_URL + '/auth/v1/' + path, {
      method:'POST', headers:{ apikey:SUPABASE_KEY, 'content-type':'application/json', accept:'application/json' },
      body:JSON.stringify(body), redirect:'error'
    });
    const data = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(data.msg || data.message || data.error_description || data.error || 'Authentication failed ('+response.status+').');
    return data;
  };
  const saveAuth = (data) => {
    if (!data?.access_token) throw new Error('Email confirmation may be required. Check your inbox, then sign in.');
    state.token=data.access_token; state.refreshToken=data.refresh_token || '';
    sessionStorage.setItem(authKey,JSON.stringify({access_token:state.token,refresh_token:state.refreshToken}));
  };
  const signIn = async () => {
    const email=$('auth-email').value.trim(), password=$('auth-password').value;
    if(!email || !password) throw new Error('Enter your email and password.');
    const data=await authRequest('token?grant_type=password',{email,password});
    saveAuth(data); await loadSessions(); setConnection(true,'Signed in · Cloud connected');
    $('auth-feedback').textContent='Signed in successfully.'; dialog.close();
  };
  const signUp = async () => {
    const email=$('auth-email').value.trim(), password=$('auth-password').value;
    if(!email || password.length<8) throw new Error('Enter an email and a password with at least 8 characters.');
    const data=await authRequest('signup',{email,password});
    if(data.access_token) saveAuth(data);
    $('auth-feedback').textContent=data.access_token?'Account created and signed in.':'Account created. Check your email to confirm, then sign in.';
    if(data.access_token){ await loadSessions(); setConnection(true,'Signed in · Cloud connected'); dialog.close(); }
  };
  const signOut = async () => {
    if(state.token) {
      await fetch(SUPABASE_URL+'/auth/v1/logout',{method:'POST',headers:{apikey:SUPABASE_KEY,authorization:'Bearer '+state.token}});
    }
    state.token=''; state.refreshToken=''; state.sessionId=''; state.sessions=[];
    sessionStorage.removeItem(authKey); renderSessions(); setConnection(false,'Signed out'); resetChat();
    $('auth-feedback').textContent='Signed out from this device.';
  };
  const openAuth = () => { $('auth-feedback').textContent=''; dialog.showModal(); };
  $('chat-form').addEventListener('submit', (event) => { event.preventDefault(); sendMessage($('prompt').value).catch((error) => toast(error.message)); });
  $('prompt').addEventListener('input', (event) => { event.target.style.height = 'auto'; event.target.style.height = Math.min(event.target.scrollHeight, 180) + 'px'; });
  $('prompt').addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); $('chat-form').requestSubmit(); } });
  $('new-chat').addEventListener('click', newSession);
  $('refresh-chats').addEventListener('click', () => loadSessions().catch((error) => toast(error.message)));
  $('refresh-tasks').addEventListener('click', loadTasks);
  $('save-memory')?.addEventListener('click', saveMemory);
  document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => showView(button.dataset.view)));
  document.querySelectorAll('[data-prompt]').forEach((button) => button.addEventListener('click', () => { $('prompt').value = button.dataset.prompt; $('prompt').focus(); }));
  ['open-settings', 'top-settings'].forEach((id) => $(id).addEventListener('click', openAuth));
  $('sign-in').addEventListener('click', () => signIn().catch(e => $('auth-feedback').textContent=e.message));
  $('sign-up').addEventListener('click', () => signUp().catch(e => $('auth-feedback').textContent=e.message));
  $('sign-out').addEventListener('click', () => signOut().catch(e => $('auth-feedback').textContent=e.message));
  $('mobile-menu').addEventListener('click', () => $('sidebar').classList.toggle('open'));
  try {
    const saved=JSON.parse(sessionStorage.getItem(authKey)||'null');
    if(saved?.access_token){state.token=saved.access_token;state.refreshToken=saved.refresh_token||'';loadSessions().then(()=>setConnection(true,'Signed in · Cloud connected')).catch(()=>{setConnection(false,'Session expired · Sign in');state.token='';sessionStorage.removeItem(authKey);});}
  } catch { sessionStorage.removeItem(authKey); }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => {});
})();