const { TextEncoder, TextDecoder } = require('util');
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
const { Building, BuildingModule, Process, Processor, Ship } = require('@influenceth/sdk');
const { getProcessTimes, getAssemblyTimes, getModuleStartRestriction } = require('./moduleProduction');
const state = (buildingType, types = []) => ({ enabled: true, layout: {
  ...BuildingModule.getInitialLayout(buildingType, { legacyEligible: false }),
  modules: types.map((type, i) => ({ type, slot: i + 1, virtual: false }))
} });

test('factory baseline is slower, efficiency restores speed, and a line does not improve per-job speed', () => {
  const process = Object.values(Process.TYPES).find(p => p.processorType === Processor.IDS.FACTORY);
  const args = { processId: process.i, amount: 1, bonus: 1, timeAcceleration: 24 };
  const old = getProcessTimes(args);
  const baseline = getProcessTimes({ ...args, modules: state(Building.IDS.FACTORY) });
  const efficient = getProcessTimes({ ...args, modules: state(Building.IDS.FACTORY, ['FACTORY_EFFICIENCY']) });
  const parallel = getProcessTimes({ ...args, modules: state(Building.IDS.FACTORY, ['FACTORY_LINE']) });
  expect(baseline.processing).toBeGreaterThan(old.processing);
  expect(efficient).toEqual(old);
  expect(parallel).toEqual(baseline);
});

test('bioreactor changeover reduces setup across the building without changing run time', () => {
  const process = Object.values(Process.TYPES).find(p => p.processorType === Processor.IDS.BIOREACTOR);
  const args = { processId: process.i, amount: 1.25, bonus: 1, timeAcceleration: 24 };
  const baseline = getProcessTimes({ ...args, modules: state(Building.IDS.BIOREACTOR) });
  const changeover = getProcessTimes({ ...args, modules: state(Building.IDS.BIOREACTOR, ['BIOREACTOR_CHANGEOVER']) });
  expect(changeover.setup).toBe(Math.ceil(baseline.setup / 2));
  expect(changeover.processing).toBe(baseline.processing);
});

test('shipyard efficiency restores assembly timing and dry docks add concurrency only', () => {
  const args = { shipType: Ship.IDS.LIGHT_TRANSPORT, bonus: 1, timeAcceleration: 24 };
  const old = getAssemblyTimes(args);
  expect(getAssemblyTimes({ ...args, modules: state(Building.IDS.SHIPYARD, ['SHIPYARD_EFFICIENCY']) })).toEqual(old);
  expect(getAssemblyTimes({ ...args, modules: state(Building.IDS.SHIPYARD, ['SHIPYARD_DRY_DOCK']) }))
    .toEqual(getAssemblyTimes({ ...args, modules: state(Building.IDS.SHIPYARD) }));
});

test('module installation blocks new jobs but an unavailable feature does not block legacy buildings', () => {
  expect(getModuleStartRestriction({ modulesEnabled: true })).toMatch(/Checking/);
  expect(getModuleStartRestriction({ data: { enabled: true, pending: {} } })).toMatch(/Finish or cancel/);
  expect(getModuleStartRestriction({ modulesEnabled: false })).toBeNull();
});
