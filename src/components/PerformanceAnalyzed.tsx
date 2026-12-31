// What Lango counted in the period shown on the Progress page. In its own file so that the Progress page and the
// full session report (both loaded on demand) share no module: a shared one would be pulled into the first download.
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T } from './ui';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';

export type Checked = { recordings: number; words: number; grammar: number; fillers: number; vocabulary: number; minutes: number };

const TILES: { key: keyof Checked; label: string; icon: keyof typeof Ionicons.glyphMap; color: string; soft: string }[] = [
  { key: 'words', label: 'Words checked', icon: 'chatbubbles', color: colors.accent, soft: colors.accentSoft },
  { key: 'grammar', label: 'Grammar fixes', icon: 'construct', color: colors.grammar, soft: colors.grammarSoft },
  { key: 'fillers', label: 'Filler words', icon: 'chatbubble-ellipses', color: colors.filler, soft: colors.fillerSoft },
  { key: 'vocabulary', label: 'Better words', icon: 'book', color: colors.vocab, soft: colors.vocabSoft },
  { key: 'recordings', label: 'Recordings', icon: 'mic', color: colors.brand, soft: colors.brandSoft },
  { key: 'minutes', label: 'Minutes spoken', icon: 'time', color: colors.good, soft: colors.goodSoft },
];

export function Analyzed({ checked }: { checked: Checked }) {
  const { t } = useT();
  const narrow = useWindowDimensions().width < 360;
  return (
    <View style={styles.card}>
      <T w="bold" size={16} accessibilityRole="header">{t('What Lango analyzed')}</T>
      <View style={styles.tiles}>
        {TILES.map((x) => (
          <View key={x.key} style={[styles.tile, narrow && { width: '48.5%' }, { backgroundColor: x.soft }]} accessible accessibilityLabel={`${t(x.label)}: ${checked[x.key]}`}>
            <Ionicons name={x.icon} size={17} color={x.color} />
            <T w="extrabold" size={19} style={{ lineHeight: 25 }}>{checked[x.key]}</T>
            <T size={11} color={colors.inkSoft} style={{ textAlign: 'center' }}>{t(x.label)}</T>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, marginTop: 12, ...shadow },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8, marginTop: 12 },
  tile: { width: '31.5%', borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 4, alignItems: 'center', gap: 2 },
});
