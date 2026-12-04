import { Delivery, Inventory, Logistics } from '@influenceth/sdk';

export const ACTIVE_DELIVERY_STATUSES = [Delivery.STATUSES.SENT, Delivery.STATUSES.RETURNING];

export const getInventoryLogistics = (entity, slot) =>
  entity?.InventoryLogistics?.find(state => Number(state.slot) === Number(slot)) || {};

export const getCommittedCapacity = (inventory, enabled) => enabled ? {
  mass: Number(inventory?._logistics?.incomingMass || 0) + Number(inventory?._logistics?.escrowMass || 0),
  volume: Number(inventory?._logistics?.incomingVolume || 0) + Number(inventory?._logistics?.escrowVolume || 0)
} : { mass: inventory?.reservedMass || 0, volume: inventory?.reservedVolume || 0 };

export const withInventoryLogistics = (entity) => !entity?.Inventories ? entity : ({
  ...entity,
  Inventories: entity.Inventories.map(inventory => ({
    ...inventory,
    _logistics: getInventoryLogistics(entity, inventory.slot),
    _productLogistics: (entity.LogisticsProducts || []).filter(state => Number(state.slot) === Number(inventory.slot))
  }))
});

export const getCommittedProductAmount = (inventory, product) => {
  const state = inventory?._productLogistics?.find(entry => Number(entry.product) === Number(product));
  return Number(state?.incoming || 0) + Number(state?.escrow || 0);
};

// Storage can exceed nominal capacity; product restrictions remain unchanged.
export const getStorageConfig = (inventoryType, bonuses, enabled) => {
  const config = Inventory.getType(inventoryType, bonuses);
  return config && enabled ? { ...config, massConstraint: Infinity, volumeConstraint: Infinity } : config;
};

export const getEffectiveLastFed = (crew, now) => Number(Logistics.getEffectiveLastFed({
  lastFed: crew?.Crew?.lastFed || 0, pendingFood: crew?.PendingFood, now: Math.floor(now)
}));

export const getDeliveryEndpoints = (delivery) => delivery.status === Delivery.STATUSES.RETURNING ? {
  origin: delivery.dest, originSlot: delivery.destSlot,
  dest: delivery.origin, destSlot: delivery.originSlot
} : delivery;

export const hasOpenBuyOrders = (entity) => entity?.InventoryLogistics?.some(state => state.openBuyOrders > 0) || false;

export const getShipMovementDisabledReason = (ship, bonuses, now, enabled) => {
  if (!enabled || !ship) return null;
  if (hasOpenBuyOrders(ship)) return 'Cancel open buy orders before moving this ship.';
  if (!bonuses?.mass || !bonuses?.volume || !Array.isArray(ship.Inventories)) return 'Checking ship inventory capacity…';
  for (const inventory of ship?.Inventories || []) {
    if (inventory.status !== Inventory.STATUSES.AVAILABLE) continue;
    if (!Logistics.isFlightReady({ inventory, logistics: getInventoryLogistics(ship, inventory.slot),
      capacity: Logistics.getCapacity({ inventoryType: inventory.inventoryType, bonuses }), now })) {
      return 'Ship inventories must be within capacity, with no pending cargo or handling, before departure or landing.';
    }
  }
  return null;
};

export const hasInventoryObligations = (inventory, now, enabled) => {
  if (inventory?.reservedMass > 0 || inventory?.reservedVolume > 0) return true;
  const state = inventory?._logistics || {};
  return enabled && (state.openBuyOrders > 0 || state.incomingOperations > 0 || state.escrowMass > 0 || state.escrowVolume > 0
    || state.handlingReadyAt > now);
};

// Marketplace deliveries have a virtual origin slot, not a receiving inventory.
export const hasDeliveryReturnInventory = (origin, slot) => slot > 0 && !!origin?.Inventories?.some(
  inventory => Number(inventory.slot) === Number(slot) && inventory.status === Inventory.STATUSES.AVAILABLE
);
