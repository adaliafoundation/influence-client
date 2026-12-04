import { Delivery, Entity, Product } from '@influenceth/sdk';
import { trainingInventoryReservations } from './inventoryReservations';
const destination = { id: 5, label: Entity.IDS.BUILDING };
const product = Product.IDS.METHANE;
test('unsettled jobs and deliveries reserve destination capacity without adding stock', () => {
  const simulation = { lots: { 1: { processJobs: { 1: { destination, destinationSlot: 2, outputs: [{ product, amount: 20 }] } },
    extractionJobs: { 1: { destination, destinationSlot: 2, outputProduct: product, yield: 30 } } } },
    moduleDeliveries: [{ Delivery: { status: Delivery.STATUSES.SENT, dest: destination, destSlot: 2, contents: [{ product, amount: 10 }] } },
      { Delivery: { status: Delivery.STATUSES.COMPLETE, dest: destination, destSlot: 2, contents: [{ product, amount: 100 }] } }] };
  const state = trainingInventoryReservations(simulation, destination);
  expect(state.InventoryLogistics).toEqual([{ slot: 2, incomingOperations: 3,
    incomingMass: 60 * Product.TYPES[product].massPerUnit, incomingVolume: 60 * Product.TYPES[product].volumePerUnit }]);
  expect(state.LogisticsProducts).toEqual([{ slot: 2, product, incoming: 60 }]);
  expect(trainingInventoryReservations(simulation, { ...destination, id: 6 }).InventoryLogistics).toEqual([]);
});

test('handling queues distinguish a ship and building with the same id', () => {
  const simulation = { lots: { 1: { buildingId: 5, handlingReadyAt: { 2: 100 } },
    2: { shipId: 5, handlingReadyAt: { 2: 200 } } } };
  expect(trainingInventoryReservations(simulation, destination).InventoryLogistics[0].handlingReadyAt).toBe(100);
  expect(trainingInventoryReservations(simulation, { id: 5, label: Entity.IDS.SHIP }).InventoryLogistics[0].handlingReadyAt).toBe(200);
});
