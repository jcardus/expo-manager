export type VehiclePosition = {
  id: number;
  deviceId: number;
  latitude: number;
  longitude: number;
  course?: number;
  speed?: number;
  fixTime?: string;
};

export type LocationMapProps = {
  positions?: VehiclePosition[];
};
