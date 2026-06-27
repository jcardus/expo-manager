import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { BlurView } from 'expo-blur';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LocationMapProps } from './map-types';
import { useTranslation, type I18nKey } from '@/lib/i18n';

const MAP_LAYERS = [
  { labelKey: 'map.layers.standard', layer: 'mapnik' },
  { labelKey: 'map.layers.cycle', layer: 'cyclemap' },
  { labelKey: 'map.layers.transport', layer: 'transportmap' },
  { labelKey: 'map.layers.humanitarian', layer: 'hot' },
] as const satisfies { labelKey: I18nKey; layer: string }[];

export function LocationMap({ positions = [] }: LocationMapProps) {
  const { t } = useTranslation();
  const [layerIndex, setLayerIndex] = useState(0);
  const [isLayerPickerOpen, setIsLayerPickerOpen] = useState(false);
  const [showsTraffic, setShowsTraffic] = useState(false);
  const [is3D, setIs3D] = useState(false);

  const mapUrl = useMemo(
    () => {
      const fallbackPosition = positions[0];
      const latitude = fallbackPosition?.latitude ?? 38.7637;
      const longitude = fallbackPosition?.longitude ?? -9.0956;
      const delta = fallbackPosition ? 0.018 : 0.042;

      return `https://www.openstreetmap.org/export/embed.html?bbox=${longitude - delta}%2C${latitude - delta}%2C${longitude + delta}%2C${latitude + delta}&layer=${MAP_LAYERS[layerIndex].layer}&marker=${latitude}%2C${longitude}`;
    },
    [positions, layerIndex]
  );

  const showCurrentPosition = () => {
    navigator.geolocation?.getCurrentPosition((position) => {
      window.open(
        `https://www.openstreetmap.org/#map=16/${position.coords.latitude}/${position.coords.longitude}`,
        '_blank',
        'noopener,noreferrer'
      );
    });
  };

  return (
    <View style={[styles.container, is3D && styles.container3D]}>
      <iframe
        src={mapUrl}
        style={styles.iframe}
        title={t('map.title')}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
      />
      <View style={styles.controls}>
        <BlurView intensity={72} tint="light" style={styles.controlGroup}>
          <MapButton
            icon="layers"
            isActive={isLayerPickerOpen || layerIndex > 0}
            onPress={() => setIsLayerPickerOpen((value) => !value)}
          />
          <View style={styles.divider} />
          <MapButton icon="near-me" onPress={showCurrentPosition} />
        </BlurView>

        <BlurView intensity={72} tint="light" style={styles.singleControl}>
          <MapButton icon="view-in-ar" isActive={is3D} onPress={() => setIs3D((value) => !value)} />
        </BlurView>
      </View>

      {isLayerPickerOpen && (
        <BlurView intensity={78} tint="light" style={styles.layerPicker}>
          {MAP_LAYERS.map((layer, index) => (
            <View key={layer.layer}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setLayerIndex(index);
                  setIsLayerPickerOpen(false);
                }}
                style={({ pressed }) => [
                  styles.layerOption,
                  index === layerIndex && styles.layerOptionActive,
                  pressed && styles.controlButtonPressed,
                ]}>
                <Text
                  style={[
                    styles.layerOptionText,
                    index === layerIndex && styles.layerOptionTextActive,
                  ]}>
                  {t(layer.labelKey)}
                </Text>
                {index === layerIndex && <MaterialIcons color="#007AFF" name="check" size={20} />}
              </Pressable>
              {index < MAP_LAYERS.length - 1 && <View style={styles.layerDivider} />}
            </View>
          ))}
          <View style={styles.layerDivider} />
          <Pressable
            accessibilityRole="button"
            onPress={() => setShowsTraffic((value) => !value)}
            style={({ pressed }) => [
              styles.layerOption,
              showsTraffic && styles.layerOptionActive,
              pressed && styles.controlButtonPressed,
            ]}>
            <Text style={[styles.layerOptionText, showsTraffic && styles.layerOptionTextActive]}>
              {t('map.layers.traffic')}
            </Text>
            {showsTraffic && <MaterialIcons color="#007AFF" name="check" size={20} />}
          </Pressable>
        </BlurView>
      )}
    </View>
  );
}

function MapButton({
  icon,
  isActive = false,
  onPress,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  isActive?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.controlButton,
        isActive && styles.controlButtonActive,
        pressed && styles.controlButtonPressed,
      ]}>
      <MaterialIcons color={isActive ? '#FFFFFF' : '#11181C'} name={icon} size={24} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
    width: '100%',
  },
  container3D: {
    transform: [{ perspective: 900 }, { rotateX: '8deg' }, { scale: 1.04 }],
  },
  iframe: {
    borderWidth: 0,
    height: '100%',
    width: '100%',
  },
  controls: {
    gap: 12,
    position: 'absolute',
    right: 14,
    top: 64,
  },
  controlGroup: {
    backgroundColor: 'rgba(248, 248, 248, 0.72)',
    borderColor: 'rgba(60, 60, 67, 0.2)',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
  },
  singleControl: {
    backgroundColor: 'rgba(248, 248, 248, 0.72)',
    borderColor: 'rgba(60, 60, 67, 0.2)',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
  },
  divider: {
    backgroundColor: 'rgba(60, 60, 67, 0.2)',
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 8,
  },
  controlButton: {
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderRadius: 0,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  controlButtonActive: {
    backgroundColor: '#007AFF',
  },
  controlButtonPressed: {
    opacity: 0.72,
  },
  layerPicker: {
    backgroundColor: 'rgba(248, 248, 248, 0.78)',
    borderColor: 'rgba(60, 60, 67, 0.2)',
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 178,
    overflow: 'hidden',
    position: 'absolute',
    right: 70,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    top: 64,
  },
  layerOption: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: 14,
  },
  layerOptionActive: {
    backgroundColor: 'rgba(0, 122, 255, 0.1)',
  },
  layerOptionText: {
    color: '#11181C',
    fontSize: 16,
    fontWeight: '500',
  },
  layerOptionTextActive: {
    color: '#007AFF',
    fontWeight: '700',
  },
  layerDivider: {
    backgroundColor: 'rgba(60, 60, 67, 0.16)',
    height: StyleSheet.hairlineWidth,
    marginLeft: 14,
  },
});
