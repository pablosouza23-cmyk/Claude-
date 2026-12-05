// World layout: regions, road network control points, points of interest.
// Coordinates in metres. +x east, +z south (so -z is north). Sea level y = 0.
export const WORLD_HALF = 1600;
export const CELL = 4; // heightmap resolution (m)

export const REGIONS = {
  city:       { name: 'Downtown Legend City', cx: 0, cz: 0 },
  industrial: { name: 'Harbor Industrial', cx: 900, cz: 260 },
  coast:      { name: 'Sapphire Coast', cx: 700, cz: 1150 },
  mountains:  { name: 'Ironpeak Mountains', cx: -1100, cz: -1050 },
  rural:      { name: 'Meadow Valley', cx: -1050, cz: 450 },
  circuit:    { name: 'Apex International Circuit', cx: 680, cz: -1050 },
};

// City grid
export const CITY = { half: 420, step: 120, street: 8 /* half width */ };
export const cityLines = [-360, -240, -120, 0, 120, 240, 360];

// River polyline (meanders south from the north edge to the south coast)
export function riverX(z) { return -560 + 70 * Math.sin(z / 260) + 25 * Math.sin(z / 97); }
export const RIVER_HALF = 20;

// Coastline: east coast at x ~ 1320, south coast at z ~ 1300
export function coastDist(x, z) {
  // positive = into the sea
  const east = x - (1320 + 60 * Math.sin(z / 300));
  const south = z - (1300 + 50 * Math.sin(x / 250));
  return Math.max(east, south);
}

// Road definitions. type controls width/visuals; closed loops wrap.
// hw = half width of driveable asphalt.
export const ROADS = [
  { id: 'ring', name: 'Legend Ring Highway', type: 'highway', hw: 9.5, closed: true, smooth: 30, pts: [
    [-700, -610], [-300, -650], [100, -630], [470, -590], [600, -420], [610, -200], [610, 100], [610, 330], [575, 600], [330, 665],
    [-60, 670], [-400, 650], [-640, 580], [-770, 330], [-790, 50], [-790, -230], [-770, -470]] },
  { id: 'coast', name: 'Sapphire Coast Highway', type: 'coastal', hw: 7.5, smooth: 25, pts: [
    [470, -590], [700, -655], [960, -700], [1130, -560], [1190, -260], [1200, 60], [1190, 380], [1150, 720], [1040, 1030], [760, 1150],
    [360, 1180], [-60, 1185], [-480, 1175], [-860, 1080], [-1060, 860], [-1110, 640]] },
  { id: 'rural', name: 'Meadow Valley Road', type: 'rural', hw: 5, smooth: 18, pts: [
    [-790, -230], [-980, -240], [-1180, -240], [-1340, -120], [-1380, 120], [-1300, 360], [-1110, 450], [-1110, 640], [-1000, 450], [-790, 330]] },
  { id: 'mountain', name: 'Ironpeak Pass', type: 'mountain', hw: 5.5, smooth: 9, maxGrade: 0.13, pts: [
    [-770, -470], [-850, -560], [-930, -600], [-900, -690], [-820, -760], [-870, -840], [-990, -850], [-1060, -800], [-1100, -900],
    [-1010, -980], [-930, -1060], [-1010, -1150], [-1140, -1180], [-1250, -1100], [-1330, -980], [-1290, -860], [-1380, -760],
    [-1420, -620], [-1360, -480], [-1260, -360], [-1180, -240]] },
  { id: 'trail', name: 'Valley Dirt Trail', type: 'trail', hw: 4.5, surface: 'dirt', smooth: 10, pts: [
    [-1300, 360], [-1430, 560], [-1460, 820], [-1330, 1000], [-1200, 900], [-1240, 760], [-1110, 640]] },
  { id: 'circuit', name: 'Apex International Circuit', type: 'circuit', hw: 7.5, closed: true, smooth: 3, flat: 8, pts: [
    [400, -760], [700, -760], [900, -770], [1020, -820], [1060, -930], [1000, -1020], [880, -1030], [820, -1100], [870, -1200],
    [980, -1260], [1030, -1360], [940, -1420], [760, -1400], [600, -1340], [520, -1230], [600, -1140], [640, -1040], [560, -980],
    [430, -1000], [340, -940], [320, -840]] },
  { id: 'pitlane', name: 'Circuit Access', type: 'street', hw: 6, smooth: 4, pts: [[700, -655], [690, -700], [680, -745]] },
  { id: 'drag', name: 'Harbor Drag Strip', type: 'drag', hw: 10, smooth: 1, flat: 3, pts: [[330, 900], [600, 900], [900, 900], [1180, 900]] },
  { id: 'dragAccess', name: 'Strip Access', type: 'street', hw: 6, smooth: 4, pts: [[330, 665], [330, 780], [330, 900]] },
  { id: 'dragAccessE', name: 'Strip East Access', type: 'street', hw: 6, smooth: 4, pts: [[1180, 900], [1170, 820], [1150, 720]] },
  { id: 'harbor1', name: 'Dockside Avenue', type: 'street', hw: 7, smooth: 4, flat: 3, pts: [[610, 0], [800, 0], [1000, 0], [1190, 0]] },
  { id: 'harbor2', name: 'Container Road', type: 'street', hw: 7, smooth: 4, flat: 3, pts: [[610, 330], [760, 330], [860, 380]] },
  { id: 'harbor3', name: 'Warehouse Row', type: 'street', hw: 6, smooth: 4, flat: 3, pts: [[1000, 0], [1000, 200], [1000, 420], [1060, 560]] },
  { id: 'westBridge', name: 'Riverside Crossing', type: 'street', hw: 7, smooth: 6, pts: [[-420, 0], [-560, 0], [-700, 20], [-790, 50]] },
  { id: 'northAve', name: 'North Avenue', type: 'street', hw: 7, smooth: 4, pts: [[0, -420], [0, -520], [0, -640]] },
  { id: 'southAve', name: 'South Avenue', type: 'street', hw: 7, smooth: 4, pts: [[0, 420], [0, 540], [0, 670]] },
  { id: 'eastAve', name: 'East Boulevard', type: 'street', hw: 7, smooth: 4, pts: [[420, 0], [520, 0], [610, 0]] },
  { id: 'eastAve2', name: 'Market Street', type: 'street', hw: 7, smooth: 4, pts: [[420, -240], [520, -230], [605, -220]] },
  { id: 'southAve2', name: 'Bay Street', type: 'street', hw: 7, smooth: 4, pts: [[240, 420], [250, 540], [260, 667]] },
];

// Flat pads (drift arena, car meet, parking lots)
export const PADS = [
  { id: 'driftArena', name: 'Harbor Drift Arena', x: 880, z: 470, w: 200, d: 130, h: 3, surface: 'asphalt' },
  { id: 'viewpoint', name: 'Cliffside Viewpoint', x: 1240, z: -380, w: 40, d: 30, h: null, surface: 'asphalt' },
];

// Multi-level parking structure (decks) in city block
export const PARKING = { x: 180, z: -180, w: 64, d: 44, levels: [0, 3.6, 7.2, 10.8] };

// Points of interest
export const POI = {
  garage: { x: -180, z: 24, heading: 0, name: 'Street Legends Garage' },
  spawn: { x: -196, z: -3, heading: -Math.PI / 2 },
  meet: { x: 60, z: 180, name: 'Plaza Car Meet' },
  tunnel: { x: 0, z: -300, len: 100 },
  gasStations: [{ x: 610 + 22, z: -320 }, { x: -790 - 24, z: -100 }, { x: 260, z: 1180 - 24 }],
};
