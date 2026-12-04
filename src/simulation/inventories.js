import { Building, BuildingModule, Inventory, Product, Ship } from '@influenceth/sdk';

const contentsObjToArray = (contentsObj) => {
  return Object.keys(contentsObj || {}).map((product) => ({ product: Number(product), amount: contentsObj[product] }));
}

export const getMockBuildingInventories = (buildingType, buildingStatus, contentsBySlot = {}, layout) => {
  const { siteSlot, siteType } = Building.TYPES[buildingType];

  const inv = [];
  inv.push({
    slot: siteSlot,
    inventoryType: siteType,
    mass: 0,
    reservedMass: 0,
    reservedVolume: 0,
    volume: 0,
    contents: contentsObjToArray(contentsBySlot?.[siteSlot]),
    status: buildingStatus === Building.CONSTRUCTION_STATUSES.PLANNED ? Inventory.STATUSES.AVAILABLE : Inventory.STATUSES.UNAVAILABLE
  });
  const capabilities = BuildingModule.getCapabilities({ buildingType,
    layout: layout || BuildingModule.getInitialLayout(buildingType, { legacyEligible: false }) });
  Object.keys(capabilities.inventories).forEach(type => {
    const inventoryType = Number(type);
    const donor = inventoryType === Inventory.IDS.WAREHOUSE_PRIMARY ? Building.IDS.WAREHOUSE : Building.IDS.TANK_FARM;
    const slot = donor === buildingType ? 2 : 3;
    inv.push({ slot, inventoryType, mass: 0, reservedMass: 0, reservedVolume: 0, volume: 0,
      contents: contentsObjToArray(contentsBySlot[slot]),
      status: buildingStatus === Building.CONSTRUCTION_STATUSES.OPERATIONAL ? Inventory.STATUSES.AVAILABLE : Inventory.STATUSES.UNAVAILABLE });
  });

  // TODO: it feels inelegant how we are doing this... 
  return inv.map((i) => {
    const [mass, volume] = (i.contents || []).reduce((acc, { product, amount }) => {
      acc[0] += amount * Product.TYPES[product].massPerUnit;
      acc[1] += amount * Product.TYPES[product].volumePerUnit;
      return acc;
    }, [0, 0]);
    return { ...i, mass, volume }
  });
};

export const getMockShipInventories = (shipType, contentsBySlot) => {
  const { cargoSlot, cargoInventoryType, propellantSlot, propellantInventoryType } = Ship.TYPES[shipType];
  const inv = [];
  if (cargoSlot && cargoInventoryType) {
    inv.push({
      slot: cargoSlot,
      inventoryType: cargoInventoryType,
      mass: 0,
      reservedMass: 0,
      reservedVolume: 0,
      volume: 0,
      contents: contentsObjToArray(contentsBySlot?.[cargoSlot]),
      status: Inventory.STATUSES.AVAILABLE
    });
  }
  if (propellantSlot && propellantInventoryType) {
    inv.push({
      slot: propellantSlot,
      inventoryType: propellantInventoryType,
      mass: 0,
      reservedMass: 0,
      reservedVolume: 0,
      volume: 0,
      contents: contentsObjToArray(contentsBySlot?.[propellantSlot]),
      status: Inventory.STATUSES.AVAILABLE
    });
  }

  // TODO: it feels inelegant how we are doing this... 
  return inv.map((i) => {
    const [mass, volume] = (i.contents || []).reduce((acc, { product, amount }) => {
      acc[0] += amount * Product.TYPES[product].massPerUnit;
      acc[1] += amount * Product.TYPES[product].volumePerUnit;
      return acc;
    }, [0, 0]);
    return { ...i, mass, volume }
  });
}

