import { type ColorValue, StyleSheet, View } from 'react-native';

export function TodayTabIcon({ color }: { color: ColorValue }) {
  return (
    <View style={[styles.frame, { borderColor: color }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
    </View>
  );
}

export function WeekTabIcon({ color }: { color: ColorValue }) {
  return (
    <View style={styles.lines}>
      <View style={[styles.line, { backgroundColor: color }]} />
      <View style={[styles.line, { backgroundColor: color }]} />
      <View style={[styles.line, styles.lineShort, { backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: 18,
    height: 18,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  lines: {
    width: 18,
    height: 18,
    justifyContent: 'center',
    gap: 3,
  },
  line: {
    height: 2,
    borderRadius: 1,
    width: 18,
  },
  lineShort: {
    width: 12,
  },
});
