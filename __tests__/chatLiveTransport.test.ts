jest.mock('../src/lib/supabaseClient.ts',()=>({
  supabase:{rpc:jest.fn(),auth:{getSession:jest.fn()},channel:jest.fn()},
}));
import { subscribeChatLive } from '../src/features/chat/chatLiveTransport.ts';
import { supabase } from '../src/lib/supabaseClient.ts';

it('uses one authenticated edge connection, recovers after a disconnect and disposes it on blur', async ()=>{
  jest.useFakeTimers();
  const NativeSocket=global.WebSocket;
  const instances: any[]=[];
  class MockSocket {
    close=jest.fn();
    constructor(...args: unknown[]) { instances.push(Object.assign(this,{args})); }
  }
  global.WebSocket=MockSocket as any;
  const owner='viewer';
  (supabase.rpc as jest.Mock).mockResolvedValue({data:'wss://worker.example/socket'});
  (supabase.auth.getSession as jest.Mock).mockResolvedValue({data:{session:{user:{id:owner},access_token:'token'}}});
  const onStatus=jest.fn(),onIds=jest.fn();
  const stop=subscribeChatLive(owner,{onStatus,onIds});
  try {
    await jest.advanceTimersByTimeAsync(0);
    expect(instances[0].args).toEqual(['wss://worker.example/socket',null,{headers:{Authorization:'Bearer token'}}]);
    instances[0].onopen();
    instances[0].onmessage({data:JSON.stringify({ids:[12,15]})});
    expect(onIds).toHaveBeenCalledWith([12,15]);
    instances[0].onclose();
    await jest.advanceTimersByTimeAsync(1300);
    expect(instances).toHaveLength(2);
    instances[1].onopen();
    stop();
    instances[1].onclose();
    instances[1].onmessage({data:'{"ids":[99]}'});
    await jest.advanceTimersByTimeAsync(30000);
    expect(onStatus.mock.calls.flat()).toEqual(['SUBSCRIBED','CHANNEL_ERROR','SUBSCRIBED']);
    expect(onIds).toHaveBeenCalledTimes(1);
    expect(instances).toHaveLength(2);
    expect(supabase.channel).not.toHaveBeenCalled();
  } finally {
    stop();
    global.WebSocket=NativeSocket;
    jest.useRealTimers();
  }
});
