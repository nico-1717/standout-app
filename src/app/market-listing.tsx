import { Image } from 'expo-image';
import { File, Paths } from 'expo-file-system';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { DeckIcon } from '@/features/flashcards/DeckIcon';
import { habitsTheme } from '@/features/habits/habitsTheme';
import { Sheet } from '@/features/habits/Sheet';
import { Flag } from '@/features/languages/Flag';
import { langName } from '@/features/languages/langs';
import type { ListingDetail, PreviewCard } from '@/features/market/api';
import {
  bytes,
  errorKey,
  MK_ICONS,
  MkBlock,
  MkButton,
  MkCard,
  MkCover,
  MkHeader,
  MkIcon,
  MkNote,
  MkRound,
  Stars,
  useToast,
  useTrn,
  useUi,
  useWhen,
} from '@/features/market/MarketUi';
import { WritingScroll } from '@/ui/keyboard';

/**
 * La scheda di un annuncio (public/market/listing.php): copertina, numeri, «Prendi» (oggi gratis), anteprima delle
 * carte o delle pagine, contenuto, recensioni, versioni, «chi l'ha preso ha preso anche», segnalazione e moderazione.
 */
const REASONS = ['copyright', 'wrong', 'offensive', 'spam', 'other'] as const;

function Flip({ c, front, back }: { c: PreviewCard; front: string; back: string }) {
  const th = useTheme();
  const [turned, setTurned] = useState(false);
  const side = turned
    ? { label: back, text: c.a || '—', img: c.a_image, extra: c.meaning }
    : { label: front, text: c.q, img: c.q_image, extra: c.deck };
  return (
    <Pressable
      testID="mk-flip"
      accessibilityRole="button"
      onPress={() => setTurned(!turned)}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 150,
        padding: 12,
        gap: 6,
        borderRadius: 16,
        backgroundColor: turned ? th.blueSoft : th.surface2,
        borderWidth: 0.5,
        borderColor: th.hairline,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <Text
        style={{
          color: turned ? th.blue : th.text3,
          fontSize: 10.5,
          fontWeight: '800',
          letterSpacing: 0.5,
          textTransform: 'uppercase',
        }}
      >
        {side.label}
      </Text>
      {side.img ? (
        <Image
          source={{ uri: side.img }}
          style={{ height: 64, borderRadius: 8 }}
          contentFit="contain"
          contentPosition="left"
        />
      ) : null}
      <Text
        numberOfLines={4}
        style={{ color: th.text, fontSize: 14, fontWeight: '600', lineHeight: 19 }}
      >
        {side.text}
      </Text>
      {side.extra ? (
        <Text
          numberOfLines={1}
          style={{ marginTop: 'auto', color: th.text3, fontSize: 11.5, fontWeight: '600' }}
        >
          {side.extra}
        </Text>
      ) : null}
    </Pressable>
  );
}

export default function MarketListingScreen() {
  const th = useTheme();
  const { t } = useTranslation();
  const ui = useUi();
  const trn = useTrn();
  const when = useWhen();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { code } = useLocalSearchParams<{ code?: string }>();
  const { market, services, changed } = useApp();
  const [toast, showToast] = useToast();
  const [S, setS] = useState<ListingDetail | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [descOpen, setDescOpen] = useState(false);
  const [stars, setStars] = useState(0);
  const [reviewText, setReviewText] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState<(typeof REASONS)[number]>('copyright');
  const [reportText, setReportText] = useState('');
  const [modAction, setModAction] = useState<'remove' | 'block' | null>(null);
  const [modReason, setModReason] = useState('');

  const apply = useCallback((l: ListingDetail) => {
    setS(l);
    setStars(l.my_review?.rating ?? 0);
    setReviewText(l.my_review?.body ?? '');
    setFailed(null);
  }, []);
  const load = useCallback(async () => {
    if (!code) return;
    try {
      apply(await market.listing(code));
    } catch (e) {
      setFailed(t(errorKey(e)));
    }
  }, [code, market, t, apply]);
  useEffect(() => {
    if (!code) return;
    market
      .listing(code)
      .then(apply)
      .catch((e) => setFailed(t(errorKey(e))));
  }, [code, market, t, apply]);

  const ht = habitsTheme(th.scheme, th.brand, th.style);
  const run = async (what: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(what);
    try {
      await fn();
      if (ok) showToast(t(ok));
      await load();
    } catch (e) {
      showToast(t(errorKey(e)));
    } finally {
      setBusy(null);
    }
  };

  if (!S) {
    return (
      <View testID="market-listing" style={{ flex: 1, backgroundColor: th.bg }}>
        <MkHeader
          title={t('market.titolo')}
          left={
            <MkRound
              testID="mkl-back"
              label={t('market.indietro')}
              icon={MK_ICONS.back}
              onPress={() => router.back()}
            />
          }
        />
        <Text
          style={{ color: th.text2, textAlign: 'center', marginTop: 40, paddingHorizontal: 30 }}
        >
          {failed ?? '…'}
        </Text>
      </View>
    );
  }

  const link = market.site(S.link);
  const share = () => {
    void Share.share({ message: `${S.title}\n${link}`, url: link }).catch(() => undefined);
  };
  const save = () => {
    const on = !S.saved;
    setS({ ...S, saved: on });
    market
      .save(S.code, on)
      .then(() => showToast(t(on ? 'market.salvato' : 'market.tolto_dai_salvati')))
      .catch((e) => {
        setS({ ...S, saved: !on });
        showToast(t(errorKey(e)));
      });
  };

  const get = () =>
    run(
      'get',
      async () => {
        await market.get(S.code);
        changed(); // la copia arriva con la sincronizzazione
      },
      S.kind === 'notes' ? 'market.ottenuti_appunti' : 'market.ottenuto_mazzo',
    );

  /** Apre la copia: il mazzo nelle Flashcard (o nel corso), se la sincronizzazione l'ha già portato. */
  const openCopy = () => {
    const uuid = S.my_copy?.deck_uuid;
    if (!uuid || !services) return;
    const here =
      S.deck_type === 'vocab' ? services.languages.deck(uuid) : services.flashcards.deck(uuid);
    if (!here) {
      changed();
      showToast(t('market.app_sync_attesa'));
      return;
    }
    router.push({
      pathname: S.deck_type === 'vocab' ? '/lang-deck' : '/fc-deck',
      params: { id: uuid },
    });
  };

  /** Il PDF: si scarica con il token nella cache e si apre con il foglio di condivisione (anteprima di iOS). */
  const openNotes = () =>
    run('pdf', async () => {
      const { url, headers } = await market.fileRequest(S.code);
      const name = `${S.title.replace(/[^\p{L}\p{N} _-]+/gu, '').slice(0, 60) || 'notes'}.pdf`;
      const dest = new File(Paths.cache, name);
      if (dest.exists) dest.delete();
      const f = await File.downloadFileAsync(url, dest, { headers, idempotent: true });
      await Sharing.shareAsync(f.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
    });

  const update = S.status === 'published' && S.my_copy && S.version > S.my_copy.version;
  const tot = S.stars.reduce((a, b) => a + b, 0);
  const desc = S.description;
  const long = desc.length > 420;

  const numbers: [string, string][] =
    S.kind === 'notes'
      ? [
          [String(S.pages), t('market.pagine')],
          [bytes(S.size), t('market.peso')],
        ]
      : [
          [String(S.cards), t('market.carte')],
          [String(S.decks), t(S.decks === 1 ? 'market.mazzo' : 'market.mazzi')],
        ];
  numbers.push([S.rating.count ? `★ ${S.rating.avg}` : '–', trn('voto_n', S.rating.count)]);
  numbers.push([String(S.gets), t('market.ottenuto_da')]);

  const getBox = (
    <MkBlock testID="mkl-get-box" style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ color: th.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.9 }}>
          {S.price_cents > 0
            ? `${(S.price_cents / 100).toFixed(2)} ${S.currency}`
            : t('market.gratis')}
        </Text>
        {!S.price_cents ? (
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 99,
              backgroundColor: th.greenSoft,
            }}
          >
            <Text style={{ color: th.green, fontSize: 13, fontWeight: '700' }}>
              {t('market.gratis_per_ora')}
            </Text>
          </View>
        ) : null}
      </View>
      {S.status === 'removed' ? (
        <MkNote
          tone="red"
          icon={MK_ICONS.flag}
          text={t('market.stato_rimosso')}
          sub={S.removed_reason ?? undefined}
        />
      ) : null}
      {S.status === 'withdrawn' ? <MkNote tone="orange" text={t('market.stato_ritirato')} /> : null}
      {S.is_mine ? (
        <>
          <MkNote
            tone="blue"
            icon={MK_ICONS.person}
            text={t('market.e_tuo')}
            sub={trn('e_tuo_sub', S.gets)}
          />
          {S.status !== 'removed' ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <MkButton
                testID="mkl-edit"
                tone="plain"
                icon={MK_ICONS.pen}
                label={t('market.modifica')}
                onPress={() => router.push({ pathname: '/market-sell', params: { edit: S.code } })}
                style={{ flex: 1 }}
              />
              <MkButton
                testID="mkl-new-version"
                icon={MK_ICONS.refresh}
                label={t('market.nuova_versione')}
                onPress={() =>
                  router.push({
                    pathname: '/market-sell',
                    params: { edit: S.code, section: 'version' },
                  })
                }
                style={{ flex: 1 }}
              />
            </View>
          ) : null}
        </>
      ) : S.my_copy ? (
        <>
          <MkNote
            tone="green"
            icon={MK_ICONS.check}
            text={t('market.nella_libreria')}
            sub={t('market.ottenuto_il', { v: S.my_copy.version, quando: when(S.my_copy.at) })}
          />
          {S.kind === 'notes' ? (
            <MkButton
              testID="mkl-open-notes"
              big
              icon={MK_ICONS.eye}
              label={t('market.apri_appunti')}
              busy={busy === 'pdf'}
              onPress={() => void openNotes()}
            />
          ) : S.my_copy.deck_uuid ? (
            <MkButton
              testID="mkl-open-deck"
              big
              icon={MK_ICONS.open}
              label={t('market.apri_mazzo')}
              onPress={openCopy}
            />
          ) : (
            <MkNote text={t('market.mazzo_cancellato')} />
          )}
          {update ? (
            <>
              <MkNote
                tone="blue"
                icon={MK_ICONS.refresh}
                text={t('market.aggiornamento_disponibile', { v: S.version })}
              />
              <MkButton
                testID="mkl-get"
                label={t('market.ottieni_versione', { v: S.version })}
                busy={busy === 'get'}
                onPress={() => void get()}
              />
            </>
          ) : null}
        </>
      ) : S.status === 'published' ? (
        <>
          <MkButton
            testID="mkl-get"
            big
            icon={MK_ICONS.down}
            label={t(S.kind === 'notes' ? 'market.ottieni_appunti' : 'market.ottieni_mazzo')}
            busy={busy === 'get'}
            onPress={() => void get()}
          />
          <MkNote
            text={t(
              S.kind === 'notes'
                ? 'market.cosa_ottieni_appunti'
                : S.deck_type === 'vocab'
                  ? 'market.cosa_ottieni_lingua'
                  : 'market.cosa_ottieni',
              {
                lingua: S.learn_lang ? langName(S.learn_lang, ui) : '',
              },
            )}
          />
        </>
      ) : null}
      <MkNote text={t('market.prezzo_futuro')} />
    </MkBlock>
  );

  return (
    <View testID="market-listing" style={{ flex: 1, backgroundColor: th.bg }}>
      <MkHeader
        title={t('market.titolo')}
        left={
          <MkRound
            testID="mkl-back"
            label={t('market.indietro')}
            icon={MK_ICONS.back}
            onPress={() => router.back()}
          />
        }
        right={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <MkRound
              testID="mkl-share"
              label={t('market.condividi')}
              icon={MK_ICONS.share}
              onPress={share}
            />
            <MkRound
              testID="mkl-save"
              label={t('market.salva')}
              icon={MK_ICONS.heart}
              on={!!S.saved}
              onPress={save}
            />
          </View>
        }
      />
      <WritingScroll
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 60 }}
      >
        <View style={{ borderRadius: 22, overflow: 'hidden', backgroundColor: th.surface }}>
          <MkCover l={S} aspect={16 / 9} />
          <View style={{ padding: 16, gap: 6 }}>
            <Text
              testID="mkl-title"
              style={{
                color: th.text,
                fontSize: 25,
                fontWeight: '800',
                letterSpacing: -0.6,
                lineHeight: 29,
              }}
            >
              {S.title}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: S.author ? th.indigo : th.surface2,
                }}
              >
                {S.author ? (
                  <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>
                    {S.author.charAt(0).toUpperCase()}
                  </Text>
                ) : (
                  <MkIcon d={MK_ICONS.person} size={13} color={th.text2} />
                )}
              </View>
              <Text
                style={{ flex: 1, color: th.text2, fontSize: 14, fontWeight: '600' }}
                numberOfLines={1}
              >
                {S.author ? t('market.di_autore', { nome: S.author }) : t('market.anonimo')} ·{' '}
                {t('market.versione_n', { n: S.version })} · {when(S.updated_at)}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {S.deck_type === 'vocab' && S.known_lang && S.learn_lang ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    height: 26,
                    paddingHorizontal: 10,
                    borderRadius: 99,
                    backgroundColor: th.blueSoft,
                  }}
                >
                  <Flag lang={S.known_lang} size={15} />
                  <Text style={{ color: th.blue, fontSize: 12.5, fontWeight: '700' }}>
                    {langName(S.known_lang, ui, false)} → {langName(S.learn_lang, ui)}
                  </Text>
                  <Flag lang={S.learn_lang} size={15} />
                </View>
              ) : null}
              {[
                S.subject ? { k: 's', label: S.subject, acc: true } : null,
                S.school ? { k: 'sc', label: t(`market.scuola_${S.school}`), acc: false } : null,
                S.kind === 'deck'
                  ? {
                      k: 'm',
                      label:
                        S.with_media && S.media
                          ? trn('con_immagini_n', S.media)
                          : t('market.solo_testo'),
                      acc: false,
                    }
                  : null,
                ...S.tags.map((tg) => ({ k: 'tag' + tg, label: '#' + tg, acc: false })),
              ]
                .filter((x): x is { k: string; label: string; acc: boolean } => x !== null)
                .map((x) => (
                  <View
                    key={x.k}
                    style={{
                      height: 26,
                      paddingHorizontal: 10,
                      borderRadius: 99,
                      justifyContent: 'center',
                      backgroundColor: x.acc ? th.blueSoft : th.surface2,
                    }}
                  >
                    <Text
                      style={{
                        color: x.acc ? th.blue : th.text2,
                        fontSize: 12.5,
                        fontWeight: '700',
                      }}
                    >
                      {x.label}
                    </Text>
                  </View>
                ))}
            </View>
            <View
              style={{
                flexDirection: 'row',
                marginTop: 12,
                paddingTop: 14,
                borderTopWidth: 0.5,
                borderTopColor: th.hairline,
              }}
            >
              {numbers.map(([n, l]) => (
                <View key={l} style={{ flex: 1, alignItems: 'center' }}>
                  <Text
                    style={{ color: th.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.4 }}
                  >
                    {n}
                  </Text>
                  <Text
                    style={{ color: th.text2, fontSize: 11.5, fontWeight: '600', marginTop: 1 }}
                  >
                    {l}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        {getBox}

        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18 }}>
          <Pressable
            testID="mkl-share-link"
            onPress={share}
            hitSlop={6}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
          >
            <MkIcon d={MK_ICONS.link} size={14} color={th.text2} />
            <Text style={{ color: th.text2, fontSize: 13, fontWeight: '700' }}>
              {t('market.condividi')}
            </Text>
          </Pressable>
          {!S.is_mine ? (
            <Pressable
              testID="mkl-report"
              onPress={() => setReportOpen(true)}
              hitSlop={6}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
            >
              <MkIcon d={MK_ICONS.flag} size={14} color={th.text2} />
              <Text style={{ color: th.text2, fontSize: 13, fontWeight: '700' }}>
                {t('market.segnala')}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {desc ? (
          <MkBlock title={t('market.descrizione')}>
            <Text
              testID="mkl-desc"
              numberOfLines={long && !descOpen ? 7 : undefined}
              style={{ color: th.text, fontSize: 15, lineHeight: 22 }}
            >
              {desc}
            </Text>
            {long && !descOpen ? (
              <Pressable testID="mkl-desc-more" onPress={() => setDescOpen(true)}>
                <Text style={{ color: th.blue, fontWeight: '700' }}>{t('market.leggi_tutto')}</Text>
              </Pressable>
            ) : null}
          </MkBlock>
        ) : null}

        {S.kind === 'notes' && S.previews.length ? (
          <MkBlock title={t('market.anteprima')} sub={t('market.prime_pagine')}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {S.previews.map((u, i) => (
                <Image
                  key={u}
                  source={{ uri: u }}
                  blurRadius={!S.my_copy && !S.is_mine && i > 0 ? 8 : 0}
                  style={{
                    width: '47%',
                    aspectRatio: 0.71,
                    borderRadius: 10,
                    backgroundColor: '#fff',
                  }}
                  contentFit="cover"
                  contentPosition="top"
                />
              ))}
            </View>
          </MkBlock>
        ) : null}

        {S.kind === 'deck' && S.preview.length ? (
          <MkBlock
            title={t('market.anteprima')}
            sub={t('market.tocca_per_girare')}
            testID="mkl-preview"
          >
            {Array.from({ length: Math.ceil(S.preview.length / 2) }, (_, r) => (
              <View key={r} style={{ flexDirection: 'row', gap: 10 }}>
                {S.preview.slice(r * 2, r * 2 + 2).map((c, i) => (
                  <Flip
                    key={i}
                    c={c}
                    front={
                      S.deck_type === 'vocab' && S.learn_lang
                        ? langName(S.learn_lang, ui)
                        : t('market.domanda')
                    }
                    back={
                      S.deck_type === 'vocab' && S.known_lang
                        ? langName(S.known_lang, ui)
                        : t('market.risposta')
                    }
                  />
                ))}
                {S.preview.slice(r * 2, r * 2 + 2).length === 1 ? (
                  <View style={{ flex: 1 }} />
                ) : null}
              </View>
            ))}
          </MkBlock>
        ) : null}

        {S.contents.length > 1 ? (
          <MkBlock title={t('market.contenuto')} sub={trn('mazzi_n', S.contents.length)}>
            {S.contents.map((m, i) => (
              <View
                key={i}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 9,
                  paddingVertical: 7,
                  paddingLeft: m.depth * 18,
                  borderTopWidth: i ? 0.5 : 0,
                  borderTopColor: th.hairline,
                }}
              >
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 8,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: m.color,
                  }}
                >
                  <DeckIcon name={m.icon} color="#fff" size={15} stroke={2.2} />
                </View>
                <Text
                  numberOfLines={1}
                  style={{ flex: 1, color: th.text, fontSize: 14.5, fontWeight: '600' }}
                >
                  {m.name}
                </Text>
                <Text style={{ color: th.text2, fontSize: 12.5, fontWeight: '700' }}>
                  {trn('carte_n', m.cards)}
                </Text>
              </View>
            ))}
          </MkBlock>
        ) : null}

        <MkBlock title={t('market.recensioni')} sub={String(S.rating.count)} testID="mkl-reviews">
          {S.rating.count ? (
            <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
              <View>
                <Text
                  style={{
                    color: th.text,
                    fontSize: 40,
                    fontWeight: '800',
                    letterSpacing: -1.6,
                    lineHeight: 44,
                  }}
                >
                  {S.rating.avg}
                </Text>
                <Stars value={S.rating.avg ?? 0} />
                <Text style={{ color: th.text2, fontSize: 12, fontWeight: '600', marginTop: 4 }}>
                  {trn('voto_n', S.rating.count)}
                </Text>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                {[5, 4, 3, 2, 1].map((s) => (
                  <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ color: th.text3, fontSize: 11, fontWeight: '700', width: 8 }}>
                      {s}
                    </Text>
                    <View
                      style={{
                        flex: 1,
                        height: 6,
                        borderRadius: 99,
                        backgroundColor: th.surface2,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          width: `${tot ? Math.round(((S.stars[s - 1] ?? 0) / tot) * 100) : 0}%`,
                          height: 6,
                          borderRadius: 99,
                          backgroundColor: '#FFB400',
                        }}
                      />
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
          {S.can_review ? (
            <View style={{ padding: 12, borderRadius: 14, backgroundColor: th.surface2, gap: 8 }}>
              <Text style={{ color: th.text2, fontSize: 13, fontWeight: '700' }}>
                {t(S.my_review ? 'market.la_tua_recensione' : 'market.scrivi_recensione')}
              </Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {[1, 2, 3, 4, 5].map((s) => (
                  <Pressable
                    key={s}
                    testID={`mkl-star-${s}`}
                    accessibilityLabel={t('market.stelle_aria', { n: s })}
                    onPress={() => setStars(s)}
                    hitSlop={4}
                  >
                    <MkIcon
                      d={MK_ICONS.star}
                      size={32}
                      color={s <= stars ? '#FFB400' : th.hairline2}
                      fill
                      width={0}
                    />
                  </Pressable>
                ))}
              </View>
              <TextInput
                testID="mkl-review-text"
                value={reviewText}
                onChangeText={setReviewText}
                multiline
                maxLength={1500}
                placeholder={t('market.recensione_ph')}
                placeholderTextColor={th.text3}
                style={{
                  minHeight: 90,
                  padding: 12,
                  borderRadius: 12,
                  backgroundColor: th.surface,
                  color: th.text,
                  fontSize: 15,
                  textAlignVertical: 'top',
                }}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {S.my_review ? (
                  <MkButton
                    testID="mkl-review-delete"
                    tone="red"
                    icon={MK_ICONS.trash}
                    label={t('market.togli')}
                    busy={busy === 'rdel'}
                    onPress={() =>
                      void run('rdel', () => market.deleteReview(S.code), 'market.recensione_tolta')
                    }
                    style={{ flex: 1 }}
                  />
                ) : null}
                <MkButton
                  testID="mkl-review-save"
                  label={t('market.pubblica_recensione')}
                  busy={busy === 'rev'}
                  onPress={() => {
                    if (!stars) {
                      showToast(t('market.scegli_stelle'));
                      return;
                    }
                    void run(
                      'rev',
                      () => market.review(S.code, stars, reviewText),
                      'market.recensione_salvata',
                    );
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          ) : !S.is_mine && !S.my_copy ? (
            <Text style={{ color: th.text2, fontSize: 13.5 }}>{t('market.recensisci_dopo')}</Text>
          ) : null}
          {!S.reviews.length && !S.rating.count ? (
            <Text style={{ color: th.text2, fontSize: 14 }}>{t('market.nessuna_recensione')}</Text>
          ) : null}
          {S.reviews.map((r, i) => (
            <View
              key={i}
              style={{ paddingTop: 12, borderTopWidth: 0.5, borderTopColor: th.hairline, gap: 6 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Stars value={r.rating} />
                <Text style={{ color: th.text2, fontSize: 12.5, fontWeight: '600' }}>
                  {r.name} · {when(r.at)} · v{r.version}
                </Text>
              </View>
              {r.body ? (
                <Text style={{ color: th.text, fontSize: 14.5, lineHeight: 20 }}>{r.body}</Text>
              ) : null}
            </View>
          ))}
        </MkBlock>

        {S.versions.length ? (
          <MkBlock title={t('market.versioni')}>
            {S.versions.map((v, i) => (
              <View
                key={v.number}
                style={{
                  flexDirection: 'row',
                  gap: 12,
                  paddingTop: i ? 10 : 0,
                  borderTopWidth: i ? 0.5 : 0,
                  borderTopColor: th.hairline,
                }}
              >
                <View
                  style={{
                    width: 38,
                    height: 24,
                    borderRadius: 99,
                    backgroundColor: th.surface2,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: th.text, fontSize: 12, fontWeight: '800' }}>
                    v{v.number}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: th.text, fontSize: 14 }}>
                    {v.notes ||
                      t(v.number === 1 ? 'market.prima_versione' : 'market.versione_senza_note')}
                  </Text>
                  <Text style={{ color: th.text2, fontSize: 12, fontWeight: '600', marginTop: 2 }}>
                    {when(v.published_at)} ·{' '}
                    {S.kind === 'notes' ? trn('pagine_n', v.pages) : trn('carte_n', v.cards)}
                  </Text>
                </View>
              </View>
            ))}
          </MkBlock>
        ) : null}

        {S.can_moderate ? (
          <MkBlock
            title={t('market.moderazione')}
            style={{ borderWidth: 1.5, borderStyle: 'dashed', borderColor: th.red + '66' }}
          >
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {S.status === 'removed' ? (
                <MkButton
                  testID="mkl-mod-restore"
                  tone="plain"
                  label={t('market.mod_ripristina')}
                  busy={busy === 'mod'}
                  onPress={() =>
                    void run('mod', () => market.modListing(S.code, false, ''), 'market.fatto')
                  }
                  style={{ flex: 1 }}
                />
              ) : (
                <MkButton
                  testID="mkl-mod-remove"
                  tone="red"
                  label={t('market.mod_togli')}
                  onPress={() => setModAction('remove')}
                  style={{ flex: 1 }}
                />
              )}
              {S.author_id && !S.is_mine ? (
                S.author_blocked ? (
                  <MkButton
                    testID="mkl-mod-unblock"
                    tone="plain"
                    label={t('market.mod_sblocca')}
                    busy={busy === 'mod'}
                    onPress={() =>
                      void run('mod', () => market.modUser(S.author_id!, false, ''), 'market.fatto')
                    }
                    style={{ flex: 1 }}
                  />
                ) : (
                  <MkButton
                    testID="mkl-mod-block"
                    tone="red"
                    label={t('market.mod_blocca')}
                    onPress={() => setModAction('block')}
                    style={{ flex: 1 }}
                  />
                )
              ) : null}
            </View>
          </MkBlock>
        ) : null}

        {S.also.length ? (
          <View>
            <Text
              style={{
                color: th.text,
                fontSize: 19,
                fontWeight: '800',
                letterSpacing: -0.4,
                marginHorizontal: 2,
              }}
            >
              {t('market.anche_tit')}
            </Text>
            <Text
              style={{
                color: th.text2,
                fontSize: 13,
                fontWeight: '500',
                marginHorizontal: 2,
                marginTop: 2,
                marginBottom: 10,
              }}
            >
              {t('market.anche_sub')}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: -16 }}
              contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 12 }}
            >
              {S.also.map((l) => (
                <MkCard
                  key={l.code}
                  l={l}
                  width={182}
                  onOpen={() =>
                    router.push({ pathname: '/market-listing', params: { code: l.code } })
                  }
                />
              ))}
            </ScrollView>
          </View>
        ) : null}
      </WritingScroll>

      <Sheet
        visible={reportOpen}
        title={t('market.segnala_tit')}
        th={ht}
        onClose={() => setReportOpen(false)}
        testID="mkl-report-sheet"
      >
        <View style={{ padding: 20, paddingTop: 4, gap: 10 }}>
          <Text style={{ color: th.text2, fontSize: 14, lineHeight: 19 }}>
            {t('market.segnala_testo')}
          </Text>
          <View style={{ gap: 4, padding: 3, borderRadius: 12, backgroundColor: th.surface2 }}>
            {REASONS.map((r) => (
              <Pressable
                key={r}
                testID={`mkl-reason-${r}`}
                onPress={() => setReason(r)}
                style={{
                  padding: 10,
                  borderRadius: 9,
                  backgroundColor: reason === r ? th.surface : 'transparent',
                }}
              >
                <Text style={{ color: th.text, fontSize: 14, fontWeight: '700' }}>
                  {t(`market.motivo_${r}`)}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            testID="mkl-report-text"
            value={reportText}
            onChangeText={setReportText}
            multiline
            maxLength={1000}
            placeholder={t('market.segnala_ph')}
            placeholderTextColor={th.text3}
            style={{
              minHeight: 80,
              padding: 12,
              borderRadius: 12,
              backgroundColor: th.surface2,
              color: th.text,
              fontSize: 15,
              textAlignVertical: 'top',
            }}
          />
          <MkButton
            testID="mkl-report-send"
            tone="red"
            label={t('market.segnala_invia')}
            busy={busy === 'rep'}
            onPress={() =>
              void run(
                'rep',
                async () => {
                  await market.report(S.code, reason, reportText);
                  setReportOpen(false);
                  setReportText('');
                },
                'market.segnalazione_inviata',
              )
            }
          />
        </View>
      </Sheet>

      <Sheet
        visible={modAction !== null}
        title={t(modAction === 'block' ? 'market.mod_blocca' : 'market.mod_togli')}
        th={ht}
        onClose={() => setModAction(null)}
        testID="mkl-mod-sheet"
      >
        <View style={{ padding: 20, paddingTop: 4, gap: 10 }}>
          <Text style={{ color: th.text2, fontSize: 14 }}>{t('market.mod_motivo')}</Text>
          <TextInput
            testID="mkl-mod-reason"
            value={modReason}
            onChangeText={setModReason}
            maxLength={300}
            style={{
              padding: 12,
              borderRadius: 12,
              backgroundColor: th.surface2,
              color: th.text,
              fontSize: 15,
            }}
          />
          <MkButton
            testID="mkl-mod-confirm"
            tone="red"
            label={t('market.fatto')}
            busy={busy === 'mod'}
            onPress={() =>
              void run(
                'mod',
                async () => {
                  if (modAction === 'block' && S.author_id)
                    await market.modUser(S.author_id, true, modReason);
                  else await market.modListing(S.code, true, modReason);
                  setModAction(null);
                  setModReason('');
                },
                'market.fatto',
              )
            }
          />
        </View>
      </Sheet>
      {toast}
    </View>
  );
}
