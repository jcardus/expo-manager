import { ComponentType } from 'react';
import { Platform } from 'react-native';

import type { LocationMapProps } from './map-types';

type LocationMapModule = {
  LocationMap: ComponentType<LocationMapProps>;
};

const mapModule: LocationMapModule =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Platform.OS === 'web' ? require('./location-map.web') : require('./location-map.native');

export const LocationMap = mapModule.LocationMap;
