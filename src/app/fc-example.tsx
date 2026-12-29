import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { keepFile } from '@/core/media/phoneFiles';
import { pickImage } from '@/core/media/pickImage';
import { useTheme } from '@/core/theme/ThemeProvider';
import { BarDockProvider } from '@/features/flashcards/BarDock';
import { CardAudio } from '@/features/flashcards/CardAudio';
import { CardImage } from '@/features/flashcards/CardImage';
import { ZoomImage } from '@/features/flashcards/ImageZoom';
import { RichEditor } from '@/features/flashcards/RichEditor';
import { AutoSave, BarIcon, SaveBox } from '@/features/flashcards/SaveBar';
import { Glyph, catTones } from '@/features/flashcards/deckUi';
import {
  docHasContent,
  docToPlain,
  emptyDoc,
  parseDoc,
  stringifyDoc,
} from '@/features/flashcards/doc';
import { rgba } from '@/features/grades/ui';
import { Recorder } from '@/features/media/AudioField';
import type { StagedFile } from '@/features/media/MediaIcons';
import { Card, TextButton } from '@/ui/kit';
import { WritingScroll } from '@/ui/keyboard';

const TABLE = 'fc_study_examples';

/** Le scelte dell'IA (le stesse del sito, dallo stesso elenco con cui il server le controlla). */
const EFFORTS = ['basso', 'medio', 'alto', 'massimo'] as const;
const STYLES: { field: string; values: string[] }[] = [
  { field: 'esempio', values: ['auto', 'concreto', 'esercizio', 'controesempio', 'analogia'] },
  { field: 'lunghezza', values: ['auto', 'breve', 'media', 'lunga'] },
  { field: 'registro', values: ['auto', 'tecnico', 'discorsivo', 'misto'] },
  {
    field: 'dominio',
    values: ['auto', 'matematica', 'informatica', 'lingua', 'giuridico', 'medico'],
  },
];

/** Si ricordano da una volta all'altra (finché l'app è aperta), come sul sito. */
const aiMemory: { impegno: string; stile: Record<string, string> } = {
  impegno: 'medio',
  stile: {},
};

/** L'altezza della tastiera quando è su (0 quando è giù). */
function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () =>
      setUp(true),
    );
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setUp(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return up;
}

/**
 * La pagina di un esempio, come la finestra «Esempio» del sito: testo con il formato, immagine (quella che c'è e quella
 * nuova), nota vocale e il cerchio viola dell'IA. Parametri: `card` (la carta o la carta figlia), `sub` ('1' se è una carta
 * figlia), `id` (l'esempio da modificare; senza, ne nasce uno nuovo al primo salvataggio).
 */
/** L'ora di adesso (fuori dal disegno: si chiama solo quando si salva). */
const now = (): number => Date.now();

export default function ExampleScreen() {
  const th = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ card?: string; sub?: string; id?: string }>();
  const { services, version, changed, account, localPrefs, updateLocalPrefs } = useApp();
  const keyboardUp = useKeyboardUp();

  const target = params.card ?? null;
  const isSub = params.sub === '1';
  // un esempio nuovo esiste dal primo salvataggio: da lì in poi è un esempio come gli altri
  const [exId, setExId] = useState<string | null>(params.id ?? null);

  const example = useMemo(() => {
    void version;
    if (!services || !target || !exId) return null;
    return services.study.examples(target).find((e) => e.uuid === exId) ?? null;
  }, [services, version, target, exId]);

  const [text, setText] = useState<string | null>(example?.example_text ?? null);
  const [savedText, setSavedText] = useState<string | null>(example?.example_text ?? null);
  const [editorKey, setEditorKey] = useState(0);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  // la foto e il suono scelti aspettano il salvataggio; «togli l'immagine» è una casella
  const [img, setImg] = useState<StagedFile | null>(null);
  const [aud, setAud] = useState<StagedFile | null>(null);
  const [rmImg, setRmImg] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [recording, setRecording] = useState(false);
  const [micFailed, setMicFailed] = useState(false);
  // l'IA
  const [aiOpen, setAiOpen] = useState(false);
  const [ai, setAi] = useState<{ busy: boolean; error: string | null }>({
    busy: false,
    error: null,
  });
  const [impegno, setImpegno] = useState(aiMemory.impegno);
  const [stile, setStile] = useState<Record<string, string>>(aiMemory.stile);
  const [instr, setInstr] = useState('');
  const [choiceOpen, setChoiceOpen] = useState<string | null>(null);

  if (!services || !target) return null;
  const repo = services.flashcards;

  const pendImg = exId ? services.media.pending(TABLE, exId, 'example_image') : null;
  const pendAud = exId ? services.media.pending(TABLE, exId, 'example_audio') : null;
  const curImgUri = pendImg?.op === 'put' ? pendImg.uri : null;
  const curImgName = pendImg?.op === 'delete' ? null : (example?.example_image ?? null);
  const hasCurImg = !!(curImgUri || curImgName);
  const curAudUri = pendAud?.op === 'put' ? pendAud.uri : null;
  const curAudName = pendAud?.op === 'delete' ? null : (example?.example_audio ?? null);
  const hasCurAud = !!(curAudUri || curAudName);

  const hasText = !!text && docHasContent(text);
  const dirty = text !== savedText || !!img || !!aud || rmImg;
  const canSave = dirty && (!!exId || hasText || !!img || !!aud);
  const autosave = localPrefs.fcExAutosave;
  const tone = catTones(th.brand);

  /** Salva (l'esempio nuovo nasce qui) e resta sulla pagina. Un esempio con la sola immagine ha un documento vuoto, come sul sito. */
  const persist = (): string | null => {
    if (!canSave) return exId;
    const value = hasText ? text! : stringifyDoc(emptyDoc());
    let id = exId;
    if (id) {
      if (!services.study.updateExample(id, value)) return null;
    } else {
      id = services.study.addExample(target, isSub, value);
      if (!id) return null;
      setExId(id);
    }
    let files = false;
    if (img) {
      services.media.putFile(TABLE, id, 'example_image', img.uri, img.mime);
      files = true;
    } else if (rmImg && hasCurImg) {
      services.media.removeFile(TABLE, id, 'example_image');
      files = true;
    }
    if (aud) {
      services.media.putFile(TABLE, id, 'example_audio', aud.uri, aud.mime);
      files = true;
    }
    if (files) services.scheduler.trigger(0);
    setImg(null);
    setAud(null);
    setRmImg(false);
    setSavedText(text);
    setSavedAt(now());
    changed();
    return id;
  };
  const save = () => void persist();
  /** The save button: also with nothing new to save it answers, with the time. */
  const saveNow = () => {
    if (!canSave && exId) setSavedAt(now());
    else save();
  };

  const close = () => {
    if (!dirty || autosave) {
      router.back();
      return;
    }
    Alert.alert(t('fc.exm_conferma_uscita'), undefined, [
      { text: t('comune.annulla'), style: 'cancel' },
      { text: t('comune.chiudi'), style: 'destructive', onPress: () => router.back() },
    ]);
  };

  const remove = () => {
    if (exId) services.study.removeExample(exId);
    changed();
    router.back();
  };

  const pick = async (source: 'library' | 'camera') => {
    if (picking) return;
    setPicking(true);
    setPickOpen(false);
    try {
      const file = await pickImage(source);
      if (file) {
        setImg({ uri: file.uri, mime: file.mime });
        setRmImg(false);
      }
    } finally {
      setPicking(false);
    }
  };

  /** L'IA scrive l'esempio dalla carta com'è adesso; si aggiunge in fondo a quello che c'è già. */
  const runAi = async () => {
    if (!account || ai.busy) return;
    const card = isSub ? repo.subcard(target) : repo.card(target);
    const q = docToPlain(parseDoc(card?.question_desc));
    const a = docToPlain(parseDoc(card?.answer_desc));
    if (!q.trim() && !a.trim()) {
      setAi({ busy: false, error: t('fc.exm_carta_vuota') });
      return;
    }
    aiMemory.impegno = impegno;
    aiMemory.stile = stile;
    setAi({ busy: true, error: null });
    try {
      const r = await account.fcAiExample({ q, a, extra: instr.trim(), stile, impegno });
      if (r.success && r.example) {
        const add = parseDoc(r.example);
        const merged = hasText
          ? { v: 2 as const, blocks: [...parseDoc(text).blocks, ...add.blocks] }
          : add;
        setText(stringifyDoc(merged));
        setEditorKey((k) => k + 1);
        setAi({ busy: false, error: null });
        setAiOpen(false);
      } else {
        setAi({ busy: false, error: r.message ?? t('fc.ibfai_errore_ia') });
      }
    } catch {
      setAi({ busy: false, error: t('fc.ibfai_err_rete') });
    }
  };

  const title = exId ? t('fc.exm_modifica_titolo') : t('fc.exm_nuovo_titolo');
  const audioStatus = aud
    ? t('fc.exm_audio_pronto')
    : hasCurAud
      ? t('fc.exm_audio_salvato')
      : t('fc.ifc_tocca_registrare');

  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <BarDockProvider>
        <View
          style={{
            paddingTop: Math.max(insets.top - 20, 12),
            paddingBottom: 10,
            paddingHorizontal: 12,
            backgroundColor: th.headerGlass,
            borderBottomWidth: 0.5,
            borderBottomColor: th.hairline,
          }}
        >
          <AutoSave on={autosave && canSave} onSave={save} />
          <View testID="fcx-savebar" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <BarIcon
              testID="fcx-close"
              label={t('comune.chiudi')}
              glyph="close"
              color={th.text}
              bg={th.surface2}
              onPress={close}
            />
            <Text
              testID="fcx-title"
              numberOfLines={1}
              style={{
                flex: 1,
                color: th.text,
                fontSize: 20,
                fontWeight: '800',
                letterSpacing: -0.4,
              }}
            >
              {title}
            </Text>
            {deleting ? (
              <>
                <TextButton
                  testID="fcx-delete-cancel"
                  label={t('comune.annulla')}
                  onPress={() => setDeleting(false)}
                />
                <TextButton
                  testID="fcx-delete-confirm"
                  danger
                  label={t('comune.elimina')}
                  onPress={remove}
                />
              </>
            ) : (
              <>
                {exId ? (
                  <BarIcon
                    testID="fcx-delete"
                    label={t('comune.elimina')}
                    glyph="trash"
                    color={th.red}
                    bg={rgba(th.red, 0.12)}
                    onPress={() => setDeleting(true)}
                  />
                ) : null}
                <SaveBox
                  prefix="fcx"
                  autosave={autosave}
                  onToggleAuto={() => updateLocalPrefs({ fcExAutosave: !autosave })}
                  savedAt={savedAt}
                  dirty={dirty}
                  onSave={saveNow}
                />
              </>
            )}
          </View>
        </View>

        <WritingScroll
          contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 110, gap: 14 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ gap: 8 }}>
            <Label text={t('fc.exm_testo')} />
            <Card style={{ padding: 14 }}>
              <RichEditor
                key={editorKey}
                testID="fcx-text"
                value={text}
                onChange={setText}
                placeholder={t('fc.exm_ph_testo')}
              />
            </Card>
          </View>

          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'stretch' }}>
            {hasCurImg ? (
              <View
                testID="fcx-img-current"
                style={{
                  flex: 1,
                  gap: 8,
                  padding: 12,
                  borderRadius: 18,
                  backgroundColor: th.surface,
                  borderWidth: 0.5,
                  borderColor: th.hairline,
                  opacity: rmImg ? 0.55 : 1,
                }}
              >
                <Tag text={t('vocab.mi_attuale')} color={th.text3} />
                {curImgUri ? (
                  <ZoomImage testID="fcx-img-current-local" uri={curImgUri} height={110} />
                ) : (
                  <CardImage
                    testID="fcx-img-current-remote"
                    folder="example"
                    name={curImgName}
                    height={110}
                    zoom
                  />
                )}
                <Pressable
                  testID="fcx-img-remove"
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: rmImg }}
                  onPress={() => setRmImg(!rmImg)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                >
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      borderWidth: 2,
                      borderColor: th.red,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: rmImg ? th.red : 'transparent',
                    }}
                  >
                    {rmImg ? <Glyph name="check" size={13} color="#fff" stroke={3} /> : null}
                  </View>
                  <Text style={{ flex: 1, color: th.red, fontWeight: '700', fontSize: 14 }}>
                    {t('vocab.mi_rimuovi_immagine')}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <View
              style={{
                flex: 1,
                gap: 8,
                padding: 12,
                borderRadius: 18,
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: rgba(th.orange, 0.45),
                backgroundColor: th.surface2,
                minHeight: 150,
              }}
            >
              <Tag text={t('vocab.mi_nuova')} color={th.orange} />
              {img ? (
                <View>
                  <ZoomImage testID="fcx-img-staged" uri={img.uri} height={110} />
                  <Pressable
                    testID="fcx-img-staged-remove"
                    accessibilityRole="button"
                    accessibilityLabel={t('vocab.mi_rimuovi_immagine')}
                    hitSlop={8}
                    onPress={() => setImg(null)}
                    style={{
                      position: 'absolute',
                      top: 6,
                      right: 6,
                      width: 28,
                      height: 28,
                      borderRadius: 14,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: 'rgba(0,0,0,.55)',
                    }}
                  >
                    <Glyph name="close" size={14} color="#fff" stroke={2.8} />
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  testID="fcx-photo"
                  accessibilityRole="button"
                  accessibilityLabel={t('vocab.mi_tocca_per_scegliere')}
                  onPress={() => setPickOpen(!pickOpen)}
                  style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }}
                >
                  <Glyph name="photo" size={26} color={th.text3} stroke={1.8} />
                  <Text
                    style={{
                      color: th.text3,
                      fontSize: 15,
                      fontWeight: '700',
                      textAlign: 'center',
                    }}
                  >
                    {t('vocab.mi_tocca_per_scegliere')}
                  </Text>
                </Pressable>
              )}
              {pickOpen ? (
                <View style={{ gap: 6 }}>
                  <Pill
                    testID="fcx-photo-library"
                    label={t('comune.app_foto_libreria')}
                    color={tone.color}
                    disabled={picking}
                    onPress={() => void pick('library')}
                  />
                  <Pill
                    testID="fcx-photo-camera"
                    label={t('comune.app_foto_scatta')}
                    color={tone.color}
                    disabled={picking}
                    onPress={() => void pick('camera')}
                  />
                </View>
              ) : null}
            </View>
          </View>

          <Card style={{ padding: 16, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              {recording ? (
                <View style={{ width: 56, alignItems: 'center' }}>
                  <Recorder
                    onDone={(uri) => {
                      setRecording(false);
                      if (!uri) {
                        setMicFailed(true);
                        return;
                      }
                      setAud({ uri: keepFile(uri, 'm4a'), mime: 'audio/mp4' });
                    }}
                  />
                </View>
              ) : (
                <Pressable
                  testID="fcx-mic-record"
                  accessibilityRole="button"
                  accessibilityLabel={t('fc.exm_vocale')}
                  onPress={() => {
                    setMicFailed(false);
                    setRecording(true);
                  }}
                  style={({ pressed }) => ({
                    width: 56,
                    height: 56,
                    borderRadius: 28,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: aud || hasCurAud ? rgba(tone.color, 0.18) : th.surface2,
                    transform: [{ scale: pressed ? 0.94 : 1 }],
                  })}
                >
                  <Glyph name="mic" size={22} color={aud || hasCurAud ? tone.color : th.text2} />
                </Pressable>
              )}
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: th.text, fontSize: 17, fontWeight: '800' }}>
                  {t('fc.exm_vocale')}
                </Text>
                <Text testID="fcx-audio-status" style={{ color: th.text3, fontSize: 14 }}>
                  {audioStatus}
                </Text>
              </View>
            </View>
            {aud || hasCurAud ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <CardAudio
                  testID="fcx-audio-player"
                  name={aud ? null : curAudName}
                  localUri={aud ? aud.uri : curAudUri}
                />
                {aud ? (
                  <Pressable
                    testID="fcx-audio-clear"
                    accessibilityRole="button"
                    accessibilityLabel={t('fc.ibf_elimina_audio')}
                    hitSlop={8}
                    onPress={() => setAud(null)}
                  >
                    <Glyph name="trash" size={18} color={th.red} stroke={2.2} />
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {micFailed ? (
              <Text testID="fcx-mic-error" style={{ color: th.red, fontSize: 13 }}>
                {t('fc.ifc_no_microfono')}
              </Text>
            ) : null}
          </Card>
        </WritingScroll>
      </BarDockProvider>

      {!keyboardUp ? (
        <Pressable
          testID="fcx-ai"
          accessibilityRole="button"
          accessibilityLabel={t('fc.exm_genera_ia')}
          disabled={!account}
          onPress={() => {
            setAi({ busy: false, error: null });
            setAiOpen(true);
          }}
          style={({ pressed }) => ({
            position: 'absolute',
            right: 18,
            bottom: insets.bottom + 18,
            width: 58,
            height: 58,
            borderRadius: 29,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#A855F7',
            opacity: account ? 1 : 0.5,
            shadowColor: '#A855F7',
            shadowOpacity: 0.55,
            shadowRadius: 14,
            shadowOffset: { width: 0, height: 6 },
            elevation: 8,
            transform: [{ scale: pressed ? 0.94 : 1 }],
          })}
        >
          <Sparkles />
        </Pressable>
      ) : null}

      {aiOpen ? (
        <Modal transparent animationType="fade" onRequestClose={() => setAiOpen(false)}>
          <Pressable
            testID="fcx-ai-backdrop"
            onPress={() => setAiOpen(false)}
            style={{
              flex: 1,
              backgroundColor: 'rgba(0,0,0,.55)',
              justifyContent: 'center',
              padding: 16,
            }}
          >
            <Pressable
              accessible={false}
              onPress={() => undefined}
              style={{
                maxHeight: '90%',
                borderRadius: 26,
                backgroundColor: th.surface,
                borderWidth: 0.5,
                borderColor: th.hairline,
              }}
            >
              <WritingScroll
                contentContainerStyle={{ padding: 18, gap: 12 }}
                keyboardShouldPersistTaps="handled"
              >
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ flex: 1, color: th.text, fontSize: 20, fontWeight: '800' }}>
                    {t('fc.exm_genera_ia')}
                  </Text>
                  <BarIcon
                    testID="fcx-ai-close"
                    label={t('comune.chiudi')}
                    glyph="close"
                    color={th.text2}
                    bg={th.surface2}
                    onPress={() => setAiOpen(false)}
                  />
                </View>

                <Text style={{ color: th.text2, fontSize: 15, fontWeight: '700' }}>
                  {t('fc.ibfai_impegno_sep')}
                </Text>
                <Choice
                  testID="fcx-ai-impegno"
                  open={choiceOpen === 'impegno'}
                  onToggle={() => setChoiceOpen(choiceOpen === 'impegno' ? null : 'impegno')}
                  value={impegno}
                  options={EFFORTS.map((v) => ({
                    value: v,
                    label: t(`fc.ibfai_impegno_${v}`),
                    hint: t(`fc.ibfai_impegno_${v}_desc`),
                  }))}
                  onPick={(v) => {
                    setImpegno(v);
                    setChoiceOpen(null);
                  }}
                />

                {[STYLES.slice(0, 2), STYLES.slice(2)].map((pair) => (
                  <View key={pair[0]!.field} style={{ flexDirection: 'row', gap: 10 }}>
                    {pair.map((s) => (
                      <View key={s.field} style={{ flex: 1, gap: 6 }}>
                        <Text style={{ color: th.text3, fontSize: 13, fontWeight: '700' }}>
                          {t(`fc.ibfai_stile_${s.field}`)}
                        </Text>
                        <Choice
                          testID={`fcx-ai-${s.field}`}
                          open={choiceOpen === s.field}
                          onToggle={() => setChoiceOpen(choiceOpen === s.field ? null : s.field)}
                          value={stile[s.field] ?? 'auto'}
                          options={s.values.map((v) => ({
                            value: v,
                            label: t(
                              v === 'auto'
                                ? 'fc.ibfai_stile_auto'
                                : `fc.ibfai_stile_${s.field}_${v}`,
                            ),
                          }))}
                          onPick={(v) => {
                            setStile({ ...stile, [s.field]: v });
                            setChoiceOpen(null);
                          }}
                        />
                      </View>
                    ))}
                  </View>
                ))}

                <TextInput
                  testID="fcx-ai-prompt"
                  value={instr}
                  onChangeText={setInstr}
                  multiline
                  placeholder={t('fc.exm_genera_ph')}
                  placeholderTextColor={th.text3}
                  style={{
                    minHeight: 70,
                    color: th.text,
                    fontSize: 16,
                    padding: 12,
                    borderRadius: 14,
                    borderWidth: 1.5,
                    borderColor: rgba(th.orange, 0.7),
                    backgroundColor: th.bg,
                    textAlignVertical: 'top',
                  }}
                />

                {ai.error ? (
                  <Text testID="fcx-ai-error" style={{ color: th.red, fontSize: 14 }}>
                    {ai.error}
                  </Text>
                ) : null}

                <Pressable
                  testID="fcx-ai-generate"
                  accessibilityRole="button"
                  accessibilityState={{ disabled: ai.busy }}
                  disabled={ai.busy}
                  onPress={() => void runAi()}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    paddingVertical: 15,
                    borderRadius: 16,
                    backgroundColor: rgba(th.orange, 0.16),
                    opacity: ai.busy ? 0.7 : 1,
                    transform: [{ scale: pressed ? 0.98 : 1 }],
                  })}
                >
                  {ai.busy ? <ActivityIndicator size="small" color={th.orange} /> : null}
                  <Text style={{ color: th.orange, fontSize: 17, fontWeight: '800' }}>
                    {ai.busy ? t('fc.gm_generazione') : t('fc.exm_genera_btn')}
                  </Text>
                </Pressable>
              </WritingScroll>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

/** L'etichetta in maiuscolo sopra un campo («TESTO DELL'ESEMPIO»). */
function Label({ text }: { text: string }) {
  const th = useTheme();
  return (
    <Text
      style={{
        color: th.text3,
        fontSize: 12,
        fontWeight: '800',
        letterSpacing: 1.2,
        textTransform: 'uppercase',
        paddingHorizontal: 4,
      }}
    >
      {text}
    </Text>
  );
}

/** «ATTUALE» / «NUOVA» in cima a un riquadro dell'immagine. */
function Tag({ text, color }: { text: string; color: string }) {
  return (
    <Text
      style={{
        color,
        fontSize: 12,
        fontWeight: '800',
        letterSpacing: 1.4,
        textTransform: 'uppercase',
        textAlign: 'center',
      }}
    >
      {text}
    </Text>
  );
}

/** Una scelta dell'IA: la riga col valore, che aprendosi mostra le voci qui sotto (senza finestre in più). */
function Choice({
  testID,
  open,
  onToggle,
  value,
  options,
  onPick,
}: {
  testID: string;
  open: boolean;
  onToggle: () => void;
  value: string;
  options: { value: string; label: string; hint?: string }[];
  onPick: (value: string) => void;
}) {
  const th = useTheme();
  const current = options.find((o) => o.value === value) ?? options[0]!;
  return (
    <View
      style={{
        borderRadius: 14,
        borderWidth: 0.5,
        borderColor: th.hairline,
        backgroundColor: th.surface2,
        overflow: 'hidden',
      }}
    >
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: 13 }}
      >
        <Text
          numberOfLines={1}
          style={{ flex: 1, color: th.text, fontSize: 16, fontWeight: '600' }}
        >
          {current.label}
        </Text>
        <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}>
          <Glyph name="chev" size={14} color={th.text3} stroke={2.6} />
        </View>
      </Pressable>
      {open
        ? options.map((o) => (
            <Pressable
              key={o.value}
              testID={`${testID}-${o.value}`}
              accessibilityRole="button"
              onPress={() => onPick(o.value)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                paddingVertical: 11,
                paddingHorizontal: 13,
                borderTopWidth: 0.5,
                borderTopColor: th.hairline,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: th.text, fontSize: 15, fontWeight: '700' }}>{o.label}</Text>
                {o.hint ? <Text style={{ color: th.text3, fontSize: 12.5 }}>{o.hint}</Text> : null}
              </View>
              {o.value === value ? (
                <Glyph name="check" size={16} color={th.green} stroke={3} />
              ) : null}
            </Pressable>
          ))
        : null}
    </View>
  );
}

/** Un tasto piccolo a pillola (libreria, fotocamera). */
function Pill({
  testID,
  label,
  color,
  disabled,
  onPress,
}: {
  testID: string;
  label: string;
  color: string;
  disabled?: boolean;
  onPress: () => void;
}): ReactNode {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        alignItems: 'center',
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: 99,
        backgroundColor: rgba(color, 0.14),
        opacity: disabled ? 0.5 : 1,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <Text style={{ color, fontSize: 13.5, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
}

/** Le tre scintille del cerchio dell'IA. */
function Sparkles() {
  return (
    <Svg width={28} height={28} viewBox="0 0 24 24">
      <Path d="M11 4l1.9 5.1L18 11l-5.1 1.9L11 18l-1.9-5.1L4 11l5.1-1.9z" fill="#fff" />
      <Path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z" fill="#fff" />
      <Path d="M18.5 2.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" fill="#fff" />
    </Svg>
  );
}
