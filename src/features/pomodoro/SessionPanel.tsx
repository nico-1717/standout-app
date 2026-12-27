import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { TrashIcon } from '@/features/grades/parts';
import { Text } from '@/ui/CappedText';
import { DateTimeField } from '@/ui/DateTimeField';

import { moveEnd, moveStart, setLength, spanOf, toClock, type SessionDraft } from './times';

function Label({ children }: { children: string }) {
  const th = useTheme();
  return (
    <Text style={{ color: th.text2, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' }}>
      {children}
    </Text>
  );
}

/** A small capital label over a grey field, as on the website. */
export function PanelField(p: { label: string; children: ReactNode; width?: number }) {
  const th = useTheme();
  return (
    <View style={[{ gap: 4 }, p.width ? { width: p.width } : { flex: 1 }]}>
      <Label>{p.label}</Label>
      <View
        style={{
          backgroundColor: th.surface2,
          borderRadius: 11,
          paddingHorizontal: 10,
          paddingVertical: 4,
          minHeight: 40,
          justifyContent: 'center',
        }}
      >
        {p.children}
      </View>
    </View>
  );
}

/**
 * The panel that adds or corrects a session (.ph-manual-panel). A new one is saved with its button. A correction has nothing to save:
 * every change is written at once, it says when, and «Reset» puts the session back as it was when the panel was opened.
 */
export function SessionPanel(p: {
  draft: SessionDraft;
  /** correcting an existing session (else: adding one) */
  editing: boolean;
  today: string;
  project: { name: string; color: string } | null;
  /** «Saved at 12:18:03», «Back as it was»; null = nothing changed yet */
  status: string | null;
  canReset: boolean;
  onChange: (d: SessionDraft) => void;
  onProject: () => void;
  onReset: () => void;
  onDone: () => void;
  onAdd: () => void;
  /** correcting: the bin asks before it deletes */
  onDelete: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const { draft } = p;
  const big = (o: {
    testID: string;
    label: string;
    onPress: () => void;
    primary?: boolean;
    disabled?: boolean;
    icon?: ReactNode;
  }) => (
    <Pressable
      testID={o.testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!o.disabled }}
      disabled={o.disabled}
      onPress={o.onPress}
      style={({ pressed }) => ({
        flexGrow: o.primary ? 1 : 0,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
        paddingVertical: 12,
        paddingHorizontal: 18,
        borderRadius: 12,
        backgroundColor: o.primary ? th.brand : th.surface2,
        opacity: o.disabled ? 0.45 : 1,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      {o.icon}
      <Text style={{ color: o.primary ? '#fff' : th.text2, fontSize: 14, fontWeight: '700' }}>
        {o.label}
      </Text>
    </Pressable>
  );
  return (
    <View
      testID="session-panel"
      style={{
        gap: 10,
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderTopWidth: 0.5,
        borderTopColor: th.hairline,
      }}
    >
      {p.editing ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
          <Text style={{ color: th.text, fontSize: 13, fontWeight: '800' }}>
            {t('pomodoro.storico_modifica_titolo')}
          </Text>
          <Text
            testID="draft-status"
            accessibilityLiveRegion="polite"
            style={{
              color: p.status ? th.green : th.text2,
              fontSize: 11.5,
              fontWeight: '700',
              fontVariant: ['tabular-nums'],
            }}
          >
            {p.status ?? t('pomodoro.storico_salva_da_solo')}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row' }}>
        <PanelField label={t('comune.data')}>
          <DateTimeField
            kind="date"
            testID="draft-day"
            value={draft.day}
            fallback={p.today}
            onChange={(v) => v && p.onChange({ ...draft, day: v })}
          />
        </PanelField>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <PanelField label={t('pomodoro.storico_inizio')}>
          <DateTimeField
            kind="time"
            testID="draft-from"
            value={draft.from}
            fallback="09:00"
            onChange={(v) => v && p.onChange(moveStart(draft, v))}
          />
        </PanelField>
        <PanelField label={t('pomodoro.storico_fine')}>
          <DateTimeField
            kind="time"
            testID="draft-to"
            value={draft.to}
            fallback="09:25"
            onChange={(v) => v && p.onChange(moveEnd(draft, v))}
          />
        </PanelField>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
        <PanelField label={t('pomodoro.durata')} width={150}>
          <DateTimeField
            kind="time"
            testID="draft-duration"
            value={toClock(spanOf(draft))}
            fallback="00:25"
            onChange={(v) => v && p.onChange(setLength(draft, v))}
          />
        </PanelField>
      </View>
      <View style={{ gap: 4 }}>
        <Label>{t('pomodoro.storico_progetto_opz')}</Label>
        <Pressable
          testID="draft-project"
          accessibilityRole="button"
          onPress={p.onProject}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 9,
            minHeight: 40,
            paddingHorizontal: 13,
            borderRadius: 20,
            borderWidth: 0.5,
            borderColor: th.hairline2,
          }}
        >
          {p.project ? (
            <View
              style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: p.project.color }}
            />
          ) : null}
          <Text
            testID="draft-project-name"
            numberOfLines={1}
            style={{
              flex: 1,
              color: p.project ? th.text : th.text2,
              fontSize: 14.5,
              fontWeight: '600',
            }}
          >
            {p.project?.name ?? t('pomodoro.storico_nessun_progetto')}
          </Text>
          <Text style={{ color: th.text2 }}>›</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {p.editing ? (
          <>
            <Pressable
              testID="draft-delete"
              accessibilityRole="button"
              accessibilityLabel={t('comune.elimina')}
              onPress={p.onDelete}
              style={{
                width: 44,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: th.redSoft,
              }}
            >
              <TrashIcon size={17} color={th.red} />
            </Pressable>
            {big({
              testID: 'draft-reset',
              label: t('pomodoro.storico_ripristina'),
              onPress: p.onReset,
              disabled: !p.canReset,
              icon: (
                <Svg width={14} height={14} viewBox="0 0 24 24">
                  <Path
                    d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5"
                    stroke={th.text2}
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                </Svg>
              ),
            })}
            {big({
              testID: 'draft-done',
              label: t('pomodoro.storico_fatto'),
              onPress: p.onDone,
              primary: true,
            })}
          </>
        ) : (
          big({
            testID: 'draft-save',
            label: t('pomodoro.storico_salva_sessione'),
            onPress: p.onAdd,
            primary: true,
          })
        )}
      </View>
    </View>
  );
}
