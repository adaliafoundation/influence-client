import { Delivery, Entity, Inventory } from '@influenceth/sdk';
import { changeTrainingInventory } from './inventoryLedger';
import { applyTrainingTiming, trainingEntity } from './productionTiming';

export const deliveryTransactionKeys = ['SendDelivery', 'ReceiveDelivery'];

export function createTrainingDelivery(simulation, { origin, originSlot, destination, destinationSlot, contents, finishTime, callerCrew }, now) {
  const id = (simulation.moduleDeliveryNonce || 0) + 1;
  simulation.moduleDeliveryNonce = id;
  const delivery = { id, label: Entity.IDS.DELIVERY };
  simulation.moduleDeliveries ||= [];
  simulation.moduleDeliveries.push({ ...delivery, Control: { controller: callerCrew }, Delivery: {
    status: Delivery.STATUSES.SENT, origin, originSlot, dest: destination, destSlot: destinationSlot, finishTime, contents } });
  simulation.actionItems ||= [];
  simulation.actionItems.push({ id: `module-delivery-${id}`, hash: `module-delivery-${id}`,
    entities: [origin, destination, delivery], hiddenBy: [], unresolvedFor: [callerCrew],
    data: { origin: trainingEntity(simulation, origin), destination: trainingEntity(simulation, destination) },
    event: { name: 'DeliverySent', event: 'DeliverySent', timestamp: now,
      returnValues: { delivery, callerCrew, origin, originSlot, dest: destination, destSlot: destinationSlot, finishTime, products: contents } }
  });
  simulation.taskReadyAt = Math.max(simulation.taskReadyAt || 0, finishTime);
  return delivery;
}

export function applyDeliveryTransaction(simulation, key, vars, now, options = {}) {
  if (Array.isArray(vars)) return vars.reduce((state, entry) => applyDeliveryTransaction(state, key, entry, now, options), simulation);
  const next = JSON.parse(JSON.stringify(simulation));
  if (key === 'ReceiveDelivery') {
    const delivery = next.moduleDeliveries?.find(item => item.id === vars.delivery.id);
    if (!delivery || delivery.Delivery.status !== Delivery.STATUSES.SENT) throw new Error('Delivery already settled.');
    if (delivery.Delivery.finishTime > now) throw new Error('Materials are still in transit.');
    changeTrainingInventory(next, delivery.Delivery.dest, delivery.Delivery.destSlot, delivery.Delivery.contents, 1);
    delivery.Delivery.status = Delivery.STATUSES.COMPLETE;
    next.actionItems = (next.actionItems || []).filter(item => item.id !== `module-delivery-${delivery.id}`);
    return next;
  }
  const contents = vars.products.map(item => ({ product: Number(item.product), amount: item.amount }));
  if (!contents.length || contents.some(item => item.amount <= 0)) throw new Error('Choose materials to send.');
  const destination = trainingEntity(next, vars.dest);
  const inventory = destination.Inventories.find(item => item.slot === vars.dest_slot);
  if (!inventory || inventory.status !== Inventory.STATUSES.AVAILABLE) throw new Error('Choose an available destination inventory.');
  const mask = Inventory.TYPES[inventory.inventoryType].productConstraints;
  if (mask && contents.some(item => !Object.prototype.hasOwnProperty.call(mask, item.product))) throw new Error('The destination cannot store these materials.');
  const timing = options.getTiming({ facility: vars.origin, sources: [{ inventory: vars.origin, slot: vars.origin_slot, items: contents }],
    destination: vars.dest, destinationSlot: vars.dest_slot, outputs: contents, transfer: true }, next);
  changeTrainingInventory(next, vars.origin, vars.origin_slot, contents, -1);
  applyTrainingTiming(next, timing);
  createTrainingDelivery(next, { origin: vars.origin, originSlot: vars.origin_slot, destination: vars.dest,
    destinationSlot: vars.dest_slot, contents, finishTime: timing.finishTime, callerCrew: vars.caller_crew }, now);
  return next;
}
