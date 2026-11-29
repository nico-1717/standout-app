import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Share, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import type { Listing } from '@/features/market/api';
import {
  errorKey,
  MK_ICONS,
  MkButton,
  MkCard,
  MkCover,
  MkHeader,
  MkIcon,
  MkNote,
  MkRound,
  useToast,
  useTrn,
  useWhen,
} from '@/features/market/MarketUi';

/**
 * La libreria del Mercato (public/market/mine.php): quello che ho preso (con l'avviso delle versioni nuove), i salvati
 * e i miei annunci (stato, numeri, modifica, versione nuova, link).
 */
type Tab = 'library' | 'saved' | 'mine';

export default function MarketLibraryScreen() {
  const th = useTheme();
  const { t } = useTranslation();
  const trn = useTrn();
  const when = useWhen();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ tab?: string }>();
  const { market, services, changed } = useApp();
  const [toast, showToast] = useToast();
  const [tab, setTab] = useState<Tab>(
    params.tab === 'mine' || params.tab === 'saved' ? params.tab : 'library',
  );
  const [lib, setLib] = useState<{ obtained: Listing[]; saved: Listing[] } | null>(null);
  const [mine, setMine] = useState<{ listings: Listing[]; blocked: boolean } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(() => {
    market
      .library()
      .then(setLib)
      .catch((e) => setFailed(t(errorKey(e))));
    market
      .mine()
      .then(setMine)
      .catch((e) => setFailed(t(errorKey(e))));
  }, [market, t]);
  // si torna qui da una scheda (preso, salvato, recensito): si rilegge
  useFocusEffect(reload);

  const open = (l: Listing) =>
    router.push({ pathname: '/market-listing', params: { code: l.code } });
  const updates = lib?.obtained.filter((l) => l.update_available).length ?? 0;

  const openCopy = (l: Listing) => {
    if (!l.deck_uuid || !services) return;
    const here =
      l.deck_type === 'vocab'
        ? services.languages.deck(l.deck_uuid)
        : services.flashcards.deck(l.deck_uuid);
    if (!here) {
      changed();
      showToast(t('market.app_sync_attesa'));
      return;
    }
    router.push({
      pathname: l.deck_type === 'vocab' ? '/lang-deck' : '/fc-deck',
      params: { id: l.deck_uuid },
    });
  };

  const row = (l: Listing, sub: string, actions: React.ReactNode, extra?: React.ReactNode) => (
    <View
      key={l.code}
      testID={`mkb-row-${l.code}`}
      style={{
        flexDirection: 'row',
        gap: 12,
        padding: 10,
        borderRadius: 18,
        backgroundColor: th.surface,
      }}
    >
      <Pressable onPress={() => open(l)} style={{ width: 86 }}>
        <MkCover l={l} aspect={1} radius={13} badge={false} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Pressable onPress={() => open(l)}>
          <Text
            numberOfLines={2}
            style={{ color: th.text, fontSize: 15.5, fontWeight: '800', letterSpacing: -0.2 }}
          >
            {l.title}
          </Text>
        </Pressable>
        <Text style={{ color: th.text2, fontSize: 12.5, fontWeight: '600' }}>{sub}</Text>
        {extra}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
          {actions}
        </View>
      </View>
    </View>
  );

  const empty = (title: string, text: string) => (
    <View style={{ alignItems: 'center', paddingVertical: 46, gap: 8 }}>
      <Text style={{ color: th.text, fontSize: 17, fontWeight: '800' }}>{title}</Text>
      <Text style={{ color: th.text2, fontSize: 14, textAlign: 'center', maxWidth: 300 }}>
        {text}
      </Text>
    </View>
  );

  let body: React.ReactNode = (
    <Text style={{ color: th.text3, textAlign: 'center', marginTop: 30 }}>{failed ?? '…'}</Text>
  );
  if (tab === 'library' && lib) {
    body = !lib.obtained.length
      ? empty(t('market.vuoto_libreria_tit'), t('market.vuoto_libreria_testo'))
      : lib.obtained.map((l) =>
          row(
            l,
            `${l.author ? t('market.di_autore', { nome: l.author }) : t('market.anonimo')} · ${t('market.ottenuto_il', { v: l.obtained, quando: when(l.got_at) })}`,
            <>
              {l.kind === 'notes' ? (
                <MkButton
                  testID={`mkb-open-${l.code}`}
                  small
                  icon={MK_ICONS.eye}
                  label={t('market.apri_appunti')}
                  onPress={() => open(l)}
                />
              ) : l.deck_uuid ? (
                <MkButton
                  testID={`mkb-open-${l.code}`}
                  small
                  icon={MK_ICONS.open}
                  label={t('market.apri_mazzo')}
                  onPress={() => openCopy(l)}
                />
              ) : (
                <Text style={{ color: th.text2, fontSize: 12.5 }}>
                  {t('market.mazzo_cancellato')}
                </Text>
              )}
              <MkButton
                testID={`mkb-review-${l.code}`}
                small
                tone="plain"
                label={t('market.recensisci')}
                onPress={() => open(l)}
              />
            </>,
            <>
              {l.update_available ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 6,
                    padding: 8,
                    borderRadius: 12,
                    backgroundColor: th.blueSoft,
                  }}
                >
                  <MkIcon d={MK_ICONS.refresh} size={16} color={th.blue} />
                  <Text style={{ flex: 1, color: th.blue, fontSize: 13, fontWeight: '700' }}>
                    {t('market.aggiornamento_disponibile', { v: l.version })}
                  </Text>
                  <MkButton
                    testID={`mkb-update-${l.code}`}
                    small
                    label={t('market.ottieni_versione', { v: l.version })}
                    busy={busy === l.code}
                    onPress={async () => {
                      setBusy(l.code);
                      try {
                        await market.get(l.code);
                        changed();
                        showToast(t('market.ottenuto_mazzo'));
                        reload();
                      } catch (e) {
                        showToast(t(errorKey(e)));
                      } finally {
                        setBusy(null);
                      }
                    }}
                  />
                </View>
              ) : null}
              {l.status === 'removed' ? (
                <View style={{ marginTop: 6 }}>
                  <MkNote tone="red" icon={MK_ICONS.flag} text={t('market.rimosso_ma_tuo')} />
                </View>
              ) : null}
            </>,
          ),
        );
  } else if (tab === 'saved' && lib) {
    if (!lib.saved.length)
      body = empty(t('market.vuoto_salvati_tit'), t('market.vuoto_salvati_testo'));
    else {
      const rows: Listing[][] = [];
      for (let i = 0; i < lib.saved.length; i += 2) rows.push(lib.saved.slice(i, i + 2));
      body = rows.map((r) => (
        <View key={r[0]!.code} style={{ flexDirection: 'row', gap: 12 }}>
          {r.map((l) => (
            <MkCard
              key={l.code}
              l={l}
              onOpen={() => open(l)}
              onHeart={() => {
                setLib({ ...lib, saved: lib.saved.filter((x) => x.code !== l.code) });
                market
                  .save(l.code, false)
                  .then(() => showToast(t('market.tolto_dai_salvati')))
                  .catch((e) => showToast(t(errorKey(e))));
              }}
            />
          ))}
          {r.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ));
    }
  } else if (tab === 'mine' && mine) {
    body = mine.blocked ? (
      <MkNote
        tone="red"
        icon={MK_ICONS.flag}
        text={t('market.bloccato_tit')}
        sub={t('market.bloccato_testo')}
      />
    ) : !mine.listings.length ? (
      <View>
        {empty(t('market.vuoto_miei_tit'), t('market.vuoto_miei_testo'))}
        <View style={{ alignItems: 'center' }}>
          <MkButton
            testID="mkb-offer-first"
            label={t('market.offri_primo')}
            onPress={() => router.push('/market-sell')}
          />
        </View>
      </View>
    ) : (
      mine.listings.map((l) =>
        row(
          l,
          [
            t(`market.stato_${l.status}`),
            `v${l.version}`,
            trn('ottenuto_n', l.gets),
            l.gets_week ? t('market.settimana_n', { n: l.gets_week }) : '',
            l.rating.count ? `★ ${l.rating.avg}` : '',
          ]
            .filter(Boolean)
            .join(' · '),
          l.status === 'removed' ? null : (
            <>
              <MkButton
                testID={`mkb-edit-${l.code}`}
                small
                tone="plain"
                icon={MK_ICONS.pen}
                label={t('market.modifica')}
                onPress={() => router.push({ pathname: '/market-sell', params: { edit: l.code } })}
              />
              <MkButton
                testID={`mkb-version-${l.code}`}
                small
                tone="soft"
                icon={MK_ICONS.refresh}
                label={t('market.nuova_versione')}
                onPress={() =>
                  router.push({
                    pathname: '/market-sell',
                    params: { edit: l.code, section: 'version' },
                  })
                }
              />
              <MkButton
                testID={`mkb-share-${l.code}`}
                small
                tone="plain"
                icon={MK_ICONS.share}
                label={t('market.condividi')}
                onPress={() =>
                  void Share.share({
                    message: `${l.title}\n${market.site(l.link)}`,
                    url: market.site(l.link),
                  })
                }
              />
            </>
          ),
          <>
            {l.removed_reason ? (
              <View style={{ marginTop: 6 }}>
                <MkNote
                  tone="red"
                  icon={MK_ICONS.flag}
                  text={`${t('market.stato_rimosso')}: ${l.removed_reason}`}
                />
              </View>
            ) : null}
            {l.kind === 'deck' && !l.source_deck && l.status !== 'removed' ? (
              <View style={{ marginTop: 6 }}>
                <MkNote text={t('market.sorgente_sparita')} />
              </View>
            ) : null}
          </>,
        ),
      )
    );
  }

  return (
    <View testID="market-library" style={{ flex: 1, backgroundColor: th.bg }}>
      <MkHeader
        title={t('market.libreria')}
        sub={t('market.libreria_sub')}
        left={
          <MkRound
            testID="mkb-back"
            label={t('market.indietro')}
            icon={MK_ICONS.back}
            onPress={() => router.back()}
          />
        }
        right={
          <MkRound
            testID="mkb-sell"
            label={t('market.offri')}
            icon={MK_ICONS.plus}
            filled
            onPress={() => router.push('/market-sell')}
          />
        }
      />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 60 }}
      >
        <View
          style={{
            flexDirection: 'row',
            gap: 4,
            padding: 3,
            borderRadius: 12,
            backgroundColor: th.surface2,
            marginBottom: 4,
          }}
        >
          {(
            [
              ['library', 'market.tab_ottenuti'],
              ['saved', 'market.tab_salvati'],
              ['mine', 'market.tab_miei'],
            ] as const
          ).map(([k, label]) => (
            <Pressable
              key={k}
              testID={`mkb-tab-${k}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === k }}
              onPress={() => setTab(k)}
              style={{
                flex: 1,
                height: 36,
                borderRadius: 9,
                flexDirection: 'row',
                gap: 6,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: tab === k ? th.surface : 'transparent',
              }}
            >
              <Text style={{ color: th.text, fontSize: 14, fontWeight: '700' }}>{t(label)}</Text>
              {k === 'library' && updates ? (
                <View
                  style={{
                    minWidth: 18,
                    height: 18,
                    paddingHorizontal: 5,
                    borderRadius: 99,
                    backgroundColor: th.red,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{updates}</Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>
        {body}
      </ScrollView>
      {toast}
    </View>
  );
}
