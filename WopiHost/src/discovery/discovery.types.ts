export interface OfficeProofKey {
  exponent: string;
  modulus: string;
}

export interface OfficeAction {
  name: string;
  extension: string;
  url: string;
}

export interface DiscoveryState {
  actions: OfficeAction[];
  currentProofKey?: OfficeProofKey;
  oldProofKey?: OfficeProofKey;
}

export interface DiscoveryOptions {
  url: string;
  zone: string;
  allowedOrigins: Set<string>;
}
