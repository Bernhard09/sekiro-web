import * as THREE from 'three';

function hash2D(ix, iy, seed) {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function periodicNoise(u, v, periodX, periodY, seed) {
  const x = u * periodX;
  const y = v * periodY;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const ix0 = ((x0 % periodX) + periodX) % periodX;
  const iy0 = ((y0 % periodY) + periodY) % periodY;
  const ix1 = (ix0 + 1) % periodX;
  const iy1 = (iy0 + 1) % periodY;

  const v00 = hash2D(ix0, iy0, seed);
  const v10 = hash2D(ix1, iy0, seed);
  const v01 = hash2D(ix0, iy1, seed);
  const v11 = hash2D(ix1, iy1, seed);

  const a = v00 + (v10 - v00) * sx;
  const b = v01 + (v11 - v01) * sx;
  return a + (b - a) * sy;
}

function periodicFbm(u, v, basePx, basePy, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = basePx;
  let py = basePy;
  for (let i = 0; i < octaves; i += 1) {
    sum += periodicNoise(u, v, px, py, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

function clampByte(v) {
  const n = Math.round(v * 255);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function configureTexture(tex, { isColor = false, repeatX = 1, repeatY = 1 } = {}) {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Ensures geometry has a uv1 attribute (copied from uv) so Three.js aoMap works reliably.
 */
export function ensureUV1(geometry) {
  if (!geometry || !geometry.attributes) return geometry;
  const uv = geometry.attributes.uv;
  if (uv && !geometry.attributes.uv1) {
    geometry.setAttribute('uv1', new THREE.BufferAttribute(uv.array.slice(), 2));
  }
  return geometry;
}

/**
 * Synthesizes seamless tileable Albedo (sRGB), periodic 3x3 Sobel Normal (NoColorSpace),
 * and packed ORM (R=AO, G=Roughness, B=Metalness, NoColorSpace) DataTextures.
 */
function synthesizePBRMaps(size, samplePixel, { normalStrength = 2.4, repeatX = 1, repeatY = 1 } = {}) {
  const count = size * size;
  const heights = new Float32Array(count);
  const albedoData = new Uint8Array(count * 4);
  const ormData = new Uint8Array(count * 4);
  const normalData = new Uint8Array(count * 4);

  const out = { h: 0.5, r: 0.5, g: 0.5, b: 0.5, ao: 1.0, rough: 0.7, metal: 0.0 };

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = y * size + x;
      samplePixel(u, v, out);

      heights[idx] = out.h;

      const p4 = idx * 4;
      albedoData[p4] = clampByte(out.r);
      albedoData[p4 + 1] = clampByte(out.g);
      albedoData[p4 + 2] = clampByte(out.b);
      albedoData[p4 + 3] = 255;

      // Packed ORM: R=AO, G=Roughness, B=Metalness
      ormData[p4] = clampByte(out.ao);
      ormData[p4 + 1] = clampByte(out.rough);
      ormData[p4 + 2] = clampByte(out.metal);
      ormData[p4 + 3] = 255;
    }
  }

  // Periodic 3x3 Sobel operator for seamless normal map
  for (let y = 0; y < size; y += 1) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x += 1) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const tl = heights[ym * size + xm];
      const tc = heights[ym * size + x];
      const tr = heights[ym * size + xp];
      const ml = heights[y * size + xm];
      const mr = heights[y * size + xp];
      const bl = heights[yp * size + xm];
      const bc = heights[yp * size + x];
      const br = heights[yp * size + xp];

      const gx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const gy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);

      let nx = -gx * normalStrength;
      let ny = -gy * normalStrength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const p4 = (y * size + x) * 4;
      normalData[p4] = clampByte(nx * 0.5 + 0.5);
      normalData[p4 + 1] = clampByte(ny * 0.5 + 0.5);
      normalData[p4 + 2] = clampByte(nz * 0.5 + 0.5);
      normalData[p4 + 3] = 255;
    }
  }

  const map = configureTexture(
    new THREE.DataTexture(albedoData, size, size, THREE.RGBAFormat),
    { isColor: true, repeatX, repeatY }
  );
  const normalMap = configureTexture(
    new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat),
    { isColor: false, repeatX, repeatY }
  );
  const ormMap = configureTexture(
    new THREE.DataTexture(ormData, size, size, THREE.RGBAFormat),
    { isColor: false, repeatX, repeatY }
  );

  return { map, normalMap, ormMap };
}

function buildWetStoneMaps(repeatX = 12, repeatY = 12) {
  return synthesizePBRMaps(
    256,
    (u, v, out) => {
      const rows = 4;
      const cols = 4;
      const row = Math.floor(v * rows);
      const stagger = (row % 2) * 0.5;
      const colF = u * cols + stagger;
      const col = Math.floor(colF);
      const fu = colF - col;
      const fv = v * rows - row;

      const edgeU = Math.min(fu, 1 - fu);
      const edgeV = Math.min(fv, 1 - fv);
      const edgeMin = Math.min(edgeU, edgeV);

      // Beveled mortar groove
      const mortarWidth = 0.042;
      const bevelWidth = 0.095;
      const seamMask = edgeMin < mortarWidth
        ? 0.0
        : edgeMin < bevelWidth
          ? (edgeMin - mortarWidth) / (bevelWidth - mortarWidth)
          : 1.0;

      const blockTint = hash2D(col % cols, row % rows, 17);
      const grain = periodicFbm(u, v, 8, 8, 3, 101);
      const dampPatch = periodicFbm(u, v, 3, 3, 2, 211);
      const dampFactor = dampPatch > 0.62 ? Math.min(1, (dampPatch - 0.62) * 3.8) : 0;

      out.h = seamMask * (0.48 + grain * 0.42 + blockTint * 0.1) + (1 - seamMask) * 0.12;

      // Wet slate ashlar palette: #252b34 .. #3d4450, dark mortar #13171d
      const baseShade = 0.145 + blockTint * 0.065 + grain * 0.06;
      const stoneR = baseShade * 0.90;
      const stoneG = baseShade * 0.96;
      const stoneB = baseShade * 1.09;

      const wetDarken = 1.0 - dampFactor * 0.22;
      out.r = (0.075 * (1 - seamMask) + stoneR * seamMask) * wetDarken;
      out.g = (0.085 * (1 - seamMask) + stoneG * seamMask) * wetDarken;
      out.b = (0.105 * (1 - seamMask) + stoneB * seamMask) * wetDarken;

      // Roughness: 0.55..0.82 on stone faces, 0.26..0.38 in damp seams/pockets (no flat mirror glare!)
      const stoneRough = 0.58 + (1 - grain) * 0.22 - dampFactor * 0.24;
      const seamRough = 0.28 + grain * 0.10;
      out.rough = seamMask * Math.max(0.32, Math.min(0.84, stoneRough)) + (1 - seamMask) * seamRough;
      out.metal = 0.02;
      out.ao = 0.44 + seamMask * 0.56;
    },
    { normalStrength: 3.1, repeatX, repeatY }
  );
}

function buildCedarWoodMaps(repeatX = 2, repeatY = 4) {
  return synthesizePBRMaps(
    256,
    (u, v, out) => {
      const planks = 4;
      const fu = (u * planks) % 1;
      const plankIdx = Math.floor(u * planks);
      const edgeU = Math.min(fu, 1 - fu);
      const seam = edgeU < 0.028 ? 0.0 : edgeU < 0.06 ? (edgeU - 0.028) / 0.032 : 1.0;

      // Anisotropic grain (stretched 8:1 along Y)
      const grain = periodicFbm(u, v, 32, 4, 3, 307);
      const fine = periodicFbm(u, v, 64, 8, 2, 331);
      const plankVar = hash2D(plankIdx, 0, 53);

      out.h = seam * (0.4 + grain * 0.42 + fine * 0.18);

      const base = 0.17 + plankVar * 0.06 + grain * 0.09;
      out.r = (0.06 * (1 - seam) + base * 1.18 * seam);
      out.g = (0.045 * (1 - seam) + base * 0.85 * seam);
      out.b = (0.035 * (1 - seam) + base * 0.62 * seam);

      out.rough = 0.68 + (1 - grain) * 0.20;
      out.metal = 0.0;
      out.ao = 0.45 + seam * 0.55;
    },
    { normalStrength: 2.5, repeatX, repeatY }
  );
}

function buildTamahaganeSteelMaps() {
  return synthesizePBRMaps(
    128,
    (u, v, out) => {
      const streak = periodicFbm(u, v, 24, 4, 3, 409);
      const hamonWave = 0.5 + 0.12 * Math.sin(v * Math.PI * 12) + 0.05 * Math.sin(v * Math.PI * 28);
      const isEdge = u > hamonWave ? 1.0 : 0.0;

      out.h = 0.5 + (streak - 0.5) * 0.22 + isEdge * 0.08;

      const base = isEdge ? 0.80 : 0.58 + streak * 0.12;
      out.r = base * 0.96;
      out.g = base * 0.99;
      out.b = Math.min(1.0, base * 1.05);

      out.rough = isEdge ? 0.11 + streak * 0.05 : 0.20 + streak * 0.08;
      out.metal = 0.94;
      out.ao = 0.92 + streak * 0.08;
    },
    { normalStrength: 1.0, repeatX: 1, repeatY: 1 }
  );
}

function buildUrushiArmorMaps() {
  return synthesizePBRMaps(
    128,
    (u, v, out) => {
      // Horizontal kozane lamellar plate tiers + vertical odoshi silk cord accents
      const tiers = 8;
      const fv = (v * tiers) % 1;
      const cordBand = Math.abs(((u * 6) % 1) - 0.5) < 0.10 ? 1.0 : 0.0;
      const plateRidge = fv < 0.14 ? fv / 0.14 : 1.0 - (fv - 0.14) * 0.18;
      const micro = periodicFbm(u, v, 8, 8, 2, 521);

      out.h = plateRidge * 0.72 + cordBand * 0.22 + micro * 0.06;

      // Neutral white-grey base tinted via material.color for obsidian/crimson/indigo variants
      const shade = cordBand > 0.5 ? 0.52 : 0.86 + micro * 0.12;
      out.r = shade;
      out.g = shade;
      out.b = shade;

      out.rough = cordBand > 0.5 ? 0.84 : 0.22 + micro * 0.10;
      out.metal = cordBand > 0.5 ? 0.02 : 0.18;
      out.ao = 0.58 + plateRidge * 0.42;
    },
    { normalStrength: 2.6, repeatX: 2, repeatY: 2 }
  );
}

function buildShikkuiPlasterMaps(repeatX = 4, repeatY = 2) {
  return synthesizePBRMaps(
    256,
    (u, v, out) => {
      const trowel = periodicFbm(u, v, 6, 6, 3, 613);
      const fine = periodicFbm(u, v, 24, 24, 2, 641);
      const crackNoise = Math.abs(periodicFbm(u, v, 10, 10, 2, 677) - 0.5);
      const crack = crackNoise < 0.016 ? 0.0 : 1.0;

      // Damp weather stain near lower edge (v near 0)
      const stain = v < 0.28 ? 1.0 - (1.0 - v / 0.28) * 0.34 : 1.0;

      out.h = crack * (0.45 + trowel * 0.38 + fine * 0.17);

      const base = (0.48 + trowel * 0.11 + fine * 0.04) * stain * (0.55 + 0.45 * crack);
      out.r = base * 1.03;
      out.g = base * 0.99;
      out.b = base * 0.91;

      out.rough = 0.82 + (1 - trowel) * 0.12;
      out.metal = 0.0;
      out.ao = 0.65 + crack * 0.35;
    },
    { normalStrength: 1.7, repeatX, repeatY }
  );
}

function buildMossSoilMaps(repeatX = 6, repeatY = 6) {
  return synthesizePBRMaps(
    256,
    (u, v, out) => {
      const clumping = periodicFbm(u, v, 6, 6, 3, 733);
      const pebbles = periodicFbm(u, v, 24, 24, 2, 761);
      const mossMask = clumping > 0.48 ? Math.min(1, (clumping - 0.48) * 3.0) : 0;

      out.h = 0.25 + clumping * 0.42 + pebbles * 0.33;

      // Soil (#29221a) blended with damp feudal moss (#1f361e)
      const soilR = 0.16 + pebbles * 0.06;
      const soilG = 0.135 + pebbles * 0.05;
      const soilB = 0.105 + pebbles * 0.04;

      const mossR = 0.11 + pebbles * 0.05;
      const mossG = 0.21 + pebbles * 0.08;
      const mossB = 0.11 + pebbles * 0.04;

      out.r = soilR + (mossR - soilR) * mossMask;
      out.g = soilG + (mossG - soilG) * mossMask;
      out.b = soilB + (mossB - soilB) * mossMask;

      out.rough = 0.86 + (1 - pebbles) * 0.10;
      out.metal = 0.0;
      out.ao = 0.60 + clumping * 0.40;
    },
    { normalStrength: 2.3, repeatX, repeatY }
  );
}

let _cachedSharedMaps = null;

function getSharedMaps() {
  if (_cachedSharedMaps) return _cachedSharedMaps;
  _cachedSharedMaps = {
    wetStoneFloor: buildWetStoneMaps(14, 16),
    wetStoneArena: buildWetStoneMaps(9, 9),
    ruinedStone: buildWetStoneMaps(3, 2),
    cedarWood: buildCedarWoodMaps(2, 4),
    tamahaganeSteel: buildTamahaganeSteelMaps(),
    urushiArmor: buildUrushiArmorMaps(),
    shikkuiPlaster: buildShikkuiPlasterMaps(5, 2),
    mossSoil: buildMossSoilMaps(6, 6),
  };
  return _cachedSharedMaps;
}

function makeStandardPBR(maps, overrides = {}) {
  return new THREE.MeshStandardMaterial({
    map: maps.map,
    normalMap: maps.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    aoMap: maps.ormMap,
    aoMapIntensity: 0.78,
    roughnessMap: maps.ormMap,
    roughness: 1.0,
    metalnessMap: maps.ormMap,
    metalness: 1.0,
    ...overrides,
  });
}

/**
 * Returns the complete suite of procedural PBR materials for Ashina Courtyard & Rigs.
 */
export function createProceduralPBRMaterials() {
  const m = getSharedMaps();

  return {
    wetStone: makeStandardPBR(m.wetStoneFloor, {
      color: 0xb8c3d4,
      normalScale: new THREE.Vector2(0.95, 0.95),
    }),
    arenaStone: makeStandardPBR(m.wetStoneArena, {
      color: 0xc2cde0,
      normalScale: new THREE.Vector2(0.85, 0.85),
    }),
    ruinedStone: makeStandardPBR(m.ruinedStone, {
      color: 0xa4adb9,
      normalScale: new THREE.Vector2(1.1, 1.1),
    }),
    cedarWood: makeStandardPBR(m.cedarWood, {
      color: 0xc2a892,
      normalScale: new THREE.Vector2(0.95, 0.95),
    }),
    tamahaganeSteel: makeStandardPBR(m.tamahaganeSteel, {
      color: 0xffffff,
      envMapIntensity: 1.45,
      aoMapIntensity: 0.35,
    }),
    urushiArmor: makeStandardPBR(m.urushiArmor, {
      color: 0x222630,
      envMapIntensity: 1.15,
    }),
    urushiCrimson: makeStandardPBR(m.urushiArmor, {
      color: 0x7a171b,
      envMapIntensity: 1.2,
    }),
    shikkuiPlaster: makeStandardPBR(m.shikkuiPlaster, {
      color: 0xd0c9bc,
      normalScale: new THREE.Vector2(0.85, 0.85),
    }),
    mossSoil: makeStandardPBR(m.mossSoil, {
      color: 0xb5bda8,
      normalScale: new THREE.Vector2(0.95, 0.95),
    }),
  };
}
