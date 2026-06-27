import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { BlurView } from 'expo-blur';
import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import MapView, { Marker, type MapType } from 'react-native-maps';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import type { LocationMapProps, VehicleDevice, VehiclePosition } from './map-types';
import { useTranslation, type I18nKey } from '@/lib/i18n';

const EXPO_CENTER = {
  latitude: 38.7637,
  longitude: -9.0956,
  latitudeDelta: 0.035,
  longitudeDelta: 0.035,
};

const LOCATIONS = [
  {
    id: 'main-hall',
    titleKey: 'map.locations.mainHallTitle',
    descriptionKey: 'map.locations.mainHallDescription',
    coordinate: { latitude: 38.7637, longitude: -9.0956 },
  },
  {
    id: 'networking',
    titleKey: 'map.locations.networkingTitle',
    descriptionKey: 'map.locations.networkingDescription',
    coordinate: { latitude: 38.7682, longitude: -9.1012 },
  },
  {
    id: 'workshops',
    titleKey: 'map.locations.workshopsTitle',
    descriptionKey: 'map.locations.workshopsDescription',
    coordinate: { latitude: 38.7594, longitude: -9.0896 },
  },
] as const satisfies {
  id: string;
  titleKey: I18nKey;
  descriptionKey: I18nKey;
  coordinate: { latitude: number; longitude: number };
}[];

const MAP_LAYERS: { labelKey: I18nKey; mapType: MapType }[] = [
  { labelKey: 'map.layers.standard', mapType: 'standard' },
  { labelKey: 'map.layers.satellite', mapType: 'satellite' },
  { labelKey: 'map.layers.hybrid', mapType: 'hybrid' },
];

const VEHICLE_FOCUS_VERTICAL_OFFSET = 250;
const VEHICLE_FOCUS_ZOOM = 18;

const STATUS_COLORS = {
  online: '#16a34a',
  moving: '#22c55e',
  idle: '#eab308',
  parked: '#f97316',
  offline: '#ef4444',
} as const;

function getVehicleStatus(device: VehicleDevice | undefined, position: VehiclePosition) {
  const isOnline = device?.status === 'online';
  const isMoving = isOnline && typeof position.speed === 'number' && position.speed > 0;
  const ignition = position.attributes?.ignition;

  if (isMoving) {
    return 'moving';
  }

  if (isOnline && ignition) {
    return 'idle';
  }

  if (isOnline) {
    return 'parked';
  }

  return 'offline';
}

export function LocationMap({
  devices = [],
  positions = [],
  selectedVehicleFocusKey = 0,
  selectedVehicleId = null,
}: LocationMapProps) {
  const { t } = useTranslation();
  const mapRef = useRef<MapView>(null);
  const hasFitInitialPositions = useRef(false);
  const positionsRef = useRef(positions);
  const [mapSize, setMapSize] = useState({ height: 0, width: 0 });
  const [mapType, setMapType] = useState<MapType>('standard');
  const [isLayerPickerOpen, setIsLayerPickerOpen] = useState(false);
  const [showsTraffic, setShowsTraffic] = useState(false);
  const [is3D, setIs3D] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const devicesById = new Map(devices.map((device) => [device.id, device]));

  useEffect(() => {
    positionsRef.current = positions;
  }, [positions]);

  const handleMapLayout = (event: LayoutChangeEvent) => {
    const { height, width } = event.nativeEvent.layout;

    setMapSize((currentSize) => {
      if (currentSize.height === height && currentSize.width === width) {
        return currentSize;
      }

      return { height, width };
    });
  };

  const fitVehiclePositions = useCallback((animated = true) => {
    if (positions.length === 0) {
      return;
    }

    mapRef.current?.fitToCoordinates(
      positions.map((position) => ({
        latitude: position.latitude,
        longitude: position.longitude,
      })),
      {
        animated,
        edgePadding: {
          bottom: 170,
          left: 60,
          right: 90,
          top: 130,
        },
      }
    );
  }, [positions]);

  useEffect(() => {
    if (positions.length === 0 || hasFitInitialPositions.current) {
      return;
    }

    hasFitInitialPositions.current = true;
    fitVehiclePositions();
  }, [fitVehiclePositions, positions.length]);

  useEffect(() => {
    if (!selectedVehicleId || selectedVehicleFocusKey === 0) {
      return;
    }

    const selectedPosition = positionsRef.current.find(
      (position) => position.deviceId === selectedVehicleId
    );

    if (!selectedPosition) {
      return;
    }

    let focusTimeout: ReturnType<typeof setTimeout> | undefined;

    mapRef.current?.animateCamera(
      {
        center: {
          latitude: selectedPosition.latitude,
          longitude: selectedPosition.longitude,
        },
        zoom: VEHICLE_FOCUS_ZOOM,
      },
      { duration: 260 }
    );

    if (mapSize.height === 0 || mapSize.width === 0) {
      return undefined;
    }

    focusTimeout = setTimeout(() => {
      const map = mapRef.current;

      if (!map) {
        return;
      }

      map
        .pointForCoordinate({
          latitude: selectedPosition.latitude,
          longitude: selectedPosition.longitude,
        })
        .then((point) =>
          map.coordinateForPoint({
            x: point.x,
            y: Math.min(mapSize.height - 1, point.y + VEHICLE_FOCUS_VERTICAL_OFFSET),
          })
        )
        .then((center) => {
          map.animateCamera(
            {
              center,
              zoom: VEHICLE_FOCUS_ZOOM,
            },
            { duration: 240 }
          );
        })
        .catch(() => {
          // Projection helpers can fail before the native map is ready; the initial center still applies.
        });
    }, 280);

    return () => {
      if (focusTimeout) {
        clearTimeout(focusTimeout);
      }
    };
  }, [mapSize.height, mapSize.width, selectedVehicleFocusKey, selectedVehicleId]);

  const toggle3D = () => {
    const nextIs3D = !is3D;

    setIs3D(nextIs3D);
    mapRef.current?.animateCamera(
      {
        center: {
          latitude: EXPO_CENTER.latitude,
          longitude: EXPO_CENTER.longitude,
        },
        pitch: nextIs3D ? 60 : 0,
        heading: nextIs3D ? 28 : 0,
        zoom: nextIs3D ? 15 : 13,
      },
      { duration: 500 }
    );
  };

  const showCurrentPosition = async () => {
    setIsLocating(true);

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status !== Location.PermissionStatus.GRANTED) {
        return;
      }

      const position = await Location.getCurrentPositionAsync({});

      mapRef.current?.animateToRegion(
        {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        },
        500
      );
    } finally {
      setIsLocating(false);
    }
  };

  return (
    <View style={styles.container}>
      <MapView
        initialCamera={{
          center: {
            latitude: EXPO_CENTER.latitude,
            longitude: EXPO_CENTER.longitude,
          },
          heading: 0,
          pitch: 0,
          zoom: 13,
        }}
        mapType={mapType}
        onLayout={handleMapLayout}
        pitchEnabled
        ref={mapRef}
        showsBuildings
        showsCompass={false}
        showsTraffic={showsTraffic}
        showsUserLocation
        style={styles.map}>
        {LOCATIONS.map((location) => (
          <Marker
            key={location.id}
            coordinate={location.coordinate}
            description={t(location.descriptionKey)}
            title={t(location.titleKey)}
          />
        ))}
        {positions.map((position) => (
          <VehicleMarker
            device={devicesById.get(position.deviceId)}
            key={position.deviceId}
            position={position}
            t={t}
          />
        ))}
      </MapView>

      <View style={styles.controls}>
        <BlurView intensity={72} tint="light" style={styles.controlGroup}>
          <MapButton
            icon="layers"
            isActive={isLayerPickerOpen || mapType !== 'standard'}
            onPress={() => setIsLayerPickerOpen((value) => !value)}
          />
          <View style={styles.divider} />
          <MapButton icon="near-me" isLoading={isLocating} onPress={showCurrentPosition} />
          <View style={styles.divider} />
          <MapButton
            icon="center-focus-strong"
            isDisabled={positions.length === 0}
            onPress={() => fitVehiclePositions()}
          />
        </BlurView>

        <BlurView intensity={72} tint="light" style={styles.singleControl}>
          <MapButton icon="view-in-ar" isActive={is3D} onPress={toggle3D} />
        </BlurView>
      </View>

      {isLayerPickerOpen && (
        <BlurView intensity={78} tint="light" style={styles.layerPicker}>
          {MAP_LAYERS.map((layer, index) => (
            <View key={layer.mapType}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setMapType(layer.mapType);
                  setIsLayerPickerOpen(false);
                }}
                style={({ pressed }) => [
                  styles.layerOption,
                  layer.mapType === mapType && styles.layerOptionActive,
                  pressed && styles.controlButtonPressed,
                ]}>
                <Text
                  style={[
                    styles.layerOptionText,
                    layer.mapType === mapType && styles.layerOptionTextActive,
                  ]}>
                  {t(layer.labelKey)}
                </Text>
                {layer.mapType === mapType && (
                  <MaterialIcons color="#007AFF" name="check" size={20} />
                )}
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

function VehicleMarker({
  device,
  position,
  t,
}: {
  device?: VehicleDevice;
  position: VehiclePosition;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}) {
  const status = getVehicleStatus(device, position);
  const title = device?.name ?? t('vehicles.fallbackName', { id: position.deviceId });
  const speedKmh =
    typeof position.speed === 'number'
      ? t('vehicles.speed', { speed: Math.round(position.speed * 1.852) })
      : undefined;

  return (
    <Marker
      anchor={{ x: 0.5, y: 0.5 }}
      coordinate={{
        latitude: position.latitude,
        longitude: position.longitude,
      }}
      description={speedKmh ?? t(`status.${status}`)}
      title={title}>
      <View style={styles.vehicleMarkerWrap}>
        <View style={styles.vehicleMarkerLabel}>
          <Text numberOfLines={1} style={styles.vehicleMarkerLabelText}>
            {title}
          </Text>
        </View>
        <View
          style={[
            styles.vehicleMarker,
            {
              backgroundColor: STATUS_COLORS[status],
              transform: [{ rotate: `${position.course ?? 0}deg` }],
            },
          ]}>
          <MaterialIcons color="#FFFFFF" name="navigation" size={20} />
        </View>
      </View>
    </Marker>
  );
}

function MapButton({
  icon,
  isActive = false,
  isDisabled = false,
  isLoading = false,
  onPress,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  isActive?: boolean;
  isDisabled?: boolean;
  isLoading?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={isLoading || isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.controlButton,
        isActive && styles.controlButtonActive,
        isDisabled && styles.controlButtonDisabled,
        pressed && styles.controlButtonPressed,
      ]}>
      <MaterialIcons
        color={isActive ? '#FFFFFF' : isDisabled ? '#9BA1A6' : '#11181C'}
        name={isLoading ? 'gps-fixed' : icon}
        size={24}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
    width: '100%',
  },
  map: {
    flex: 1,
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
  controlButtonDisabled: {
    opacity: 0.46,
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
  vehicleMarkerWrap: {
    alignItems: 'center',
  },
  vehicleMarkerLabel: {
    backgroundColor: 'rgba(17, 24, 39, 0.86)',
    borderColor: 'rgba(255, 255, 255, 0.76)',
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 5,
    maxWidth: 132,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  vehicleMarkerLabelText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 15,
  },
  vehicleMarker: {
    alignItems: 'center',
    backgroundColor: '#20AFFF',
    borderColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 2,
    height: 36,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    width: 36,
  },
});
