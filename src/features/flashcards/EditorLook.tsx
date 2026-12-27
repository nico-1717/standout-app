import { useState, type ReactNode } from 'react';
import { Alert, Pressable, Text, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop, SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { mixHex } from '@/core/theme/tokens';
import { useTheme } from '@/core/theme/ThemeProvider';
import { rgba } from '@/features/grades/ui';

import { BarIcon, SaveBox } from './SaveBar';

/* The page of one card, as the website draws it (fc_card_edit.php + fc_card_edit.css): the bar, the sections, the
   sub-cards with their father and siblings, the buttons to add another. Sizes are the website's. */

const stroke = (body: string, w: number) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="COLOR" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const IC = {
  folder: stroke(
    '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
    2,
  ),
  down: stroke('<path d="m6 9 6 6 6-6"/>', 2.5),
  right: stroke('<path d="m9 18 6-6-6-6"/>', 2.6),
  left: stroke('<path d="m15 18-6-6 6-6"/>', 2.6),
  pencil: stroke(
    '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    2.2,
  ),
  bulk: stroke(
    '<rect x="3" y="4" width="14" height="4" rx="1"/><rect x="7" y="10" width="14" height="4" rx="1"/><rect x="3" y="16" width="14" height="4" rx="1"/>',
    2,
  ),
  father: stroke(
    '<rect x="3" y="7" width="13" height="10" rx="2.2"/><path d="M7.5 7V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2"/>',
    2.3,
  ),
  sibling: stroke(
    '<rect x="2.5" y="6" width="9" height="12" rx="2"/><rect x="12.5" y="6" width="9" height="12" rx="2" stroke-dasharray="3 2.4"/><path d="M17 10.5v3M15.5 12h3"/>',
    2.3,
  ),
  inDeck: stroke(
    '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8.5v7M8.5 12h7"/>',
    2.3,
  ),
};
const Icon = ({ xml, color, size }: { xml: string; color: string; size: number }) => (
  <View>
    <SvgXml xml={xml.replace(/COLOR/g, color)} width={size} height={size} />
  </View>
);

/** The bar on top (.fc-tb): close, what is being done, the bin, automatic saving with the green button. */
export function EditorBar(p: {
  prefix: string;
  top: number;
  /** the small line above the title: a flag (or an icon) and its text */
  lead: ReactNode;
  over: string;
  title: string;
  onClose: () => void;
  /** without it there is no bin (a new card) */
  onDelete?: () => void;
  autosave: boolean;
  onToggleAuto: () => void;
  savedAt: number | null;
  dirty: boolean;
  onSave: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  return (
    <View
      style={{
        // the page is a sheet: part of the safe area on top is already covered
        paddingTop: Math.max(p.top - 20, 12),
        paddingBottom: 10,
        paddingHorizontal: 12,
        backgroundColor: th.headerGlass,
        borderBottomWidth: 0.5,
        borderBottomColor: th.hairline,
      }}
    >
      <View
        testID={`${p.prefix}-savebar`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
      >
        <BarIcon
          testID={`${p.prefix}-close`}
          label={t('comune.chiudi')}
          glyph="close"
          color={th.text2}
          bg={th.surface2}
          onPress={p.onClose}
        />
        <View style={{ flex: 1, minWidth: 0, gap: 2, marginLeft: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            {p.lead}
            <Text
              numberOfLines={1}
              style={{
                flexShrink: 1,
                color: th.text3,
                fontSize: 10.5,
                fontWeight: '800',
                letterSpacing: 0.84,
                textTransform: 'uppercase',
              }}
            >
              {p.over}
            </Text>
          </View>
          <Text
            testID={`${p.prefix}-title`}
            numberOfLines={1}
            style={{ color: th.text, fontSize: 17, fontWeight: '800', letterSpacing: -0.34 }}
          >
            {p.title}
          </Text>
        </View>
        {p.onDelete ? (
          <BarIcon
            testID={`${p.prefix}-delete`}
            label={t('vocab.mi_elimina_def')}
            glyph="trash"
            color={th.red}
            bg={rgba(th.red, 0.13)}
            onPress={() =>
              Alert.alert(`${t('vocab.mi_elimina_def')}?`, undefined, [
                { text: t('comune.annulla'), style: 'cancel' },
                { text: t('comune.elimina'), style: 'destructive', onPress: p.onDelete },
              ])
            }
          />
        ) : null}
        <SaveBox
          prefix={p.prefix}
          autosave={p.autosave}
          onToggleAuto={p.onToggleAuto}
          savedAt={p.savedAt}
          dirty={p.dirty}
          onSave={p.onSave}
        />
      </View>
    </View>
  );
}

/** A section (.fc-card); `accent` = the coloured line on its left (word, translation). */
export function EditorSection({
  accent,
  style,
  children,
  testID,
}: {
  accent?: string;
  style?: ViewStyle;
  children: ReactNode;
  testID?: string;
}) {
  const th = useTheme();
  return (
    <View
      testID={testID}
      style={[
        {
          padding: 16,
          borderRadius: 20,
          overflow: 'hidden',
          backgroundColor: th.surface,
          borderWidth: 1,
          borderColor: th.hairline,
        },
        style,
      ]}
    >
      {accent ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: 5,
            backgroundColor: accent,
          }}
        />
      ) : null}
      {children}
    </View>
  );
}

/** The title of a section (.fc-card-title), with a flag or an icon, «(optional)», a count, a button on the right. */
export function EditorTitle(p: {
  label: string;
  color?: string;
  lead?: ReactNode;
  optional?: boolean;
  count?: number;
  right?: ReactNode;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const color = p.color ?? th.text;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        minHeight: p.right ? 34 : 23,
        marginBottom: 10,
      }}
    >
      {p.lead}
      <Text style={{ color, fontSize: 15.5, fontWeight: '800', letterSpacing: -0.15 }}>
        {p.label}
      </Text>
      {p.optional ? (
        <Text style={{ color: th.text3, fontSize: 15.5, fontWeight: '600' }}>
          {t('fcv.facoltativo')}
        </Text>
      ) : null}
      {p.count ? (
        <View
          style={{
            minWidth: 20,
            height: 20,
            paddingHorizontal: 6,
            borderRadius: 10,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: `${color}29`,
          }}
        >
          <Text style={{ color, fontSize: 11.5, fontWeight: '800' }}>{p.count}</Text>
        </View>
      ) : null}
      {p.right ? <View style={{ marginLeft: 'auto' }}>{p.right}</View> : null}
    </View>
  );
}

/** The gradients of the website's coloured buttons: the big one is slanted, the pill goes from top to bottom. */
function Shade({ id, color, pill }: { id: string; color: string; pill?: boolean }) {
  return (
    <Svg style={{ position: 'absolute', left: 0, top: 0 }} width="100%" height="100%">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2={pill ? 0 : 1} y2="1">
          <Stop offset="0" stopColor={mixHex('#FFFFFF', color, pill ? 0.2 : 0.1)} />
          <Stop offset="0.55" stopColor={color} />
          <Stop offset="1" stopColor={mixHex('#000000', color, pill ? 0.08 : 0.14)} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

/** «Bulk entry», on top of a new card. */
export function BulkCard({
  testID,
  color,
  onPress,
}: {
  testID: string;
  color: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <EditorSection>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          padding: 16,
          borderRadius: 20,
          overflow: 'hidden',
          backgroundColor: color,
          transform: [{ scale: pressed ? 0.99 : 1 }],
        })}
      >
        <Shade id="bulkShade" color={color} />
        <View
          style={{
            width: 46,
            height: 46,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(255,255,255,.22)',
          }}
        >
          <Icon xml={IC.bulk} color="#fff" size={22} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ color: '#fff', fontSize: 15.5, fontWeight: '800' }}>
            {t('vocab.ins_multiplo')}
          </Text>
          <Text
            style={{
              color: 'rgba(255,255,255,.88)',
              fontSize: 12.5,
              lineHeight: 18,
              fontWeight: '600',
            }}
          >
            {t('fc.ifc_multiplo_sub')}
          </Text>
        </View>
        <Icon xml={IC.right} color="rgba(255,255,255,.9)" size={18} />
      </Pressable>
    </EditorSection>
  );
}

/** «Category»: the pill in the category's colour; a sub-card has the one of its father (`onPress` missing). */
export function CategoryCard({
  testID,
  name,
  color,
  onPress,
}: {
  testID: string;
  name: string | null;
  color: string;
  onPress?: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  return (
    <EditorSection
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 12,
        paddingHorizontal: 14,
      }}
    >
      <Text style={{ color: th.text, fontSize: 15.5, fontWeight: '800', letterSpacing: -0.15 }}>
        {t('vocab.cat_categoria')}
      </Text>
      {onPress ? (
        <Pressable
          testID={testID}
          accessibilityRole="button"
          onPress={onPress}
          style={({ pressed }) => ({
            flexShrink: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            height: 36,
            paddingLeft: 8,
            paddingRight: 12,
            borderRadius: 18,
            overflow: 'hidden',
            backgroundColor: color,
            transform: [{ scale: pressed ? 0.97 : 1 }],
          })}
        >
          <Shade id="catShade" color={color} pill />
          <View
            style={{
              width: 22,
              height: 22,
              borderRadius: 7,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(255,255,255,.22)',
            }}
          >
            <Icon xml={IC.folder} color="#fff" size={12} />
          </View>
          <Text
            numberOfLines={1}
            style={{ flexShrink: 1, color: '#fff', fontSize: 13.5, fontWeight: '700' }}
          >
            {name ?? t('fc.ifc_scegli_cat')}
          </Text>
          <Icon xml={IC.down} color="#fff" size={12} />
        </Pressable>
      ) : (
        <View
          testID={`${testID}-inherited`}
          style={{
            flex: 1,
            padding: 14,
            borderRadius: 13,
            backgroundColor: th.surface2,
            borderWidth: 0.5,
            borderColor: th.hairline,
          }}
        >
          <Text
            style={{
              color: th.text2,
              fontSize: 13.5,
              lineHeight: 19.5,
              fontStyle: 'italic',
              textAlign: 'center',
            }}
          >
            {t('fc.mfc_categoria_ereditata')}
          </Text>
        </View>
      )}
    </EditorSection>
  );
}

/** «‹ Parent card», on top of a sub-card. */
export function BackToFather({ testID, onPress }: { testID: string; onPress: () => void }) {
  const th = useTheme();
  const { t } = useTranslation();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingVertical: 7,
        paddingHorizontal: 12,
        borderRadius: 99,
        marginBottom: -2,
        backgroundColor: th.blueSoft,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon xml={IC.left} color={th.blue} size={13} />
      <Text style={{ color: th.blue, fontSize: 12.5, fontWeight: '800' }}>
        {t('fc.vis_fcv_carta_padre')}
      </Text>
    </Pressable>
  );
}

export interface FamilyCard {
  uuid: string;
  front: string;
  back: string;
}

/** The section that opens and closes, with the sub-cards in it (.fc-figli). */
function Fold({
  testID,
  title,
  note,
  children,
}: {
  testID: string;
  title: string;
  note?: string;
  children: ReactNode;
}) {
  const th = useTheme();
  const [open, setOpen] = useState(true);
  return (
    <EditorSection style={{ padding: 0 }}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingVertical: 14,
          paddingHorizontal: 16,
        }}
      >
        <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
          <Icon xml={IC.right} color={th.text3} size={15} />
        </View>
        <Text style={{ flex: 1, color: th.text, fontSize: 13, fontWeight: '800' }}>{title}</Text>
        {note ? (
          <Text style={{ color: th.text3, fontSize: 11.5, fontWeight: '700' }}>{note}</Text>
        ) : null}
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: 10, paddingBottom: 10, gap: 6 }}>{children}</View>
      ) : null}
    </EditorSection>
  );
}

function CardRow(p: {
  testID: string;
  n: number | string;
  card: FamilyCard;
  /** the card open now: outlined, with «This one» */
  here?: boolean;
  /** a sub-card being written, not there yet */
  fresh?: boolean;
  onPress?: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="button"
      accessibilityState={{ selected: !!p.here }}
      disabled={!p.onPress}
      onPress={p.onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 12,
        backgroundColor: p.here ? rgba(th.blue, 0.12) : th.surface2,
        borderWidth: 1.5,
        borderColor: p.here ? th.blue : 'transparent',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Dot label={String(p.n)} color={p.here ? th.blue : th.text3} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          numberOfLines={2}
          style={{
            color: p.fresh ? th.text2 : th.text,
            fontSize: 13,
            lineHeight: 18.8,
            fontWeight: '700',
            fontStyle: p.fresh ? 'italic' : 'normal',
          }}
        >
          {p.card.front || '—'}
        </Text>
        {p.fresh ? null : (
          <Text
            numberOfLines={1}
            style={{ color: th.text2, fontSize: 11.5, lineHeight: 16.7, fontWeight: '500' }}
          >
            {p.card.back || '—'}
          </Text>
        )}
      </View>
      {p.here ? (
        <Text
          style={{
            color: '#fff',
            fontSize: 10,
            fontWeight: '800',
            letterSpacing: 0.5,
            textTransform: 'uppercase',
            paddingVertical: 3,
            paddingHorizontal: 8,
            borderRadius: 10,
            overflow: 'hidden',
            backgroundColor: th.blue,
          }}
        >
          {t('fc.mfc_questa')}
        </Text>
      ) : (
        <Icon xml={IC.pencil} color={th.text3} size={14} />
      )}
    </Pressable>
  );
}

const Dot = ({ label, color, size = 10.5 }: { label: string; color: string; size?: number }) => (
  <View
    style={{
      width: 20,
      height: 20,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: color,
    }}
  >
    <Text style={{ color: '#fff', fontSize: size, lineHeight: size + 3, fontWeight: '800' }}>
      {label}
    </Text>
  </View>
);

const howMany = (t: (k: string, o?: Record<string, unknown>) => string, n: number) =>
  t(n === 1 ? 'fc.mfc_una_sottocarta' : 'fc.vis_n_sottocarte', { n });

/** A dashed row under the sub-cards: one more way to have another (.fc-figlio-nuovo). */
function NewRow(p: { testID: string; dot: string; label: string; onPress: () => void }) {
  const th = useTheme();
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="button"
      onPress={p.onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 9,
        paddingHorizontal: 11,
        borderRadius: 12,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: th.hairline2,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Dot label={p.dot} color={th.blue} size={p.dot === '+' ? 14 : 11} />
      <Text style={{ color: th.blue, fontSize: 13, lineHeight: 18.8, fontWeight: '700' }}>
        {p.label}
      </Text>
    </Pressable>
  );
}

/** The sub-cards of a card, each opening its own page, «Add a sub-card» and «Choose existing cards». */
export function SubCardsSection({
  prefix,
  cards,
  onOpen,
  onAdd,
  onPick,
}: {
  prefix: string;
  cards: readonly FamilyCard[];
  onOpen: (uuid: string) => void;
  onAdd: () => void;
  /** «Choose existing cards» */
  onPick: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Fold
      testID={`${prefix}-kids`}
      title={cards.length ? howMany(t, cards.length) : t('fc.mfc_sottocarte')}
    >
      {cards.map((c, i) => (
        <CardRow
          key={c.uuid}
          testID={`${prefix}-kid-${c.uuid}`}
          n={i + 1}
          card={c}
          onPress={() => onOpen(c.uuid)}
        />
      ))}
      <NewRow
        testID={`${prefix}-kid-add`}
        dot="+"
        label={t('fc.mfc_aggiungi_sottocarta')}
        onPress={onAdd}
      />
      <NewRow
        testID={`${prefix}-kid-pick`}
        dot="✓"
        label={t('fc.mfc_scegli_esistenti')}
        onPress={onPick}
      />
    </Fold>
  );
}

/** In a sub-card: its father and all the siblings, with this one outlined. `here` = null: it is being written. */
export function FamilySection({
  prefix,
  father,
  siblings,
  here,
  onFather,
  onOpen,
}: {
  prefix: string;
  father: FamilyCard;
  siblings: readonly FamilyCard[];
  here: string | null;
  onFather: () => void;
  onOpen: (uuid: string) => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const branch = rgba(th.blue, 0.22);
  const hung = (key: string, row: ReactNode) => (
    <View key={key}>
      <View
        style={{
          position: 'absolute',
          left: -12,
          top: '50%',
          width: 10,
          height: 2,
          borderRadius: 2,
          backgroundColor: branch,
        }}
      />
      {row}
    </View>
  );
  return (
    <Fold
      testID={`${prefix}-family`}
      title={t('fc.mfc_famiglia')}
      note={howMany(t, siblings.length)}
    >
      <Pressable
        testID={`${prefix}-family-father`}
        accessibilityRole="button"
        onPress={onFather}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingVertical: 10,
          paddingHorizontal: 12,
          borderRadius: 12,
          overflow: 'hidden',
          backgroundColor: th.surface2,
          borderWidth: 1,
          borderColor: rgba(th.blue, 0.18),
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            backgroundColor: rgba(th.blue, 0.12),
          }}
        />
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 9,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: rgba(th.blue, 0.16),
          }}
        >
          <Icon xml={IC.father} color={th.blue} size={16} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={{
              color: th.blue,
              fontSize: 10,
              lineHeight: 14.5,
              fontWeight: '800',
              letterSpacing: 0.7,
              textTransform: 'uppercase',
            }}
          >
            {t('fc.vis_fcv_carta_padre')}
          </Text>
          <Text
            numberOfLines={2}
            style={{ color: th.text, fontSize: 13, lineHeight: 18.8, fontWeight: '700' }}
          >
            {father.front || '—'}
          </Text>
          <Text
            numberOfLines={1}
            style={{ color: th.text2, fontSize: 11.5, lineHeight: 16.7, fontWeight: '500' }}
          >
            {father.back || '—'}
          </Text>
        </View>
        <Icon xml={IC.pencil} color={th.text3} size={14} />
      </Pressable>
      <View style={{ gap: 6, paddingLeft: 22 }}>
        <View
          style={{
            position: 'absolute',
            left: 10,
            top: -6,
            bottom: 18,
            width: 2,
            borderRadius: 2,
            backgroundColor: branch,
          }}
        />
        {siblings.map((c, i) =>
          hung(
            c.uuid,
            <CardRow
              testID={`${prefix}-family-${c.uuid}`}
              n={i + 1}
              card={c}
              here={c.uuid === here}
              onPress={c.uuid === here ? undefined : () => onOpen(c.uuid)}
            />,
          ),
        )}
        {here === null
          ? hung(
              'new',
              <CardRow
                testID={`${prefix}-family-new`}
                n={siblings.length + 1}
                card={{ uuid: 'new', front: t('fc.mfc_questa_nuova'), back: '' }}
                here
                fresh
              />,
            )
          : null}
      </View>
    </Fold>
  );
}

/** The buttons at the bottom: another card in the deck; in a sub-card, another sub-card of the same father too. */
export function AddMore({
  prefix,
  onSibling,
  onInDeck,
}: {
  prefix: string;
  /** a sibling: a card of the deck for a card, a sub-card of the same father for a sub-card */
  onSibling: () => void;
  /** only in a sub-card: a card of the deck */
  onInDeck?: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const one = (id: string, icon: string, title: string, sub: string, onPress: () => void) => (
    <Pressable
      testID={`${prefix}-${id}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 12,
        borderRadius: 16,
        backgroundColor: th.surface,
        borderWidth: 1,
        borderColor: th.hairline,
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: th.blueSoft,
        }}
      >
        <Icon xml={icon} color={th.blue} size={19} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={{ color: th.text, fontSize: 13.5, lineHeight: 16.2, fontWeight: '800' }}>
          {title}
        </Text>
        <Text style={{ color: th.text2, fontSize: 11.5, lineHeight: 14.4, fontWeight: '500' }}>
          {sub}
        </Text>
      </View>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
      {one(
        'add-sibling',
        IC.sibling,
        t(onInDeck ? 'fc.mfc_agg_sorella_figlia' : 'fc.mfc_agg_sorella'),
        t(onInDeck ? 'fc.mfc_agg_sorella_figlia_sub' : 'fc.mfc_agg_sorella_sub'),
        onSibling,
      )}
      {onInDeck
        ? one(
            'add-in-deck',
            IC.inDeck,
            t('fc.mfc_agg_nel_mazzo'),
            t('fc.mfc_agg_nel_mazzo_sub'),
            onInDeck,
          )
        : null}
    </View>
  );
}
