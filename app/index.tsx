import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { BlurView } from 'expo-blur';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LocationMap } from '@/components/location-map';

type AppTab = 'vehicles' | 'settings';

const TABS: { key: AppTab; label: string; icon: keyof typeof MaterialIcons.glyphMap }[] = [
  { key: 'vehicles', label: 'Vehicles', icon: 'directions-car' },
  { key: 'settings', label: 'Settings', icon: 'settings' },
];

const COLLAPSED_HEIGHT = 86;
const EXPANDED_HEIGHT = 318;
const SHEET_RANGE = EXPANDED_HEIGHT - COLLAPSED_HEIGHT;

function clamp(value: number) {
  return Math.min(Math.max(value, 0), 1);
}

export default function Index() {
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<AppTab>('vehicles');
  const sheetProgress = useRef(new Animated.Value(0)).current;
  const sheetProgressValue = useRef(0);
  const gestureStartValue = useRef(0);

  useEffect(() => {
    const listenerId = sheetProgress.addListener(({ value }) => {
      sheetProgressValue.current = value;
    });

    return () => {
      sheetProgress.removeListener(listenerId);
    };
  }, [sheetProgress]);

  const animateSheet = (toValue: number) => {
    Animated.spring(sheetProgress, {
      damping: 24,
      mass: 0.8,
      stiffness: 220,
      toValue,
      useNativeDriver: false,
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gestureState) => Math.abs(gestureState.dy) > 3,
      onPanResponderGrant: () => {
        sheetProgress.stopAnimation((value) => {
          sheetProgressValue.current = value;
          gestureStartValue.current = value;
        });
      },
      onPanResponderMove: (_, gestureState) => {
        sheetProgress.setValue(clamp(gestureStartValue.current - gestureState.dy / SHEET_RANGE));
      },
      onPanResponderRelease: (_, gestureState) => {
        const nextValue =
          sheetProgressValue.current > 0.42 || gestureState.vy < -0.28 || gestureState.dy < -42
            ? 1
            : 0;

        if (gestureState.vy > 0.28 || gestureState.dy > 42) {
          animateSheet(0);
          return;
        }

        animateSheet(nextValue);
      },
    })
  ).current;

  const sheetHeight = sheetProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [COLLAPSED_HEIGHT, EXPANDED_HEIGHT],
  });

  const horizontalInset = sheetProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [40, 12],
  });

  const sheetRadius = sheetProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [44, 34],
  });

  return (
    <View style={styles.screen}>
      <StatusBar backgroundColor="transparent" style="light" translucent />
      <LocationMap />
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.bottomSheet,
          {
            borderRadius: sheetRadius,
            bottom: Math.max(insets.bottom, 18),
            height: sheetHeight,
            left: horizontalInset,
            right: horizontalInset,
          },
        ]}>
        <BlurView intensity={46} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={styles.dragZone} />
        <View style={styles.grabber} />
        <View style={styles.tabRow}>
          {TABS.map((tab) => (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === tab.key }}
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              style={({ pressed }) => [styles.tabItem, pressed && styles.tabItemPressed]}>
              <MaterialIcons
                color={activeTab === tab.key ? '#20AFFF' : '#D8DCEA'}
                name={tab.icon}
                size={27}
              />
              <Text style={[styles.tabLabel, activeTab === tab.key && styles.tabLabelActive]}>
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  bottomSheet: {
    backgroundColor: 'rgba(15, 27, 62, 0.48)',
    borderColor: 'rgba(104, 139, 224, 0.28)',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    position: 'absolute',
    shadowColor: '#001437',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
  },
  grabber: {
    alignSelf: 'center',
    backgroundColor: 'rgba(205, 212, 235, 0.38)',
    borderRadius: 3,
    height: 5,
    position: 'absolute',
    top: 9,
    width: 54,
    zIndex: 2,
  },
  dragZone: {
    height: 40,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 1,
  },
  tabRow: {
    bottom: 10,
    flexDirection: 'row',
    minHeight: 55,
    position: 'absolute',
    width: '100%',
  },
  tabItem: {
    alignItems: 'center',
    flex: 1,
    gap: 3,
    justifyContent: 'center',
    minWidth: 0,
  },
  tabItemPressed: {
    opacity: 0.62,
  },
  tabLabel: {
    color: '#D8DCEA',
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 15,
  },
  tabLabelActive: {
    color: '#20AFFF',
    fontWeight: '700',
  },
});
