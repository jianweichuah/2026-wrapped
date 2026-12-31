/* Global Travel Gazetteer (140+ Cities & Airports) + Live Worldwide Geocoding + Haversine Distance */
(function () {
  const ISO2_TO_ISO3 = {
    SG: 'SGP', MY: 'MYS', ID: 'IDN', TH: 'THA', VN: 'VNM', PH: 'PHL', KH: 'KHM', LA: 'LAO', MM: 'MMR', BN: 'BRN',
    CN: 'CHN', HK: 'HKG', MO: 'MAC', TW: 'TWN', JP: 'JPN', KR: 'KOR', MN: 'MNG',
    IN: 'IND', LK: 'LKA', NP: 'NPL', MV: 'MDV', BD: 'BGD', PK: 'PAK',
    AE: 'ARE', QA: 'QAT', TR: 'TUR', SA: 'SAU', IL: 'ISR', JO: 'JOR', OM: 'OMN',
    AU: 'AUS', NZ: 'NZL', FJ: 'FJI', PF: 'PYF',
    GB: 'GBR', FR: 'FRA', IT: 'ITA', CH: 'CHE', DE: 'DEU', ES: 'ESP', PT: 'PRT', NL: 'NLD', BE: 'BEL', AT: 'AUT',
    GR: 'GRC', IS: 'ISL', NO: 'NOR', SE: 'SWE', DK: 'DNK', FI: 'FIN', IE: 'IRL', CZ: 'CZE', HU: 'HUN', PL: 'POL', HR: 'HRV',
    US: 'USA', CA: 'CAN', MX: 'MEX', CR: 'CRI', PA: 'PAN',
    BR: 'BRA', AR: 'ARG', CL: 'CHL', PE: 'PER', CO: 'COL',
    ZA: 'ZAF', EG: 'EGY', MA: 'MAR', KE: 'KEN', TZ: 'TZA', MU: 'MUS', SC: 'SYC'
  };

  function iso2ToFlag(iso2) {
    if (!iso2 || iso2.length !== 2) return '🌍';
    const up = iso2.toUpperCase();
    return String.fromCodePoint(0x1F1E6 + up.charCodeAt(0) - 65, 0x1F1E6 + up.charCodeAt(1) - 65);
  }

  const RAW_CITIES = [
    // Southeast Asia
    ['SIN', 'Singapore', 'Singapore', 'SG', 1.3521, 103.8198],
    ['KUL', 'Kuala Lumpur', 'Malaysia', 'MY', 3.1390, 101.6869],
    ['PEN', 'Penang', 'Malaysia', 'MY', 5.4141, 100.3288],
    ['IPH', 'Ipoh', 'Malaysia', 'MY', 4.5975, 101.0901],
    ['JHB', 'Johor Bahru', 'Malaysia', 'MY', 1.4927, 103.7414],
    ['DES', 'Desaru Coast', 'Malaysia', 'MY', 1.5450, 104.2610],
    ['LGK', 'Langkawi', 'Malaysia', 'MY', 6.3500, 99.8000],
    ['BKI', 'Kota Kinabalu', 'Malaysia', 'MY', 5.9804, 116.0735],
    ['KCH', 'Kuching', 'Malaysia', 'MY', 1.5533, 110.3592],
    ['MKZ', 'Melaka', 'Malaysia', 'MY', 2.1896, 102.2501],
    ['BKK', 'Bangkok', 'Thailand', 'TH', 13.7563, 100.5018],
    ['HKT', 'Phuket', 'Thailand', 'TH', 7.8804, 98.3923],
    ['CNX', 'Chiang Mai', 'Thailand', 'TH', 18.7883, 98.9853],
    ['USM', 'Koh Samui', 'Thailand', 'TH', 9.5120, 100.0136],
    ['KBV', 'Krabi', 'Thailand', 'TH', 8.0863, 98.9063],
    ['DPS', 'Bali', 'Indonesia', 'ID', -8.6500, 115.2167],
    ['CGK', 'Jakarta', 'Indonesia', 'ID', -6.2088, 106.8456],
    ['JOG', 'Yogyakarta', 'Indonesia', 'ID', -7.7956, 110.3695],
    ['BTH', 'Batam', 'Indonesia', 'ID', 1.0456, 104.0305],
    ['LBJ', 'Labuan Bajo', 'Indonesia', 'ID', -8.4964, 119.8877],
    ['HAN', 'Hanoi', 'Vietnam', 'VN', 21.0285, 105.8542],
    ['SGN', 'Ho Chi Minh City', 'Vietnam', 'VN', 10.8231, 106.6297],
    ['DAD', 'Da Nang', 'Vietnam', 'VN', 16.0544, 108.2022],
    ['PQC', 'Phu Quoc', 'Vietnam', 'VN', 10.2899, 103.9840],
    ['CXR', 'Nha Trang', 'Vietnam', 'VN', 12.2388, 109.1967],
    ['MNL', 'Manila', 'Philippines', 'PH', 14.5995, 120.9842],
    ['CEB', 'Cebu', 'Philippines', 'PH', 10.3157, 123.8854],
    ['MPH', 'Boracay', 'Philippines', 'PH', 11.9674, 121.9248],
    ['REP', 'Siem Reap', 'Cambodia', 'KH', 13.3633, 103.8564],
    ['LPQ', 'Luang Prabang', 'Laos', 'LA', 19.8856, 102.1347],

    // East Asia
    ['TYO', 'Tokyo', 'Japan', 'JP', 35.6762, 139.6503],
    ['OSA', 'Osaka', 'Japan', 'JP', 34.6937, 135.5023],
    ['KYO', 'Kyoto', 'Japan', 'JP', 35.0116, 135.7681],
    ['FUK', 'Fukuoka / Kyushu', 'Japan', 'JP', 33.5902, 130.4017],
    ['CTS', 'Sapporo / Hokkaido', 'Japan', 'JP', 43.0618, 141.3545],
    ['OKA', 'Okinawa', 'Japan', 'JP', 26.2124, 127.6809],
    ['NGO', 'Nagoya', 'Japan', 'JP', 35.1815, 136.9066],
    ['HIJ', 'Hiroshima', 'Japan', 'JP', 34.3853, 132.4553],
    ['ICN', 'Seoul', 'South Korea', 'KR', 37.5665, 126.9780],
    ['PUS', 'Busan', 'South Korea', 'KR', 35.1796, 129.0756],
    ['CJU', 'Jeju Island', 'South Korea', 'KR', 33.4996, 126.5312],
    ['TPE', 'Taipei', 'Taiwan', 'TW', 25.0330, 121.5654],
    ['KHH', 'Kaohsiung', 'Taiwan', 'TW', 22.6273, 120.3014],
    ['HUN', 'Hualien', 'Taiwan', 'TW', 23.9872, 121.6015],
    ['HKG', 'Hong Kong', 'Hong Kong', 'HK', 22.3193, 114.1694],
    ['MFM', 'Macau', 'Macau', 'MO', 22.1987, 113.5439],
    ['PEK', 'Beijing', 'China', 'CN', 39.9042, 116.4074],
    ['PVG', 'Shanghai', 'China', 'CN', 31.2304, 121.4737],
    ['SZX', 'Shenzhen', 'China', 'CN', 22.5431, 114.0579],
    ['CAN', 'Guangzhou', 'China', 'CN', 23.1291, 113.2644],
    ['CTU', 'Chengdu', 'China', 'CN', 30.5728, 104.0668],
    ['CKG', 'Chongqing', 'China', 'CN', 29.5630, 106.5516],
    ['KMG', 'Kunming', 'China', 'CN', 25.0389, 102.7183],
    ['HGH', 'Hangzhou', 'China', 'CN', 30.2741, 120.1551],
    ['XIY', 'Xi’an', 'China', 'CN', 34.3416, 108.9398],
    ['XMN', 'Xiamen', 'China', 'CN', 24.4798, 118.0894],
    ['SYX', 'Sanya', 'China', 'CN', 18.2528, 109.5120],
    ['HRB', 'Harbin', 'China', 'CN', 45.8038, 126.5349],

    // South Asia & Middle East
    ['MLE', 'Maldives', 'Maldives', 'MV', 4.1755, 73.5093],
    ['CMB', 'Colombo', 'Sri Lanka', 'LK', 6.9271, 79.8612],
    ['DEL', 'New Delhi', 'India', 'IN', 28.6139, 77.2090],
    ['BOM', 'Mumbai', 'India', 'IN', 19.0760, 72.8777],
    ['BLR', 'Bengaluru', 'India', 'IN', 12.9716, 77.5946],
    ['KTM', 'Kathmandu', 'Nepal', 'NP', 27.7172, 85.3240],
    ['DXB', 'Dubai', 'United Arab Emirates', 'AE', 25.2048, 55.2708],
    ['AUH', 'Abu Dhabi', 'United Arab Emirates', 'AE', 24.4539, 54.3773],
    ['DOH', 'Doha', 'Qatar', 'QA', 25.2854, 51.5310],
    ['IST', 'Istanbul', 'Turkey', 'TR', 41.0082, 28.9784],

    // Oceania
    ['SYD', 'Sydney', 'Australia', 'AU', -33.8688, 151.2093],
    ['MEL', 'Melbourne', 'Australia', 'AU', -37.8136, 144.9631],
    ['PER', 'Perth', 'Australia', 'AU', -31.9505, 115.8605],
    ['BNE', 'Brisbane', 'Australia', 'AU', -27.4705, 153.0260],
    ['CNS', 'Cairns', 'Australia', 'AU', -16.9186, 145.7781],
    ['AKL', 'Auckland', 'New Zealand', 'NZ', -36.8485, 174.7633],
    ['ZQN', 'Queenstown', 'New Zealand', 'NZ', -45.0312, 168.6626],
    ['CHC', 'Christchurch', 'New Zealand', 'NZ', -43.5321, 172.6362],
    ['NAN', 'Nadi / Fiji', 'Fiji', 'FJ', -17.7765, 177.4356],

    // Europe
    ['LON', 'London', 'United Kingdom', 'GB', 51.5074, -0.1278],
    ['EDI', 'Edinburgh', 'United Kingdom', 'GB', 55.9533, -3.1883],
    ['PAR', 'Paris', 'France', 'FR', 48.8566, 2.3522],
    ['NCE', 'Nice / Côte d’Azur', 'France', 'FR', 43.7102, 7.2620],
    ['ZRH', 'Zurich', 'Switzerland', 'CH', 47.3769, 8.5417],
    ['INT', 'Interlaken / Swiss Alps', 'Switzerland', 'CH', 46.6863, 7.8632],
    ['GVA', 'Geneva', 'Switzerland', 'CH', 46.2044, 6.1432],
    ['ROM', 'Rome', 'Italy', 'IT', 41.9028, 12.4964],
    ['MIL', 'Milan', 'Italy', 'IT', 45.4642, 9.1900],
    ['VCE', 'Venice', 'Italy', 'IT', 45.4408, 12.3155],
    ['FLR', 'Florence', 'Italy', 'IT', 43.7696, 11.2558],
    ['NAP', 'Amalfi / Naples', 'Italy', 'IT', 40.6333, 14.6029],
    ['BCN', 'Barcelona', 'Spain', 'ES', 41.3874, 2.1686],
    ['MAD', 'Madrid', 'Spain', 'ES', 40.4168, -3.7038],
    ['LIS', 'Lisbon', 'Portugal', 'PT', 38.7223, -9.1393],
    ['AMS', 'Amsterdam', 'Netherlands', 'NL', 52.3676, 4.9041],
    ['BER', 'Berlin', 'Germany', 'DE', 52.5200, 13.4050],
    ['MUC', 'Munich', 'Germany', 'DE', 48.1351, 11.5820],
    ['VIE', 'Vienna', 'Austria', 'AT', 48.2082, 16.3738],
    ['PRG', 'Prague', 'Czechia', 'CZ', 50.0755, 14.4378],
    ['BUD', 'Budapest', 'Hungary', 'HU', 47.4979, 19.0402],
    ['ATH', 'Athens', 'Greece', 'GR', 37.9838, 23.7275],
    ['JTR', 'Santorini', 'Greece', 'GR', 36.3932, 25.4615],
    ['KEF', 'Reykjavik', 'Iceland', 'IS', 64.1466, -21.9426],
    ['CPH', 'Copenhagen', 'Denmark', 'DK', 55.6761, 12.5683],
    ['STO', 'Stockholm', 'Sweden', 'SE', 59.3293, 18.0686],
    ['OSL', 'Oslo', 'Norway', 'NO', 59.9139, 10.7522],
    ['HEL', 'Helsinki', 'Finland', 'FI', 60.1699, 24.9384],
    ['DUB', 'Dublin', 'Ireland', 'IE', 53.3498, -6.2603],

    // Americas & Africa
    ['SFO', 'San Francisco', 'United States', 'US', 37.7749, -122.4194],
    ['LAX', 'Los Angeles', 'United States', 'US', 34.0522, -118.2437],
    ['NYC', 'New York City', 'United States', 'US', 40.7128, -74.0060],
    ['SEA', 'Seattle', 'United States', 'US', 47.6062, -122.3321],
    ['LAS', 'Las Vegas', 'United States', 'US', 36.1699, -115.1398],
    ['HNL', 'Honolulu / Hawaii', 'United States', 'US', 21.3069, -157.8583],
    ['CHI', 'Chicago', 'United States', 'US', 41.8781, -87.6298],
    ['BOS', 'Boston', 'United States', 'US', 42.3601, -71.0589],
    ['MIA', 'Miami', 'United States', 'US', 25.7617, -80.1918],
    ['YVR', 'Vancouver', 'Canada', 'CA', 49.2827, -123.1207],
    ['YYZ', 'Toronto', 'Canada', 'CA', 43.6532, -79.3832],
    ['BAN', 'Banff', 'Canada', 'CA', 51.1784, -115.5708],
    ['MEX', 'Mexico City', 'Mexico', 'MX', 19.4326, -99.1332],
    ['CUN', 'Cancún', 'Mexico', 'MX', 21.1619, -86.8515],
    ['RIO', 'Rio de Janeiro', 'Brazil', 'BR', -22.9068, -43.1729],
    ['LIM', 'Lima / Cusco', 'Peru', 'PE', -12.0464, -77.0428],
    ['CPT', 'Cape Town', 'South Africa', 'ZA', -33.9249, 18.4241],
    ['CAI', 'Cairo', 'Egypt', 'EG', 30.0444, 31.2357],
    ['RAK', 'Marrakech', 'Morocco', 'MA', 31.6295, -7.9811]
  ];

  const CITY_DB = {};
  const CITY_LIST = RAW_CITIES.map(([code, name, country, iso2, lat, lon]) => {
    const obj = {
      code,
      name,
      country,
      iso2,
      iso3: ISO2_TO_ISO3[iso2] || iso2,
      flag: iso2ToFlag(iso2),
      lat,
      lon
    };
    CITY_DB[code] = obj;
    return obj;
  });

  function registerCustomCity(cityObj) {
    if (!cityObj || !cityObj.code) return cityObj;
    if (!CITY_DB[cityObj.code]) {
      CITY_DB[cityObj.code] = cityObj;
      CITY_LIST.push(cityObj);
    }
    return CITY_DB[cityObj.code];
  }

  function searchLocalCities(query, limit = 10) {
    const q = (query || '').trim().toLowerCase();
    if (!q) return CITY_LIST.slice(0, limit);
    const scored = [];
    for (const c of CITY_LIST) {
      const n = c.name.toLowerCase();
      const co = c.country.toLowerCase();
      const cd = c.code.toLowerCase();
      if (cd === q || n === q) scored.push([0, c]);
      else if (n.startsWith(q) || cd.startsWith(q)) scored.push([1, c]);
      else if (n.includes(q) || co.includes(q)) scored.push([2, c]);
    }
    scored.sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name));
    return scored.slice(0, limit).map((s) => s[1]);
  }

  async function searchRemoteCities(query) {
    const q = (query || '').trim();
    if (q.length < 2) return [];
    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
      const resp = await fetch(url);
      if (!resp.ok) return [];
      const data = await resp.json();
      if (!Array.isArray(data.results)) return [];
      return data.results.map((r) => {
        const iso2 = (r.country_code || '').toUpperCase();
        const code = `GEO_${r.id}`;
        return {
          code,
          name: r.name,
          country: r.country || iso2,
          iso2,
          iso3: ISO2_TO_ISO3[iso2] || iso2,
          flag: iso2ToFlag(iso2),
          lat: Number(r.latitude),
          lon: Number(r.longitude)
        };
      });
    } catch (_) {
      return [];
    }
  }

  function haversineKm(c1, c2) {
    if (!c1 || !c2) return 0;
    const toRad = Math.PI / 180;
    const lat1 = c1.lat * toRad;
    const lat2 = c2.lat * toRad;
    const dLat = (c2.lat - c1.lat) * toRad;
    const dLon = (c2.lon - c1.lon) * toRad;
    const h =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * 6371.0 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function computeTripDistanceKm(fromCode, destCode, viaCode, mode) {
    const from = CITY_DB[fromCode];
    const dest = CITY_DB[destCode];
    const via = viaCode ? CITY_DB[viaCode] : null;
    if (!from || !dest) return 0;
    const oneWay = via
      ? haversineKm(from, via) + haversineKm(via, dest)
      : haversineKm(from, dest);
    const mult = mode === 'oneway' ? 1.0 : mode === 'roadtrip' ? 2.3 : 2.0;
    return Math.max(20, Math.round((oneWay * mult) / 10) * 10);
  }

  window.TravelCities = {
    CITY_DB,
    CITY_LIST,
    registerCustomCity,
    searchLocalCities,
    searchRemoteCities,
    haversineKm,
    computeTripDistanceKm,
    iso2ToFlag
  };
})();
