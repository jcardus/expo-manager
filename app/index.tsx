import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';

import { LocationMap } from '@/components/location-map';

export default function Index() {
  return (
    <View style={styles.screen}>
      <StatusBar backgroundColor="transparent" style="light" translucent />
      <LocationMap />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
});
