import { type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edges } from 'react-native-safe-area-context';

import { colors } from '@/constants/theme';

export function Screen({
  children,
  edges = ['top', 'left', 'right'],
  testID,
}: {
  children: ReactNode;
  edges?: Edges;
  testID?: string;
}) {
  return (
    <SafeAreaView edges={edges} style={styles.safe} testID={testID}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.column}>{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
  },
  column: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 32,
    gap: 16,
  },
});
