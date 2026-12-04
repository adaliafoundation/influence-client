import { Logistics, Product } from '@influenceth/sdk';
import { getInventoryLogistics } from './inventoryLogistics';
import { getNominalInventoryCapacity } from './buildingCapabilities';

export function getSourceArrivals({ sources, entities, bonuses, now, inventoryV2, getTrip, destination, destinationSlot, outputs = [] }) {
  const projected = new Map();
  const arrivals = sources.map(source => {
    const entity = entities.find(item => item?.label === source.inventory.label && item.id === source.inventory.id);
    const inventory = entity?.Inventories?.find(item => item.slot === source.slot);
    if (!inventory) throw new Error('Waiting for source inventory details.');
    const trip = getTrip(entity);
    let handling = 0;
    if (inventoryV2) {
      const config = getNominalInventoryCapacity(inventory, bonuses);
      const contents = source.items.reduce((total, item) => ({
        mass: total.mass + BigInt(item.amount) * BigInt(Product.TYPES[item.product].massPerUnit),
        volume: total.volume + BigInt(item.amount) * BigInt(Product.TYPES[item.product].volumePerUnit)
      }), { mass: 0n, volume: 0n });
      const capacity = {
        mass: config.massConstraint === Infinity ? Logistics.MAX_TOTAL : BigInt(config.massConstraint),
        volume: config.volumeConstraint === Infinity ? Logistics.MAX_TOTAL : BigInt(config.volumeConstraint)
      };
      const logistics = getInventoryLogistics(entity, source.slot);
      const quote = Logistics.getQuote({ inventory, logistics, capacity, contents, direction: 'outgoing', now: Math.floor(now) });
      handling = Number(quote.delay);
      projected.set(`${entity.label}:${entity.id}:${source.slot}`, {
        inventory: { ...inventory, mass: Number(BigInt(inventory.mass) - contents.mass), volume: Number(BigInt(inventory.volume) - contents.volume) },
        logistics: { ...logistics, handlingReadyAt: quote.handlingReadyAt }
      });
    }
    return { ...trip, handling, arrival: handling + trip.travel };
  });
  let outputHandling = 0;
  if (inventoryV2 && destination && destinationSlot && outputs.length) {
    const key = `${destination.label}:${destination.id}:${destinationSlot}`;
    const inventory = projected.get(key)?.inventory || destination.Inventories?.find(item => item.slot === destinationSlot);
    if (!inventory) throw new Error('Waiting for destination inventory details.');
    const logistics = projected.get(key)?.logistics || getInventoryLogistics(destination, destinationSlot);
    const config = getNominalInventoryCapacity(inventory, bonuses);
    const contents = outputs.reduce((total, { product, amount }) => ({
      mass: total.mass + BigInt(amount) * BigInt(Product.TYPES[product].massPerUnit),
      volume: total.volume + BigInt(amount) * BigInt(Product.TYPES[product].volumePerUnit)
    }), { mass: 0n, volume: 0n });
    outputHandling = Number(Logistics.getQuote({ inventory, logistics, contents, direction: 'incoming', now: Math.floor(now),
      capacity: { mass: config.massConstraint === Infinity ? Logistics.MAX_TOTAL : BigInt(config.massConstraint),
        volume: config.volumeConstraint === Infinity ? Logistics.MAX_TOTAL : BigInt(config.volumeConstraint) } }).delay);
  }
  return { arrivals, outputHandling, distance: Math.max(0, ...arrivals.map(item => item.distance)),
    duration: Math.max(0, ...arrivals.map(item => item.arrival)) };
}
