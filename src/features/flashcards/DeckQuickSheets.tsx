/**
 * Editing a deck from its own header, as on the website's deck page (fc_view.php): a tap on the pill opens the
 * colour sheet (#catColorSheet), a tap on the icon the icon sheet, the pencil next to the path the parent picker
 * (#cs-modal-catparent). The name is renamed in place, in the header itself (fc-deck).
 * Colour and icon: Cancel / Save. Parent: a tap moves the deck at once, as the website's picker.
 * Mount each only while open: every opening starts from the deck as it is.
 */
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { Sheet } from '@/features/habits/Sheet';
import { habitsTheme } from '@/features/habits/habitsTheme';

import { ColorGrid, IconGrid } from './DeckEditSheet';
import { DeckIcon } from './DeckIcon';
import { DeckPicker } from './DeckPicker';
import type { Deck } from './logic';

function Actions(p: { onCancel: () => void; onSave: () => void }) {
  const th = useTheme();
  const { t } = useTranslation();
  return (
    <View style={{ flex: 1, flexDirection: 'row', gap: 10 }}>
      <Pressable
        testID="fcd-quick-cancel"
        accessibilityRole="button"
        onPress={p.onCancel}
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
        testID="fcd-quick-save"
        accessibilityRole="button"
        onPress={p.onSave}
        style={{
          flex: 1,
          paddingVertical: 14,
          borderRadius: 14,
          alignItems: 'center',
          backgroundColor: th.brand,
        }}
      >
        <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>{t('comune.salva')}</Text>
      </Pressable>
    </View>
  );
}

/** «Category colour»: a dot with its name on top, «automatic» and the swatches. */
export function DeckColorSheet(p: {
  deck: Deck;
  /** the colour it would inherit (automatic) */
  inherited: string;
  onClose: () => void;
  onSave: (color: string | null) => void;
}) {
  const th = useTheme();
  const ht = useMemo(() => habitsTheme(th.scheme, undefined, th.style), [th.scheme, th.style]);
  const { t } = useTranslation();
  const [color, setColor] = useState<string | null>(p.deck.color_edited ? p.deck.color : null);
  const shown = color ?? p.inherited;
  return (
    <Sheet
      visible
      title={t('fc.vis_colore_categoria')}
      th={ht}
      onClose={p.onClose}
      testID="fcd-color-sheet"
      footer={<Actions onCancel={p.onClose} onSave={() => p.onSave(color)} />}
    >
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 18, gap: 16 }}>
        <Text style={{ color: th.text2, fontSize: 14 }}>{t('fc.vis_colore_categoria_txt')}</Text>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 14,
            backgroundColor: th.surface2,
            borderRadius: 16,
          }}
        >
          <View
            testID="fcd-color-dot"
            style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: shown }}
          />
          <Text style={{ flex: 1, color: th.text, fontSize: 16, fontWeight: '700' }}>
            {color ? t('vocab.cat_colore_pers') : t('fc.vis_colore_default')}
          </Text>
        </View>
        <ColorGrid value={color} onPick={setColor} />
      </ScrollView>
    </Sheet>
  );
}

/** «Icon»: «automatic» (from the name) and the grid, in the deck's colour. */
export function DeckIconSheet(p: {
  deck: Deck;
  autoIcon: string;
  onClose: () => void;
  onSave: (icon: string | null) => void;
}) {
  const th = useTheme();
  const ht = useMemo(() => habitsTheme(th.scheme, undefined, th.style), [th.scheme, th.style]);
  const { t } = useTranslation();
  const [icon, setIcon] = useState<string | null>(p.deck.icon ?? null);
  return (
    <Sheet
      visible
      title={t('fc.dk_icona')}
      th={ht}
      onClose={p.onClose}
      testID="fcd-icon-sheet"
      footer={<Actions onCancel={p.onClose} onSave={() => p.onSave(icon)} />}
    >
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 18, gap: 16 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 14,
            backgroundColor: th.surface2,
            borderRadius: 16,
          }}
        >
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: `${p.deck.color}2E`,
            }}
          >
            <DeckIcon name={icon ?? p.autoIcon} color={p.deck.color} size={22} />
          </View>
          <Text style={{ flex: 1, color: th.text, fontSize: 16, fontWeight: '700' }}>
            {icon ? t(`fc.ico_${icon}`) : t('fc.dk_icona_auto')}
          </Text>
        </View>
        <IconGrid value={icon} color={p.deck.color} onPick={setIcon} />
      </ScrollView>
    </Sheet>
  );
}

/** «Parent category»: the tree opened down to this deck; a tap moves it there. */
export function DeckParentSheet(p: {
  deck: Deck;
  decks: Deck[];
  /** the deck and its branch: it cannot go under itself */
  branch: Set<string>;
  onClose: () => void;
  onPick: (parent: string | null) => void;
}) {
  const th = useTheme();
  const ht = useMemo(() => habitsTheme(th.scheme, undefined, th.style), [th.scheme, th.style]);
  const { t } = useTranslation();
  return (
    <Sheet
      visible
      title={t('fc.cs_categoria_padre_t')}
      th={ht}
      onClose={p.onClose}
      testID="fcd-parent-sheet"
    >
      <ScrollView contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 24 }}>
        <DeckPicker
          decks={p.decks}
          value={p.deck.parent_uuid}
          allowRoot
          rootLabel={t('fc.cs_nessuna_padre')}
          exclude={p.branch}
          onPick={p.onPick}
        />
      </ScrollView>
    </Sheet>
  );
}
