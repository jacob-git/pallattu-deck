import type { GeoMapRegionFeature } from './types.js';

export const BUILTIN_WORLD_REGIONS: GeoMapRegionFeature[] = [
  {
    id: 'North America',
    name: 'North America',
    aliases: ['NA', 'US', 'USA', 'United States', 'Canada', 'Mexico', 'NAMER'],
    polygons: [[[-165, 70], [-55, 70], [-52, 47], [-80, 25], [-98, 16], [-115, 32], [-145, 58], [-165, 70]]],
  },
  {
    id: 'South America',
    name: 'South America',
    aliases: ['SA', 'LATAM', 'Brazil', 'Argentina', 'Chile', 'Colombia'],
    polygons: [[[-80, 12], [-35, -5], [-40, -24], [-66, -54], [-76, -45], [-81, -4], [-80, 12]]],
  },
  {
    id: 'Europe',
    name: 'Europe',
    aliases: ['EU', 'EMEA', 'UK', 'Germany', 'France', 'Spain', 'Italy', 'Western Europe'],
    polygons: [[[-10, 36], [42, 36], [48, 68], [22, 71], [-8, 59], [-10, 36]]],
  },
  {
    id: 'Africa',
    name: 'Africa',
    aliases: ['AF', 'MEA', 'South Africa', 'Nigeria', 'Egypt', 'Kenya'],
    polygons: [[[-17, 35], [40, 31], [51, 12], [32, -34], [14, -28], [6, 4], [-17, 15], [-17, 35]]],
  },
  {
    id: 'Asia',
    name: 'Asia',
    aliases: ['AS', 'APAC', 'China', 'India', 'Japan', 'Singapore', 'East Asia'],
    polygons: [[[42, 70], [168, 66], [145, 22], [104, 2], [75, 8], [48, 28], [42, 70]]],
  },
  {
    id: 'Oceania',
    name: 'Oceania',
    aliases: ['OC', 'ANZ', 'Australia', 'New Zealand'],
    polygons: [[[112, -12], [156, -12], [176, -46], [138, -42], [112, -32], [112, -12]]],
  },
];

export const BUILTIN_US_REGIONS: GeoMapRegionFeature[] = [
  {
    id: 'West',
    name: 'West',
    aliases: ['W', 'US-W', 'Pacific', 'Mountain'],
    polygons: [[[-125, 49], [-104, 49], [-104, 31], [-117, 32], [-125, 41], [-125, 49]]],
  },
  {
    id: 'Midwest',
    name: 'Midwest',
    aliases: ['MW', 'US-MW', 'Central'],
    polygons: [[[-104, 49], [-82, 47], [-84, 37], [-95, 36], [-104, 37], [-104, 49]]],
  },
  {
    id: 'South',
    name: 'South',
    aliases: ['S', 'US-S', 'Southeast', 'Southwest'],
    polygons: [[[-104, 37], [-75, 39], [-80, 25], [-98, 26], [-104, 31], [-104, 37]]],
  },
  {
    id: 'Northeast',
    name: 'Northeast',
    aliases: ['NE', 'US-NE', 'New England', 'Mid-Atlantic'],
    polygons: [[[-82, 45], [-67, 47], [-70, 41], [-75, 39], [-82, 40], [-82, 45]]],
  },
];

type StateBoxSpec = [
  id: string,
  name: string,
  minLon: number,
  maxLon: number,
  minLat: number,
  maxLat: number,
  aliases?: string[],
];

// Disjoint geographic polygons approximating real US state positions across west-to-east longitude bands.
const US_STATE_SPECS: StateBoxSpec[] = [
  // Alaska & Hawaii
  ['AK', 'Alaska', -170.0, -135.0, 54.0, 70.0],
  ['HI', 'Hawaii', -160.5, -154.5, 19.0, 22.5],
  // Pacific & Mountain West
  ['WA', 'Washington', -124.5, -117.2, 46.2, 49.0],
  ['OR', 'Oregon', -124.5, -117.2, 42.2, 46.0],
  ['CA', 'California', -124.2, -118.2, 32.8, 42.0],
  ['ID', 'Idaho', -117.0, -111.5, 42.2, 48.8],
  ['NV', 'Nevada', -118.0, -114.2, 35.2, 42.0],
  ['UT', 'Utah', -114.0, -109.2, 37.1, 42.0],
  ['AZ', 'Arizona', -114.6, -109.2, 31.4, 36.9],
  ['MT', 'Montana', -111.3, -104.2, 45.2, 49.0],
  ['WY', 'Wyoming', -111.3, -104.2, 41.2, 45.0],
  ['CO', 'Colorado', -109.0, -102.2, 37.1, 41.0],
  ['NM', 'New Mexico', -109.0, -103.2, 31.4, 36.9],
  // Plains & South Central
  ['ND', 'North Dakota', -104.0, -96.8, 46.0, 49.0],
  ['SD', 'South Dakota', -104.0, -96.8, 43.0, 45.8],
  ['NE', 'Nebraska', -104.0, -95.6, 40.0, 42.8],
  ['KS', 'Kansas', -102.0, -94.8, 37.1, 39.8],
  ['OK', 'Oklahoma', -103.0, -94.8, 34.0, 36.9],
  ['TX', 'Texas', -103.0, -94.2, 26.2, 33.8],
  // Mississippi Valley & Great Lakes
  ['MN', 'Minnesota', -96.6, -91.5, 43.6, 49.0],
  ['IA', 'Iowa', -96.6, -90.5, 40.5, 43.4],
  ['MO', 'Missouri', -94.6, -89.4, 36.6, 40.3],
  ['AR', 'Arkansas', -94.6, -89.8, 33.2, 36.4],
  ['LA', 'Louisiana', -93.8, -89.0, 29.2, 33.0],
  ['WI', 'Wisconsin', -91.3, -87.2, 42.6, 47.0],
  ['IL', 'Illinois', -90.3, -87.4, 37.2, 42.4],
  ['MI', 'Michigan', -87.0, -82.6, 42.0, 46.8],
  ['IN', 'Indiana', -87.2, -84.8, 37.9, 41.8],
  ['OH', 'Ohio', -84.6, -82.0, 38.6, 41.9],
  // Southeast
  ['KY', 'Kentucky', -88.8, -82.4, 36.6, 38.5],
  ['TN', 'Tennessee', -89.2, -82.2, 35.0, 36.4],
  ['MS', 'Mississippi', -91.2, -88.4, 30.4, 34.8],
  ['AL', 'Alabama', -88.2, -85.1, 30.4, 34.8],
  ['GA', 'Georgia', -84.9, -81.4, 30.6, 34.8],
  ['FL', 'Florida', -84.8, -80.2, 25.0, 30.4],
  ['SC', 'South Carolina', -82.4, -79.0, 32.1, 34.8],
  ['NC', 'North Carolina', -82.0, -76.0, 35.0, 36.5],
  ['VA', 'Virginia', -82.2, -76.2, 36.7, 38.4],
  ['WV', 'West Virginia', -81.8, -79.0, 38.6, 40.3],
  // Mid-Atlantic & Northeast
  ['MD', 'Maryland', -78.6, -75.8, 38.5, 39.6],
  ['DC', 'District of Columbia', -75.7, -74.5, 37.1, 38.0, ['Washington DC', 'Washington, D.C.']],
  ['DE', 'Delaware', -75.6, -74.3, 38.5, 39.7],
  ['PA', 'Pennsylvania', -80.5, -75.2, 39.8, 42.1],
  ['NJ', 'New Jersey', -75.0, -73.7, 39.0, 41.2],
  ['NY', 'New York', -79.6, -73.8, 42.3, 45.0],
  ['CT', 'Connecticut', -73.6, -71.9, 41.0, 42.0],
  ['RI', 'Rhode Island', -71.7, -70.6, 41.0, 42.0],
  ['MA', 'Massachusetts', -73.5, -70.6, 42.2, 43.1],
  ['VT', 'Vermont', -73.6, -71.7, 43.3, 45.0],
  ['NH', 'New Hampshire', -71.5, -70.1, 43.3, 45.2],
  ['ME', 'Maine', -69.9, -67.0, 43.4, 47.4],
];

function boxToPolygon(
  minLon: number,
  maxLon: number,
  minLat: number,
  maxLat: number
): Array<Array<[number, number]>> {
  const dx = (maxLon - minLon) * 0.04;
  const dy = (maxLat - minLat) * 0.04;
  return [
    [
      [minLon + dx, maxLat],
      [maxLon, maxLat - dy],
      [maxLon - dx, minLat],
      [minLon, minLat + dy],
      [minLon + dx, maxLat],
    ],
  ];
}

export const BUILTIN_US_STATES: GeoMapRegionFeature[] = US_STATE_SPECS.map(
  ([id, name, minLon, maxLon, minLat, maxLat, extra]) => ({
    id,
    name,
    aliases: [`US-${id}`, ...(extra ?? [])],
    polygons: boxToPolygon(minLon, maxLon, minLat, maxLat),
  })
);

interface CountrySpec {
  id: string;
  name: string;
  aliases?: string[];
  polygons: Array<Array<[number, number]>>;
}

const WORLD_COUNTRY_SPECS: CountrySpec[] = [
  { id: 'US', name: 'United States', aliases: ['USA', 'United States of America'], polygons: [[[-125, 49], [-67, 47], [-80, 25], [-98, 26], [-117, 32], [-125, 49]], [[-168, 70], [-141, 69], [-131, 55], [-162, 55], [-168, 70]]] },
  { id: 'CA', name: 'Canada', aliases: ['CAN'], polygons: [[[-141, 69], [-53, 52], [-66, 45], [-95, 49], [-125, 49], [-141, 69]]] },
  { id: 'MX', name: 'Mexico', aliases: ['MEX'], polygons: [[[-117, 32], [-97, 26], [-87, 21], [-92, 15], [-105, 20], [-117, 32]]] },
  { id: 'BR', name: 'Brazil', aliases: ['BRA'], polygons: [[[-74, 5], [-35, -6], [-40, -23], [-53, -33], [-60, -20], [-74, -6], [-74, 5]]] },
  { id: 'AR', name: 'Argentina', aliases: ['ARG'], polygons: [[[-67, -22], [-54, -27], [-63, -41], [-68, -55], [-73, -50], [-70, -32], [-67, -22]]] },
  { id: 'CL', name: 'Chile', aliases: ['CHL'], polygons: [[[-70, -18], [-68, -22], [-70, -35], [-73, -54], [-75, -45], [-71, -18]]] },
  { id: 'CO', name: 'Colombia', aliases: ['COL'], polygons: [[[-79, 12], [-70, 12], [-67, 2], [-75, -4], [-79, 4], [-79, 12]]] },
  { id: 'PE', name: 'Peru', aliases: ['PER'], polygons: [[[-81, -3], [-70, -10], [-69, -18], [-76, -15], [-81, -5], [-81, -3]]] },
  { id: 'GB', name: 'United Kingdom', aliases: ['GBR', 'UK', 'Great Britain'], polygons: [[[-6, 58], [1.7, 53], [1.3, 51], [-5.5, 50], [-6, 58]]] },
  { id: 'IE', name: 'Ireland', aliases: ['IRL'], polygons: [[[-10.4, 55.3], [-6.0, 54.0], [-6.2, 52.1], [-10.0, 51.6], [-10.4, 55.3]]] },
  { id: 'FR', name: 'France', aliases: ['FRA'], polygons: [[[-4.8, 48.5], [2.5, 51.0], [7.8, 49.0], [7.4, 43.8], [-1.7, 43.3], [-4.8, 48.5]]] },
  { id: 'ES', name: 'Spain', aliases: ['ESP'], polygons: [[[-9.2, 43.6], [3.2, 42.4], [0.5, 38.0], [-5.8, 36.0], [-7.5, 42.0], [-9.2, 43.6]]] },
  { id: 'PT', name: 'Portugal', aliases: ['PRT'], polygons: [[[-9.5, 42.1], [-6.2, 41.8], [-7.4, 37.0], [-9.0, 37.0], [-9.5, 42.1]]] },
  { id: 'DE', name: 'Germany', aliases: ['DEU'], polygons: [[[6.0, 53.8], [14.2, 54.0], [15.0, 50.8], [13.5, 47.6], [7.5, 47.6], [6.0, 51.5], [6.0, 53.8]]] },
  { id: 'NL', name: 'Netherlands', aliases: ['NLD'], polygons: [[[3.4, 53.3], [6.0, 53.2], [5.8, 51.4], [3.5, 51.4], [3.4, 53.3]]] },
  { id: 'BE', name: 'Belgium', aliases: ['BEL'], polygons: [[[2.6, 51.3], [5.8, 51.1], [5.8, 49.5], [2.6, 50.8], [2.6, 51.3]]] },
  { id: 'CH', name: 'Switzerland', aliases: ['CHE'], polygons: [[[6.0, 47.5], [10.4, 47.5], [10.0, 46.1], [6.1, 46.2], [6.0, 47.5]]] },
  { id: 'AT', name: 'Austria', aliases: ['AUT'], polygons: [[[10.5, 47.6], [17.0, 48.7], [16.4, 46.6], [10.5, 46.8], [10.5, 47.6]]] },
  { id: 'IT', name: 'Italy', aliases: ['ITA'], polygons: [[[7.0, 46.0], [13.8, 46.0], [18.4, 40.2], [15.6, 37.9], [12.3, 41.8], [7.0, 46.0]]] },
  { id: 'PL', name: 'Poland', aliases: ['POL'], polygons: [[[14.2, 54.5], [23.8, 54.4], [23.8, 49.4], [15.0, 50.2], [14.2, 54.5]]] },
  { id: 'CZ', name: 'Czechia', aliases: ['CZE', 'Czech Republic'], polygons: [[[14.6, 50.2], [18.5, 50.1], [17.0, 48.8], [14.8, 49.0], [14.6, 50.2]]] },
  { id: 'RO', name: 'Romania', aliases: ['ROU'], polygons: [[[20.3, 48.0], [29.6, 45.2], [28.4, 43.8], [22.4, 44.1], [20.3, 48.0]]] },
  { id: 'GR', name: 'Greece', aliases: ['GRC'], polygons: [[[19.4, 41.5], [26.3, 41.7], [24.0, 35.2], [21.0, 36.8], [19.4, 41.5]]] },
  { id: 'NO', name: 'Norway', aliases: ['NOR'], polygons: [[[5.0, 62.0], [14.0, 70.5], [16.5, 68.5], [11.0, 59.0], [5.0, 62.0]]] },
  { id: 'SE', name: 'Sweden', aliases: ['SWE'], polygons: [[[12.0, 58.0], [17.0, 68.5], [24.0, 65.8], [18.5, 59.2], [13.5, 55.4], [12.0, 58.0]]] },
  { id: 'FI', name: 'Finland', aliases: ['FIN'], polygons: [[[21.5, 60.2], [27.0, 70.0], [31.5, 65.0], [28.0, 60.2], [21.5, 60.2]]] },
  { id: 'UA', name: 'Ukraine', aliases: ['UKR'], polygons: [[[22.5, 51.5], [40.0, 50.2], [38.0, 45.5], [29.7, 45.5], [24.0, 48.2], [22.5, 51.5]]] },
  { id: 'TR', name: 'Turkey', aliases: ['TUR'], polygons: [[[26.1, 41.8], [44.7, 41.2], [42.3, 37.0], [27.0, 36.6], [26.1, 41.8]]] },
  { id: 'RU', name: 'Russia', aliases: ['RUS'], polygons: [[[31.8, 60.0], [60.0, 70.0], [170.0, 67.0], [135.0, 44.0], [87.0, 51.5], [41.0, 51.0], [31.8, 60.0]]] },
  { id: 'KZ', name: 'Kazakhstan', aliases: ['KAZ'], polygons: [[[47.0, 50.8], [86.0, 50.0], [82.0, 42.5], [54.0, 41.5], [47.0, 50.8]]] },
  { id: 'MA', name: 'Morocco', aliases: ['MAR'], polygons: [[[-13.0, 28.0], [-5.4, 35.9], [-1.2, 34.5], [-7.0, 29.5], [-13.0, 28.0]]] },
  { id: 'EG', name: 'Egypt', aliases: ['EGY'], polygons: [[[25.0, 31.5], [34.0, 31.2], [36.8, 22.0], [25.0, 22.0], [25.0, 31.5]]] },
  { id: 'NG', name: 'Nigeria', aliases: ['NGA'], polygons: [[[2.8, 13.7], [14.5, 13.0], [11.5, 4.4], [3.1, 6.4], [2.8, 13.7]]] },
  { id: 'KE', name: 'Kenya', aliases: ['KEN'], polygons: [[[34.0, 4.6], [41.8, 3.9], [41.5, -1.7], [34.0, -1.0], [34.0, 4.6]]] },
  { id: 'ET', name: 'Ethiopia', aliases: ['ETH'], polygons: [[[33.0, 14.8], [47.8, 8.0], [42.0, 3.6], [33.5, 5.0], [33.0, 14.8]]] },
  { id: 'ZA', name: 'South Africa', aliases: ['ZAF'], polygons: [[[16.5, -28.5], [32.9, -25.6], [28.0, -33.2], [18.4, -34.4], [16.5, -28.5]]] },
  { id: 'SA', name: 'Saudi Arabia', aliases: ['SAU'], polygons: [[[35.0, 29.0], [48.5, 29.2], [55.4, 22.5], [43.0, 16.5], [35.0, 28.0], [35.0, 29.0]]] },
  { id: 'AE', name: 'United Arab Emirates', aliases: ['ARE', 'UAE'], polygons: [[[52.5, 25.0], [56.3, 25.4], [55.5, 22.8], [52.5, 24.0], [52.5, 25.0]]] },
  { id: 'IL', name: 'Israel', aliases: ['ISR'], polygons: [[[34.2, 33.2], [35.8, 33.1], [35.0, 29.5], [34.2, 31.3], [34.2, 33.2]]] },
  { id: 'PK', name: 'Pakistan', aliases: ['PAK'], polygons: [[[61.0, 30.0], [74.5, 36.8], [71.0, 24.5], [61.8, 25.2], [61.0, 30.0]]] },
  { id: 'IN', name: 'India', aliases: ['IND'], polygons: [[[68.2, 23.0], [77.5, 34.8], [88.0, 26.8], [88.0, 21.8], [77.5, 8.1], [68.2, 23.0]]] },
  { id: 'BD', name: 'Bangladesh', aliases: ['BGD'], polygons: [[[88.2, 26.4], [92.6, 25.1], [92.2, 20.8], [89.0, 21.7], [88.2, 26.4]]] },
  { id: 'CN', name: 'China', aliases: ['CHN'], polygons: [[[75.0, 39.5], [97.0, 49.0], [125.0, 48.0], [122.0, 38.0], [118.5, 24.5], [103.0, 21.8], [93.0, 27.5], [78.0, 35.5], [75.0, 39.5]]] },
  { id: 'TW', name: 'Taiwan', aliases: ['TWN'], polygons: [[[120.5, 25.3], [122.2, 25.0], [121.6, 21.9], [120.3, 23.5], [120.5, 25.3]]] },
  { id: 'KR', name: 'South Korea', aliases: ['KOR'], polygons: [[[126.1, 37.9], [129.4, 38.4], [129.0, 35.1], [126.3, 34.4], [126.1, 37.9]]] },
  { id: 'JP', name: 'Japan', aliases: ['JPN'], polygons: [[[130.0, 31.5], [141.5, 45.4], [145.5, 43.4], [139.8, 35.2], [130.0, 31.5]]] },
  { id: 'TH', name: 'Thailand', aliases: ['THA'], polygons: [[[97.5, 20.4], [104.5, 15.2], [102.0, 6.2], [98.3, 8.0], [97.5, 20.4]]] },
  { id: 'VN', name: 'Vietnam', aliases: ['VNM'], polygons: [[[104.6, 22.8], [108.0, 21.5], [109.4, 12.0], [105.0, 8.6], [104.6, 17.5], [104.6, 22.8]]] },
  { id: 'MY', name: 'Malaysia', aliases: ['MYS'], polygons: [[[100.1, 6.5], [103.8, 2.2], [103.0, 1.9], [100.1, 5.4], [100.1, 6.5]], [[110.0, 1.5], [118.8, 6.8], [118.5, 4.2], [110.0, 1.0], [110.0, 1.5]]] },
  { id: 'SG', name: 'Singapore', aliases: ['SGP'], polygons: [[[103.6, 1.47], [104.05, 1.45], [104.02, 1.22], [103.62, 1.25], [103.6, 1.47]]] },
  { id: 'PH', name: 'Philippines', aliases: ['PHL'], polygons: [[[119.8, 18.4], [126.5, 14.0], [126.2, 5.8], [120.5, 9.5], [119.8, 18.4]]] },
  { id: 'ID', name: 'Indonesia', aliases: ['IDN'], polygons: [[[95.3, -1.5], [106.0, -5.8], [114.5, -8.5], [140.8, -8.2], [139.0, -2.5], [115.0, -1.0], [95.3, -1.5]]] },
  { id: 'AU', name: 'Australia', aliases: ['AUS'], polygons: [[[113.2, -22.0], [142.5, -10.8], [153.6, -28.0], [148.0, -38.5], [115.0, -34.2], [113.2, -22.0]]] },
  { id: 'NZ', name: 'New Zealand', aliases: ['NZL'], polygons: [[[172.6, -34.4], [178.5, -37.7], [167.8, -46.6], [166.4, -45.0], [172.6, -34.4]]] },
];

export const BUILTIN_WORLD_COUNTRIES: GeoMapRegionFeature[] = WORLD_COUNTRY_SPECS.map((c) => ({
  id: c.id,
  name: c.name,
  ...(c.aliases ? { aliases: c.aliases } : {}),
  polygons: c.polygons,
}));
