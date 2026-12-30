export const SMARTWALL_TYPES = [
  {
    key: 'RS_WALL',
    label: 'Reinforced Soil Retaining Wall',
    short: 'RS Wall',
    description: 'Single-face precast panel retaining wall with geostrip reinforcement.',
    defaultFacing: 'PRECAST_PANEL',
    defaultBatterDeg: 0,
    defaultHeightH: 7.9,
  },
  {
    key: 'BRIDGE_ABUTMENT',
    label: 'True Bridge Abutment',
    short: 'Bridge Abutment',
    description: 'Load-bearing abutment wall with bridge seat, bearing pads, and girder deck.',
    defaultFacing: 'PRECAST_PANEL',
    defaultBatterDeg: 0,
    defaultHeightH: 8.5,
  },
  {
    key: 'APPROACH_RAMP',
    label: 'Approach Ramp / Flyover Wall',
    short: 'Approach Ramp',
    description: 'Back-to-back twin reinforced soil walls carrying a highway approach ramp.',
    defaultFacing: 'PRECAST_PANEL',
    defaultBatterDeg: 0,
    defaultHeightH: 7.5,
  },
  {
    key: 'SHORED_WALL',
    label: 'Shored Reinforced Soil Wall',
    short: 'Shored Wall',
    description: 'Constrained right-of-way RS wall built in front of a rigid shoring cut wall.',
    defaultFacing: 'PRECAST_PANEL',
    defaultBatterDeg: 0,
    defaultHeightH: 6.4,
  },
  {
    key: 'TIERED_WALL',
    label: 'Tiered Reinforced Soil Wall',
    short: 'Tiered Wall',
    description: 'Two-tier stepped RS wall separated by a horizontal offset bench.',
    defaultFacing: 'MODULAR_BLOCK',
    defaultBatterDeg: 2,
    defaultHeightH: 9.2,
  },
  {
    key: 'RS_SLOPE',
    label: 'Reinforced Soil Slope',
    short: 'Soil Slope',
    description: 'Steep vegetated/wrap-around geosynthetic reinforced soil slope.',
    defaultFacing: 'WRAP_AROUND',
    defaultBatterDeg: 25,
    defaultHeightH: 7.0,
  },
  {
    key: 'BASAL_EMBANKMENT',
    label: 'Basal-Reinforced Embankment',
    short: 'Basal Embankment',
    description: 'Trapezoidal embankment over soft foundation soil with basal geosynthetic mats.',
    defaultFacing: 'WRAP_AROUND',
    defaultBatterDeg: 35,
    defaultHeightH: 6.0,
  },
];

export function resolveSmartWallTypeKey(inputData = {}, fallbackLabel = '') {
  const raw = String(
    inputData?.identification?.structureTypeKey ||
    inputData?.identification?.structureType ||
    fallbackLabel ||
    ''
  ).trim().toLowerCase();
  if (raw === 'bridge_abutment' || raw.includes('abutment')) return 'BRIDGE_ABUTMENT';
  if (raw === 'approach_ramp' || raw.includes('ramp') || raw.includes('flyover')) return 'APPROACH_RAMP';
  if (raw === 'shored_wall' || raw.includes('shored')) return 'SHORED_WALL';
  if (raw === 'tiered_wall' || raw.includes('tiered')) return 'TIERED_WALL';
  if (raw === 'rs_slope' || raw.includes('slope')) return 'RS_SLOPE';
  if (raw === 'basal_embankment' || raw.includes('basal') || raw.includes('embankment')) return 'BASAL_EMBANKMENT';
  return 'RS_WALL';
}

export function getSmartWallTypeMeta(key) {
  return SMARTWALL_TYPES.find((t) => t.key === key) || SMARTWALL_TYPES[0];
}
