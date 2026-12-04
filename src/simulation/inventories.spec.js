import { Building, BuildingModule, Inventory } from '@influenceth/sdk';
import { getMockBuildingInventories } from './inventories';

test.each([
  [Building.IDS.WAREHOUSE, 'TANK_FARM_CAPACITY', Inventory.IDS.WAREHOUSE_PRIMARY, Inventory.IDS.TANK_FARM_PRIMARY],
  [Building.IDS.TANK_FARM, 'WAREHOUSE_CAPACITY', Inventory.IDS.TANK_FARM_PRIMARY, Inventory.IDS.WAREHOUSE_PRIMARY]
])('cross-storage modules have separate inventories and product masks on building %s', (buildingType, type, primary, secondary) => {
  const layout = BuildingModule.getInitialLayout(buildingType, { legacyEligible: false });
  layout.modules.push({ type, slot: 1, virtual: false });
  const inventories = getMockBuildingInventories(buildingType, Building.CONSTRUCTION_STATUSES.OPERATIONAL, {}, layout);
  expect(inventories.find(item => item.slot === 2).inventoryType).toBe(primary);
  expect(inventories.find(item => item.slot === 3).inventoryType).toBe(secondary);
  layout.modules = [];
  expect(getMockBuildingInventories(buildingType, Building.CONSTRUCTION_STATUSES.OPERATIONAL, {}, layout).some(item => item.slot === 3)).toBe(false);
});
