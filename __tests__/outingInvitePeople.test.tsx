import React, { useState } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { OutingInvitePeople, type InviteChoice } from '../src/components/outings/OutingInvitePeople';
import { usePeopleSearch } from '../src/features/people/usePeopleSearch';
import { usePeopleSuggestions } from '../src/features/people/usePeopleSuggestions';

jest.mock('react-native', () => ({View:'View', TextInput:'TextInput', Pressable:'Pressable', StyleSheet:{create:(x: unknown)=>x,hairlineWidth:1}}));
jest.mock('../src/components/Wordmark.tsx', () => ({Sans:'Sans'}));
jest.mock('../src/theme/ThemeContext.tsx', () => ({useTheme:()=>({t:{}})}));
jest.mock('../src/features/people/usePeopleSearch', () => ({usePeopleSearch:jest.fn()}));
jest.mock('../src/features/people/usePeopleSuggestions', () => ({usePeopleSuggestions:jest.fn()}));

const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const mira = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const lee = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const rank = usePeopleSuggestions as jest.Mock;
const search = usePeopleSearch as jest.Mock;
const person = (id: string, name: string) => ({id,name,username:null,city:null,sharedOutings:1,sharedActivities:0,mutualFollows:0});
let tree: ReactTestRenderer;

function Form() {
  const [selected,setSelected] = useState<InviteChoice[]>([]);
  return <OutingInvitePeople owner={owner} selected={selected} onToggle={p => setSelected(prev =>
    prev.some(row => row.id === p.id) ? prev.filter(row => row.id !== p.id) : [...prev,p])} />;
}
beforeEach(() => {
  jest.clearAllMocks();
  rank.mockReturnValue({people:[person(owner,'You'),person(mira,'Mira')],loading:false,error:false,searchRequired:false});
  search.mockReturnValue({peopleResults:[person(lee,'Lee')],peopleLoading:false,peopleError:''});
});
afterEach(async () => { await act(async () => tree?.unmount()); });
const label = (text: string) => tree.root.findAllByProps({accessibilityLabel:text});
const type = async (q: string) => { await act(async () => label('Search people to invite')[0].props.onChangeText(q)); };

test('unsaved outing suggestions use UUID exclusions, and selection survives switching between suggestions and search', async () => {
  await act(async () => { tree=create(<Form />); });
  expect(rank).toHaveBeenLastCalledWith(owner,{exclude:[owner],limit:6,reload:0});
  expect(label('Invite You')).toHaveLength(0);
  await act(async () => label('Invite Mira')[0].props.onPress());
  expect(rank).toHaveBeenLastCalledWith(owner,{exclude:[owner,mira],limit:6,reload:0});
  expect(label('Invite Mira')).toHaveLength(0);
  await type('le');
  expect(rank.mock.lastCall[0]).toBeNull();
  expect(search).toHaveBeenLastCalledWith('le',owner,0,true);
  await act(async () => label('Invite Lee')[0].props.onPress());
  await type('');
  expect(label('Remove Lee')).toHaveLength(1);
  await act(async () => label('Remove Mira')[0].props.onPress());
  expect(label('Invite Mira')).toHaveLength(1);
  expect(label('Remove Lee')).toHaveLength(1);
});

test('search-only volumes offer typed search without listing people and failed requests can retry', async () => {
  rank.mockReturnValue({people:[],error:false,loading:false,searchRequired:true});
  await act(async () => { tree=create(<Form />); });
  expect(tree.root.findByProps({children:'Search by name or username to invite someone.'})).toBeDefined();
  rank.mockReturnValue({people:[],error:true,loading:false,searchRequired:false});
  await act(async () => tree.update(<Form />));
  const button=tree.root.findByProps({children:'Retry'}).parent!;
  await act(async () => button.props.onPress());
  expect(rank.mock.lastCall[1].reload).toBe(1);
});
