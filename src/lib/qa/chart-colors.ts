export const SHARE_PALETTE = [
  "#1B1361",
  "#2B6CB0",
  "#4D7C0F",
  "#CA8A04",
  "#B91C1C",
  "#7E22CE",
  "#0D9488",
  "#D97706",
  "#2563EB",
  "#15803D",
  "#BE185D",
  "#4338CA",
];

/** Returns ELM quality band colour for a percentage score: Green (>=85%), Red (<50%), Amber (50-84%). */
export function scoreBandColor(avgPct: number): string {
  if (avgPct >= 85) return "#4D7C0F";
  if (avgPct < 50) return "#B91C1C";
  return "#CA8A04";
}
