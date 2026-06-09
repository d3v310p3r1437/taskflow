/**
 * Deterministic unit-based avatar colors.
 * Every user in the same org unit gets the same warm color pair.
 * Hash is stable: same unitId → same color, always.
 */

interface UnitColor {
  bg: string;
  text: string;
  ring: string;
}

// Warm, soft palette — suitable for professional/government apps.
// Each entry: [bg (light), text (light), bg (dark), text (dark)]
// We store Tailwind-compatible inline style values (HSL).
const PALETTE: UnitColor[] = [
  // Rose / pink
  { bg: "hsl(350 80% 92%)", text: "hsl(350 65% 38%)", ring: "hsl(350 65% 78%)" },
  // Sky blue
  { bg: "hsl(205 80% 90%)", text: "hsl(205 70% 32%)", ring: "hsl(205 70% 72%)" },
  // Emerald
  { bg: "hsl(152 65% 88%)", text: "hsl(152 60% 28%)", ring: "hsl(152 55% 65%)" },
  // Amber / warm yellow
  { bg: "hsl(40 90% 88%)", text: "hsl(32 85% 32%)", ring: "hsl(32 80% 65%)" },
  // Violet / purple
  { bg: "hsl(262 65% 91%)", text: "hsl(262 55% 38%)", ring: "hsl(262 55% 72%)" },
  // Teal
  { bg: "hsl(176 60% 87%)", text: "hsl(176 55% 28%)", ring: "hsl(176 50% 60%)" },
  // Coral / orange
  { bg: "hsl(20 85% 90%)", text: "hsl(20 75% 35%)", ring: "hsl(20 70% 68%)" },
  // Indigo
  { bg: "hsl(232 70% 91%)", text: "hsl(232 60% 38%)", ring: "hsl(232 60% 72%)" },
];

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/** Returns a stable color pair for the given unit ID (or any string key). */
export function getUnitColor(unitId: string): UnitColor {
  return PALETTE[hashString(unitId) % PALETTE.length];
}

/**
 * Fallback for avatars without a unit — hashes the user's full name or ID
 * to a consistent color so every user still gets a color, not just those in units.
 */
export function getUserColor(userId: string): UnitColor {
  return PALETTE[hashString(userId) % PALETTE.length];
}
