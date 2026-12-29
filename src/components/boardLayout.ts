export const ZONE_W = 204;
export const ZONE_H = 330;
export const ZONE_Y = 48;
export const ZONE_GAP = 22;
export const START_X = 26;

export const ZONES = [
  {
    id: 'working',
    title: 'Working Folder',
    subtitle: 'Files on disk',
    x: START_X,
    fill: '#fef8ec',
    stroke: '#e5aa3e',
    headerFill: '#f9e7be',
    text: '#8b5709',
  },
  {
    id: 'staging',
    title: 'Staging Area',
    subtitle: 'Next commit box',
    x: START_X + (ZONE_W + ZONE_GAP),
    fill: '#ebf9f1',
    stroke: '#2ca26c',
    headerFill: '#c9efd9',
    text: '#166543',
  },
  {
    id: 'local',
    title: 'Local Repo',
    subtitle: '.git history',
    x: START_X + (ZONE_W + ZONE_GAP) * 2,
    fill: '#edf4ff',
    stroke: '#3b82f6',
    headerFill: '#cfe2ff',
    text: '#1d4ed8',
  },
  {
    id: 'stash',
    title: 'Stash',
    subtitle: 'Temp shelf',
    x: START_X + (ZONE_W + ZONE_GAP) * 3,
    fill: '#f4efff',
    stroke: '#8b5cf6',
    headerFill: '#e1d4fc',
    text: '#5b33b8',
  },
  {
    id: 'remote',
    title: 'Remote',
    subtitle: 'origin (GitHub)',
    x: START_X + (ZONE_W + ZONE_GAP) * 4,
    fill: '#fff0f2',
    stroke: '#dc5b6c',
    headerFill: '#fad1d8',
    text: '#a32a3c',
  },
] as const;

export const CARD_W = 176;
export const CARD_H = 50;
export const CARD_GAP = 10;
export const CARDS_START_Y = ZONE_Y + 72;
export const CARD_OFFSET_X = (ZONE_W - CARD_W) / 2;

export function getZoneById(id: (typeof ZONES)[number]['id']) {
  return ZONES.find((z) => z.id === id) ?? ZONES[0];
}

export function getZoneCenterX(id: (typeof ZONES)[number]['id']): number {
  return getZoneById(id).x + ZONE_W / 2;
}

export function getFileSlotY(index: number): number {
  return CARDS_START_Y + index * (CARD_H + CARD_GAP);
}
