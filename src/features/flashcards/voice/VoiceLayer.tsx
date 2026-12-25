import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { gameEngine, onLiveStatus } from '@/core/speech/liveEngine';
import { type FatalReason, type ListenerState, type SpeechEngine } from '@/core/speech/recognizer';
import { speak, stopSpeaking } from '@/core/speech/speak';
import { useTheme } from '@/core/theme/ThemeProvider';

import type { VoiceAction } from './brain';
import { buildCommands, type Phase } from './commands';
import { voiceDicts } from './dicts';
import type { Segment } from './reading';
import { VoiceSession } from './session';
import { loadSounds, soundsReady } from './sounds';
import { lastWords, publishVoiceBar } from './VoiceMini';

export interface VoiceLayerProps {
  /** la partita a voce è accesa */
  active: boolean;
  phase: Phase;
  vocab: boolean;
  /** le forme accettate della risposta (parole) */
  expected: readonly string[];
  /** the other words of the course: said, they are never taken for a badly heard answer */
  others?: ReadonlySet<string>;
  /** the text of the card's answer: a word of it is never taken for a command that sounds like it */
  answer?: string;
  /** sentences the answer is said in (the card's examples): told to the microphone with the answer */
  context?: readonly string[];
  /** la carta in gioco */
  cardKey: string;
  /** cambia quando c'è qualcosa di nuovo da leggere */
  scriptKey: string;
  script: readonly Segment[];
  /** lingua dei comandi («it-IT», «en-US», «en-GB») */
  lang: string;
  /** the language to listen in now (a word card: the answer's language); default `lang` */
  listenLang?: string;
  /** la riga «puoi dire…» di questa fase */
  hint: string | null;
  onAction: (a: VoiceAction) => void;
  /** si è spento (tasto ✕, permesso negato…) */
  onStop: () => void;
  /** tocco sulla barra: riapre l'introduzione con i comandi */
  onOpen: () => void;
  engine?: SpeechEngine;
}

/**
 * La partita a voce sullo schermo: accende il microfono e la lettura finché `active`, e disegna una barra in basso con
 * lo stato (ti ascolto / sto leggendo / quello che ho sentito) e cosa si può dire adesso. La logica sta in `VoiceSession`.
 */
export function VoiceLayer(props: VoiceLayerProps) {
  const th = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { active, lang, vocab, scriptKey } = props;
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  const session = useRef<VoiceSession | null>(null);
  const [state, setState] = useState<ListenerState>('off');
  const [heard, setHeard] = useState('');
  // l'ultima frase capita resta in vista finché non cambia la carta
  const [heardOn, setHeardOn] = useState(props.cardKey);
  if (heardOn !== props.cardKey) {
    setHeardOn(props.cardKey);
    setHeard('');
  }
  const [speaking, setSpeaking] = useState(false);
  // a small technical line under the bar: what the microphone is doing (temporary, to find a problem)
  const [micStatus, setMicStatus] = useState('');
  useEffect(() => (active ? onLiveStatus(setMicStatus) : undefined), [active]);
  const [problem, setProblem] = useState<FatalReason | null>(null);

  useEffect(() => {
    if (!active) return;
    const s = new VoiceSession({
      engine: latest.current.engine ?? gameEngine(),
      speak,
      stopSpeaking,
      commands: buildCommands(voiceDicts, lang.slice(0, 2), vocab),
      lang,
      getView: () => ({
        phase: latest.current.phase,
        vocab: latest.current.vocab,
        expected: latest.current.expected,
        answer: latest.current.answer,
        english: (latest.current.listenLang ?? lang).startsWith('en'),
        others: latest.current.others,
        card: latest.current.cardKey,
      }),
      onAction: (a) => latest.current.onAction(a),
      onState: setState,
      onHeard: (text) => setHeard(text),
      onSpeaking: setSpeaking,
      onFatal: (why) => {
        setProblem(why);
        latest.current.onStop();
      },
    });
    session.current = s;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la richiesta del permesso è asincrona
    setProblem(null);
    void s.start();
    s.read(latest.current.script);
    return () => {
      s.stop();
      session.current = null;
      setState('off');
      setSpeaking(false);
    };
  }, [active, lang, vocab]);

  // how English words sound, only for who needs it (the first game with the microphone on English words)
  const english = active && vocab && (props.listenLang ?? lang).startsWith('en');
  useEffect(() => {
    if (!english || soundsReady()) return;
    // read only now: it is a big file, and most of the time nobody needs it
     
    loadSounds(require('./fc_sounds.json') as { words: string });
  }, [english]);

  // c'è qualcosa di nuovo da leggere (altra carta, risposta mostrata, pausa…)
  const first = useRef(true);
  const lastCard = useRef('');
  useEffect(() => {
    if (!active) return;
    const p = latest.current;
    const newCard = p.cardKey !== lastCard.current;
    lastCard.current = p.cardKey;
    if (first.current) {
      first.current = false;
      return;
    }
    if (newCard)
      session.current?.card({
        lang: p.listenLang ?? p.lang,
        expected: p.expected,
        context: p.context,
        script: p.script,
      });
    else session.current?.read(p.script);
  }, [active, scriptKey]);
  useEffect(() => {
    if (!active) first.current = true;
  }, [active]);

  // a new card or phase: listen in its language, expecting its answer (after the reading has started, so the
  // microphone is reopened only when the card has been read)
  const listenLang = props.listenLang ?? lang;
  const expectedKey = `${props.expected.join('|')}#${(props.context ?? []).join('|')}`;
  useEffect(() => {
    if (!active) return;
    session.current?.tune(listenLang, latest.current.expected, latest.current.context);
  }, [active, listenLang, expectedKey]);

  const still = useReducedMotion();
  const pulse = useSharedValue(1);
  const on = active && !still && state !== 'off';
  useEffect(() => {
    if (on) {
      pulse.value = withRepeat(withTiming(1.25, { duration: 700 }), -1, true);
    } else {
      cancelAnimation(pulse);
      pulse.value = 1;
    }
  }, [on, pulse]);
  const orb = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  const status = problem
    ? t(problem === 'permission' ? 'app.voce_permesso' : 'app.voce_non_supportata')
    : speaking
      ? t('app.voce_leggo')
      : t(state === 'starting' ? 'app.voce_apro' : 'app.voce_ascolto');
  const color = problem
    ? th.red
    : speaking || state === 'starting'
      ? th.text2
      : state === 'hearing'
        ? th.green
        : th.purple;
  // the sheets above the game (checkpoint, boss) show a small copy of this bar
  const mirrored = active && !problem;
  useEffect(() => {
    publishVoiceBar(mirrored ? { on: true, status, heard, color } : null);
  }, [mirrored, status, heard, color]);
  useEffect(() => () => publishVoiceBar(null), []);

  if (!active && !problem) return null;
  return (
    <View
      testID="fcg-voice-bar"
      style={{
        position: 'absolute',
        left: 12,
        right: 12,
        bottom: insets.bottom + 10,
        borderRadius: 22,
        paddingVertical: 12,
        paddingHorizontal: 14,
        gap: 10,
        backgroundColor: th.surface,
        borderWidth: 0.5,
        borderColor: th.hairline2,
        boxShadow: '0 10px 30px rgba(0,0,0,0.28)',
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable
          testID="fcg-voice-open"
          accessibilityRole="button"
          accessibilityLabel={t('fc.vg_attiva')}
          onPress={props.onOpen}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}
        >
          {/* la sfera che respira mentre ascolta (vg-orb del sito) */}
          <View style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View
              style={[
                {
                  position: 'absolute',
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  backgroundColor: color,
                  opacity: 0.25,
                },
                orb,
              ]}
            />
            <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: color }} />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              testID="fcg-voice-status"
              numberOfLines={problem ? 4 : 1}
              style={{ color: th.text, fontWeight: '700', fontSize: 15 }}
            >
              {status}
            </Text>
            {!problem && props.hint ? (
              <Text
                testID="fcg-voice-hint"
                numberOfLines={2}
                style={{ color: th.text2, fontSize: 12.5, marginTop: 2 }}
              >
                {props.hint}
              </Text>
            ) : null}
          </View>
        </Pressable>
        <Pressable
          testID="fcg-voice-off"
          accessibilityRole="button"
          accessibilityLabel={t('fc.vg_termina')}
          hitSlop={10}
          onPress={() => {
            setProblem(null);
            props.onStop();
          }}
          style={{
            width: 32,
            height: 32,
            borderRadius: 16,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: th.surface2,
          }}
        >
          <Text style={{ color: th.text2, fontSize: 15, fontWeight: '700' }}>✕</Text>
        </Pressable>
      </View>
      {/* quello che il microfono sta capendo, parola per parola */}
      {!problem ? (
        <View
          style={{
            borderRadius: 14,
            paddingVertical: 9,
            paddingHorizontal: 12,
            backgroundColor: th.surface2,
            minHeight: 40,
            justifyContent: 'center',
          }}
        >
          <Text
            testID="fcg-voice-heard"
            numberOfLines={2}
            ellipsizeMode="head"
            style={{
              color: heard ? th.text : th.text3,
              fontSize: 16,
              fontWeight: heard ? '600' : '400',
              fontStyle: heard ? 'normal' : 'italic',
            }}
          >
            {heard ? `“${lastWords(heard, 90)}”` : '…'}
          </Text>
          {micStatus ? (
            <Text testID="fcg-voice-status" style={{ color: th.text3, fontSize: 10, marginTop: 3 }}>
              {micStatus}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
