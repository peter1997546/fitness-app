import { StyleSheet, Text, View } from 'react-native';

export default function Index() {
  return (
    <View style={styles.screen} testID="app-ready">
      <Text style={styles.name}>fitness-app</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    fontSize: 20,
    color: '#111111',
  },
});
