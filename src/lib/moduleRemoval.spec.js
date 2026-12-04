const { TextEncoder, TextDecoder } = require('util');
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
const { Building, BuildingModule, Inventory, Processor } = require('@influenceth/sdk');
const state = (buildingType, types) => ({ enabled: true, layout: {
  ...BuildingModule.getInitialLayout(buildingType, { legacyEligible: false }),
  modules: types.map((type, index) => ({ type, slot: index + 1, virtual: false }))
} });
const { getModuleInstallationRestriction, getModuleRemovalRestriction, getDemolitionModuleRestriction } = require('./moduleRemoval');
const modules = state(Building.IDS.WAREHOUSE, ['WAREHOUSE_CAPACITY']);
const config = Inventory.TYPES[Inventory.IDS.WAREHOUSE_PRIMARY];
const args = { state: modules, module: modules.layout.modules[0], bonuses: { mass: 1, volume: 1 }, now: 100,
  building: { Inventories: [{ inventoryType: Inventory.IDS.WAREHOUSE_PRIMARY, slot: 2, mass: 0, volume: 0 }] } };

test('storage removal checks remaining capacity and the removing crew bonuses', () => {
  const building = { Inventories: [{ ...args.building.Inventories[0], mass: config.massConstraint * 0.75 }] };
  expect(getModuleRemovalRestriction({ ...args, building })).toMatch(/Move goods/);
  expect(getModuleRemovalRestriction({ ...args, building, bonuses: { mass: 2, volume: 1 } })).toBeNull();
});

test.each([{ incomingOperations: 1 }, { openBuyOrders: 1 }, { escrowMass: 1 }, { handlingReadyAt: 101 }])(
  'even empty storage cannot remove capacity with obligations: %j', obligation => {
    expect(getModuleRemovalRestriction({ ...args, building: { ...args.building, InventoryLogistics: [{ slot: 2, ...obligation }] } }))
      .toMatch(/Resolve deliveries/);
  });

test('demolition requires removal of virtual modules too', () => {
  const layout = BuildingModule.getInitialLayout(Building.IDS.WAREHOUSE, { legacyEligible: true });
  expect(getDemolitionModuleRestriction({ data: { enabled: true, layout } })).toMatch(/Remove all modules/);
  expect(getDemolitionModuleRestriction({ data: { enabled: true, layout: { ...layout, modules: [] } } })).toBeNull();
});

test.each(['Extractors', 'Processors', 'DryDocks'])('installation waits for settled %s', key => {
  expect(getModuleInstallationRestriction({ [key]: [{ status: 1 }] })).toMatch(/Finish all building jobs/);
  expect(getModuleInstallationRestriction({ [key]: [{ status: 0 }] })).toBeNull();
});

test('storage additions remain available with incoming commitments', () => {
  expect(getModuleInstallationRestriction({ InventoryLogistics: [{ incomingOperations: 1 }] })).toBeNull();
});
