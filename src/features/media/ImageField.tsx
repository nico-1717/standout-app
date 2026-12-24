import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import type { MediaTable } from '@/core/media/mediaQueue';
import { pickImage } from '@/core/media/pickImage';
import { useTheme } from '@/core/theme/ThemeProvider';
import { CardImage } from '@/features/flashcards/CardImage';
import { useAfterClose } from '@/ui/useAfterClose';

import { PrivateImage } from './PrivateImage';

/**
 * Un campo «immagine» di una riga sincronizzata: si vede quella attuale, si sceglie dalla libreria o si scatta una foto,
 * si toglie — come su Instagram: un tasto con l'icona (o la matita sulla foto) apre una scheda con le scelte. La scelta resta subito sul telefono (già ridotta) e parte verso il sito appena c'è rete: finché non è
 * partita si vede la foto locale. Si usa solo su righe che esistono già (il sito vuole la riga prima del file).
 */
export function ImageField({
  table,
  uuid,
  slot,
  name,
  label,
  folder = 'card',
  testID,
}: {
  table: MediaTable;
  uuid: string;
  slot: string;
  /** il nome del file che la riga ha adesso */
  name: string | null | undefined;
  label: string;
  folder?: 'card' | 'example' | 'vocab' | 'private';
  testID: string;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const { services, changed } = useApp();
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const afterMenu = useAfterClose();
  if (!services) return null;

  const pending = services.media.pending(table, uuid, slot);
  const removed = pending?.op === 'delete';
  const localUri = pending?.op === 'put' ? pending.uri : null;
  const hasImage = !removed && (!!localUri || !!name);

  const pick = async (source: 'library' | 'camera') => {
    if (busy) return;
    setBusy(true);
    try {
      const file = await pickImage(source);
      if (!file) return;
      services.media.putFile(table, uuid, slot, file.uri, file.mime);
      services.scheduler.trigger(0);
      changed();
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    services.media.removeFile(table, uuid, slot);
    services.scheduler.trigger(0);
    changed();
  };

  const item = (id: string, text: string, icon: string, onPress: () => void, color = th.text) => (
    <Pressable
      key={id}
      testID={`${testID}-${id}`}
      accessibilityRole="button"
      disabled={busy}
      onPress={() => {
        setMenu(false);
        onPress();
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
        paddingVertical: 15,
        paddingHorizontal: 20,
        backgroundColor: pressed ? th.surface2 : 'transparent',
      })}
    >
      <SvgXml xml={icon.replace(/COLOR/g, color)} width={24} height={24} />
      <Text style={{ color, fontSize: 17 }}>{text}</Text>
    </Pressable>
  );

  return (
    <View testID={testID} style={{ gap: 8 }}>
      {hasImage ? (
        // the picture, with the round pencil in its corner (as on Instagram): it opens the choices
        <View>
          {localUri ? (
            <Image
              testID={`${testID}-local`}
              source={{ uri: localUri }}
              contentFit="contain"
              accessibilityIgnoresInvertColors
              style={{ width: '100%', height: 200, borderRadius: 14 }}
            />
          ) : folder === 'private' ? (
            <PrivateImage testID={`${testID}-remote`} uuid={uuid} name={name} />
          ) : (
            <CardImage testID={`${testID}-remote`} name={name} folder={folder} />
          )}
          <Pressable
            testID={`${testID}-open`}
            accessibilityRole="button"
            accessibilityLabel={label}
            disabled={busy}
            onPress={() => setMenu(true)}
            hitSlop={6}
            style={{
              position: 'absolute',
              right: 10,
              bottom: 10,
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(12,12,14,0.82)',
            }}
          >
            <SvgXml xml={PENCIL} width={18} height={18} />
          </Pressable>
        </View>
      ) : (
        // no picture yet: one quiet button with a photo icon
        <Pressable
          testID={`${testID}-open`}
          accessibilityRole="button"
          accessibilityLabel={label}
          disabled={busy}
          onPress={() => setMenu(true)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            alignSelf: 'flex-start',
            gap: 10,
            paddingVertical: 11,
            paddingHorizontal: 16,
            borderRadius: 14,
            backgroundColor: pressed ? th.hairline : th.surface2,
          })}
        >
          <SvgXml xml={ICON_LIBRARY.replace(/COLOR/g, th.text2)} width={20} height={20} />
          <Text style={{ color: th.text, fontSize: 15, fontWeight: '600' }}>{label}</Text>
        </Pressable>
      )}
      {pending ? (
        <Text testID={`${testID}-waiting`} style={{ color: th.text3, fontSize: 12 }}>
          {t('comune.app_foto_in_invio')}
        </Text>
      ) : null}
      {/* the choices: a floating card with an icon on every row, delete in red (as on Instagram) */}
      <Modal
        visible={menu}
        transparent
        animationType="fade"
        onRequestClose={() => setMenu(false)}
        onDismiss={afterMenu.onDismiss}
      >
        <Pressable
          testID={`${testID}-menu-close`}
          accessibilityRole="button"
          accessibilityLabel={t('comune.chiudi')}
          onPress={() => setMenu(false)}
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.5)',
            justifyContent: 'flex-end',
            alignItems: 'center',
            paddingBottom: 60,
            paddingHorizontal: 24,
          }}
        >
          <View
            testID={`${testID}-menu`}
            style={{
              width: '100%',
              maxWidth: 340,
              borderRadius: 22,
              overflow: 'hidden',
              paddingVertical: 6,
              backgroundColor: th.scheme === 'dark' ? '#3A3A3C' : '#FFFFFF',
              shadowColor: '#000',
              shadowOpacity: 0.3,
              shadowRadius: 20,
              shadowOffset: { width: 0, height: 8 },
            }}
          >
            {item(
              'library',
              hasImage ? t('vocab.mi_sostituisci') : t('comune.app_foto_libreria'),
              ICON_LIBRARY,
              () => afterMenu.run(() => void pick('library')),
            )}
            {item('camera', t('comune.app_foto_scatta'), ICON_CAMERA, () =>
              afterMenu.run(() => void pick('camera')),
            )}
            {hasImage
              ? item('remove', t('vocab.mi_rimuovi_immagine'), ICON_TRASH, remove, th.red)
              : null}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const ICON_LIBRARY =
  '<svg viewBox="0 0 24 24" fill="none" stroke="COLOR" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="m21 15-4.5-4.5L5 21"/></svg>';
const ICON_CAMERA =
  '<svg viewBox="0 0 24 24" fill="none" stroke="COLOR" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0 1 20 8.5v9A2.5 2.5 0 0 1 17.5 20h-11A2.5 2.5 0 0 1 4 17.5Z"/><circle cx="12" cy="13" r="3.6"/></svg>';
const ICON_TRASH =
  '<svg viewBox="0 0 24 24" fill="none" stroke="COLOR" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2m2 0-1 13a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 7"/></svg>';
const PENCIL =
  '<svg viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>';
