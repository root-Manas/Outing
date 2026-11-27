import { supabase } from './supabaseClient';

type Listener = {
  onIds: (ids: number[]) => void;
  onStatus: (status: string) => void;
};

let cachedConfig: { url: string | null; until: number } | undefined;
async function socketUrl() {
  if (cachedConfig && Date.now()<cachedConfig.until) return cachedConfig.url;
  const {data,error} = await supabase.rpc('my_chat_socket_url_v1');
  if (error && error.code !== 'PGRST202') throw new Error('Chat configuration unavailable');
  const url = typeof data==='string' && /^wss:\/\/[a-z0-9.-]+\/socket$/i.test(data) ? data : null;
  cachedConfig = {url, until:Date.now()+60000};
  return url;
}

export function subscribeChatLive(owner: string, {onIds,onStatus}: Listener) {
  let stopped = false;
  let socket: WebSocket | undefined;
  let postgres: ReturnType<typeof supabase.channel> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let backoff = 1000;
  let degraded = false;

  function reconnect() {
    if (stopped || retry) return;
    if (!degraded) onStatus('CHANNEL_ERROR');
    degraded = true;
    retry = setTimeout(() => { retry=undefined; void connect(); }, backoff*(0.8+Math.random()*0.4));
    backoff=Math.min(backoff*2,30000);
  }
  async function connect() {
    try {
      const url=await socketUrl();
      if (stopped) return;
      if (!url) {
        const onChange = (e: {new: Record<string, unknown> | {}}) => {
          if (!stopped && 'id' in e.new) onIds([Number(e.new.id)]);
        };
        postgres=supabase.channel('chat-messages-'+owner);
        postgres.on('postgres_changes',{event:'INSERT',schema:'public',table:'messages'},onChange)
          .on('postgres_changes',{event:'UPDATE',schema:'public',table:'messages'},onChange)
          .subscribe(status=>{ if (!stopped) onStatus(status); });
        return;
      }
      const {data} = await supabase.auth.getSession();
      if (stopped) return;
      const session = data.session;
      if (!session || session.user.id!==owner) { reconnect(); return; }
      const ws=new WebSocket(url,null,{headers:{Authorization:'Bearer '+session.access_token}});
      socket=ws;
      const lost=() => {
        if (socket!==ws) return;
        if (deadline !== undefined) clearTimeout(deadline);
        socket=undefined;
        ws.close();
        reconnect();
      };
      deadline=setTimeout(lost,12000);
      ws.onopen=() => {
        if (stopped || socket!==ws) return;
        if (deadline !== undefined) clearTimeout(deadline);
        backoff=1000;
        degraded=false;
        onStatus('SUBSCRIBED');
        // Renew the authenticated handshake when this session expires.
        const remaining=session.expires_at ? session.expires_at*1000-Date.now() : 3600000;
        deadline=setTimeout(lost,Math.max(1000,remaining));
      };
      ws.onmessage=event=>{
        if (stopped || socket!==ws || typeof event.data!=='string' || event.data.length>8192) return;
        try {
          const frame=JSON.parse(event.data);
          if (Array.isArray(frame.ids) && frame.ids.length<=256) onIds(frame.ids);
        } catch { /* Ignore invalid invalidations. */ }
      };
      ws.onerror=lost;
      ws.onclose=lost;
    } catch { reconnect(); }
  }
  void connect();
  return () => {
    stopped=true;
    if (retry !== undefined) clearTimeout(retry);
    if (deadline !== undefined) clearTimeout(deadline);
    socket?.close();
    if (postgres) void supabase.removeChannel(postgres);
  };
}
