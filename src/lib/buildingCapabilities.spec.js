const { TextEncoder, TextDecoder } = require('util');
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
const { Building, BuildingModule, Inventory, Processor } = require('@influenceth/sdk');
const state = (buildingType, types) => ({ enabled: true, layout: {
  ...BuildingModule.getInitialLayout(buildingType, { legacyEligible: false }),
  modules: types.map((type, index) => ({ type, slot: index + 1, virtual: false }))
} });
const { withBuildingCapabilities, getInventoryDisplayCapacity, getDockCapacity, getDockGroundDelay, getStationCapacity, getExchangeProductCapacity } = require('./buildingCapabilities');

test('slot-derived production equipment retains gaps and active job data', () => {
  const modules = state(Building.IDS.FACTORY, ['FACTORY_EFFICIENCY', 'FACTORY_LINE']);
  const building = { Processors: [{ slot: 1, processorType: Processor.IDS.FACTORY, status: 1, finishTime: 123 },
    { slot: 2, processorType: Processor.IDS.FACTORY, status: 0 }] };
  const result = withBuildingCapabilities(building, modules);
  expect(result.Processors.map(item => item.slot)).toEqual([1, 3]);
  expect(result.Processors[0].finishTime).toBe(123);
  expect(building.Processors).toHaveLength(2);
});

test('warehouse baseline and restoration change nominal capacity with crew bonuses', () => {
  const inventory = { inventoryType: Inventory.IDS.WAREHOUSE_PRIMARY, slot: 2 };
  const building = { Inventories: [inventory] };
  const base = withBuildingCapabilities(building, state(Building.IDS.WAREHOUSE, []));
  const restored = withBuildingCapabilities(building, state(Building.IDS.WAREHOUSE, ['WAREHOUSE_CAPACITY']));
  const bonuses = { mass: 1.5, volume: 2 };
  const original = Inventory.getType(inventory.inventoryType, bonuses);
  expect(getInventoryDisplayCapacity(base.Inventories[0], bonuses).filledMass).toBe(original.massConstraint / 2);
  expect(getInventoryDisplayCapacity(restored.Inventories[0], bonuses).filledVolume).toBe(original.volumeConstraint);
});

test('ship dry docks are not exposed as manufacturing processors', () => {
  const result = withBuildingCapabilities({}, state(Building.IDS.SHIPYARD, ['SHIPYARD_DRY_DOCK']));
  expect(result.DryDocks.map(item => item.slot)).toEqual([1, 2]);
  expect(result.Processors.every(item => item.processorType === Processor.IDS.SHIPYARD)).toBe(true);
});

test('civic capacities and congestion use the installed building layout', () => {
  const dock = { Dock: { dockType: 1, dockedShips: 8 } };
  const base = withBuildingCapabilities(dock, state(Building.IDS.SPACEPORT, []));
  expect(getDockCapacity(base)).toBe(10);
  expect(getDockGroundDelay(base)).toBe(3 * 720);
  const traffic = withBuildingCapabilities(dock, state(Building.IDS.SPACEPORT, ['SPACEPORT_TRAFFIC_CONTROL']));
  expect(getDockGroundDelay(traffic)).toBe(3 * 360);
  expect(getDockGroundDelay(withBuildingCapabilities(dock, state(Building.IDS.SPACEPORT, ['SPACEPORT_CAPACITY'])))).toBe(0);
  expect(getStationCapacity(withBuildingCapabilities({}, state(Building.IDS.HABITAT, [])))).toBe(250);
  expect(getExchangeProductCapacity(withBuildingCapabilities({}, state(Building.IDS.MARKETPLACE, ['MARKETPLACE_CAPACITY'])))).toBe(10);
});

test('habitat crowding follows capacity and communal-facility thresholds', () => {
  const { getStationEfficiency } = require('./buildingCapabilities');
  const { Station } = require('@influenceth/sdk');
  const station = { stationType: Station.IDS.HABITAT, population: 200 };
  const base = withBuildingCapabilities({}, state(Building.IDS.HABITAT, []))._capabilities.station;
  const communal = withBuildingCapabilities({}, state(Building.IDS.HABITAT, ['HABITAT_COMMUNAL_FACILITIES']))._capabilities.station;
  expect(getStationEfficiency(station, base)).toBeCloseTo(1.08);
  expect(getStationEfficiency(station, communal)).toBeCloseTo(1.16);
  expect(getStationEfficiency({ ...station, population: 250 }, communal)).toBe(1);
});
