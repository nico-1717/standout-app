import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { pickImage, type PickedFile } from '@/core/media/pickImage';
import { useTheme } from '@/core/theme/ThemeProvider';
import { rgba } from '@/features/grades/ui';
import { useAfterClose } from '@/ui/useAfterClose';

import { ICON_CAMERA, ICON_LIBRARY, PhotoMenu } from './PhotoMenu';

const CAMERA = (color: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.6-2.2h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.2" r="3.3"/></svg>`;
const TICK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>';

/**
 * The picture of a card in its editor, as on the website (fc_img_box_modifica): «Current» on the left, with «Remove
 * image», and «New» on the right, where a tap chooses one. Without a picture only «New», across the page. Nothing
 * changes until the card is saved: `picked` and `removing` belong to the page.
 */
export function ImageCompare({
  testID,
  current,
  picked,
  removing,
  onPicked,
  onRemoving,
  note,
}: {
  testID: string;
  /** the picture there is now, already drawn (no taller than 96); null = none */
  current: ReactNode | null;
  picked: PickedFile | null;
  removing: boolean;
  onPicked: (f: PickedFile) => void;
  onRemoving: (v: boolean) => void;
  /** under the boxes: the picture is still on its way to the website */
  note?: ReactNode;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const afterMenu = useAfterClose();

  const pick = async (source: 'library' | 'camera') => {
    if (busy) return;
    setBusy(true);
    try {
      const file = await pickImage(source);
      if (file) onPicked(file);
    } finally {
      setBusy(false);
    }
  };
  const box = {
    flex: 1,
    minWidth: 0,
    padding: 10,
    borderRadius: 14,
    backgroundColor: th.surface2,
  } as const;
  const tag = (label: string, color: string) => (
    <Text
      style={{
        color,
        fontSize: 10.5,
        lineHeight: 15.2,
        fontWeight: '800',
        letterSpacing: 0.63,
        textTransform: 'uppercase',
        textAlign: 'center',
        marginBottom: 6,
      }}
    >
      {label}
    </Text>
  );

  return (
    <View testID={testID} style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {current ? (
          <View
            testID={`${testID}-current`}
            style={{
              ...box,
              borderWidth: removing ? 1.5 : 0.5,
              borderColor: removing ? th.red : th.hairline,
              opacity: removing ? 0.4 : 1,
            }}
          >
            {tag(t('fc.attuale'), th.text3)}
            {current}
            <Pressable
              testID={`${testID}-remove`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: removing }}
              onPress={() => onRemoving(!removing)}
              hitSlop={6}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                marginTop: 8,
                paddingTop: 8,
                borderTopWidth: 0.5,
                borderTopColor: th.hairline,
              }}
            >
              <View
                style={{
                  width: 15,
                  height: 15,
                  borderRadius: 4,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: removing ? th.red : 'transparent',
                  borderWidth: removing ? 0 : 1.2,
                  borderColor: th.text3,
                }}
              >
                {removing ? <SvgXml xml={TICK} width={11} height={11} /> : null}
              </View>
              <Text
                numberOfLines={1}
                style={{
                  flexShrink: 1,
                  color: th.scheme === 'dark' ? '#FF6F68' : '#D70015',
                  fontSize: 11.5,
                  fontWeight: '700',
                }}
              >
                {t('vocab.mi_rimuovi_immagine')}
              </Text>
            </Pressable>
          </View>
        ) : null}
        <Pressable
          testID={`${testID}-open`}
          accessibilityRole="button"
          accessibilityLabel={t('vocab.mi_tocca_per_scegliere')}
          disabled={busy}
          onPress={() => setMenu(true)}
          style={({ pressed }) => ({
            ...box,
            minHeight: current ? undefined : 120,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: picked ? 1.5 : 1,
            borderStyle: picked ? 'solid' : 'dashed',
            borderColor: picked ? rgba(th.blue, 0.4) : th.hairline2,
            backgroundColor: picked ? th.blueSoft : th.surface2,
            transform: [{ scale: pressed ? 0.98 : 1 }],
          })}
        >
          {tag(t('vocab.mi_nuova'), th.blue)}
          {picked ? (
            <Image
              testID={`${testID}-picked`}
              source={{ uri: picked.uri }}
              contentFit="contain"
              accessibilityIgnoresInvertColors
              style={{ width: '100%', height: 96, borderRadius: 9 }}
            />
          ) : (
            <View style={{ alignItems: 'center', gap: 5, paddingVertical: 10 }}>
              <SvgXml xml={CAMERA(th.text3)} width={20} height={20} />
              <Text style={{ color: th.text3, fontSize: 11.5, fontWeight: '700' }}>
                {t('vocab.mi_tocca_per_scegliere')}
              </Text>
            </View>
          )}
        </Pressable>
      </View>
      {note}
      <PhotoMenu
        testID={testID}
        visible={menu}
        onClose={() => setMenu(false)}
        onDismiss={afterMenu.onDismiss}
        items={[
          {
            id: 'library',
            label: t('comune.app_foto_libreria'),
            icon: ICON_LIBRARY,
            onPress: () => afterMenu.run(() => void pick('library')),
          },
          {
            id: 'camera',
            label: t('comune.app_foto_scatta'),
            icon: ICON_CAMERA,
            onPress: () => afterMenu.run(() => void pick('camera')),
          },
        ]}
      />
    </View>
  );
}
