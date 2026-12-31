// Score rings with their numbers beside them (a session's page), and how much Lango looked at to get the
// numbers on My performance. Every number is counted from the learner's own recordings; a measure with
// nothing to go on shows an empty ring and a dash.
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { T } from './ui';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';

export type Ring = { key: string; title: string; color: string; value: number | null; change: number | null };


export function Rings({ rings, children }: { rings: Ring[]; children?: React.ReactNode }) {
  const { t } = useT();
  // Smaller rings on a narrow phone, so the names beside them are never cut.
  const narrow = useWindowDimensions().width < 380;
  const SIZE = narrow ? 120 : 148;
  const STROKE = narrow ? 11 : 13;
  const STEP = narrow ? 13 : 16;
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={{ width: SIZE, height: SIZE, flexShrink: 0 }} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Svg width={SIZE} height={SIZE} style={{ transform: [{ rotate: '-90deg' }] }}>
            {rings.map((r, i) => {
              const radiusOf = SIZE / 2 - STROKE / 2 - i * STEP;
              const around = 2 * Math.PI * radiusOf;
              const part = r.value == null ? 0 : Math.max(0.02, Math.min(1, r.value / 10));
              return [
                <Circle key={`${r.key}-t`} cx={SIZE / 2} cy={SIZE / 2} r={radiusOf} stroke={r.color} strokeOpacity={0.15} strokeWidth={STROKE} fill="none" />,
                part ? <Circle key={r.key} cx={SIZE / 2} cy={SIZE / 2} r={radiusOf} stroke={r.color} strokeWidth={STROKE} fill="none" strokeLinecap="round" strokeDasharray={`${around} ${around}`} strokeDashoffset={around * (1 - part)} /> : null,
              ];
            })}
          </Svg>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          {rings.map((r) => (
            <View key={r.key} accessible accessibilityLabel={`${t(r.title)}: ${r.value ?? '-'} ${t('out of 10')}`} style={styles.legend}>
              <View style={[styles.dot, { backgroundColor: r.color }]} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="medium" size={12} color={colors.inkSoft} numberOfLines={1}>{t(r.title)}</T>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 5 }}>
                  <T w="extrabold" size={19} color={r.color} style={{ lineHeight: 24 }}>{r.value == null ? '-' : r.value}</T>
                  <T size={11} color={colors.inkFaint}>/10</T>
                  {r.change ? <T w="bold" size={11} color={r.change > 0 ? colors.good : colors.grammar}>{`${r.change > 0 ? '▲' : '▼'} ${Math.abs(r.change)}`}</T> : null}
                </View>
              </View>
            </View>
          ))}
        </View>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, marginTop: 12, ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
