import { Delivery, Product } from '@influenceth/sdk';
import { findTrainingLot } from './inventoryLedger';

export function trainingInventoryReservations(simulation, entity) {
  const shipments = [];
  Object.values(simulation.lots || {}).forEach(lot => {
    Object.values(lot.processJobs || {}).forEach(job => shipments.push({ destination: job.destination, slot: job.destinationSlot, items: job.outputs }));
    Object.values(lot.extractionJobs || {}).forEach(job => shipments.push({ destination: job.destination, slot: job.destinationSlot,
      items: [{ product: job.outputProduct, amount: job.yield }] }));
  });
  (simulation.moduleDeliveries || []).filter(item => item.Delivery.status === Delivery.STATUSES.SENT)
    .forEach(({ Delivery: delivery }) => shipments.push({ destination: delivery.dest, slot: delivery.destSlot, items: delivery.contents }));
  const slots = new Map();
  const products = new Map();
  shipments.filter(shipment => shipment.destination.id === entity.id && shipment.destination.label === entity.label)
    .forEach(({ slot, items }) => {
      const state = slots.get(slot) || { slot, incomingOperations: 0, incomingMass: 0, incomingVolume: 0 };
      state.incomingOperations += 1;
      items.forEach(({ product, amount }) => {
        state.incomingMass += amount * Product.TYPES[product].massPerUnit;
        state.incomingVolume += amount * Product.TYPES[product].volumePerUnit;
        const key = `${slot}:${product}`;
        const entry = products.get(key) || { slot, product, incoming: 0 };
        entry.incoming += amount;
        products.set(key, entry);
      });
      slots.set(slot, state);
    });
  const lot = findTrainingLot(simulation, entity);
  Object.entries(lot?.handlingReadyAt || {}).forEach(([slot, handlingReadyAt]) => {
    const state = slots.get(Number(slot)) || { slot: Number(slot) };
    state.handlingReadyAt = handlingReadyAt;
    slots.set(Number(slot), state);
  });
  return { InventoryLogistics: [...slots.values()], LogisticsProducts: [...products.values()] };
}
