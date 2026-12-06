// Builds the game-ready vehicle assets in models/cars/ from third-party source models.
//   npm run build:vehicles
// For each source: downloads it (if not cached), replaces third-party logo textures with our
// own artwork, removes unused material variants, compresses geometry (EXT_meshopt_compression)
// and generates two lower levels of detail (LOD1, LOD2) for distant cars.
// Licences and attribution are written next to the output (models/cars/<id>/LICENSE.txt).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMaterialsVariants } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, reorder, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CACHE = path.join(ROOT, '.cache');

export const SOURCES = [
  {
    id: 'aurora',
    url: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-Binary/CarConcept.glb',
    file: 'CarConcept.glb',
    textures: { License: 'assets-src/carconcept/emblem.png', Tireside: 'assets-src/carconcept/tyreside.png' },
    lod2Drop: /^(Interior|Engine|BodyWindshieldWipers|BodyHoodInterior|BodyHoodUnder|Axles)|BrakePad|BrakeDisc/,
    licence: `Model: "Car Concept" from the Khronos glTF Sample Assets
  Artist: Eric Chadwick. Owner: Darmstadt Graphics Group GmbH (2024).
  Based on "Free Concept Car 004" by Unity Fan (public domain, CC0).
  Licence: Creative Commons Attribution 4.0 International (CC BY 4.0)
  https://creativecommons.org/licenses/by/4.0/
  Source: https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept

Changes made for Street Legends:
  - Khronos and 3D Commerce logos (trademarks, not covered by CC BY) removed: the emblem
    texture is replaced by Street Legends artwork, the logo areas of the tyre sidewall
    texture are painted over.
  - Material variants (KHR_materials_variants) removed.
  - Geometry compressed with EXT_meshopt_compression; LOD1/LOD2 generated with meshoptimizer.
  - In game the car is re-rigged (wheels, steering, suspension, doors, hood, rear clam,
    pedals) and its paint, rims, calipers, glass and dashboard are driven by the game.
`,
  },
];

async function processOne(src) {
  fs.mkdirSync(CACHE, { recursive: true });
  const cached = path.join(CACHE, src.file);
  if (!fs.existsSync(cached)) { console.log('downloading', src.url); execFileSync('curl', ['-sSfL', '-o', cached, src.url]); }
  await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const outDir = path.join(ROOT, 'models/cars', src.id); fs.mkdirSync(outDir, { recursive: true });

  const load = async () => {
    const doc = await io.read(cached);
    // replace logo textures
    for (const [matName, png] of Object.entries(src.textures)) {
      const mat = doc.getRoot().listMaterials().find(m => m.getName() === matName);
      const tex = mat && (mat.getBaseColorTexture() || mat.getEmissiveTexture());
      if (!tex) throw new Error(`texture for ${matName} not found`);
      tex.setImage(fs.readFileSync(path.join(ROOT, png))).setMimeType('image/png');
    }
    // drop variants (we recolour the paint at runtime instead)
    const v = doc.getRoot().listExtensionsUsed().find(e => e.extensionName === KHRMaterialsVariants.EXTENSION_NAME);
    if (v) v.dispose();
    return doc;
  };
  const finish = async (doc, file) => {
    await doc.transform(dedup(), prune(), reorder({ encoder: MeshoptEncoder }), quantize());
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
    await io.write(path.join(outDir, file), doc);
    const tris = doc.getRoot().listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, p) => b + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0), 0);
    console.log(`  ${src.id}/${file}: ${Math.round(tris).toLocaleString()} triangles, ${(fs.statSync(path.join(outDir, file)).size / 1e6).toFixed(2)} MB`);
  };
  const stripTextures = (doc) => { // LOD files reuse LOD0's materials at runtime
    for (const m of doc.getRoot().listMaterials()) {
      m.setBaseColorTexture(null).setNormalTexture(null).setOcclusionTexture(null).setEmissiveTexture(null).setMetallicRoughnessTexture(null);
    }
  };

  await finish(await load(), 'lod0.glb');
  const l1 = await load(); stripTextures(l1);
  await l1.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.3, error: 0.0008 }));
  await finish(l1, 'lod1.glb');
  const l2 = await load(); stripTextures(l2);
  for (const n of l2.getRoot().listNodes()) if (src.lod2Drop.test(n.getName() || '')) { n.setMesh(null); }
  await l2.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.06, error: 0.006 }));
  await finish(l2, 'lod2.glb');
  fs.writeFileSync(path.join(outDir, 'LICENSE.txt'), src.licence);
}

for (const s of SOURCES) { console.log('vehicle', s.id); await processOne(s); }
