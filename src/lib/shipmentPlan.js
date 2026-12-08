import { Entity, Inventory, Logistics, Product } from '@influenceth/sdk';
import { getNominalInventoryCapacity } from './buildingCapabilities';
import { getCommittedCapacity, getCommittedProductAmount, getInventoryLogistics, getStorageConfig } from './inventoryLogistics';
import { sumSelectedItems } from './inventorySelection';
import { getSourceArrivals } from './sourceArrivals';

export const shipmentKey = source => `${source.inventory.label}:${source.inventory.id}:${source.slot}`;

export const cargoTotals = items => items.reduce((total, item) => ({
  mass: total.mass + item.amount * Product.TYPES[item.product].massPerUnit,
  volume: total.volume + item.amount * Product.TYPES[item.product].volumePerUnit
}), { mass: 0, volume: 0 });

export function validateShipmentPlan({ sources, entities, destination, destinationSlot, bonuses, inventoryV2, requirements, pendingDeliveries = [] }) {
  const target = destination?.Inventories?.find(inventory => inventory.slot === destinationSlot);
  if (!target || target.status !== Inventory.STATUSES.AVAILABLE) throw new Error('Choose an available destination inventory.');
  if (!sources.length) throw new Error('Choose items from at least one source inventory.');
  const seen = new Set();
  for (const source of sources) {
    const key = shipmentKey(source);
    if (seen.has(key)) throw new Error('An inventory can only appear once in the shipment plan.');
    seen.add(key);
    if (source.inventory.id === destination.id && source.inventory.label === destination.label && source.slot === destinationSlot) {
      throw new Error('A shipment must use different origin and destination inventories.');
    }
    const origin = entities.find(entity => entity?.id === source.inventory.id && entity.label === source.inventory.label);
    const inventory = origin?.Inventories?.find(inventory => inventory.slot === source.slot);
    if (!inventory || inventory.status !== Inventory.STATUSES.AVAILABLE) throw new Error('A selected source inventory is no longer available.');
    if (!source.items.length) throw new Error('Choose items for each shipment.');
    const products = new Set();
    for (const item of source.items) {
      if (!Product.TYPES[item.product] || !Number.isSafeInteger(item.amount) || item.amount <= 0 || products.has(item.product)) {
        throw new Error('Choose valid, positive quantities for each shipment.');
      }
      products.add(item.product);
      const stock = inventory.contents?.find(entry => Number(entry.product) === item.product)?.amount || 0;
      if (item.amount > stock) throw new Error('A selected inventory no longer has enough goods.');
    }
  }
  const items = sumSelectedItems(sources);
  const config = getStorageConfig(target.inventoryType, bonuses, inventoryV2);
  if (!config) throw new Error('Waiting for destination inventory configuration.');
  for (const item of items) {
    const limit = config.productConstraints?.[item.product];
    if (config.productConstraints && limit === undefined) throw new Error(`The destination cannot store ${Product.TYPES[item.product].name}.`);
    const stock = target.contents?.find(entry => Number(entry.product) === item.product)?.amount || 0;
    const incoming = inventoryV2 ? getCommittedProductAmount(target, item.product) : pendingDeliveries
      .filter(delivery => !['FINISHED', 'CANCELING', 'PACKAGED'].includes(delivery.status))
      .reduce((sum, delivery) => sum + (delivery.action.contents.find(entry => Number(entry.product) === item.product)?.amount || 0), 0);
    if (stock + incoming + item.amount > Math.min(limit || Infinity, inventoryV2 ? 2 ** 32 - 1 : Infinity)) {
      throw new Error(`The shipment plan exceeds the destination's ${Product.TYPES[item.product].name} limit.`);
    }
    if (requirements && item.amount > (requirements.find(needed => needed.product === item.product)?.amount || 0)) {
      throw new Error('The plan includes more goods than the building still needs.');
    }
  }
  const totals = cargoTotals(items);
  const committed = getCommittedCapacity(target, inventoryV2);
  if (target.mass + committed.mass + totals.mass > config.massConstraint || target.volume + committed.volume + totals.volume > config.volumeConstraint) {
    throw new Error('The combined shipments exceed the destination capacity.');
  }
  return { items, ...totals };
}

// Every delivery books its own incoming handling operation. Later deliveries in
// the same submission see the capacity and handling queue reserved by earlier ones.
export function quoteShipmentPlan({ sources, entities, destination, destinationSlot, bonuses, now, inventoryV2, getTrip }) {
  const inventory = destination.Inventories.find(item => item.slot === destinationSlot);
  let logistics = { ...getInventoryLogistics(destination, destinationSlot) };
  return sources.map(source => {
    const outgoing = getSourceArrivals({ sources: [source], entities, bonuses, now, inventoryV2, getTrip }).arrivals[0];
    const contents = cargoTotals(source.items);
    let incomingHandling = 0;
    if (inventoryV2) {
      const capacity = getNominalInventoryCapacity(inventory, bonuses);
      const quote = Logistics.getQuote({ inventory, logistics, contents: { mass: BigInt(contents.mass), volume: BigInt(contents.volume) },
        capacity: { mass: capacity.massConstraint === Infinity ? Logistics.MAX_TOTAL : BigInt(capacity.massConstraint),
          volume: capacity.volumeConstraint === Infinity ? Logistics.MAX_TOTAL : BigInt(capacity.volumeConstraint) },
        direction: 'incoming', now: Math.floor(now) });
      incomingHandling = Number(quote.delay);
      logistics = { ...logistics, incomingMass: BigInt(logistics.incomingMass || 0) + BigInt(contents.mass),
        incomingVolume: BigInt(logistics.incomingVolume || 0) + BigInt(contents.volume), handlingReadyAt: quote.handlingReadyAt };
    }
    return { ...outgoing, incomingHandling, duration: outgoing.arrival + incomingHandling, ...contents };
  });
}

export const shipmentVariables = (sources, destination, destinationSlot, crew, prices) => sources.map(source => {
  const price = prices ? Math.round((prices[shipmentKey(source)] || 0) * 1e6) : undefined;
  if (prices && (!Number.isSafeInteger(price) || price < 0)) throw new Error('Enter a valid nonnegative SWAY price.');
  return {
    origin: source.inventory, origin_slot: source.slot, products: source.items,
    dest: { id: destination.id, label: destination.label }, dest_slot: destinationSlot,
    caller_crew: { id: crew.id, label: Entity.IDS.CREW },
    ...(prices ? { price } : {})
  };
});
