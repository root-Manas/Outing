jest.mock('@react-native-async-storage/async-storage', () => {
  const data = new Map<string, string>();
  return {
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => { data.set(key, value); },
    clear: async () => { data.clear(); },
  };
});
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { queueSavedPost, syncSavedPosts, updateCachedSavedPost, useSavedPostList } from '../src/features/feed/savedPosts.ts';
import { supabase } from '../src/lib/supabaseClient.ts';
import { useAppStore } from '../src/store/appStore.ts';

jest.mock('../src/lib/supabaseClient.ts', () => ({supabase: {rpc: jest.fn()}}));
jest.mock('../src/store/appStore.ts', () => ({normalizeMediaUrl: (url: string) => url, useAppStore: {getState: jest.fn(),setState: jest.fn()}}));

let state: {session:{user:{id:string}};savedPosts:number[]};
let remote: Set<number>;
beforeEach(async () => {
  await AsyncStorage.clear();
  state = {session:{user:{id:'owner'}},savedPosts:[]};
  remote = new Set();
  (useAppStore.getState as jest.Mock).mockImplementation(() => state);
  (useAppStore.setState as jest.Mock).mockImplementation(patch => Object.assign(state,patch));
  (supabase.rpc as jest.Mock).mockReset().mockImplementation(async (_name, {p_save,p_remove}) => {
    p_remove.forEach((id:number) => remote.delete(id));
    p_save.forEach((id:number) => remote.add(id));
    return {data:[...remote],error:null};
  });
});

test('imports old IDs once then honors removal on another device', async () => {
  state.savedPosts=[13]; remote.add(15);
  await syncSavedPosts('owner');
  expect(state.savedPosts.sort()).toEqual([13,15]);
  remote.delete(13);
  await syncSavedPosts('owner');
  expect(state.savedPosts).toEqual([15]);
});

test('saves offline intent until foreground sync succeeds',async () => {
  (supabase.rpc as jest.Mock).mockResolvedValueOnce({error:{message:'network error'}});
  await queueSavedPost('owner',5,true,[]);
  expect(JSON.parse((await AsyncStorage.getItem('@outing.saved-posts.v1/owner'))!)).toEqual({'5':true});
  await syncSavedPosts('owner');
  expect(state.savedPosts).toEqual([5]);
});

test('rapid changes send the final intended state',async () => {
  await Promise.all([queueSavedPost('owner',3,true,[]),queueSavedPost('owner',3,false,[3]),queueSavedPost('owner',9,true,[])]);
  expect([...remote]).toEqual([9]); expect(state.savedPosts).toEqual([9]);
});

test('an old account response cannot change the active profile',async () => {
  (supabase.rpc as jest.Mock).mockImplementationOnce(async () => {
    state={session:{user:{id:'new-owner'}},savedPosts:[]}; return {data:[23],error:null};
  });
  await syncSavedPosts('owner');
  expect(state.savedPosts).toEqual([]);
});


test.each([true, false])('a pending Saved read preserves the edit result (persisted: %s)', async persisted => {
  let deliver!: (response: any) => void;
  (supabase.rpc as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { deliver = resolve; }));
  const ids = [99];
  let caption: string | undefined;
  function Saved() {
    const list = useSavedPostList('owner', ids, [], 50);
    caption = list.items[0]?.text;
    return null;
  }
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(React.createElement(Saved)); });
  try {
    expect(supabase.rpc).toHaveBeenCalledWith('read_saved_posts_v1', {p_ids: ids});
    await act(async () => {
      updateCachedSavedPost(99, 'Edited');
      if (!persisted) updateCachedSavedPost(99, 'Original');
      deliver({data: [{id: 99, text: 'Stale read'}], error: null});
    });
    expect(caption).toBe(persisted ? 'Edited' : 'Original');
  } finally {
    await act(async () => tree.unmount());
  }
});
