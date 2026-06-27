export type VehicleDevice = {
  id: number;
  name?: string;
  status?: 'online' | 'offline' | 'unknown' | string;
};

export type VehiclePosition = {
  id: number;
  deviceId: number;
  latitude: number;
  longitude: number;
  attributes?: {
    ignition?: boolean;
    [key: string]: unknown;
  };
  course?: number;
  speed?: number;
  fixTime?: string;
};

export type LocationMapProps = {
  devices?: VehicleDevice[];
  positions?: VehiclePosition[];
  selectedVehicleFocusKey?: number;
  selectedVehicleId?: number | null;
};
