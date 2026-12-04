import { BuildingModule, Process, Ship, Time } from '@influenceth/sdk';

const Q = 1n << 32n;
const fixed = value => BigInt(Math.floor(value * Number(Q)));
const ceil = (value, divisor) => Number((value + divisor - 1n) / divisor);

export function getProcessTimes({ processId, amount, bonus, timeAcceleration, modules }) {
  if (amount <= 0) return { setup: 0, processing: 0 };
  if (!modules?.enabled) return {
    setup: Process.getSetupTimeReal(processId, bonus, timeAcceleration),
    processing: Process.getProcessingTimeReal(processId, amount, bonus, timeAcceleration)
  };
  const times = BuildingModule.getProductionTime({ buildingType: modules.layout.buildingType, layout: modules.layout,
    processId, recipesFixed64: fixed(amount), bonusFixed64: fixed(bonus), timeAcceleration });
  return { setup: Number(times.setup), processing: Number(times.processing) };
}

export function getAssemblyTimes({ shipType, bonus, timeAcceleration, modules }) {
  const recipe = Ship.getConstructionType(shipType);
  if (!modules?.enabled) return {
    setup: Time.toRealDurationCeil(recipe.setupTime / bonus, timeAcceleration),
    processing: Time.toRealDurationCeil(recipe.constructionTime / bonus, timeAcceleration)
  };
  const options = { buildingType: modules.layout.buildingType, layout: modules.layout };
  const effective = BuildingModule.getEffectiveBonus(options, fixed(bonus));
  const divisor = BigInt(timeAcceleration) * effective;
  const { setupDivisor } = BuildingModule.getCapabilities(options);
  return {
    setup: ceil(BigInt(recipe.setupTime) * Q * Q / divisor / BigInt(setupDivisor), Q),
    processing: ceil(BigInt(recipe.constructionTime) * Q, divisor)
  };
}

export function getModuleStartRestriction(query) {
  if (query.error) return 'Unable to check building modules.';
  if (query.modulesEnabled && !query.data) return 'Checking building modules…';
  if (query.data?.enabled && query.data.pending) return 'Finish or cancel the module installation before starting a job.';
  return null;
}

export function getModuleEffectiveBonus(bonus, modules) {
  const combined = fixed(bonus);
  return modules?.enabled ? BuildingModule.getEffectiveBonus({
    buildingType: modules.layout.buildingType, layout: modules.layout
  }, combined) : combined;
}
