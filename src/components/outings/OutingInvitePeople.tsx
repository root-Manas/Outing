import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { isUuid } from '../../app/routeHelpers.ts';
import { usePeopleSearch } from '../../features/people/usePeopleSearch.ts';
import { usePeopleSuggestions } from '../../features/people/usePeopleSuggestions';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Sans } from '../Wordmark.tsx';

export type InviteChoice = { id: string; label: string };

export function OutingInvitePeople({owner, selected, onToggle}: {
  owner?: string;
  selected: readonly InviteChoice[];
  onToggle: (person: InviteChoice) => void;
}) {
  const { t } = useTheme();
  const [query, setQuery] = useState('');
  const [reload, setReload] = useState(0);
  const term = query.trim();
  const excluded = useMemo(() => [...new Set([owner, ...selected.map(person => person.id)].filter(isUuid))], [owner, selected]);
  const ranked = usePeopleSuggestions(term ? null : owner, { exclude: excluded, limit: 6, reload });
  const search = usePeopleSearch(term, term.length >= 2 ? owner : null, reload, true);
  const rows = term ? search.peopleResults.map(person => ({
    id: person.id, label: person.name || person.username || 'Member', detail: person.username ? '@' + person.username : person.city || '',
  })) : ranked.people.slice(0, 6).map(person => {
    const detail = person.sharedOutings > 0 ? person.sharedOutings === 1 ? '1 outing together' : person.sharedOutings + ' outings together'
      : person.sharedActivities > 0 ? person.sharedActivities === 1 ? '1 shared activity' : person.sharedActivities + ' shared activities'
      : person.username ? '@' + person.username : person.city || '';
    return {id: person.id, label: person.name || person.username || 'Member', detail};
  });
  const visible = rows.filter(person => isUuid(person.id) && !excluded.includes(person.id));
  const failed = term ? !!search.peopleError : ranked.error;
  const loading = term ? search.peopleLoading : ranked.loading;
  const empty = failed ? 'Couldn’t load people.' : loading ? (term ? 'Searching…' : 'Finding suggestions…')
    : term ? term.length === 1 ? 'Enter one more character.' : 'No matching people.'
    : ranked.searchRequired ? 'Search by name or username to invite someone.' : 'Search for someone to invite.';
  return (
    <View style={styles.section}>
      <Sans size={13} weight="700" color={t.text}>People</Sans>
      {selected.length > 0 && <View style={styles.selected}>
        {selected.map(person => <Pressable key={person.id} accessibilityRole="button" accessibilityLabel={'Remove ' + person.label}
          onPress={() => onToggle(person)} style={[styles.chip,{backgroundColor:t.surfaceHigh}]}>
          <Sans color={t.text} size={12}>{person.label}  ×</Sans>
        </Pressable>)}
      </View>}
      <TextInput accessibilityLabel="Search people to invite" placeholder="Search by name or username" placeholderTextColor={t.textDim}
        value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false}
        style={[styles.input,{backgroundColor:t.surface, borderColor:t.border, color:t.text}]} />
      {!term && visible.length > 0 && <Sans size={12} color={t.textMute}>Suggested people</Sans>}
      {visible.map(person => <Pressable key={person.id} accessibilityRole="button" accessibilityLabel={'Invite ' + person.label}
        onPress={() => onToggle({id:person.id,label:person.label})} style={[styles.row,{borderColor:t.border}]}>
        <View style={styles.label}>
          <Sans size={14} weight="600" color={t.text}>{person.label}</Sans>
          {person.detail ? <Sans size={12} color={t.textMute}>{person.detail}</Sans> : null}
        </View>
        <Sans size={14} weight="700" color={t.text}>＋</Sans>
      </Pressable>)}
      {visible.length === 0 && <Sans size={12} color={t.textMute}>{empty}</Sans>}
      {failed && <Pressable accessibilityRole="button" onPress={() => setReload(value => value + 1)} style={styles.retry}>
        <Sans size={13} weight="700" color={t.text}>Retry</Sans>
      </Pressable>}
    </View>
  );
}

const styles = StyleSheet.create({
  section:{ gap:8 }, selected:{ flexDirection:'row', flexWrap:'wrap', gap:6 },
  chip:{ borderRadius:14, minHeight:44, justifyContent:'center', paddingHorizontal:12 },
  input:{ minHeight:44, borderWidth:1, borderRadius:12, paddingHorizontal:14 },
  row:{ minHeight:48, flexDirection:'row', alignItems:'center', gap:12, borderBottomWidth:StyleSheet.hairlineWidth, paddingVertical:6 },
  label:{ flex:1, gap:2 }, retry:{ minHeight:44, justifyContent:'center', alignSelf:'flex-start' },
});
