import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Pressable, Share, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { DeckIcon } from '@/features/flashcards/DeckIcon';
import { Flag } from '@/features/languages/Flag';
import { langName } from '@/features/languages/langs';
import type {
  Listing,
  ListingDetail,
  ListingKind,
  School,
  SourceDeck,
  SourceDetail,
  UploadFile,
} from '@/features/market/api';
import { findSources, flattenSources } from '@/features/market/api';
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
  useToast,
  useTrn,
  useUi,
} from '@/features/market/MarketUi';
import { Switch } from '@/ui/Switch';
import { WritingScroll } from '@/ui/keyboard';

/**
 * Offrire nel Mercato (public/market/sell.php): cosa → quale mazzo o quale PDF → i dettagli → prezzo (bloccato a 0 €),
 * anteprima e le due caselle → pubblicato. Con ?edit={codice}: i dettagli, la versione nuova, il ritiro.
 */
const COLORS = [
  '#AF52DE',
  '#5856D6',
  '#007AFF',
  '#30B0C7',
  '#34C759',
  '#FF9500',
  '#FF2D55',
  '#FF3B30',
];

type Sources = {
  decks: SourceDeck[];
  blocked: boolean;
  author_name: string;
  max_cards: number;
  max_pdf: number;
};

export default function MarketSellScreen() {
  const th = useTheme();
  const { t } = useTranslation();
  const ui = useUi();
  const trn = useTrn();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ edit?: string; section?: string }>();
  const { market } = useApp();
  const [toast, showToast] = useToast();

  const [src, setSrc] = useState<Sources | null>(null);
  const [edit, setEdit] = useState<ListingDetail | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<ListingKind | null>(null);
  const [deck, setDeck] = useState<SourceDeck | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [deckQ, setDeckQ] = useState('');
  const [detail, setDetail] = useState<SourceDetail | null>(null);
  const [pdf, setPdf] = useState<(UploadFile & { size: number }) | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [school, setSchool] = useState<School>('');
  const [anonymous, setAnonymous] = useState(false);
  const [withMedia, setWithMedia] = useState(true);
  const [cover, setCover] = useState<string | null>(null);
  const [color, setColor] = useState(COLORS[0]!);
  const [notes, setNotes] = useState('');
  const [consentOwn, setConsentOwn] = useState(false);
  const [consentStays, setConsentStays] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [versionPdf, setVersionPdf] = useState<(UploadFile & { size: number }) | null>(null);
  const [versionNotes, setVersionNotes] = useState('');

  useEffect(() => {
    market
      .sources()
      .then(setSrc)
      .catch((e) => setFailed(t(errorKey(e))));
    if (params.edit) {
      market
        .listing(params.edit)
        .then((l) => {
          setEdit(l);
          setTitle(l.title);
          setDescription(l.description);
          setSubject(l.subject);
          setTags(l.tags);
          setSchool(l.school);
          setAnonymous(!l.author);
          setColor(l.cover.color);
          setKind(l.kind);
        })
        .catch((e) => setFailed(t(errorKey(e))));
    }
  }, [market, params.edit, t]);

  // in modifica: le immagini del mazzo sorgente, per cambiare la copertina
  useEffect(() => {
    if (!edit || edit.kind !== 'deck' || !src) return;
    const s = flattenSources(src.decks).find((d) => d.listing?.code === edit.code);
    if (!s) return;
    market
      .source(s.type, s.id)
      .then((d) => {
        setDetail(d);
        const now = d.images.find((im) => edit.cover.url?.includes(encodeURIComponent(im.file)));
        setCover(now ? now.file : null);
      })
      .catch(() => undefined);
  }, [edit, src, market]);

  const addTags = (v: string) => {
    const next = [...tags];
    for (const raw of v.split(',')) {
      const x = raw.trim().replace(/^#/, '').toLowerCase().slice(0, 30);
      if (x && !next.includes(x) && next.length < 10) next.push(x);
    }
    setTags(next);
    setTagDraft('');
  };

  const fieldError = (e: unknown) => {
    const er = e as { field?: string; reason?: string };
    if (er.reason === 'too_big') return t('market.troppo_grande', { n: src?.max_cards ?? 5000 });
    if (er.reason === 'empty') return t('market.mazzo_vuoto');
    if (er.field) {
      const k = `market.campo_${er.field}`;
      const v = t(k);
      if (v !== k) return v;
    }
    return t(errorKey(e));
  };

  const pickPdf = async (forVersion: boolean) => {
    const r = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
      multiple: false,
    });
    const a = r.canceled ? null : r.assets?.[0];
    if (!a) return;
    const max = src?.max_pdf ?? 20971520;
    if ((a.size ?? 0) > max) {
      showToast(t('market.pdf_troppo_grande', { mb: Math.round(max / 1048576) }));
      return;
    }
    const f = {
      uri: a.uri,
      name: a.name || 'notes.pdf',
      type: 'application/pdf',
      size: a.size ?? 0,
    };
    if (forVersion) setVersionPdf(f);
    else {
      setPdf(f);
      if (!title)
        setTitle(
          f.name
            .replace(/\.pdf$/i, '')
            .replace(/[_-]+/g, ' ')
            .slice(0, 120),
        );
    }
  };

  const chooseDeck = async (d: SourceDeck) => {
    if (d.listing && d.listing.status !== 'removed') {
      // un mazzo ha un annuncio solo: si apre il suo, per pubblicare una versione nuova
      router.replace({
        pathname: '/market-sell',
        params: { edit: d.listing.code, section: 'version' },
      });
      return;
    }
    setDeck(d);
    setBusy('src');
    try {
      const det = await market.source(d.type, d.id);
      setDetail(det);
      if (!title) setTitle(det.name);
      setWithMedia(det.media > 0);
      setStep(2);
    } catch (e) {
      showToast(t(errorKey(e)));
    } finally {
      setBusy(null);
    }
  };

  const publish = async () => {
    setBusy('pub');
    setError(null);
    try {
      const code = await market.publish({
        kind: kind!,
        deck_type: deck?.type,
        deck_id: deck?.id,
        title,
        description,
        subject,
        school,
        tags,
        anonymous,
        with_media: withMedia,
        cover_image: cover,
        color,
        version_notes: notes,
        file: pdf ?? undefined,
      });
      setDone(code);
    } catch (e) {
      setError(fieldError(e));
    } finally {
      setBusy(null);
    }
  };

  /* ---------- i pezzi del modulo ---------- */
  const label = (s: string) => (
    <Text
      style={{
        color: th.text2,
        fontSize: 13,
        fontWeight: '700',
        marginTop: 14,
        marginBottom: 7,
        marginHorizontal: 2,
      }}
    >
      {s}
    </Text>
  );
  const input = {
    padding: 13,
    borderRadius: 12,
    backgroundColor: th.surface2,
    color: th.text,
    fontSize: 16,
    fontWeight: '500' as const,
  };
  const steps = (n: number) => (
    <View style={{ flexDirection: 'row', gap: 6, marginBottom: 16 }}>
      {[0, 1, 2, 3].map((i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height: 4,
            borderRadius: 99,
            backgroundColor: i <= n ? th.blue : th.hairline,
          }}
        />
      ))}
    </View>
  );
  const h2 = (s: string, sub?: string) => (
    <View style={{ marginBottom: 12, marginHorizontal: 2 }}>
      <Text style={{ color: th.text, fontSize: 20, fontWeight: '800', letterSpacing: -0.3 }}>
        {s}
      </Text>
      {sub ? <Text style={{ color: th.text2, fontSize: 14, marginTop: 4 }}>{sub}</Text> : null}
    </View>
  );
  const navRow = (next: () => void, nextLabel: string, disabled?: boolean, id = 'mks-next') => (
    <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
      <MkButton
        testID="mks-prev"
        tone="plain"
        label={t('market.indietro')}
        onPress={() => setStep(step - 1)}
        style={{ flex: 1, height: 48, borderRadius: 14 }}
      />
      <MkButton
        testID={id}
        label={nextLabel}
        disabled={disabled}
        busy={busy === 'src' || busy === 'pub'}
        onPress={next}
        style={{ flex: 1, height: 48, borderRadius: 14 }}
      />
    </View>
  );
  const switchRow = (
    id: string,
    title_: string,
    sub: string,
    value: boolean,
    onChange: (v: boolean) => void,
    disabled?: boolean,
  ) => (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 14,
        marginTop: 14,
        borderRadius: 14,
        backgroundColor: th.surface2,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: th.text, fontSize: 15, fontWeight: '700' }}>{title_}</Text>
        <Text style={{ color: th.text2, fontSize: 12.5, marginTop: 2 }}>{sub}</Text>
      </View>
      <Switch testID={id} value={value} onValueChange={onChange} disabled={disabled} />
    </View>
  );

  const details = (forEdit: boolean) => (
    <View>
      {label(t('market.titolo_campo'))}
      <TextInput
        testID="mks-title"
        value={title}
        onChangeText={setTitle}
        maxLength={120}
        placeholder={t('market.titolo_ph')}
        placeholderTextColor={th.text3}
        style={input}
      />
      {label(t('market.descrizione'))}
      <TextInput
        testID="mks-desc"
        value={description}
        onChangeText={setDescription}
        maxLength={4000}
        multiline
        placeholder={t('market.descrizione_ph')}
        placeholderTextColor={th.text3}
        style={[input, { minHeight: 110, textAlignVertical: 'top' }]}
      />
      {label(t('market.materia'))}
      <TextInput
        testID="mks-subject"
        value={subject}
        onChangeText={setSubject}
        maxLength={60}
        placeholder={t('market.materia_ph')}
        placeholderTextColor={th.text3}
        style={input}
      />
      {label(t('market.parole_chiave'))}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 6,
          alignItems: 'center',
          padding: 8,
          borderRadius: 12,
          backgroundColor: th.surface2,
        }}
      >
        {tags.map((tg) => (
          <Pressable
            key={tg}
            testID={`mks-tag-${tg}`}
            onPress={() => setTags(tags.filter((x) => x !== tg))}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              height: 28,
              paddingHorizontal: 10,
              borderRadius: 99,
              backgroundColor: th.surface,
            }}
          >
            <Text style={{ color: th.text, fontSize: 13, fontWeight: '700' }}>{tg}</Text>
            <Text style={{ color: th.text3, fontSize: 15 }}>×</Text>
          </Pressable>
        ))}
        <TextInput
          testID="mks-tag-input"
          value={tagDraft}
          onChangeText={(v) => (v.endsWith(',') ? addTags(v) : setTagDraft(v))}
          onSubmitEditing={() => addTags(tagDraft)}
          onBlur={() => tagDraft && addTags(tagDraft)}
          blurOnSubmit={false}
          returnKeyType="done"
          maxLength={30}
          autoCapitalize="none"
          placeholder={t('market.parole_chiave_ph')}
          placeholderTextColor={th.text3}
          style={{ flex: 1, minWidth: 120, padding: 6, color: th.text, fontSize: 15 }}
        />
      </View>
      {label(t('market.per_chi'))}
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
        {(['', 'university', 'high_school', 'other'] as const).map((v) => (
          <Pressable
            key={v || 'any'}
            testID={`mks-school-${v || 'any'}`}
            onPress={() => setSchool(v)}
            style={{
              flexGrow: 1,
              alignItems: 'center',
              paddingVertical: 8,
              paddingHorizontal: 8,
              borderRadius: 9,
              backgroundColor: school === v ? th.surface : 'transparent',
            }}
          >
            <Text style={{ color: th.text, fontSize: 13.5, fontWeight: '700' }}>
              {v ? t(`market.scuola_${v}`) : t('market.qualsiasi')}
            </Text>
          </Pressable>
        ))}
      </View>
      {switchRow(
        'mks-name',
        t('market.mostra_nome', { nome: src?.author_name ?? '' }),
        t('market.mostra_nome_sub'),
        !anonymous,
        (v) => setAnonymous(!v),
      )}
      {kind === 'deck' && !forEdit && detail
        ? switchRow(
            'mks-media',
            t('market.includi_immagini'),
            detail.media
              ? t('market.includi_immagini_sub', { n: detail.media, peso: bytes(detail.bytes) })
              : t('market.nessuna_immagine'),
            withMedia && detail.media > 0,
            (v) => {
              setWithMedia(v);
              if (!v) setCover(null);
            },
            !detail.media,
          )
        : null}
      {kind === 'deck' &&
      detail &&
      detail.images.length &&
      (forEdit ? edit?.with_media : withMedia) ? (
        <>
          {label(t('market.copertina'))}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Pressable
              testID="mks-cover-drawn"
              onPress={() => setCover(null)}
              style={{
                width: 76,
                height: 76,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: detail.color,
                borderWidth: cover === null ? 3 : 0,
                borderColor: th.blue,
              }}
            >
              <DeckIcon name={detail.icon} color="#fff" size={30} />
            </Pressable>
            {detail.images.map((im) => (
              <Pressable
                key={im.file}
                testID={`mks-cover-${im.file}`}
                onPress={() => setCover(im.file)}
                style={{
                  width: 76,
                  height: 76,
                  borderRadius: 12,
                  overflow: 'hidden',
                  borderWidth: cover === im.file ? 3 : 0,
                  borderColor: th.blue,
                }}
              >
                <Image source={{ uri: im.url }} style={{ flex: 1 }} contentFit="cover" />
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      {kind === 'notes' ? (
        <>
          {label(t('market.colore_copertina'))}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {COLORS.map((c) => (
              <Pressable
                key={c}
                testID={`mks-color-${c.slice(1)}`}
                accessibilityLabel={c}
                onPress={() => setColor(c)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: c,
                  borderWidth: color === c ? 3 : 0,
                  borderColor: th.text,
                }}
              />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );

  /* ---------- la pagina ---------- */
  const header = (
    <MkHeader
      title={t(params.edit ? 'market.modifica_tit' : 'market.offri_tit')}
      sub={t(params.edit ? 'market.modifica_sub' : 'market.offri_sub')}
      left={
        <MkRound
          testID="mks-back"
          label={t('market.indietro')}
          icon={MK_ICONS.back}
          onPress={() => router.back()}
        />
      }
    />
  );
  const page = (content: ReactNode) => (
    <View testID="market-sell" style={{ flex: 1, backgroundColor: th.bg }}>
      {header}
      <WritingScroll
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 60 }}
      >
        {content}
      </WritingScroll>
      {toast}
    </View>
  );

  if (failed)
    return page(
      <Text style={{ color: th.text2, textAlign: 'center', marginTop: 40 }}>{failed}</Text>,
    );
  if (!src || (params.edit && !edit))
    return page(<Text style={{ color: th.text3, textAlign: 'center', marginTop: 40 }}>…</Text>);
  if (src.blocked)
    return page(
      <MkNote
        tone="red"
        icon={MK_ICONS.flag}
        text={t('market.bloccato_tit')}
        sub={t('market.bloccato_testo')}
      />,
    );

  /* ---------- modifica di un annuncio ---------- */
  if (edit) {
    const withdrawn = edit.status === 'withdrawn';
    return page(
      <View style={{ gap: 14 }}>
        <MkBlock>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <MkCover l={edit} aspect={1} radius={14} badge={false} style={{ width: 84 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: th.text, fontSize: 16, fontWeight: '800' }}>{edit.title}</Text>
              <Text style={{ color: th.text2, fontSize: 13, marginTop: 2 }}>
                {t('market.versione_n', { n: edit.version })} · {t(`market.stato_${edit.status}`)}
              </Text>
              <Pressable
                testID="mks-view"
                onPress={() =>
                  router.push({ pathname: '/market-listing', params: { code: edit.code } })
                }
              >
                <Text style={{ color: th.blue, fontWeight: '700', marginTop: 4 }}>
                  {t('market.vedi_annuncio')}
                </Text>
              </Pressable>
            </View>
          </View>
        </MkBlock>
        <MkBlock title={t('market.i_dettagli')}>
          {details(true)}
          {error ? <MkNote tone="red" text={error} /> : null}
          <MkButton
            testID="mks-save"
            label={t('market.salva_modifiche')}
            busy={busy === 'save'}
            onPress={async () => {
              if (title.trim().length < 3) {
                setError(t('market.campo_title'));
                return;
              }
              setBusy('save');
              setError(null);
              try {
                await market.edit(edit.code, {
                  title,
                  description,
                  subject,
                  school,
                  tags,
                  anonymous,
                  ...(edit.kind === 'deck' && detail ? { cover_image: cover } : {}),
                  ...(edit.kind === 'notes' ? { color } : {}),
                });
                showToast(t('market.modifiche_salvate'));
              } catch (e) {
                setError(fieldError(e));
              } finally {
                setBusy(null);
              }
            }}
            style={{ marginTop: 14 }}
          />
        </MkBlock>
        <MkBlock title={t('market.nuova_versione')} testID="mks-version">
          <Text style={{ color: th.text2, fontSize: 14, lineHeight: 19 }}>
            {t(
              edit.kind === 'notes'
                ? 'market.nuova_versione_appunti_sub'
                : 'market.nuova_versione_sub',
            )}
          </Text>
          {edit.kind === 'notes' ? (
            <Pressable
              testID="mks-version-pdf"
              onPress={() => void pickPdf(true)}
              style={{
                alignItems: 'center',
                gap: 6,
                padding: 18,
                borderRadius: 18,
                borderWidth: 2,
                borderStyle: versionPdf ? 'solid' : 'dashed',
                borderColor: versionPdf ? th.blue : th.hairline2,
                backgroundColor: versionPdf ? th.blueSoft : 'transparent',
              }}
            >
              <MkIcon d={MK_ICONS.notes} size={30} color={th.blue} />
              <Text style={{ color: th.text, fontWeight: '700' }}>
                {versionPdf ? versionPdf.name : t('market.scegli_pdf')}
              </Text>
            </Pressable>
          ) : null}
          <TextInput
            testID="mks-version-notes"
            value={versionNotes}
            onChangeText={setVersionNotes}
            maxLength={500}
            placeholder={t('market.note_versione_ph')}
            placeholderTextColor={th.text3}
            style={input}
          />
          <MkButton
            testID="mks-version-publish"
            label={t('market.pubblica_versione', { v: edit.version + 1 })}
            busy={busy === 'ver'}
            onPress={async () => {
              if (edit.kind === 'notes' && !versionPdf) {
                showToast(t('market.scegli_pdf'));
                return;
              }
              setBusy('ver');
              try {
                const v = await market.newVersion(edit.code, versionNotes, versionPdf ?? undefined);
                showToast(t('market.versione_pubblicata', { v }));
                setEdit({ ...edit, version: v });
                setVersionNotes('');
                setVersionPdf(null);
              } catch (e) {
                showToast(fieldError(e));
              } finally {
                setBusy(null);
              }
            }}
          />
        </MkBlock>
        <MkBlock title={t(withdrawn ? 'market.rimetti_tit' : 'market.ritira_tit')}>
          <Text style={{ color: th.text2, fontSize: 14, lineHeight: 19 }}>
            {t(withdrawn ? 'market.rimetti_sub' : 'market.ritira_sub')}
          </Text>
          <MkButton
            testID="mks-withdraw"
            tone={withdrawn ? 'accent' : 'red'}
            label={t(withdrawn ? 'market.rimetti' : 'market.ritira')}
            busy={busy === 'wd'}
            onPress={() => {
              const go = async () => {
                setBusy('wd');
                try {
                  await market.withdraw(edit.code, !withdrawn);
                  setEdit({ ...edit, status: withdrawn ? 'published' : 'withdrawn' });
                  showToast(t(withdrawn ? 'market.rimesso' : 'market.ritirato'));
                } catch (e) {
                  showToast(t(errorKey(e)));
                } finally {
                  setBusy(null);
                }
              };
              if (withdrawn) void go();
              else
                Alert.alert(t('market.ritira_tit'), t('market.ritira_conferma'), [
                  { text: t('comune.annulla'), style: 'cancel' },
                  { text: t('market.ritira'), style: 'destructive', onPress: () => void go() },
                ]);
            }}
          />
        </MkBlock>
      </View>,
    );
  }

  /* ---------- pubblicato ---------- */
  if (done) {
    const link = market.site(`/market/d/${done}`);
    return page(
      <View testID="mks-done" style={{ alignItems: 'center', paddingVertical: 26, gap: 10 }}>
        <View
          style={{
            width: 76,
            height: 76,
            borderRadius: 38,
            backgroundColor: th.green,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <MkIcon d={MK_ICONS.check} size={38} color="#fff" width={3} />
        </View>
        <Text style={{ color: th.text, fontSize: 22, fontWeight: '800' }}>
          {t('market.pubblicato_tit')}
        </Text>
        <Text style={{ color: th.text2, fontSize: 15, textAlign: 'center', maxWidth: 320 }}>
          {t('market.pubblicato_testo')}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <MkButton
            testID="mks-share"
            tone="plain"
            icon={MK_ICONS.share}
            label={t('market.condividi')}
            onPress={() => void Share.share({ message: `${title}\n${link}`, url: link })}
          />
          <MkButton
            testID="mks-open"
            label={t('market.vedi_annuncio')}
            onPress={() => router.replace({ pathname: '/market-listing', params: { code: done } })}
          />
        </View>
      </View>,
    );
  }

  /* ---------- i passi ---------- */
  if (step === 0) {
    const card = (
      k: ListingKind,
      icon: readonly string[],
      colors: [string, string],
      ti: string,
      sub: string,
    ) => (
      <Pressable
        testID={`mks-kind-${k}`}
        onPress={() => {
          setKind(k);
          setStep(1);
        }}
        style={({ pressed }) => ({
          flex: 1,
          padding: 16,
          gap: 10,
          borderRadius: 22,
          backgroundColor: th.surface,
          borderWidth: kind === k ? 2 : 0,
          borderColor: th.blue,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        })}
      >
        <View
          style={{
            width: 46,
            height: 46,
            borderRadius: 14,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <LinearGradient
            colors={colors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ position: 'absolute', inset: 0 }}
          />
          <MkIcon d={icon} size={24} color="#fff" />
        </View>
        <Text style={{ color: th.text, fontSize: 16.5, fontWeight: '800' }}>{ti}</Text>
        <Text style={{ color: th.text2, fontSize: 13, lineHeight: 17 }}>{sub}</Text>
      </Pressable>
    );
    return page(
      <View>
        {steps(0)}
        {h2(t('market.cosa_offri'))}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {card(
            'deck',
            MK_ICONS.cards,
            [th.indigo, th.blue],
            t('market.offri_mazzo'),
            t('market.offri_mazzo_sub'),
          )}
          {card(
            'notes',
            MK_ICONS.notes,
            [th.purple, th.pink],
            t('market.offri_appunti'),
            t('market.offri_appunti_sub'),
          )}
        </View>
        <View style={{ marginTop: 16 }}>
          <MkNote text={t('market.regole_breve')} />
        </View>
      </View>,
    );
  }

  // i mazzi ad albero: tocco sulla riga = il mazzo con tutto quello che ha dentro; freccia = lo apre per sceglierne uno
  const deckRows = (list: SourceDeck[], depth: number, path?: string[]): ReactNode[] =>
    list.flatMap((d) => {
      const k = `${d.type}-${d.id}`;
      const flat = !!path; // nei risultati di ricerca: una riga sola per mazzo, senza freccia
      const kids = flat ? [] : (d.children ?? []);
      const isOpen = !!open[k];
      const row = (
        <View
          key={k}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: depth * 22 }}
        >
          <Pressable
            testID={`mks-deck-${d.type}-${d.id}`}
            onPress={() => void chooseDeck(d)}
            style={({ pressed }) => ({
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 11,
              borderRadius: 16,
              backgroundColor: th.surface,
              borderWidth: deck?.id === d.id && deck.type === d.type ? 2 : 0,
              borderColor: th.blue,
              transform: [{ scale: pressed ? 0.98 : 1 }],
            })}
          >
            {d.type === 'vocab' && d.learn_lang && depth === 0 ? (
              <Flag lang={d.learn_lang} size={40} />
            ) : (
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: d.color,
                }}
              >
                <DeckIcon name={d.icon} color="#fff" size={20} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: th.text, fontSize: 15.5, fontWeight: '800' }}>
                {d.name}
              </Text>
              <Text style={{ color: th.text2, fontSize: 12.5, fontWeight: '600', marginTop: 1 }}>
                {path?.length ? `${path.join(' › ')} · ` : ''}
                {d.type === 'vocab' && d.learn_lang && depth === 0
                  ? `${langName(d.learn_lang, ui)} · `
                  : ''}
                {trn('carte_n', d.cards)}
                {d.decks > 1 ? ` · ${t('market.tutti_dentro_n', { n: d.decks })}` : ''}
              </Text>
            </View>
            {d.listing && d.listing.status !== 'removed' ? (
              <View
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 99,
                  backgroundColor: th.blueSoft,
                }}
              >
                <Text style={{ color: th.blue, fontSize: 11.5, fontWeight: '800' }}>
                  {t('market.gia_offerto')}
                </Text>
              </View>
            ) : flat && d.archived ? (
              <View
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 99,
                  backgroundColor: th.surface2,
                }}
              >
                <Text style={{ color: th.text2, fontSize: 11.5, fontWeight: '800' }}>
                  {t('market.archiviato')}
                </Text>
              </View>
            ) : null}
          </Pressable>
          {kids.length ? (
            <Pressable
              testID={`mks-open-${k}`}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              accessibilityLabel={t('market.apri_sotto', { nome: d.name })}
              onPress={() => setOpen((o) => ({ ...o, [k]: !o[k] }))}
              style={({ pressed }) => ({
                width: 40,
                height: 40,
                borderRadius: 20,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: th.surface,
                transform: [{ scale: pressed ? 0.9 : 1 }, { rotate: isOpen ? '90deg' : '0deg' }],
              })}
            >
              <MkIcon d={MK_ICONS.chev} size={16} width={2.6} color={isOpen ? th.blue : th.text2} />
            </Pressable>
          ) : null}
        </View>
      );
      return isOpen && kids.length ? [row, ...deckRows(kids, depth + 1)] : [row];
    });

  if (step === 1 && kind === 'deck') {
    return page(
      <View>
        {steps(1)}
        {h2(t('market.quale_mazzo'), t('market.quale_mazzo_sub'))}
        {!src.decks.length ? <MkNote text={t('market.nessun_mazzo_testo')} /> : null}
        {src.decks.length ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 9,
              height: 46,
              paddingHorizontal: 14,
              borderRadius: 15,
              marginBottom: 12,
              backgroundColor: th.surface,
              borderWidth: 0.5,
              borderColor: th.hairline,
            }}
          >
            <MkIcon d={MK_ICONS.search} size={18} color={th.text3} />
            <TextInput
              testID="mks-deck-search"
              value={deckQ}
              onChangeText={setDeckQ}
              placeholder={t('market.cerca_mazzo_ph')}
              placeholderTextColor={th.text3}
              returnKeyType="search"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={t('market.cerca_mazzo_ph')}
              style={{ flex: 1, color: th.text, fontSize: 16, fontWeight: '500' }}
            />
            {deckQ ? (
              <Pressable
                testID="mks-deck-search-clear"
                hitSlop={8}
                onPress={() => setDeckQ('')}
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
        ) : null}
        {deckQ.trim() ? (
          (() => {
            const found = findSources(src.decks, deckQ).sort(
              (a, b) => Number(!!a.deck.archived) - Number(!!b.deck.archived),
            );
            return found.length ? (
              <View style={{ gap: 8 }}>{found.flatMap((r) => deckRows([r.deck], 0, r.path))}</View>
            ) : (
              <Text
                testID="mks-deck-none"
                style={{
                  color: th.text2,
                  fontSize: 14,
                  fontWeight: '600',
                  textAlign: 'center',
                  marginVertical: 14,
                }}
              >
                {t('market.nessun_mazzo_trovato')}
              </Text>
            );
          })()
        ) : (
          <View style={{ gap: 8 }}>
            {deckRows(
              src.decks.filter((d) => !d.archived),
              0,
            )}
            {src.decks.some((d) => d.archived) ? (
              <Text
                testID="mks-archived"
                style={{
                  color: th.text2,
                  fontSize: 13,
                  fontWeight: '800',
                  letterSpacing: 0.5,
                  textTransform: 'uppercase',
                  marginTop: 14,
                  marginHorizontal: 4,
                }}
              >
                {t('market.archiviati')}
              </Text>
            ) : null}
            {deckRows(
              src.decks.filter((d) => d.archived),
              0,
            )}
          </View>
        )}
        <View style={{ marginTop: 18 }}>
          <MkButton
            testID="mks-prev"
            tone="plain"
            label={t('market.indietro')}
            onPress={() => setStep(0)}
            style={{ height: 48, borderRadius: 14 }}
          />
        </View>
      </View>,
    );
  }

  if (step === 1) {
    return page(
      <View>
        {steps(1)}
        {h2(
          t('market.quale_pdf'),
          t('market.quale_pdf_sub', { mb: Math.round(src.max_pdf / 1048576) }),
        )}
        <Pressable
          testID="mks-pdf"
          onPress={() => void pickPdf(false)}
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            minHeight: 160,
            padding: 20,
            borderRadius: 22,
            borderWidth: 2,
            borderStyle: pdf ? 'solid' : 'dashed',
            borderColor: pdf ? th.blue : th.hairline2,
            backgroundColor: pdf ? th.blueSoft : th.surface,
          }}
        >
          <MkIcon d={MK_ICONS.notes} size={34} color={th.blue} />
          <Text style={{ color: th.text, fontSize: 16, fontWeight: '700' }}>
            {pdf ? pdf.name : t('market.scegli_pdf')}
          </Text>
          <Text style={{ color: th.text2, fontSize: 13 }}>
            {pdf ? bytes(pdf.size) : t('market.scegli_pdf_sub')}
          </Text>
        </Pressable>
        {navRow(() => setStep(2), t('market.avanti'), !pdf)}
      </View>,
    );
  }

  if (step === 2) {
    return page(
      <View>
        {steps(2)}
        {h2(t('market.i_dettagli'))}
        {details(false)}
        {error ? (
          <View style={{ marginTop: 10 }}>
            <MkNote tone="red" text={error} />
          </View>
        ) : null}
        {navRow(() => {
          if (title.trim().length < 3) {
            setError(t('market.campo_title'));
            return;
          }
          if (tagDraft) addTags(tagDraft);
          setError(null);
          setStep(3);
        }, t('market.avanti'))}
      </View>,
    );
  }

  const fake: Listing = {
    id: 0,
    code: 'preview',
    kind: kind!,
    deck_type: deck?.type ?? null,
    title: title || t('market.titolo_ph'),
    description,
    tags,
    subject,
    school,
    known_lang: deck?.known_lang ?? null,
    learn_lang: deck?.learn_lang ?? null,
    price_cents: 0,
    currency: 'EUR',
    status: 'published',
    author: anonymous ? '' : (src.author_name ?? ''),
    is_mine: true,
    with_media: withMedia,
    cover: {
      url:
        kind === 'deck' && cover && detail
          ? (detail.images.find((im) => im.file === cover)?.url ?? null)
          : null,
      color: kind === 'notes' ? color : (deck?.color ?? '#5856D6'),
      icon: kind === 'notes' ? 'libro' : (deck?.icon ?? 'cartella'),
    },
    version: 1,
    cards: detail?.cards ?? 0,
    decks: detail?.decks ?? 1,
    media: 0,
    pages: 0,
    size: pdf?.size ?? 0,
    gets: 0,
    rating: { avg: null, count: 0 },
    published_at: null,
    updated_at: null,
    link: '',
    previews: [],
  };
  const check = (id: string, on: boolean, set: (v: boolean) => void, text: string) => (
    <Pressable
      testID={id}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={() => set(!on)}
      style={{
        flexDirection: 'row',
        gap: 12,
        alignItems: 'flex-start',
        padding: 14,
        borderRadius: 14,
        backgroundColor: th.surface2,
        marginTop: 8,
      }}
    >
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 7,
          borderWidth: on ? 0 : 2,
          borderColor: th.hairline2,
          backgroundColor: on ? th.blue : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {on ? <MkIcon d={MK_ICONS.check} size={16} color="#fff" width={3} /> : null}
      </View>
      <Text style={{ flex: 1, color: th.text, fontSize: 14, lineHeight: 19 }}>{text}</Text>
    </Pressable>
  );
  return page(
    <View>
      {steps(3)}
      {h2(t('market.ultimo_passo'))}
      {label(t('market.prezzo'))}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          padding: 14,
          borderRadius: 12,
          backgroundColor: th.surface2,
          opacity: 0.75,
        }}
      >
        <Text style={{ color: th.text, fontSize: 22, fontWeight: '800' }}>0 €</Text>
        <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <MkIcon d={MK_ICONS.lock} size={14} color={th.text3} />
          <Text
            style={{ color: th.text3, fontSize: 12, fontWeight: '800', textTransform: 'uppercase' }}
          >
            {t('market.prezzo_bloccato')}
          </Text>
        </View>
      </View>
      <View style={{ marginTop: 10 }}>
        <MkNote text={t('market.prezzo_avviso')} />
      </View>
      {label(t('market.come_si_vedra'))}
      <View style={{ alignItems: 'center' }} pointerEvents="none">
        <MkCard l={fake} width={230} onOpen={() => undefined} />
      </View>
      {label(t('market.note_versione'))}
      <TextInput
        testID="mks-notes"
        value={notes}
        onChangeText={setNotes}
        maxLength={500}
        placeholder={t('market.note_versione_ph')}
        placeholderTextColor={th.text3}
        style={input}
      />
      {check('mks-consent-own', consentOwn, setConsentOwn, t('market.consenso_mio'))}
      {check('mks-consent-stays', consentStays, setConsentStays, t('market.consenso_resta'))}
      {error ? (
        <View style={{ marginTop: 10 }}>
          <MkNote tone="red" text={error} />
        </View>
      ) : null}
      {navRow(
        () => void publish(),
        t('market.pubblica'),
        !(consentOwn && consentStays),
        'mks-publish',
      )}
    </View>,
  );
}
