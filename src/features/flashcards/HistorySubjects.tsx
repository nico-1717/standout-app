import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { Icon } from './game/GameUi';

import {
  accuracyPct,
  isTouched,
  PLAYED_ORDERS,
  sortPlayed,
  sortUntouched,
  UNTOUCHED_ORDERS,
  visibleSubjects,
  type PlayedOrder,
  type SubjectTree,
  type UntouchedOrder,
} from './subjects';

/** «under 1 min», «12 min», «1h 5m» (sfc_dur_*). */
export function duration(
  t: (k: string, o?: Record<string, unknown>) => string,
  seconds: number,
): string {
  const sec = Math.max(0, Math.round(seconds || 0));
  // zero vuol dire «non si è giocato», non «meno di un minuto» (durata() del sito)
  if (sec === 0) return '0';
  if (sec < 60) return t('fc.sfc_dur_s');
  const m = Math.round(sec / 60);
  if (m < 60) return t('fc.sfc_dur_m', { m });
  return t('fc.sfc_dur_h', { h: Math.floor(m / 60), m: String(m % 60).padStart(2, '0') });
}

/** «oggi», «ieri», «3 giorni fa» dall'ultima volta. */
function relative(
  t: (k: string, o?: Record<string, unknown>) => string,
  last: string,
  today: string,
): string {
  const days = Math.round(
    (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${last.slice(0, 10)}T12:00:00Z`)) / 86_400_000,
  );
  if (days <= 0) return t('fc.sfc_rel_oggi');
  if (days === 1) return t('fc.sfc_rel_ieri');
  return t('fc.sfc_rel_giorni', { n: days });
}

/**
 * Lo storico per materia (`disegnaMaterie` del sito): prima le materie giocate nel periodo (con la barra del completamento,
 * il tempo e la precisione), sotto quelle non toccate; ogni materia porta i numeri di tutto il suo ramo e si apre sui figli.
 * Toccare una materia giocata porta alle sue partite; «Gioca» fa partire una partita su tutto il ramo.
 */
export function HistorySubjects({
  tree,
  today,
  onFilter,
  onPlay,
}: {
  tree: SubjectTree;
  today: string;
  onFilter: (uuid: string, name: string) => void;
  onPlay: (uuid: string) => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [playedOrder, setPlayedOrder] = useState<PlayedOrder>('tempo');
  const [untouchedOrder, setUntouchedOrder] = useState<UntouchedOrder>('tempo_fa');
  const roots = visibleSubjects(tree, null);
  if (!roots.length) {
    return (
      <Text testID="fch-subjects-empty" style={{ color: th.text2 }}>
        {t('fc.sfc_mat_vuoto')}
      </Text>
    );
  }
  const played = roots.filter((id) => isTouched(tree.nodes.get(id)!));
  const untouched = roots.filter((id) => !isTouched(tree.nodes.get(id)!));
  const cycle = <T extends string>(all: T[], cur: T): T =>
    all[(all.indexOf(cur) + 1) % all.length]!;

  const tone = (p: number | null) =>
    p === null
      ? { fg: th.text2, bg: th.surface2 }
      : p >= 80
        ? { fg: th.green, bg: th.greenSoft }
        : p >= 50
          ? { fg: th.orange, bg: th.orangeSoft }
          : { fg: th.red, bg: th.redSoft };

  /** Una riga (.sfc-mat-riga): la freccia per i sotto-mazzi, il nome col pallino, la barra o l'ultima volta, a destra la precisione o «Gioca». */
  const row = (id: string, level: number, first: boolean): React.ReactNode => {
    const node = tree.nodes.get(id)!;
    const tot = node.total;
    const touched = isTouched(node);
    const kids = touched ? visibleSubjects(tree, id) : [];
    const isOpen = open.has(id);
    const color = node.row.color || th.brand;
    const pct = accuracyPct(tot.ok, tot.ko);
    const tn = tone(pct);
    const toLearn = tot.cards - tot.learnt;
    return (
      <View key={id} style={{ borderTopWidth: first ? 0 : 0.5, borderTopColor: th.hairline }}>
        <View
          testID={`fch-subject-${id}`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingVertical: 10,
            paddingRight: 12,
            paddingLeft: 12 + level * 18,
          }}
        >
          {kids.length ? (
            <Pressable
              testID={`fch-subject-chev-${id}`}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              hitSlop={8}
              onPress={() => {
                const next = new Set(open);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                setOpen(next);
              }}
              style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}
            >
              <View style={{ transform: [{ rotate: isOpen ? '90deg' : '0deg' }] }}>
                <Icon d="M9 6l6 6-6 6" size={13} color={th.text3} width={2.4} />
              </View>
            </Pressable>
          ) : (
            <View style={{ width: 22 }} />
          )}
          <Pressable
            testID={`fch-subject-main-${id}`}
            accessibilityRole="button"
            disabled={!touched}
            onPress={() => onFilter(id, node.row.name)}
            style={{ flex: 1, minWidth: 0 }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
              <Text
                style={{ color: th.text, fontSize: 15, fontWeight: '700', flexShrink: 1 }}
                numberOfLines={1}
              >
                {node.row.name}
              </Text>
            </View>
            {touched ? (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 }}>
                  <View
                    style={{
                      flex: 1,
                      height: 5,
                      borderRadius: 99,
                      overflow: 'hidden',
                      backgroundColor: th.hairline,
                    }}
                  >
                    <View
                      style={{
                        height: 5,
                        borderRadius: 99,
                        backgroundColor: color,
                        width: `${Math.round(tot.completion * 100)}%`,
                      }}
                    />
                  </View>
                  <Text
                    style={{
                      color: th.text2,
                      fontSize: 12,
                      fontWeight: '700',
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {duration(t, tot.seconds)}
                  </Text>
                </View>
                {tot.untouched > 0 ? (
                  <Text numberOfLines={1} style={{ color: th.text2, fontSize: 12.5, marginTop: 3 }}>
                    {t(tot.untouched === 1 ? 'fc.sfc_mat_sub_non_1' : 'fc.sfc_mat_sub_non', {
                      n: tot.untouched,
                    })}
                  </Text>
                ) : null}
              </>
            ) : (
              <Text numberOfLines={1} style={{ color: th.text2, fontSize: 12.5, marginTop: 1 }}>
                {tot.last
                  ? `${t('fc.sfc_mat_ultima', { rel: relative(t, tot.last, today) })} · ${t(
                      toLearn === 1 ? 'fc.sfc_mat_da_imparare_1' : 'fc.sfc_mat_da_imparare',
                      { n: toLearn },
                    )}`
                  : `${t('fc.sfc_mai_giocata')} · ${t(
                      tot.cards === 1 ? 'fc.sfc_mat_carte_1' : 'fc.sfc_mat_carte',
                      { n: tot.cards },
                    )}`}
              </Text>
            )}
          </Pressable>
          {touched ? (
            <View
              style={{
                paddingHorizontal: 9,
                paddingVertical: 3,
                borderRadius: 99,
                backgroundColor: tn.bg,
              }}
            >
              <Text
                style={{
                  color: tn.fg,
                  fontWeight: '700',
                  fontSize: 12,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {pct === null ? '–' : `${pct}%`}
              </Text>
            </View>
          ) : (
            <Pressable
              testID={`fch-subject-play-${id}`}
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => onPlay(id)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                paddingVertical: 7,
                paddingLeft: 11,
                paddingRight: 13,
                borderRadius: 99,
                backgroundColor: th.brandSoft,
                transform: [{ scale: pressed ? 0.94 : 1 }],
              })}
            >
              <Icon
                d="M7 4.6v14.8a1 1 0 0 0 1.5.86l12-7.4a1 1 0 0 0 0-1.72l-12-7.4A1 1 0 0 0 7 4.6Z"
                size={13}
                color={th.brand}
                width={2.2}
              />
              <Text style={{ color: th.brand, fontSize: 13, fontWeight: '700' }}>
                {t('fc.sfc_gioca')}
              </Text>
            </Pressable>
          )}
        </View>
        {isOpen ? (
          <View
            style={{
              borderTopWidth: 0.5,
              borderTopColor: th.hairline,
              backgroundColor: th.surface2,
            }}
          >
            {[
              ...sortPlayed(
                tree,
                kids.filter((k) => isTouched(tree.nodes.get(k)!)),
                playedOrder,
              ),
              ...sortUntouched(
                tree,
                kids.filter((k) => !isTouched(tree.nodes.get(k)!)),
                untouchedOrder,
              ),
            ].map((k, i) => row(k, level + 1, i === 0))}
          </View>
        ) : null}
      </View>
    );
  };

  /** Il titolo di una sezione (.sfc-sezione-tit) con l'ordine a destra (.sfc-ordina). */
  const head = (label: string, n: number, order: ReactNode) => (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        marginTop: 18,
        marginBottom: 6,
        marginHorizontal: 4,
      }}
    >
      <Text style={{ color: th.text2, fontSize: 13, fontWeight: '700' }}>
        {label} · {n}
      </Text>
      {order}
    </View>
  );
  const orderBtn = (testID: string, label: string, onPress: () => void) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={8}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}
    >
      <Text style={{ color: th.brand, fontSize: 12.5, fontWeight: '700' }}>{label}</Text>
      <Icon d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" size={11} color={th.brand} width={2.4} />
    </Pressable>
  );
  const group = (ids: string[]) => (
    <View
      style={{
        borderRadius: 16,
        overflow: 'hidden',
        backgroundColor: th.surface,
        borderWidth: 0.5,
        borderColor: th.hairline,
      }}
    >
      {ids.map((id, i) => row(id, 0, i === 0))}
    </View>
  );

  return (
    <View testID="fch-subjects">
      <Text
        testID="fch-subjects-summary"
        style={{ color: th.text2, fontSize: 13, marginTop: 14, marginHorizontal: 4 }}
      >
        {t(played.length === 1 ? 'fc.sfc_mat_riepilogo_1' : 'fc.sfc_mat_riepilogo', {
          n: played.length,
          tot: roots.length,
        })}
      </Text>
      {played.length ? (
        <View>
          {head(
            t('fc.sfc_mat_giocate'),
            played.length,
            played.length > 1
              ? orderBtn('fch-order-played', t(`fc.sfc_ms_${playedOrder}`), () =>
                  setPlayedOrder(cycle(PLAYED_ORDERS, playedOrder)),
                )
              : null,
          )}
          {group(sortPlayed(tree, played, playedOrder))}
        </View>
      ) : null}
      <View>
        {head(
          t('fc.sfc_mat_non_toccate'),
          untouched.length,
          untouched.length > 1
            ? orderBtn('fch-order-untouched', t(`fc.sfc_ms_${untouchedOrder}`), () =>
                setUntouchedOrder(cycle(UNTOUCHED_ORDERS, untouchedOrder)),
              )
            : null,
        )}
        {untouched.length ? (
          group(sortUntouched(tree, untouched, untouchedOrder))
        ) : (
          <Text
            style={{ color: th.text2, fontSize: 13, paddingVertical: 10, paddingHorizontal: 4 }}
          >
            {t('fc.sfc_tutte_toccate')}
          </Text>
        )}
      </View>
    </View>
  );
}
