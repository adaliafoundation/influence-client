const { TextEncoder, TextDecoder } = require('util');
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
const { Entity, Inventory, Product } = require('@influenceth/sdk');
const { quoteShipmentPlan, shipmentVariables, validateShipmentPlan } = require('./shipmentPlan');

const product = Product.IDS.CEMENT;
const unit = Product.TYPES[product];
const inventory = amount => ({ slot: 2, inventoryType: Inventory.IDS.WAREHOUSE_PRIMARY,
  status: Inventory.STATUSES.AVAILABLE, mass: amount * unit.massPerUnit, volume: amount * unit.volumePerUnit,
  contents: [{ product, amount }] });
const entities = [1, 2].map(id => ({ id, label: Entity.IDS.BUILDING, Inventories: [inventory(100000)] }));
const sources = entities.map(entity => ({ inventory: { id: entity.id, label: entity.label }, slot: 2, items: [{ product, amount: 10 }] }));
const destination = { id: 3, label: Entity.IDS.BUILDING, Inventories: [inventory(0)] };
const args = { sources, entities, destination, destinationSlot: 2, bonuses: { mass: 1, volume: 1 }, inventoryV2: false };

test('validates the combined cargo and creates a separate system call for each origin', () => {
  expect(validateShipmentPlan(args)).toEqual({ items: [{ product, amount: 20 }], mass: 20 * unit.massPerUnit, volume: 20 * unit.volumePerUnit });
  const vars = shipmentVariables(sources, destination, 2, { id: 7 }, { '5:1:2': 12 });
  expect(vars).toHaveLength(2);
  expect(vars[0]).toMatchObject({ origin: sources[0].inventory, dest: { id: 3, label: 5 }, dest_slot: 2, price: 12000000, caller_crew: { id: 7, label: 1 } });
  expect(vars[1].price).toBe(0);
  expect(shipmentVariables(sources, destination, 2, { id: 7 })[0]).not.toHaveProperty('price');
  expect(() => shipmentVariables(sources, destination, 2, { id: 7 }, { '5:1:2': -1 })).toThrow('SWAY');
});

test('prevents duplicate origins, empty shipments, self transfers and unavailable stock', () => {
  expect(() => validateShipmentPlan({ ...args, sources: [sources[0], sources[0]] })).toThrow('once');
  expect(() => validateShipmentPlan({ ...args, sources: [{ ...sources[0], items: [] }] })).toThrow('Choose items');
  expect(() => validateShipmentPlan({ ...args, destination: entities[0] })).toThrow('different origin');
  expect(() => validateShipmentPlan({ ...args, sources: [{ ...sources[0], items: [{ product, amount: 100001 }] }] })).toThrow('enough goods');
});

test('checks capacity across origins and allows inventory V2 overflow', () => {
  const capacity = Inventory.getType(inventory(0).inventoryType, args.bonuses);
  const crowded = { ...destination, Inventories: [{ ...inventory(0), mass: capacity.massConstraint - 15 * unit.massPerUnit }] };
  expect(() => validateShipmentPlan({ ...args, destination: crowded, sources: sources.slice(0, 1) })).not.toThrow();
  expect(() => validateShipmentPlan({ ...args, destination: crowded })).toThrow('combined shipments');
  expect(() => validateShipmentPlan({ ...args, destination: crowded, inventoryV2: true })).not.toThrow();
});

test('construction plans may supply a shortfall partially but never oversupply it', () => {
  expect(() => validateShipmentPlan({ ...args, requirements: [{ product, amount: 30 }] })).not.toThrow();
  expect(() => validateShipmentPlan({ ...args, requirements: [{ product, amount: 15 }] })).toThrow('building still needs');
});

test('incoming product reservations count toward the shared uint32 limit', () => {
  const full = { ...destination, Inventories: [{ ...inventory(0), _productLogistics: [{ product, incoming: 2 ** 32 - 11 }] }] };
  expect(() => validateShipmentPlan({ ...args, destination: full, inventoryV2: true, sources: sources.slice(0, 1) })).not.toThrow();
  expect(() => validateShipmentPlan({ ...args, destination: full, inventoryV2: true })).toThrow('limit');
});

test('each delivery reserves the destination queue before quoting the next', () => {
  const target = { ...destination, Inventories: [{ ...inventory(9), _moduleCapacity: { massConstraint: 10 * unit.massPerUnit, volumeConstraint: 10 * unit.volumePerUnit } }] };
  const smallSources = sources.map(source => ({ ...source, items: [{ product, amount: 2 }] }));
  const quoted = quoteShipmentPlan({ ...args, sources: smallSources, destination: target, now: 100, inventoryV2: true, getTrip: () => ({ distance: 1, travel: 20 }) });
  expect(quoted[0].incomingHandling).toBeGreaterThan(0);
  expect(quoted[1].incomingHandling).toBeGreaterThan(quoted[0].incomingHandling);
  expect(quoted[1].duration).toBe(quoted[1].arrival + quoted[1].incomingHandling);
  const legacy = quoteShipmentPlan({ ...args, now: 100, getTrip: () => ({ distance: 1, travel: 20 }) });
  expect(legacy.map(route => route.duration)).toEqual([20, 20]);
});

test('destination restrictions reject goods outside a construction inventory mask', () => {
  const siteType = Object.entries(Inventory.TYPES).find(([, type]) => type.category === Inventory.CATEGORIES.SITE && type.productConstraints);
  const allowedProduct = Number(Object.keys(siteType[1].productConstraints)[0]);
  const forbidden = Number(Object.keys(Product.TYPES).find(id => !Object.prototype.hasOwnProperty.call(siteType[1].productConstraints, id)));
  const target = { ...destination, Inventories: [{ ...inventory(0), inventoryType: Number(siteType[0]) }] };
  const origins = [{ ...entities[0], Inventories: [{ ...inventory(0), contents: [{ product: forbidden, amount: 1 }] }] }];
  const source = { ...sources[0], items: [{ product: forbidden, amount: 1 }] };
  expect(() => validateShipmentPlan({ ...args, destination: target, entities: origins, sources: [source] })).toThrow('cannot store');
  expect(allowedProduct).toBeGreaterThan(0);
});
