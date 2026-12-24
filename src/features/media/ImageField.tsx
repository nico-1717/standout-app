import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import type { MediaTable } from '@/core/media/mediaQueue';
import { pickImage } from '@/core/media/pickImage';
import { useTheme } from '@/core/theme/ThemeProvider';
import { UploadNote } from '@/features/media/UploadNote';
import { CardImage } from '@/features/flashcards/CardImage';
import { useAfterClose } from '@/ui/useAfterClose';

import { ICON_CAMERA, ICON_LIBRARY, ICON_TRASH, PhotoMenu } from './PhotoMenu';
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
      {pending ? <UploadNote testID={`${testID}-waiting`} failed={pending.failed} /> : null}
      <PhotoMenu
        testID={testID}
        visible={menu}
        onClose={() => setMenu(false)}
        onDismiss={afterMenu.onDismiss}
        items={[
          {
            id: 'library',
            label: hasImage ? t('vocab.mi_sostituisci') : t('comune.app_foto_libreria'),
            icon: ICON_LIBRARY,
            onPress: () => afterMenu.run(() => void pick('library')),
          },
          {
            id: 'camera',
            label: t('comune.app_foto_scatta'),
            icon: ICON_CAMERA,
            onPress: () => afterMenu.run(() => void pick('camera')),
          },
          ...(hasImage
            ? [
                {
                  id: 'remove',
                  label: t('vocab.mi_rimuovi_immagine'),
                  icon: ICON_TRASH,
                  onPress: remove,
                  color: th.red,
                },
              ]
            : []),
        ]}
      />
    </View>
  );
}

const PENCIL =
  '<svg viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>';
