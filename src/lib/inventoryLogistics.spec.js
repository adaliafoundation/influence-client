/** @jest-environment node */
import { Inventory } from '@influenceth/sdk';
import { getCommittedCapacity, getDeliveryEndpoints, getEffectiveLastFed,
  getCommittedProductAmount, hasInventoryObligations, hasDeliveryReturnInventory, getShipMovementDisabledReason, getStorageConfig, withInventoryLogistics } from './inventoryLogistics';

test('counts new incoming and escrow goods without counting old reservations twice', () => {
  const original = { Inventories: [{ slot: 1, mass: 20, reservedMass: 90, reservedVolume: 80 }],
    InventoryLogistics: [{ slot: 1, incomingMass: 30, escrowMass: 40, incomingVolume: 4, escrowVolume: 5 }] };
  const entity = withInventoryLogistics(original);
  expect(getCommittedCapacity(entity.Inventories[0], true)).toEqual({ mass: 70, volume: 9 });
  expect(getCommittedCapacity(entity.Inventories[0], false)).toEqual({ mass: 90, volume: 80 });
  expect(original.Inventories[0]._logistics).toBeUndefined();
});

test('resolves the physical endpoints of returning cargo without mutating chain history', () => {
  const delivery = { status: 5, origin: { id: 1 }, dest: { id: 2 }, originSlot: 3, destSlot: 4 };
  expect(getDeliveryEndpoints(delivery)).toEqual({ origin: { id: 2 }, dest: { id: 1 }, originSlot: 4, destSlot: 3 });
  expect(delivery.origin.id).toBe(1);
});

test('food arrives at the effective timestamp rather than at transaction submission', () => {
  const crew = { Crew: { lastFed: 200 }, PendingFood: { previousLastFed: 10, effectiveAt: 100 } };
  expect(getEffectiveLastFed(crew, 99.9)).toBe(10);
  expect(getEffectiveLastFed(crew, 100)).toBe(200);
});

test('soft storage preserves product restrictions and does not modify the SDK configuration', () => {
  const config = Object.values(Inventory.TYPES).find(item => item.massConstraint > 0);
  const before = Inventory.getType(config.i);
  expect(getStorageConfig(config.i, undefined, true)).toMatchObject({ massConstraint: Infinity, volumeConstraint: Infinity,
    productConstraints: before.productConstraints });
  expect(getStorageConfig(config.i, undefined, false)).toEqual(before);
});

test('handling and committed cargo block voluntary ship movement until settled', () => {
  const config = Object.values(Inventory.TYPES).find(item => item.massConstraint > 0);
  const ship = { Inventories: [{ slot: 1, inventoryType: config.i, status: Inventory.STATUSES.AVAILABLE,
    mass: 0, volume: 0, reservedMass: 0, reservedVolume: 0 }],
    InventoryLogistics: [{ slot: 1, handlingReadyAt: 110 }] };
  expect(getShipMovementDisabledReason(ship, { mass: 1, volume: 1 }, 100, true)).toBeTruthy();
  expect(getShipMovementDisabledReason(ship, { mass: 1, volume: 1 }, 110, true)).toBeNull();
  ship.InventoryLogistics[0].incomingOperations = 1;
  expect(getShipMovementDisabledReason(ship, { mass: 1, volume: 1 }, 110, true)).toBeTruthy();
  expect(getShipMovementDisabledReason(ship, { mass: 1, volume: 1 }, 110, false)).toBeNull();
});


test('product commitments include escrow and incoming output for the same slot only', () => {
  const entity = withInventoryLogistics({ Inventories: [{ slot: 1 }, { slot: 2 }], LogisticsProducts: [
    { slot: 1, product: 3, incoming: 12, escrow: 4 }, { slot: 2, product: 3, incoming: 20, escrow: 0 }
  ] });
  expect(getCommittedProductAmount(entity.Inventories[0], 3)).toBe(16);
  expect(getCommittedProductAmount(entity.Inventories[1], 3)).toBe(20);
  expect(getCommittedProductAmount(entity.Inventories[0], 4)).toBe(0);
});

test('empty inventories cannot be removed while legacy or new obligations remain', () => {
  expect(hasInventoryObligations({ reservedMass: 1 }, 100, false)).toBe(true);
  expect(hasInventoryObligations({ _logistics: { incomingOperations: 1 } }, 100, true)).toBe(true);
  expect(hasInventoryObligations({ _logistics: { openBuyOrders: 1 } }, 100, true)).toBe(true);
  expect(hasInventoryObligations({ _logistics: { openBuyOrders: 1 } }, 100, false)).toBe(false);
  expect(hasInventoryObligations({ _logistics: { handlingReadyAt: 101 } }, 100, true)).toBe(true);
  expect(hasInventoryObligations({ _logistics: { handlingReadyAt: 100 } }, 100, true)).toBe(false);
});


test('waits for capacity modifiers and inventories instead of guessing flight eligibility', () => {
  expect(getShipMovementDisabledReason({ Inventories: [] }, undefined, 100, true)).toMatch(/Checking/);
  expect(getShipMovementDisabledReason({}, { mass: 1, volume: 1 }, 100, true)).toMatch(/Checking/);
  expect(getShipMovementDisabledReason({ Inventories: [] }, { mass: 1 }, 100, true)).toMatch(/Checking/);
});

test('offers returns only to an existing available physical inventory', () => {
  const origin = { Inventories: [{ slot: 2, status: Inventory.STATUSES.AVAILABLE },
    { slot: 3, status: Inventory.STATUSES.UNAVAILABLE }] };
  expect(hasDeliveryReturnInventory(origin, 2)).toBe(true);
  expect(hasDeliveryReturnInventory(origin, 0)).toBe(false);
  expect(hasDeliveryReturnInventory(origin, 3)).toBe(false);
  expect(hasDeliveryReturnInventory(origin, 4)).toBe(false);
  expect(hasDeliveryReturnInventory(undefined, 2)).toBe(false);
});


test('open buy orders block movement without consuming capacity and cancellation clears the restriction', () => {
  const ship = { Inventories: [], InventoryLogistics: [{ slot: 2, openBuyOrders: 1 }] };
  expect(getShipMovementDisabledReason(ship, { mass: 1, volume: 1 }, 100, true)).toMatch(/Cancel open buy orders/);
  expect(getShipMovementDisabledReason(ship, { mass: 1, volume: 1 }, 100, false)).toBeNull();
  expect(getCommittedCapacity({ _logistics: ship.InventoryLogistics[0] }, true)).toEqual({ mass: 0, volume: 0 });
  ship.InventoryLogistics[0].openBuyOrders = 0;
  expect(getShipMovementDisabledReason(ship, { mass: 1, volume: 1 }, 100, true)).toBeNull();
});
