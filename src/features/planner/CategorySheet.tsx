import { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';

import { ColorRow } from './ColorRow';
import { EVENT_COLORS } from './eventColors';
import { wordsToAdd } from './manageFacts';
import { longHex, sheetTheme, type PlannerTheme } from './plannerTheme';
import type { Category, PlannerRepo } from './repo';
import { Field, SheetGlyph, SheetPanel, Toggle, TxtBtn } from './sheetUi';

/** Una categoria: nome, colore, le parole che la scelgono da sole quando si scrive un titolo, e altre da aggiungere. */
export function CategorySheet(p: {
  pt: PlannerTheme;
  repo: PlannerRepo;
  category: Category | null;
  onClose: () => void;
  onSaved: (uuid: string) => void;
}) {
  const { t } = useTranslation();
  const { pt: page, repo, category } = p;
  const [name, setName] = useState(category?.name ?? '');
  const [color, setColor] = useState(() =>
    longHex(category?.color, EVENT_COLORS[repo.categories().length % EVENT_COLORS.length]!.hex),
  );
  const [shown, setShown] = useState(!category?.is_hidden);
  const [before] = useState(() => repo.keywords());
  const [words, setWords] = useState(() =>
    before.filter((k) => k.category_uuid === category?.uuid).map((k) => k.keyword),
  );
  const [typed, setTyped] = useState('');
  const pt = sheetTheme(page, color);

  const others = useMemo(
    () =>
      new Map(before.filter((k) => k.category_uuid !== category?.uuid).map((k) => [k.keyword, k])),
    [before, category],
  );
  const ideas = useMemo(
    () =>
      category
        ? wordsToAdd(
            repo
              .rows()
              .filter((r) => r.category_uuid === category.uuid)
              .map((r) => r.title),
            new Set([...others.keys(), ...words]),
          )
        : [],
    [repo, category, others, words],
  );

  /** più parole insieme, separate da virgole; una parola è di una categoria sola */
  const add = (text: string) => {
    const next = [...words];
    for (const raw of text.split(',')) {
      const w = raw.trim().toLowerCase().slice(0, 60);
      if (!w || next.includes(w)) continue;
      const owner = others.get(w);
      if (owner) {
        const cat = repo.categories().find((c) => c.uuid === owner.category_uuid)?.name ?? '';
        Alert.alert(
          t('planner.parola_gia_usata'),
          t('planner.parola_gia_assegnata', { parola: w, categoria: cat }),
        );
        continue;
      }
      next.push(w);
    }
    setWords(next);
    setTyped('');
  };

  const save = () => {
    const n = name.trim();
    if (!n) return;
    const uuid = category?.uuid ?? repo.addCategory(n, color);
    if (category && (n !== category.name || color !== longHex(category.color, color)))
      repo.updateCategory(uuid, { name: n, color });
    if (category ? shown === !!category.is_hidden : !shown)
      repo.updateCategory(uuid, { is_hidden: !shown });
    // una parola scritta e non ancora aggiunta vale lo stesso
    const last = typed.trim().toLowerCase();
    const wanted = last && !others.has(last) && !words.includes(last) ? [...words, last] : words;
    for (const k of before)
      if (k.category_uuid === uuid && !wanted.includes(k.keyword)) repo.removeKeyword(k.uuid);
    for (const w of wanted) if (!before.some((k) => k.keyword === w)) repo.addKeyword(uuid, w);
    p.onSaved(uuid);
  };
  const remove = () =>
    Alert.alert(t('planner.elimino_nome', { nome: category!.name }), undefined, [
      { text: t('comune.annulla'), style: 'cancel' },
      {
        text: t('planner.elimina'),
        style: 'destructive',
        onPress: () => {
          repo.removeCategory(category!.uuid);
          p.onSaved(category!.uuid);
        },
      },
    ]);

  const text = { color: pt.ink, fontFamily: pt.sans } as const;
  return (
    <SheetPanel
      pt={pt}
      bg={pt.sheet}
      onBackdrop={p.onClose}
      onClose={p.onClose}
      head={
        <>
          <TxtBtn
            pt={pt}
            testID="catsheet-cancel"
            label={t('comune.annulla')}
            onPress={p.onClose}
          />
          <Text
            style={{
              color: pt.label,
              fontSize: 10.5,
              fontWeight: '500',
              letterSpacing: 2,
              textTransform: 'uppercase',
              fontFamily: pt.sans,
            }}
          >
            {category ? t('planner.categoria') : t('planner.nuova_categoria')}
          </Text>
          <TxtBtn pt={pt} strong testID="catsheet-save" label={t('comune.salva')} onPress={save} />
        </>
      }
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40 }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              marginHorizontal: 2,
              marginBottom: 14,
            }}
          >
            <TextInput
              testID="catsheet-name"
              autoFocus={!category}
              value={name}
              maxLength={80}
              maxFontSizeMultiplier={1.3}
              onChangeText={setName}
              placeholder={t('planner.cal_nome')}
              placeholderTextColor={pt.ink3}
              style={{
                ...text,
                flex: 1,
                minWidth: 0,
                paddingVertical: 4,
                paddingHorizontal: 0,
                fontSize: 30,
                fontWeight: '700',
                letterSpacing: -1.1,
              }}
            />
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: color }} />
          </View>
          <View style={{ marginBottom: 24 }}>
            <ColorRow pt={pt} edge={pt.sheet} value={color} onChange={setColor} />
          </View>

          <Field pt={pt} gap={22} label={t('planner.cat_parole')} labelColor={pt.label}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {words.map((w) => (
                <Pressable
                  key={w}
                  testID={`catsheet-word-${w}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${w} – ${t('planner.elimina')}`}
                  onPress={() => setWords(words.filter((x) => x !== w))}
                  style={{
                    height: 38,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    paddingLeft: 15,
                    paddingRight: 12,
                    borderRadius: 19,
                    backgroundColor: pt.fillOn,
                  }}
                >
                  <Text style={{ ...text, fontSize: 15, fontWeight: '600' }}>{w}</Text>
                  <SheetGlyph name="close" color={pt.ink2} size={12} stroke={2.6} />
                </Pressable>
              ))}
              <View
                style={{
                  height: 38,
                  minWidth: 150,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 7,
                  paddingHorizontal: 14,
                  borderRadius: 19,
                  borderWidth: 1.2,
                  borderColor: pt.fillOn,
                }}
              >
                <SheetGlyph name="plus" color={pt.label} size={15} stroke={2.4} />
                <TextInput
                  testID="catsheet-word-new"
                  value={typed}
                  onChangeText={setTyped}
                  onSubmitEditing={() => add(typed)}
                  submitBehavior="submit"
                  autoCapitalize="none"
                  returnKeyType="done"
                  placeholder={t('planner.cat_aggiungi_parola')}
                  placeholderTextColor={pt.label}
                  style={{ ...text, flex: 1, fontSize: 15, fontWeight: '500', padding: 0 }}
                />
              </View>
            </View>
          </Field>

          {ideas.length ? (
            <Field pt={pt} gap={22} label={t('planner.cat_potresti')} labelColor={pt.label}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {ideas.map((w) => (
                  <Pressable
                    key={w}
                    testID={`catsheet-idea-${w}`}
                    accessibilityRole="button"
                    onPress={() => add(w)}
                    style={{
                      height: 34,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 7,
                      paddingHorizontal: 13,
                      borderRadius: 17,
                      backgroundColor: pt.fill,
                    }}
                  >
                    <SheetGlyph name="plus" color={pt.label} size={13} stroke={2.4} />
                    <Text style={{ ...text, fontSize: 14, fontWeight: '500' }}>{w}</Text>
                  </Pressable>
                ))}
              </View>
            </Field>
          ) : null}

          {words.length ? (
            <Field pt={pt} gap={22} label={t('planner.cat_cosi')} labelColor={pt.label}>
              <View
                style={{
                  minHeight: 50,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingHorizontal: 14,
                  borderRadius: 15,
                  backgroundColor: pt.fill,
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{ ...text, flex: 1, fontSize: 15.5, fontStyle: 'italic' }}
                >
                  {t('planner.cat_esempio', {
                    parola: words[0]!.charAt(0).toUpperCase() + words[0]!.slice(1),
                  })}
                </Text>
                <SheetGlyph name="next" color={pt.label} size={16} stroke={2} />
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
                <Text numberOfLines={1} style={{ ...text, fontSize: 15, fontWeight: '600' }}>
                  {name.trim() || '…'}
                </Text>
              </View>
            </Field>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 9 }}>
            <View
              style={{
                flex: 1.3,
                height: 50,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingHorizontal: 13,
                borderRadius: 15,
                backgroundColor: pt.fill,
              }}
            >
              <SheetGlyph name="eye" color={pt.ink} size={18} stroke={1.9} />
              <Text style={{ ...text, flex: 1, fontSize: 15, fontWeight: '500' }}>
                {t('planner.cat_mostra')}
              </Text>
              <Toggle pt={pt} testID="catsheet-show" on={shown} color={color} onChange={setShown} />
            </View>
            {category ? (
              <Pressable
                testID="catsheet-delete"
                accessibilityRole="button"
                onPress={remove}
                style={{
                  flex: 1,
                  height: 50,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 9,
                  borderRadius: 15,
                  backgroundColor: pt.fill,
                }}
              >
                <SheetGlyph name="trash" color={pt.dark ? '#FFB4AB' : '#A33D35'} size={18} />
                <Text
                  style={{
                    color: pt.dark ? '#FFB4AB' : '#A33D35',
                    fontSize: 15,
                    fontWeight: '500',
                    fontFamily: pt.sans,
                  }}
                >
                  {t('planner.elimina')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SheetPanel>
  );
}
