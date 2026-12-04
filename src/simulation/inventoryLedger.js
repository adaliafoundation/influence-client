import { BuildingModule, Entity } from '@influenceth/sdk';

export const findTrainingLot = (simulation, entity) => Object.values(simulation.lots || {}).find(lot =>
  entity.label === Entity.IDS.BUILDING ? lot.buildingId === entity.id : lot.shipId === entity.id);

export function changeTrainingInventory(simulation, entity, slot, items, sign) {
  if (entity.label === Entity.IDS.BUILDING && BuildingModule.isMaterialsSlot(slot)) {
    throw new Error('Module materials are locked.');
  }
  const lot = findTrainingLot(simulation, entity);
  const contents = lot?.inventoryContents?.[slot];
  if (!contents) throw new Error('Choose a training inventory.');
  for (const { product, amount } of items) {
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Invalid material amount.');
    if (sign < 0 && (contents[product] || 0) < amount) throw new Error('Not enough materials.');
    contents[product] = (contents[product] || 0) + sign * amount;
  }
}
