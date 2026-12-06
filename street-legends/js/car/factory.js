// Chooses the model for a car: a rigged 3D asset when the car has one (and it loaded),
// otherwise the procedural model.
import { CarModel } from './carModel.js';
import { AssetCarModel, assetReady } from './assetCar.js';

export function createCarModel(def, cfg, spec, opts = {}) {
  if (def.asset && assetReady(def.asset)) return new AssetCarModel(def, cfg, spec, opts);
  return new CarModel(def, cfg, spec, opts);
}
export const usesAsset = def => !!(def && def.asset && assetReady(def.asset));
