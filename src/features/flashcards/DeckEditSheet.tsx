/**
 * «Edit category», the same sheet as the website's (fc_decks.php #sheetForm): name, parent category, colour (a
 * preview, «automatic» and the swatches), icon (automatic and the grid), exam date (optional), «More» (pin, archive,
 * add a subcategory, delete), then Cancel / Save. Nothing changes until Save, as on the website; the «More» rows act
 * at once (they are actions, not fields). Mount it only while open: each opening starts from the deck as it is.
 */
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { Sheet } from '@/features/habits/Sheet';
import { habitsTheme } from '@/features/habits/habitsTheme';
import { DateTimeField } from '@/ui/DateTimeField';

import { DeckIcon } from './DeckIcon';
import { DeckPicker } from './DeckPicker';
import { DECK_ICON_KEYS, DECK_SWATCHES, type Deck } from './logic';

export interface DeckEdit {
  name: string;
  /** null = automatic (inherited from the parent) */
  color: string | null;
  /** null = automatic (from the name) */
  icon: string | null;
  exam_date: string | null;
  parent: string | null;
}

const AUTO_COLOR = (c: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9"/><path d="M3 4v8h8"/></svg>`;
const AUTO_ICON = (c: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9Z"/></svg>`;
const CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
const ARCHIVE = (c: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/></svg>`;
const ADD_SUB = (c: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/><path d="M12 11v5M9.5 13.5h5"/></svg>`;
const PIN = (c: string) =>
  `<svg viewBox="0 0 24 24" fill="${c}"><path d="M14.5 2.5a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4l-1.6 1.6a1 1 0 0 1-1 .25l-2.2 2.2.4 4.2a1 1 0 0 1-.3.8l-1 1a1 1 0 0 1-1.4 0L10 15.1l-5.3 5.3a1 1 0 0 1-1.4-1.4L8.6 13.7 4.2 9.3a1 1 0 0 1 0-1.4l1-1a1 1 0 0 1 .8-.3l4.2.4 2.2-2.2a1 1 0 0 1 .25-1Z"/></svg>`;
const TRASH = (c: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>`;
const CHEV_DOWN = (c: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;

/** `#rrggbb` + alpha (0..1) → `#rrggbbaa` */
const alpha = (hex: string, a: number) =>
  /^#[0-9a-f]{6}$/i.test(hex)
    ? `${hex}${Math.round(a * 255)
        .toString(16)
        .padStart(2, '0')}`
    : hex;

export function DeckEditSheet(p: {
  visible: boolean;
  /** open with the parent category list showing (from the pencil next to the path) */
  openParent?: boolean;
  deck: Deck;
  /** all the decks of this tree (for the parent) */
  decks: Deck[];
  /** the deck and its branch: it cannot go under itself */
  branch: Set<string>;
  /** the icon guessed from the name (the «automatic» one) */
  autoIcon: string;
  canDelete: boolean;
  onClose: () => void;
  onSave: (e: DeckEdit) => void;
  onPin: (v: boolean) => void;
  onArchive: (v: boolean) => void;
  onAddSub: () => void;
  onDelete: () => void;
}) {
  const th = useTheme();
  const ht = useMemo(() => habitsTheme(th.scheme, undefined, th.style), [th.scheme, th.style]);
  const { t } = useTranslation();
  const start = (): DeckEdit => ({
    name: p.deck.name,
    color: p.deck.color_edited ? p.deck.color : null,
    icon: p.deck.icon ?? null,
    exam_date: p.deck.exam_date ?? null,
    parent: p.deck.parent_uuid,
  });
  const [e, setE] = useState<DeckEdit>(start);
  const [parentOpen, setParentOpen] = useState(!!p.openParent);
  const [deleting, setDeleting] = useState(false);
  const set = (patch: Partial<DeckEdit>) => setE((x) => ({ ...x, ...patch }));

  // the colour the deck will have: the chosen one, or the inherited one (what it has now when automatic)
  const parentDeck = e.parent ? p.decks.find((d) => d.uuid === e.parent) : null;
  const color = e.color ?? (p.deck.color_edited ? (parentDeck?.color ?? '#A0A0A0') : p.deck.color);
  const iconName = e.icon ?? p.autoIcon;
  const today = new Date().toISOString().slice(0, 10);

  const label = (text: string, optional?: boolean) => (
    <Text
      style={{
        marginBottom: 7,
        color: th.text2,
        fontSize: 11.5,
        fontWeight: '800',
        letterSpacing: 0.8,
        textTransform: 'uppercase',
      }}
    >
      {text}
      {optional ? (
        <Text
          style={{
            color: th.text3,
            fontWeight: '600',
            textTransform: 'none',
            letterSpacing: 0,
          }}
        >
          {' '}
          {t('fcv.facoltativo')}
        </Text>
      ) : null}
    </Text>
  );
  const rowAction = (
    testID: string,
    icon: string,
    tint: string,
    text: string,
    onPress: () => void,
    danger?: boolean,
  ) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
        paddingVertical: 11,
        paddingHorizontal: 12,
        borderRadius: 13,
        backgroundColor: pressed ? th.hairline : th.surface2,
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      <View
        style={{
          width: 30,
          height: 30,
          borderRadius: 9,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: alpha(tint, 0.16),
        }}
      >
        <SvgXml xml={icon} width={16} height={16} />
      </View>
      <Text style={{ flex: 1, color: danger ? th.red : th.text, fontSize: 15, fontWeight: '600' }}>
        {text}
      </Text>
    </Pressable>
  );

  return (
    <Sheet
      visible={p.visible}
      title={t('vocab.cat_modifica_titolo')}
      th={ht}
      onClose={p.onClose}
      testID="fcd-edit-sheet"
      footer={
        <View style={{ flex: 1, flexDirection: 'row', gap: 10 }}>
          <Pressable
            testID="fcd-edit-cancel"
            accessibilityRole="button"
            onPress={p.onClose}
            style={{
              flex: 1,
              paddingVertical: 14,
              borderRadius: 14,
              alignItems: 'center',
              backgroundColor: th.surface2,
            }}
          >
            <Text style={{ color: th.text, fontSize: 16, fontWeight: '700' }}>
              {t('comune.annulla')}
            </Text>
          </Pressable>
          <Pressable
            testID="fcd-edit-save"
            accessibilityRole="button"
            accessibilityState={{ disabled: !e.name.trim() }}
            onPress={() => {
              if (!e.name.trim()) return;
              p.onSave({ ...e, name: e.name.trim() });
            }}
            style={{
              flex: 1,
              paddingVertical: 14,
              borderRadius: 14,
              alignItems: 'center',
              backgroundColor: th.brand,
              opacity: e.name.trim() ? 1 : 0.45,
              boxShadow: `0 10px 22px -8px ${alpha(th.brand, 0.55)}`,
            }}
          >
            <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>
              {t('comune.salva')}
            </Text>
          </Pressable>
        </View>
      }
    >
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 4, paddingBottom: 18, gap: 16 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {/* name */}
        <View>
          {label(t('vocab.cat_nome'))}
          <TextInput
            testID="fcd-name"
            value={e.name}
            onChangeText={(v) => set({ name: v })}
            placeholder={t('fc.cfc_es_nome')}
            placeholderTextColor={th.text3}
            returnKeyType="done"
            style={{
              paddingVertical: 13,
              paddingHorizontal: 14,
              fontSize: 16,
              fontWeight: '600',
              color: th.text,
              backgroundColor: th.surface2,
              borderWidth: 0.5,
              borderColor: th.hairline2,
              borderRadius: 14,
            }}
          />
        </View>

        {/* parent category */}
        <View>
          {label(t('vocab.cat_padre'))}
          <Pressable
            testID="fcd-parent"
            accessibilityRole="button"
            onPress={() => setParentOpen(!parentOpen)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingVertical: 13,
              paddingHorizontal: 14,
              backgroundColor: th.surface2,
              borderWidth: 0.5,
              borderColor: th.hairline2,
              borderRadius: 14,
            }}
          >
            {parentDeck ? <DeckIcon name="cartella" color={parentDeck.color} size={18} /> : null}
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                color: parentDeck ? th.text : th.text2,
                fontSize: 16,
                fontWeight: '600',
              }}
            >
              {parentDeck ? parentDeck.name : t('vocab.cat_nessuna_padre')}
            </Text>
            <View style={{ transform: [{ rotate: parentOpen ? '180deg' : '0deg' }] }}>
              <SvgXml xml={CHEV_DOWN(th.text3)} width={14} height={14} />
            </View>
          </Pressable>
          {parentOpen ? (
            <View
              style={{
                marginTop: 8,
                borderRadius: 14,
                backgroundColor: th.surface2,
                overflow: 'hidden',
              }}
            >
              <DeckPicker
                decks={p.decks}
                value={e.parent}
                allowRoot
                rootLabel={t('vocab.cat_nessuna_padre')}
                exclude={p.branch}
                onPick={(v) => {
                  set({ parent: v });
                  setParentOpen(false);
                }}
              />
            </View>
          ) : null}
        </View>

        {/* colour */}
        <View>
          {label(t('vocab.cat_colore'))}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 14,
              marginBottom: 18,
              backgroundColor: th.surface2,
              borderRadius: 16,
            }}
          >
            <View
              testID="fcd-color-preview"
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: alpha(color, 0.18),
              }}
            >
              <DeckIcon name={iconName} color={color} size={22} />
            </View>
            <Text
              numberOfLines={1}
              style={{ flex: 1, color: th.text, fontSize: 16, fontWeight: '700' }}
            >
              {e.color ? t('vocab.cat_colore_pers') : t('vocab.cat_auto_eredita')}
            </Text>
          </View>
          <ColorGrid value={e.color} onPick={(c) => set({ color: c })} />
        </View>

        {/* icon */}
        <View>
          {label(t('fc.dk_icona'))}
          <IconGrid value={e.icon} color={color} onPick={(k) => set({ icon: k })} />
        </View>

        {/* exam date (optional) */}
        <View>
          {label(t('fc.dk_data_esame'), true)}
          <DateTimeField
            kind="date"
            testID="fcd-exam"
            value={e.exam_date ?? ''}
            fallback={today}
            placeholder={t('fc.dk_data_esame')}
            clearable
            onChange={(v) => set({ exam_date: v || null })}
          />
        </View>

        {/* more: actions on the category as it is */}
        <View style={{ gap: 8 }}>
          {label(t('fc.cfc_altro'))}
          {rowAction(
            'fcd-pin',
            PIN(th.brand),
            th.brand,
            p.deck.pinned ? t('fc.dk_togli_fissa') : t('fc.dk_fissa'),
            () => p.onPin(!p.deck.pinned),
          )}
          {rowAction(
            'fcd-archive',
            ARCHIVE(th.orange),
            th.orange,
            p.deck.archived ? t('fc.cfc_ripristina_archivio') : t('fc.cfc_archivia_questa'),
            () => p.onArchive(!p.deck.archived),
          )}
          {rowAction(
            'fcd-add-sub',
            ADD_SUB(th.brand),
            th.brand,
            t('fc.cfc_aggiungi_sottocategoria'),
            p.onAddSub,
          )}
          {p.canDelete ? (
            deleting ? (
              <View style={{ gap: 8 }}>
                <Text style={{ color: th.text, fontWeight: '700' }}>
                  {t('fc.app_elimina_mazzo')}
                </Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Pressable
                    testID="fcd-delete-cancel"
                    accessibilityRole="button"
                    onPress={() => setDeleting(false)}
                    style={{
                      flex: 1,
                      paddingVertical: 12,
                      borderRadius: 13,
                      alignItems: 'center',
                      backgroundColor: th.surface2,
                    }}
                  >
                    <Text style={{ color: th.text, fontWeight: '700' }}>{t('comune.annulla')}</Text>
                  </Pressable>
                  <Pressable
                    testID="fcd-delete-confirm"
                    accessibilityRole="button"
                    onPress={p.onDelete}
                    style={{
                      flex: 1,
                      paddingVertical: 12,
                      borderRadius: 13,
                      alignItems: 'center',
                      backgroundColor: th.red,
                    }}
                  >
                    <Text style={{ color: '#fff', fontWeight: '700' }}>{t('comune.elimina')}</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              rowAction(
                'fcd-delete',
                TRASH(th.red),
                th.red,
                t('comune.elimina'),
                () => setDeleting(true),
                true,
              )
            )
          ) : (
            <Text testID="fcd-delete-hint" style={{ color: th.text3, fontSize: 13 }}>
              {t('fc.app_elimina_solo_vuota')}
            </Text>
          )}
        </View>
      </ScrollView>
    </Sheet>
  );
}

/** The colours as on the website: «automatic» (inherited) first, then the swatches; six to a row. */
export function ColorGrid({
  value,
  onPick,
}: {
  value: string | null;
  onPick: (c: string | null) => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 }}>
      {[null, ...DECK_SWATCHES].map((c) => {
        const on = c === null ? value === null : value?.toUpperCase() === c;
        return (
          <View key={c ?? 'auto'} style={{ width: `${100 / 6}%`, padding: 5 }}>
            <Pressable
              testID={c ? `fcd-color-${c.slice(1)}` : 'fcd-color-auto'}
              accessibilityRole="radio"
              accessibilityLabel={c ?? t('comune.automatico')}
              accessibilityState={{ selected: on }}
              onPress={() => onPick(c)}
              style={{
                aspectRatio: 1,
                borderRadius: 999,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: c ?? th.surface,
                borderWidth: c ? 0 : 1.6,
                borderStyle: c ? undefined : on ? 'solid' : 'dashed',
                borderColor: c ? undefined : on ? th.brand : th.text3,
                transform: [{ scale: on ? 1.08 : 1 }],
                boxShadow: on ? `0 0 0 3px ${th.surface}, 0 0 0 5.5px ${c ?? th.brand}` : undefined,
              }}
            >
              {c === null ? (
                <SvgXml xml={AUTO_COLOR(on ? th.brand : th.text2)} width={15} height={15} />
              ) : on ? (
                <SvgXml xml={CHECK} width={16} height={16} />
              ) : null}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

/** The icons as on the website: «automatic» (from the name) first, then the grid; seven to a row. */
export function IconGrid({
  value,
  color,
  onPick,
}: {
  value: string | null;
  color: string;
  onPick: (k: string | null) => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 }}>
      {[null, ...DECK_ICON_KEYS].map((k) => {
        const on = value === k;
        return (
          <View key={k ?? '__auto'} style={{ width: `${100 / 7}%`, padding: 4 }}>
            <Pressable
              testID={`fcd-icon-${k ?? '_auto'}`}
              accessibilityRole="radio"
              accessibilityLabel={k ? t(`fc.ico_${k}`) : t('fc.dk_icona_auto')}
              accessibilityState={{ selected: on }}
              onPress={() => onPick(k)}
              style={{
                aspectRatio: 1,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? alpha(color, 0.2) : k ? th.surface2 : 'transparent',
                borderWidth: on ? 2 : k ? 0 : 1.5,
                borderStyle: !on && !k ? 'dashed' : 'solid',
                borderColor: on ? color : th.hairline2,
              }}
            >
              {k ? (
                <DeckIcon name={k} color={on ? color : th.text2} size={20} />
              ) : (
                <SvgXml xml={AUTO_ICON(on ? color : th.text2)} width={20} height={20} />
              )}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}
