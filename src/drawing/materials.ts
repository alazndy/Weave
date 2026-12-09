/** Common materials for the mass on the sheet. Density in g/cm³. */
export const MATERIALS = [
  { id: 'steel', density: 7.85 },
  { id: 'stainless', density: 8.0 },
  { id: 'aluminium', density: 2.7 },
  { id: 'brass', density: 8.5 },
  { id: 'copper', density: 8.96 },
  { id: 'plastic', density: 1.2 },
] as const;

/** Mass in kg from a volume in mm³ and a density in g/cm³. */
export const massKg = (volumeMm3: number, density: number) => (volumeMm3 * density) / 1e6;
