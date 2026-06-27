import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { BlurView } from 'expo-blur';
import * as SecureStore from 'expo-secure-store';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LocationMap } from '@/components/location-map';
import type { VehicleDevice, VehiclePosition } from '@/components/map-types';
import { useTranslation } from '@/lib/i18n';

type AppTab = 'vehicles' | 'settings';
type NativeWebSocketConstructor = new (
  url: string,
  protocols?: string | string[] | null,
  options?: { headers: Record<string, string> } | null
) => WebSocket;

const TABS: { key: AppTab; labelKey: 'tabs.vehicles' | 'tabs.settings'; icon: keyof typeof MaterialIcons.glyphMap }[] = [
  { key: 'vehicles', labelKey: 'tabs.vehicles', icon: 'directions-car' },
  { key: 'settings', labelKey: 'tabs.settings', icon: 'settings' },
];

const COLLAPSED_HEIGHT = 86;
const MAX_EXPANDED_HEIGHT = 560;
const SESSION_COOKIE_KEY = 'traccar_session_cookie';

type AuthStep = 'checking' | 'login' | 'authenticated';

function clamp(value: number) {
  return Math.min(Math.max(value, 0), 1);
}

function normalizeServerUrl(value: string) {
  const trimmedValue = value.trim().replace(/\/+$/, '');

  if (!trimmedValue) {
    return '';
  }

  if (/^https?:\/\//i.test(trimmedValue)) {
    return trimmedValue;
  }

  return `https://${trimmedValue}`;
}

function toSocketUrl(serverUrl: string) {
  return `${serverUrl.replace(/^http/i, 'ws')}/api/socket`;
}

function cookieHeaderFromSetCookie(setCookie: string | null) {
  if (!setCookie) {
    return '';
  }

  const cookiesByName = new Map<string, string>();

  Array.from(setCookie.matchAll(/(?:^|,\s*)([^=;,\s]+)=([^;,\s]*)/g)).forEach((match) => {
    cookiesByName.set(match[1], `${match[1]}=${match[2]}`);
  });

  return Array.from(cookiesByName.values()).join('; ');
}

function normalizeCookieHeader(cookieHeader: string) {
  const cookiesByName = new Map<string, string>();

  Array.from(cookieHeader.matchAll(/(?:^|;\s*)([^=;,\s]+)=([^;,\s]*)/g)).forEach((match) => {
    cookiesByName.set(match[1], `${match[1]}=${match[2]}`);
  });

  return Array.from(cookiesByName.values()).join('; ');
}

async function readStoredSessionCookie() {
  try {
    const isAvailable = await SecureStore.isAvailableAsync();

    if (!isAvailable) {
      return null;
    }

    const storedCookie = await SecureStore.getItemAsync(SESSION_COOKIE_KEY);

    return storedCookie ? normalizeCookieHeader(storedCookie) : null;
  } catch {
    return null;
  }
}

async function saveSessionCookie(cookieHeader: string) {
  try {
    const isAvailable = await SecureStore.isAvailableAsync();

    if (!isAvailable) {
      return;
    }

    await SecureStore.setItemAsync(SESSION_COOKIE_KEY, normalizeCookieHeader(cookieHeader), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED,
    });
  } catch {
    // A failed secure-store write should not block an otherwise valid login.
  }
}

async function clearStoredSessionCookie() {
  try {
    const isAvailable = await SecureStore.isAvailableAsync();

    if (!isAvailable) {
      return;
    }

    await SecureStore.deleteItemAsync(SESSION_COOKIE_KEY);
  } catch {
    // Nothing useful to surface; the next failed restore will fall back to login.
  }
}

const STATUS_COLORS = {
  moving: '#22c55e',
  idle: '#eab308',
  parked: '#f97316',
  offline: '#ef4444',
} as const;

function getVehicleStatus(device: VehicleDevice, position?: VehiclePosition) {
  const isOnline = device.status === 'online';
  const isMoving = isOnline && typeof position?.speed === 'number' && position.speed > 0;
  const ignition = position?.attributes?.ignition;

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

export default function Index() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const bottomInset = Math.max(insets.bottom, 18);
  const availableSheetHeight = windowHeight - insets.top - bottomInset - 22;
  const expandedSheetHeight = Math.min(
    MAX_EXPANDED_HEIGHT,
    Math.max(COLLAPSED_HEIGHT + 160, availableSheetHeight)
  );
  const [activeTab, setActiveTab] = useState<AppTab>('vehicles');
  const [authStep, setAuthStep] = useState<AuthStep>('checking');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [devices, setDevices] = useState<VehicleDevice[]>([]);
  const [positions, setPositions] = useState<VehiclePosition[]>([]);
  const [restoredSessionCookie, setRestoredSessionCookie] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);
  const [selectedVehicleFocusKey, setSelectedVehicleFocusKey] = useState(0);
  const socketRef = useRef<WebSocket | null>(null);
  const configuredServerUrl = normalizeServerUrl(process.env.EXPO_PUBLIC_TRACCAR_SERVER_URL ?? '');
  const positionsByDevice = new Map(positions.map((position) => [position.deviceId, position]));
  const sortedDevices = [...devices].sort((first, second) =>
    (first.name ?? `Vehicle ${first.id}`).localeCompare(second.name ?? `Vehicle ${second.id}`)
  );
  const sheetRange = expandedSheetHeight - COLLAPSED_HEIGHT;
  const sheetProgress = useRef(new Animated.Value(0)).current;
  const sheetProgressValue = useRef(0);
  const gestureStartValue = useRef(0);
  const sheetRangeRef = useRef(sheetRange);
  sheetRangeRef.current = sheetRange;

  const focusVehicle = (deviceId: number) => {
    setSelectedVehicleId(deviceId);
    setSelectedVehicleFocusKey((value) => value + 1);
  };

  const loadFleetData = useCallback(
    async (cookieHeader?: string) => {
      const requestOptions = cookieHeader
        ? {
            headers: {
              Cookie: cookieHeader,
            },
          }
        : { credentials: 'include' as const };

      const [devicesResponse, positionsResponse] = await Promise.all([
        fetch(`${configuredServerUrl}/api/devices`, requestOptions),
        fetch(`${configuredServerUrl}/api/positions`, requestOptions),
      ]);

      if (devicesResponse.ok) {
        setDevices(await devicesResponse.json());
      }

      if (positionsResponse.ok) {
        setPositions(await positionsResponse.json());
      }
    },
    [configuredServerUrl]
  );

  useEffect(() => {
    const listenerId = sheetProgress.addListener(({ value }) => {
      sheetProgressValue.current = value;
    });

    return () => {
      sheetProgress.removeListener(listenerId);
    };
  }, [sheetProgress]);

  useEffect(() => {
    if (authStep !== 'authenticated' || !configuredServerUrl) {
      return;
    }

    const NativeWebSocket = WebSocket as unknown as NativeWebSocketConstructor;
    const socket = new NativeWebSocket(
      toSocketUrl(configuredServerUrl),
      null,
      restoredSessionCookie
        ? {
            headers: {
              Cookie: restoredSessionCookie,
            },
          }
        : undefined
    );
    socketRef.current = socket;

    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        const nextDevices = Array.isArray(message.devices) ? message.devices : [];
        const nextPositions = Array.isArray(message.positions) ? message.positions : [];

        if (nextDevices.length > 0) {
          setDevices((currentDevices) => {
            const devicesById = new Map(currentDevices.map((device) => [device.id, device]));

            nextDevices.forEach((device: VehicleDevice) => {
              if (typeof device.id === 'number') {
                devicesById.set(device.id, { ...devicesById.get(device.id), ...device });
              }
            });

            return Array.from(devicesById.values());
          });
        }

        if (nextPositions.length === 0) {
          return;
        }

        setPositions((currentPositions) => {
          const positionsByDevice = new Map(
            currentPositions.map((position) => [position.deviceId, position])
          );

          nextPositions.forEach((position: VehiclePosition) => {
            if (
              typeof position.deviceId === 'number' &&
              typeof position.latitude === 'number' &&
              typeof position.longitude === 'number'
            ) {
              positionsByDevice.set(position.deviceId, position);
            }
          });

          return Array.from(positionsByDevice.values()).sort((first, second) => {
            const firstTime = first.fixTime ? Date.parse(first.fixTime) : 0;
            const secondTime = second.fixTime ? Date.parse(second.fixTime) : 0;

            return secondTime - firstTime;
          });
        });
      } catch {
        // Ignore websocket keepalive or malformed messages.
      }
    };

    socket.onerror = () => {
      setAuthError(t('auth.websocketFailed'));
    };

    return () => {
      socket.close();

      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
  }, [authStep, configuredServerUrl, restoredSessionCookie, t]);

  useEffect(() => {
    let isMounted = true;

    const restoreSession = async () => {
      if (!configuredServerUrl) {
        setAuthStep('login');
        return;
      }

      const storedCookie = await readStoredSessionCookie();

      if (!isMounted) {
        return;
      }

      if (!storedCookie) {
        setAuthStep('login');
        return;
      }

      try {
        const response = await fetch(`${configuredServerUrl}/api/session`, {
          headers: {
            Cookie: storedCookie,
          },
        });

        if (!response.ok) {
          throw new Error('Stored Traccar session expired.');
        }

        const nextCookie = cookieHeaderFromSetCookie(response.headers.get('set-cookie'));
        const activeCookie = nextCookie || storedCookie;

        if (nextCookie) {
          await saveSessionCookie(nextCookie);
        }

        if (!isMounted) {
          return;
        }

        setRestoredSessionCookie(activeCookie);
        await loadFleetData(activeCookie);

        if (isMounted) {
          setAuthError('');
          setAuthStep('authenticated');
        }
      } catch {
        await clearStoredSessionCookie();

        if (isMounted) {
          setRestoredSessionCookie('');
          setAuthStep('login');
        }
      }
    };

    restoreSession();

    return () => {
      isMounted = false;
    };
  }, [configuredServerUrl, loadFleetData]);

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
        sheetProgress.setValue(
          clamp(gestureStartValue.current - gestureState.dy / sheetRangeRef.current)
        );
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
    outputRange: [COLLAPSED_HEIGHT, expandedSheetHeight],
  });

  const horizontalInset = sheetProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [40, 12],
  });

  const sheetRadius = sheetProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [44, 34],
  });

  const login = async () => {
    if (!configuredServerUrl) {
      setAuthError(t('auth.missingServer'));
      return;
    }

    if (!email.trim() || !password) {
      setAuthError(t('auth.enterCredentials'));
      return;
    }

    setIsAuthenticating(true);
    setAuthError('');

    try {
      const body = new URLSearchParams({
        email: email.trim(),
        password,
      });

      const response = await fetch(`${configuredServerUrl}/api/session`, {
        body: body.toString(),
        credentials: 'include',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error(t('auth.invalidCredentials'));
      }

      const nextCookie = cookieHeaderFromSetCookie(response.headers.get('set-cookie'));

      if (!nextCookie) {
        throw new Error(t('auth.missingSessionCookie'));
      }

      await response.json();
      await saveSessionCookie(nextCookie);

      setRestoredSessionCookie('');
      await loadFleetData();

      setAuthStep('authenticated');
      setPassword('');
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : t('auth.unableToConnect'));
    } finally {
      setIsAuthenticating(false);
    }
  };

  return (
    <View style={styles.screen}>
      <StatusBar backgroundColor="transparent" style="light" translucent />
      <LocationMap
        devices={devices}
        positions={positions}
        selectedVehicleFocusKey={selectedVehicleFocusKey}
        selectedVehicleId={selectedVehicleId}
      />
      {authStep !== 'authenticated' && (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.authOverlay}>
          <BlurView intensity={58} tint="dark" style={styles.authCard}>
            {authStep === 'checking' ? (
              <View style={styles.authChecking}>
                <ActivityIndicator color="#FFFFFF" />
                <Text style={styles.authSubtitle}>{t('auth.restoreSession')}</Text>
              </View>
            ) : (
              <>
                <Text style={styles.authTitle}>{t('auth.login')}</Text>
                <TextInput
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  keyboardType="email-address"
                  onChangeText={setEmail}
                  placeholder={t('auth.email')}
                  placeholderTextColor="rgba(216, 220, 234, 0.52)"
                  returnKeyType="next"
                  style={styles.authInput}
                  textContentType="username"
                  value={email}
                />
                <TextInput
                  onChangeText={setPassword}
                  onSubmitEditing={login}
                  placeholder={t('auth.password')}
                  placeholderTextColor="rgba(216, 220, 234, 0.52)"
                  returnKeyType="go"
                  secureTextEntry
                  style={styles.authInput}
                  textContentType="password"
                  value={password}
                />
                {authError ? <Text style={styles.authError}>{authError}</Text> : null}
                <Pressable
                  accessibilityRole="button"
                  disabled={isAuthenticating}
                  onPress={login}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    pressed && styles.buttonPressed,
                  ]}>
                  {isAuthenticating ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryButtonText}>{t('auth.login')}</Text>
                  )}
                </Pressable>
              </>
            )}
          </BlurView>
        </KeyboardAvoidingView>
      )}
      <Animated.View
        style={[
          styles.bottomSheet,
          {
            borderRadius: sheetRadius,
            bottom: bottomInset,
            height: sheetHeight,
            left: horizontalInset,
            right: horizontalInset,
          },
        ]}>
        <BlurView intensity={46} tint="dark" style={StyleSheet.absoluteFill} />
        <View {...panResponder.panHandlers} style={styles.dragZone}>
          <View style={styles.grabber} />
        </View>
        {activeTab === 'vehicles' && (
          <View style={styles.sheetContent}>
            <Text style={styles.sheetSectionTitle}>{t('vehicles.title')}</Text>
            <ScrollView
              contentContainerStyle={styles.deviceListContent}
              showsVerticalScrollIndicator={false}>
              {sortedDevices.length > 0 ? (
                sortedDevices.map((device) => {
                  const position = positionsByDevice.get(device.id);
                  const status = getVehicleStatus(device, position);
                  const speedKmh =
                    typeof position?.speed === 'number'
                      ? t('vehicles.speed', { speed: Math.round(position.speed * 1.852) })
                      : t('vehicles.noPosition');

                  return (
                    <Pressable
                      accessibilityRole="button"
                      key={device.id}
                      onPress={() => focusVehicle(device.id)}
                      style={({ pressed }) => [
                        styles.deviceRow,
                        selectedVehicleId === device.id && styles.deviceRowSelected,
                        pressed && styles.deviceRowPressed,
                      ]}>
                      <View
                        style={[
                          styles.deviceStatusDot,
                          { backgroundColor: STATUS_COLORS[status] },
                        ]}
                      />
                      <View style={styles.deviceTextWrap}>
                        <Text numberOfLines={1} style={styles.deviceName}>
                          {device.name ?? t('vehicles.fallbackName', { id: device.id })}
                        </Text>
                        <Text style={styles.deviceMeta}>
                          {t(`status.${status}`)} · {speedKmh}
                        </Text>
                      </View>
                      <MaterialIcons color="#D8DCEA" name="chevron-right" size={22} />
                    </Pressable>
                  );
                })
              ) : (
                <Text style={styles.emptyText}>{t('vehicles.empty')}</Text>
              )}
            </ScrollView>
          </View>
        )}
        {activeTab === 'settings' && (
          <View style={styles.sheetContent}>
            <Text style={styles.sheetSectionTitle}>{t('settings.title')}</Text>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>{t('settings.server')}</Text>
              <Text numberOfLines={1} style={styles.settingValue}>
                {configuredServerUrl || t('common.notConfigured')}
              </Text>
            </View>
          </View>
        )}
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
                {t(tab.labelKey)}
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
  authOverlay: {
    alignItems: 'center',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    padding: 22,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  authCard: {
    backgroundColor: 'rgba(15, 27, 62, 0.7)',
    borderColor: 'rgba(104, 139, 224, 0.32)',
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 14,
    maxWidth: 420,
    overflow: 'hidden',
    padding: 22,
    shadowColor: '#001437',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    width: '100%',
  },
  authTitle: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '700',
    lineHeight: 32,
  },
  authSubtitle: {
    color: '#C8D0E6',
    fontSize: 14,
    lineHeight: 19,
  },
  authChecking: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  authInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderColor: 'rgba(216, 220, 234, 0.2)',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    color: '#FFFFFF',
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  authError: {
    color: '#FFB4AB',
    fontSize: 13,
    lineHeight: 17,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#007AFF',
    borderRadius: 15,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 18,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  buttonPressed: {
    opacity: 0.7,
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
    backgroundColor: 'rgba(205, 212, 235, 0.38)',
    borderRadius: 3,
    height: 5,
    width: 54,
  },
  dragZone: {
    alignItems: 'center',
    height: 40,
    left: 0,
    paddingTop: 9,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 3,
  },
  sheetContent: {
    bottom: 75,
    left: 0,
    paddingHorizontal: 22,
    paddingTop: 34,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  sheetSectionTitle: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 30,
    marginBottom: 16,
  },
  deviceListContent: {
    gap: 8,
    paddingBottom: 8,
  },
  deviceRow: {
    alignItems: 'center',
    backgroundColor: 'rgba(216, 220, 234, 0.1)',
    borderColor: 'rgba(216, 220, 234, 0.14)',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 11,
    minHeight: 58,
    paddingHorizontal: 13,
  },
  deviceRowPressed: {
    opacity: 0.72,
  },
  deviceRowSelected: {
    backgroundColor: 'rgba(32, 175, 255, 0.18)',
    borderColor: 'rgba(32, 175, 255, 0.42)',
  },
  deviceStatusDot: {
    borderColor: 'rgba(255, 255, 255, 0.7)',
    borderRadius: 7,
    borderWidth: 1,
    height: 14,
    width: 14,
  },
  deviceTextWrap: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  deviceName: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 19,
  },
  deviceMeta: {
    color: '#C8D0E6',
    fontSize: 12,
    lineHeight: 16,
    textTransform: 'capitalize',
  },
  emptyText: {
    color: '#C8D0E6',
    fontSize: 14,
    lineHeight: 19,
  },
  settingRow: {
    backgroundColor: 'rgba(216, 220, 234, 0.1)',
    borderColor: 'rgba(216, 220, 234, 0.14)',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
    padding: 14,
  },
  settingLabel: {
    color: '#C8D0E6',
    fontSize: 13,
    lineHeight: 17,
  },
  settingValue: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 19,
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
