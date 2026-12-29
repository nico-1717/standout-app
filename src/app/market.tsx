import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { habitsTheme } from '@/features/habits/habitsTheme';
import { Sheet } from '@/features/habits/Sheet';
import { langName } from '@/features/languages/langs';
import type { Listing, MarketHome, SearchFilters } from '@/features/market/api';
import {
  errorKey,
  MK_ICONS,
  MkButton,
  MkCard,
  MkChip,
  MkHeader,
  MkIcon,
  MkRound,
  useToast,
  useTrn,
  useUi,
} from '@/features/market/MarketUi';
import { Switch } from '@/ui/Switch';
import { WritingScroll } from '@/ui/keyboard';

/**
 * Il negozio del Mercato (public/market/index.php): ricerca con suggerimenti, le pastiglie (tipo, materie, lingue),
 * la vetrina («Per te», «I più presi della settimana», «Novità»…) e i risultati con i filtri.
 */
type Filter = Exclude<keyof SearchFilters, 'q' | 'offset'>;
const KEYS: Filter[] = [
  'kind',
  'type',
  'learn',
  'known',
  'subject',
  'school',
  'media',
  'min_cards',
  'min_rating',
  'sort',
];

export default function MarketScreen() {
  const th = useTheme();
  const { t } = useTranslation();
  const ui = useUi();
  const trn = useTrn();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { market } = useApp();
  const [toast, showToast] = useToast();

  const [home, setHome] = useState<MarketHome | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [draftQ, setDraftQ] = useState('');
  const [f, setF] = useState<Partial<Record<Filter, string>>>({});
  const [showAll, setShowAll] = useState(false);
  // i risultati ricordano per quale ricerca sono: se la ricerca cambia, finché non arrivano i nuovi si mostra «…»
  const [res, setRes] = useState<{
    key: string;
    items: Listing[];
    total: number;
    more: boolean;
  } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [suggRes, setSuggRes] = useState<{ for: string; list: { text: string; kind: string }[] }>({
    for: '',
    list: [],
  });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draft, setDraft] = useState<Partial<Record<Filter, string>>>({});
  const req = useRef(0);

  const active = KEYS.filter((k) => k !== 'sort' && f[k]).length;
  const searching = q !== '' || active > 0 || showAll;

  const loadHome = useCallback(() => {
    market
      .home()
      .then((h) => {
        setHome(h);
        setFailed(null);
      })
      .catch((e) => setFailed(t(errorKey(e))));
  }, [market, t]);
  useEffect(() => {
    loadHome();
  }, [loadHome]);

  const params = useCallback(
    (offset: number): SearchFilters => {
      const p: SearchFilters = { q, offset: offset ? String(offset) : undefined };
      for (const k of KEYS) if (f[k]) p[k] = f[k];
      return p;
    },
    [q, f],
  );

  const key = JSON.stringify(params(0));
  useEffect(() => {
    if (!searching) return;
    const n = ++req.current;
    market
      .search(params(0))
      .then((r) => {
        if (n === req.current) setRes({ key, items: r.items, total: r.total, more: r.more });
      })
      .catch((e) => {
        if (n === req.current) {
          setRes({ key, items: [], total: 0, more: false });
          showToast(t(errorKey(e)));
        }
      });
    // showToast cambia a ogni render: non deve rilanciare la ricerca
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searching, key, market, t]);
  const items = res && res.key === key ? res.items : null;
  const total = res?.total ?? 0;
  const more = !!(res && res.key === key && res.more);
  const setItems = (fn: (a: Listing[] | null) => Listing[] | null) =>
    setRes((r) => (r ? { ...r, items: fn(r.items) ?? [] } : r));

  // i suggerimenti mentre si scrive (dopo una piccola pausa)
  const typed = draftQ.trim();
  useEffect(() => {
    if (typed.length < 2 || typed === q) return;
    const tm = setTimeout(() => {
      market
        .suggest(typed)
        .then((r) => setSuggRes({ for: typed, list: r }))
        .catch(() => setSuggRes({ for: typed, list: [] }));
    }, 220);
    return () => clearTimeout(tm);
  }, [typed, q, market]);
  const sugg = suggRes.for === typed && typed !== q && typed.length >= 2 ? suggRes.list : [];

  const go = (text: string) => {
    setDraftQ(text);
    setQ(text.trim());
  };

  const open = (l: Listing) =>
    router.push({ pathname: '/market-listing', params: { code: l.code } });
  const toggleSave = (l: Listing) => {
    const on = !l.saved;
    const flip = (arr: Listing[] | null) =>
      arr && arr.map((x) => (x.code === l.code ? { ...x, saved: on } : x));
    setItems((a) => flip(a));
    setHome(
      (h) => h && { ...h, sections: h.sections.map((s) => ({ ...s, items: flip(s.items)! })) },
    );
    market
      .save(l.code, on)
      .then(() => showToast(t(on ? 'market.salvato' : 'market.tolto_dai_salvati')))
      .catch((e) => showToast(t(errorKey(e))));
  };

  const loadMore = () => {
    if (!items) return;
    setLoadingMore(true);
    market
      .search(params(items.length))
      .then((r) =>
        setRes((cur) => (cur ? { ...cur, items: [...cur.items, ...r.items], more: r.more } : cur)),
      )
      .catch((e) => showToast(t(errorKey(e))))
      .finally(() => setLoadingMore(false));
  };

  const typeNow = f.kind === 'notes' ? 'notes' : (f.type ?? '');
  const setType = (v: string) => {
    const next = { ...f };
    delete next.kind;
    delete next.type;
    if (v === 'notes') next.kind = 'notes';
    else if (v) next.type = v;
    setF(next);
  };

  const grid = (list: Listing[]) => {
    const rows: Listing[][] = [];
    for (let i = 0; i < list.length; i += 2) rows.push(list.slice(i, i + 2));
    return (
      <View style={{ gap: 12 }}>
        {rows.map((r) => (
          <View key={r[0]!.code} style={{ flexDirection: 'row', gap: 12 }}>
            {r.map((l) => (
              <MkCard key={l.code} l={l} onOpen={() => open(l)} onHeart={() => toggleSave(l)} />
            ))}
            {r.length === 1 ? <View style={{ flex: 1 }} /> : null}
          </View>
        ))}
      </View>
    );
  };

  const sectionTitle = (key: string, onAll?: () => void) => (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-end',
        marginHorizontal: 2,
        marginBottom: 10,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: th.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.4 }}>
          {t(`market.sez_${key}`)}
        </Text>
        {key !== 'materie' ? (
          <Text style={{ color: th.text2, fontSize: 13, fontWeight: '500', marginTop: 2 }}>
            {t(`market.sez_${key}_sub`)}
          </Text>
        ) : null}
      </View>
      {onAll ? (
        <Pressable testID={`mk-all-${key}`} onPress={onAll} hitSlop={8}>
          <Text style={{ color: th.blue, fontSize: 14, fontWeight: '700' }}>
            {t('market.vedi_tutti')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );

  const vetrina = () => {
    if (failed)
      return <Text style={{ color: th.text2, textAlign: 'center', marginTop: 40 }}>{failed}</Text>;
    if (!home)
      return <Text style={{ color: th.text3, textAlign: 'center', marginTop: 40 }}>…</Text>;
    return (
      <View testID="mk-vetrina" style={{ gap: 6 }}>
        <View style={{ borderRadius: 22, overflow: 'hidden', marginTop: 6, marginBottom: 12 }}>
          <LinearGradient
            colors={[th.indigo, th.blue]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ position: 'absolute', inset: 0 }}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18 }}>
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 16,
                backgroundColor: 'rgba(255,255,255,0.2)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <MkIcon d={MK_ICONS.cards} size={28} color="#fff" width={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800', letterSpacing: -0.3 }}>
                {t('market.invito_tit')}
              </Text>
              <Text
                style={{
                  color: 'rgba(255,255,255,0.9)',
                  fontSize: 13.5,
                  fontWeight: '500',
                  marginTop: 3,
                  lineHeight: 18,
                }}
              >
                {t('market.invito_testo')}
              </Text>
            </View>
          </View>
          <View style={{ paddingHorizontal: 18, paddingBottom: 16, flexDirection: 'row' }}>
            <MkButton
              testID="mk-invite-offer"
              label={t('market.offri_breve')}
              icon={MK_ICONS.plus}
              tone="white"
              onPress={() => router.push('/market-sell')}
            />
          </View>
        </View>
        {!home.total ? (
          <View style={{ alignItems: 'center', paddingVertical: 30, gap: 8 }}>
            <Text style={{ color: th.text, fontSize: 17, fontWeight: '800' }}>
              {t('market.vuoto_negozio_tit')}
            </Text>
            <Text style={{ color: th.text2, fontSize: 14, textAlign: 'center' }}>
              {t('market.vuoto_negozio_testo')}
            </Text>
          </View>
        ) : null}
        {home.sections.map((s) => (
          <View key={s.key} testID={`mk-section-${s.key}`} style={{ marginTop: 14 }}>
            {sectionTitle(
              s.key,
              s.key === 'new'
                ? () => {
                    setF({ sort: 'new' });
                    setShowAll(true);
                  }
                : s.key === 'top_rated'
                  ? () => {
                      setF({ sort: 'rating' });
                      setShowAll(true);
                    }
                  : s.key === 'notes'
                    ? () => setF({ kind: 'notes' })
                    : undefined,
            )}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: -16 }}
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12, gap: 12 }}
            >
              {s.items.map((l) => (
                <MkCard
                  key={l.code}
                  l={l}
                  width={182}
                  onOpen={() => open(l)}
                  onHeart={() => toggleSave(l)}
                />
              ))}
            </ScrollView>
          </View>
        ))}
        {home.subjects.length ? (
          <View style={{ marginTop: 14 }}>
            {sectionTitle('materie')}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {home.subjects.map((m) => (
                <MkChip
                  key={m.subject}
                  testID={`mk-subject2-${m.subject}`}
                  label={m.subject}
                  count={m.n}
                  onPress={() => setF({ subject: m.subject })}
                />
              ))}
            </View>
          </View>
        ) : null}
      </View>
    );
  };

  const results = () => (
    <View testID="mk-results" style={{ gap: 12 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 10,
          marginHorizontal: 2,
        }}
      >
        <Text style={{ color: th.text, fontSize: 15, fontWeight: '800' }}>
          {items ? trn('risultati_n', total) : '…'}
        </Text>
        <Pressable
          testID="mk-sort"
          onPress={() => {
            setDraft({ ...f });
            setFiltersOpen(true);
          }}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            height: 34,
            paddingHorizontal: 12,
            borderRadius: 99,
            backgroundColor: th.surface,
            borderWidth: 0.5,
            borderColor: th.hairline2,
          }}
        >
          <Text style={{ color: th.text, fontSize: 13.5, fontWeight: '700' }}>
            {t(`market.ord_${f.sort || (q ? 'relevance' : 'popular')}`)}
          </Text>
          <MkIcon d="m6 9 6 6 6-6" size={13} color={th.text2} width={2.6} />
        </Pressable>
      </View>
      {items && !items.length ? (
        <View style={{ alignItems: 'center', paddingVertical: 40, gap: 8 }}>
          <Text style={{ color: th.text, fontSize: 17, fontWeight: '800' }}>
            {t('market.nessun_risultato')}
          </Text>
          <Text style={{ color: th.text2, fontSize: 14, textAlign: 'center' }}>
            {t('market.nessun_risultato_testo')}
          </Text>
          <MkButton
            testID="mk-clear"
            tone="plain"
            label={t('market.azzera_ricerca')}
            onPress={() => {
              go('');
              setF({});
              setShowAll(false);
            }}
          />
        </View>
      ) : items ? (
        grid(items)
      ) : null}
      {more ? (
        <View style={{ alignItems: 'center', marginTop: 8 }}>
          <MkButton
            testID="mk-more"
            tone="plain"
            label={t('market.altri')}
            busy={loadingMore}
            onPress={loadMore}
          />
        </View>
      ) : null}
    </View>
  );

  const seg = (k: Filter, opts: [string, string][]) => (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 3,
        padding: 3,
        borderRadius: 12,
        backgroundColor: th.surface2,
      }}
    >
      {opts.map(([v, label]) => {
        const on = (draft[k] ?? '') === v;
        return (
          <Pressable
            key={v}
            testID={`mk-f-${k}-${v || 'any'}`}
            onPress={() => setDraft({ ...draft, [k]: v })}
            style={{
              flexGrow: 1,
              alignItems: 'center',
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderRadius: 9,
              backgroundColor: on ? th.surface : 'transparent',
              boxShadow: on ? '0 1px 3px rgba(0,0,0,0.12)' : undefined,
            }}
          >
            <Text style={{ color: th.text, fontSize: 13.5, fontWeight: '700' }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
  const label = (s: string) => (
    <Text
      style={{ color: th.text2, fontSize: 13, fontWeight: '700', marginBottom: 7, marginTop: 14 }}
    >
      {s}
    </Text>
  );
  const ht = habitsTheme(th.scheme, th.brand, th.style);
  const draftType = draft.kind === 'notes' ? 'notes' : (draft.type ?? '');
  const langs = home?.languages ?? [];
  const subjects = home?.subjects ?? [];

  const chips = useMemo(
    () =>
      [
        ['', MK_ICONS.all, 'market.tutto'],
        ['study', MK_ICONS.cap, 'market.tipo_studio'],
        ['vocab', MK_ICONS.globe, 'market.tipo_lingue'],
        ['notes', MK_ICONS.notes, 'market.tipo_appunti'],
      ] as const,
    [],
  );

  return (
    <View testID="market" style={{ flex: 1, backgroundColor: th.bg }}>
      <MkHeader
        title={t('market.titolo')}
        sub={t(searching ? 'market.sottotitolo_cerca' : 'market.sottotitolo')}
        left={
          <MkRound
            testID="mk-back"
            label={t('market.indietro')}
            icon={MK_ICONS.back}
            onPress={() => router.back()}
          />
        }
        right={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {home?.can_moderate ? (
              <MkRound
                testID="mk-open-mod"
                label={t('market.moderazione')}
                icon={MK_ICONS.shield}
                onPress={() => router.push('/market-mod')}
              />
            ) : null}
            <MkRound
              testID="mk-open-library"
              label={t('market.libreria')}
              icon={MK_ICONS.library}
              dot={home?.updates || undefined}
              onPress={() => router.push('/market-library')}
            />
            <MkRound
              testID="mk-open-sell"
              label={t('market.offri')}
              icon={MK_ICONS.plus}
              filled
              onPress={() => router.push('/market-sell')}
            />
          </View>
        }
      />
      <WritingScroll
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 60 }}
      >
        <View style={{ zIndex: 5 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 9,
              height: 46,
              paddingHorizontal: 14,
              borderRadius: 15,
              backgroundColor: th.surface,
              borderWidth: 0.5,
              borderColor: th.hairline,
            }}
          >
            <MkIcon d={MK_ICONS.search} size={18} color={th.text3} />
            <TextInput
              testID="mk-search"
              value={draftQ}
              onChangeText={setDraftQ}
              onSubmitEditing={() => go(draftQ)}
              placeholder={t('market.cerca_ph')}
              placeholderTextColor={th.text3}
              returnKeyType="search"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={t('market.cerca')}
              style={{ flex: 1, color: th.text, fontSize: 16, fontWeight: '500' }}
            />
            {draftQ ? (
              <Pressable
                testID="mk-search-clear"
                hitSlop={8}
                onPress={() => go('')}
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: th.surface2,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <MkIcon d={MK_ICONS.x} size={12} color={th.text2} width={3} />
              </Pressable>
            ) : null}
          </View>
          {sugg.length ? (
            <View
              testID="mk-suggestions"
              style={{
                marginTop: 6,
                padding: 6,
                borderRadius: 16,
                backgroundColor: th.surface,
                borderWidth: 0.5,
                borderColor: th.hairline,
              }}
            >
              {sugg.map((s) => (
                <Pressable
                  key={s.text}
                  testID={`mk-sugg-${s.text}`}
                  onPress={() => go(s.text)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    padding: 10,
                    borderRadius: 11,
                    backgroundColor: pressed ? th.surface2 : 'transparent',
                  })}
                >
                  <MkIcon
                    d={
                      s.kind === 'subject'
                        ? MK_ICONS.cap
                        : s.kind === 'tag'
                          ? MK_ICONS.flag
                          : MK_ICONS.search
                    }
                    size={16}
                    color={th.text3}
                  />
                  <Text
                    style={{ flex: 1, color: th.text, fontSize: 15, fontWeight: '600' }}
                    numberOfLines={1}
                  >
                    {s.text}
                  </Text>
                  <Text style={{ color: th.text3, fontSize: 12, fontWeight: '600' }}>
                    {t(`market.sugg_${s.kind}`)}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -16, marginTop: 12 }}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingBottom: 6 }}
        >
          {chips.map(([v, icon, key]) => (
            <MkChip
              key={v || 'all'}
              testID={`mk-type-${v || 'all'}`}
              label={t(key)}
              icon={icon}
              on={typeNow === v}
              onPress={() => setType(v)}
            />
          ))}
          <MkChip
            testID="mk-filters"
            label={t('market.filtri')}
            icon={MK_ICONS.filters}
            accent
            badge={active || undefined}
            onPress={() => {
              setDraft({ ...f });
              setFiltersOpen(true);
            }}
          />
          {subjects.slice(0, 8).map((m) => (
            <MkChip
              key={m.subject}
              testID={`mk-subject-${m.subject}`}
              label={m.subject}
              count={m.n}
              on={f.subject === m.subject}
              onPress={() =>
                setF(f.subject === m.subject ? { ...f, subject: '' } : { ...f, subject: m.subject })
              }
            />
          ))}
          {langs.slice(0, 6).map((l) => (
            <MkChip
              key={l.learn}
              testID={`mk-lang-${l.learn}`}
              label={langName(l.learn, ui)}
              flag={l.learn}
              on={f.learn === l.learn}
              onPress={() =>
                setF(
                  f.learn === l.learn
                    ? { ...f, learn: '' }
                    : { ...f, learn: l.learn, type: 'vocab', kind: '' },
                )
              }
            />
          ))}
        </ScrollView>
        {searching ? results() : vetrina()}
      </WritingScroll>

      <Sheet
        visible={filtersOpen}
        title={t('market.filtri')}
        th={ht}
        onClose={() => setFiltersOpen(false)}
        testID="mk-filters-sheet"
        footer={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <MkButton
              testID="mk-filters-reset"
              tone="plain"
              label={t('market.reimposta')}
              onPress={() => setDraft({})}
              style={{ flex: 1, height: 48, borderRadius: 14 }}
            />
            <MkButton
              testID="mk-filters-ok"
              label={t('market.mostra_risultati')}
              onPress={() => {
                const next: Partial<Record<Filter, string>> = {};
                for (const k of KEYS) if (draft[k]) next[k] = draft[k];
                setF(next);
                setFiltersOpen(false);
              }}
              style={{ flex: 1, height: 48, borderRadius: 14 }}
            />
          </View>
        }
      >
        <WritingScroll contentContainerStyle={{ padding: 20, paddingTop: 6 }}>
          {label(t('market.f_tipo'))}
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 3,
              padding: 3,
              borderRadius: 12,
              backgroundColor: th.surface2,
            }}
          >
            {(
              [
                ['', 'market.tutto'],
                ['study', 'market.tipo_studio'],
                ['vocab', 'market.tipo_lingue'],
                ['notes', 'market.tipo_appunti'],
              ] as const
            ).map(([v, k]) => {
              const on = draftType === v;
              return (
                <Pressable
                  key={v || 'any'}
                  testID={`mk-f-type-${v || 'any'}`}
                  onPress={() => {
                    const d = { ...draft };
                    delete d.kind;
                    delete d.type;
                    if (v === 'notes') d.kind = 'notes';
                    else if (v) d.type = v;
                    setDraft(d);
                  }}
                  style={{
                    flexGrow: 1,
                    alignItems: 'center',
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    borderRadius: 9,
                    backgroundColor: on ? th.surface : 'transparent',
                    boxShadow: on ? '0 1px 3px rgba(0,0,0,0.12)' : undefined,
                  }}
                >
                  <Text style={{ color: th.text, fontSize: 13.5, fontWeight: '700' }}>{t(k)}</Text>
                </Pressable>
              );
            })}
          </View>
          {langs.length ? (
            <>
              {label(t('market.f_lingua'))}
              {seg('learn', [
                ['', t('market.qualsiasi')],
                ...langs.map((l) => [l.learn, langName(l.learn, ui)] as [string, string]),
              ])}
            </>
          ) : null}
          {subjects.length ? (
            <>
              {label(t('market.f_materia'))}
              {seg('subject', [
                ['', t('market.qualsiasi')],
                ...subjects.map((m) => [m.subject, m.subject] as [string, string]),
              ])}
            </>
          ) : null}
          {label(t('market.f_per'))}
          {seg('school', [
            ['', t('market.qualsiasi')],
            ['university', t('market.scuola_university')],
            ['high_school', t('market.scuola_high_school')],
            ['other', t('market.scuola_other')],
          ])}
          {label(t('market.f_carte'))}
          {seg('min_cards', [
            ['', t('market.qualsiasi')],
            ['20', '20+'],
            ['50', '50+'],
            ['100', '100+'],
            ['300', '300+'],
          ])}
          {label(t('market.f_voto'))}
          {seg('min_rating', [
            ['', t('market.qualsiasi')],
            ['3', '3+ ★'],
            ['4', '4+ ★'],
            ['5', '5 ★'],
          ])}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 14,
              marginTop: 16,
              borderRadius: 14,
              backgroundColor: th.surface2,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: th.text, fontSize: 15, fontWeight: '700' }}>
                {t('market.f_immagini')}
              </Text>
              <Text style={{ color: th.text2, fontSize: 12.5, marginTop: 2 }}>
                {t('market.f_immagini_sub')}
              </Text>
            </View>
            <Switch
              testID="mk-f-media"
              value={draft.media === '1'}
              onValueChange={(v) => setDraft({ ...draft, media: v ? '1' : '' })}
            />
          </View>
          {label(t('market.ordina'))}
          {seg('sort', [
            ['', t('market.ord_auto')],
            ['popular', t('market.ord_popular')],
            ['new', t('market.ord_new')],
            ['rating', t('market.ord_rating')],
            ['cards', t('market.ord_cards')],
          ])}
        </WritingScroll>
      </Sheet>
      {toast}
    </View>
  );
}
