import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';

/** Under a picture or a recording not on the site yet: uploading, trying again, or waiting for the network. */
export function UploadNote({ testID, failed }: { testID: string; failed: boolean }) {
  const th = useTheme();
  const { t } = useTranslation();
  const { syncInfo } = useApp();
  const key =
    syncInfo?.status === 'offline'
      ? 'comune.app_foto_in_invio'
      : failed
        ? 'comune.app_foto_riprovo'
        : 'comune.app_foto_carico';
  return (
    <Text testID={testID} style={{ color: th.text3, fontSize: 12 }}>
      {t(key)}
    </Text>
  );
}
