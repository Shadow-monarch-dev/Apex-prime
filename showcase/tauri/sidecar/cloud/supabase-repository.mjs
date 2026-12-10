// User-scoped Supabase REST repository. Every request carries the caller's
// access token; PostgreSQL RLS remains the final authorization boundary.
import { randomUUID } from 'node:crypto';

export function createSupabaseRepository({ url, publishableKey, accessToken } = {}) {
  if (!url || !publishableKey || !accessToken) throw new Error('Supabase repository requires user-scoped credentials');
  const base = url.replace(/\/$/, '');
  async function request(table, { method = 'GET', query = '', body, prefer = 'return=representation' } = {}) {
    const response = await fetch(base + '/rest/v1/' + table + (query ? '?' + query : ''), {
      method,
      headers: {
        apikey: publishableKey,
        authorization: 'Bearer ' + accessToken,
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(prefer ? { Prefer: prefer } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(12_000),
    });
    const raw = await response.text();
    let data = null;
    if (raw) { try { data = JSON.parse(raw); } catch { throw new Error('Supabase returned an invalid response'); } }
    if (!response.ok) {
      const e = new Error(data?.message || data?.hint || 'Database request failed');
      e.status = response.status; e.code = data?.code || 'DATABASE_ERROR'; throw e;
    }
    return data;
  }
  const q = (values) => new URLSearchParams(values).toString();
  const session = (r) => r && ({ id:r.id, userId:r.user_id, title:r.title, status:r.status, createdAt:r.created_at, updatedAt:r.updated_at });
  const message = (r) => r && ({ id:r.id, sessionId:r.session_id, role:r.role, content:r.content, createdAt:r.created_at, ...(r.metadata ? {metadata:r.metadata} : {}) });
  const task = (r) => r && ({ id:r.id, sessionId:r.session_id, kind:r.kind, status:r.status, input:r.input || {}, createdAt:r.created_at, updatedAt:r.updated_at, ...(r.result ? {result:r.result} : {}), ...(r.approval_decision ? {approvalDecision:r.approval_decision} : {}) });
  const event = (r) => r && ({ id:r.id, taskId:r.task_id, type:r.type, ...(r.message ? {message:r.message} : {}), ...(r.data ? {data:r.data} : {}), createdAt:r.created_at });
  async function getTaskRow(userId, taskId) {
    const rows = await request('apex_tasks', { query:q({select:'*',id:'eq.'+taskId,user_id:'eq.'+userId,limit:'1'}) });
    return rows?.[0] || null;
  }
  return {
    async createSession({ userId, title = '' }) {
      const rows = await request('apex_sessions', { method:'POST', body:{user_id:userId,title}, prefer:'return=representation' });
      return session(rows?.[0]);
    },
    async listSessions(userId) {
      const rows = await request('apex_sessions', { query:q({select:'*',user_id:'eq.'+userId,order:'updated_at.desc'}) });
      return (rows || []).map(session);
    },
    async getSession(userId, sessionId) {
      const rows = await request('apex_sessions', { query:q({select:'*',id:'eq.'+sessionId,user_id:'eq.'+userId,limit:'1'}) });
      return session(rows?.[0]);
    },
    async addMessage(userId, sessionId, content) {
      if (!(await this.getSession(userId, sessionId))) return null;
      const rows = await request('apex_messages', { method:'POST', body:{session_id:sessionId,role:'user',content} });
      await request('apex_sessions', { method:'PATCH', query:q({id:'eq.'+sessionId,user_id:'eq.'+userId}), body:{updated_at:new Date().toISOString()} });
      return message(rows?.[0]);
    },
    async addAssistantMessage(userId, sessionId, content) {
      if (!(await this.getSession(userId, sessionId))) return null;
      const rows = await request('apex_messages', { method:'POST', body:{session_id:sessionId,role:'assistant',content} });
      await request('apex_sessions', { method:'PATCH', query:q({id:'eq.'+sessionId,user_id:'eq.'+userId}), body:{updated_at:new Date().toISOString()} });
      return message(rows?.[0]);
    },
    async listMessages(userId, sessionId) {
      if (!(await this.getSession(userId, sessionId))) return null;
      const rows = await request('apex_messages', { query:q({select:'*',session_id:'eq.'+sessionId,order:'created_at.asc'}) });
      return (rows || []).map(message);
    },
    async createTask(userId, { sessionId, kind, input }) {
      if (!(await this.getSession(userId, sessionId))) return null;
      const rows = await request('apex_tasks', { method:'POST', body:{user_id:userId,session_id:sessionId,kind,status:'queued',input} });
      const created = rows?.[0];
      if (created) await request('apex_task_events', { method:'POST', body:{user_id:userId,task_id:created.id,type:'created',message:'Task queued'} });
      return task(created);
    },
    async listTasks(userId, sessionId) {
      const params = {select:'*',user_id:'eq.'+userId,order:'created_at.desc'};
      if (sessionId) params.session_id = 'eq.'+sessionId;
      return (await request('apex_tasks', {query:q(params)})).map(task);
    },
    async getTask(userId, taskId) { return task(await getTaskRow(userId,taskId)); },
    async updateTaskStatus(userId, taskId, status, messageText) {
      const current = await getTaskRow(userId,taskId);
      if (!current) return null;
      const allowed = {queued:['running','cancelled'],running:['waiting_approval','succeeded','failed','cancelled'],waiting_approval:['running','cancelled'],succeeded:[],failed:[],cancelled:[]};
      if (!allowed[current.status]?.includes(status)) { const e = new Error('Invalid task transition: '+current.status+' -> '+status); e.code='INVALID_TRANSITION'; throw e; }
      const rows = await request('apex_tasks', {method:'PATCH',query:q({id:'eq.'+taskId,user_id:'eq.'+userId}),body:{status,updated_at:new Date().toISOString()}});
      await request('apex_task_events', {method:'POST',body:{user_id:userId,task_id:taskId,type:status==='running'?'started':status==='waiting_approval'?'approval_required':status==='succeeded'?'completed':status==='failed'?'failed':status==='cancelled'?'cancelled':'progress',message:messageText || status}});
      return task(rows?.[0]);
    },
    async decideTaskApproval(userId, taskId, decision, reason) {
      const current = await getTaskRow(userId,taskId);
      if (!current || current.status !== 'waiting_approval') return null;
      const approvalDecision = {decision,...(reason?{reason}:{}),decidedAt:new Date().toISOString()};
      const rows = await request('apex_tasks',{method:'PATCH',query:q({id:'eq.'+taskId,user_id:'eq.'+userId}),body:{approval_decision:approvalDecision,status:decision==='approve'?'queued':'cancelled',updated_at:new Date().toISOString()}});
      await request('apex_task_events',{method:'POST',body:{user_id:userId,task_id:taskId,type:'approval_decided',message:decision==='approve'?'Approval granted':'Approval rejected',data:{decision}}});
      return task(rows?.[0]);
    },
    async listTaskEvents(userId, taskId) {
      if (!(await getTaskRow(userId,taskId))) return null;
      return (await request('apex_task_events',{query:q({select:'*',task_id:'eq.'+taskId,user_id:'eq.'+userId,order:'created_at.asc'})})).map(event);
    },
    async claimNextTask() { return null; },
    async completeTask(userId, taskId, result) {
      const rows = await request('apex_tasks',{method:'PATCH',query:q({id:'eq.'+taskId,user_id:'eq.'+userId,status:'eq.running'}),body:{status:'succeeded',result,updated_at:new Date().toISOString()}});
      return task(rows?.[0]);
    },
    async listMemories(userId) {
      const rows = await request('apex_memories',{query:q({select:'*',user_id:'eq.'+userId,order:'pinned.desc,updated_at.desc'})});
      return rows || [];
    },
    async saveMemory(userId, {content,category='fact',source='automatic',pinned=false}) {
      const normalized = String(content).trim().toLowerCase().replace(/\s+/g,' ');
      const rows = await request('apex_memories',{method:'POST',query:q({on_conflict:'user_id,normalized_content'}),prefer:'resolution=merge-duplicates,return=representation',body:{user_id:userId,content:String(content).trim(),normalized_content:normalized,category,source,pinned,updated_at:new Date().toISOString()}});
      return rows?.[0] || null;
    },
    async deleteMemory(userId, memoryId) {
      await request('apex_memories',{method:'DELETE',query:q({id:'eq.'+memoryId,user_id:'eq.'+userId}),prefer:'return=minimal'});
      return true;
    },
  };
}
