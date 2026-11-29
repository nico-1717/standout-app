import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { FLAG_SVGS } from './flagSvgs';
import { langEntry } from './langs';

/** La bandiera di una lingua, sempre tonda (.flag del sito): `ring` è il colore dell'anello che la stacca dal fondo. */
export function Flag({
  lang,
  size,
  ring,
  shadow,
  testID,
}: {
  lang: string;
  size: number;
  ring?: string;
  shadow?: boolean;
  testID?: string;
}) {
  const code = langEntry(lang)?.flag ?? 'xx';
  const xml = FLAG_SVGS[code] ?? FLAG_SVGS.xx ?? '';
  const r = ring ? 2.5 : 0;
  return (
    <View
      testID={testID}
      style={{
        width: size + r * 2,
        height: size + r * 2,
        borderRadius: (size + r * 2) / 2,
        padding: r,
        backgroundColor: ring ?? 'transparent',
        boxShadow: shadow ? '0 4px 10px -4px rgba(0,0,0,.3)' : undefined,
      }}
    >
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}>
        {xml ? <SvgXml xml={xml} width={size} height={size} /> : null}
      </View>
    </View>
  );
}
