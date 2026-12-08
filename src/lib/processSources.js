import { SourceAllocation } from '@influenceth/sdk';

export const recipeInputs = (inputs, tally = 1) => {
  if (!Number.isFinite(tally) || tally <= 0) throw new Error('Choose a positive production amount.');
  const scale = 2n ** 32n;
  const magnitude = BigInt(Math.floor(tally * Number(scale)));
  return Object.entries(inputs).map(([product, amount]) => ({
    product: Number(product), amount: Number((BigInt(amount) * magnitude + scale - 1n) / scale)
  }));
};

export const processSources = ({ sources, origin, originSlot, requirements }) => {
  const allocations = sources || [{
    inventory: { id: origin.id, label: origin.label }, slot: originSlot, items: requirements
  }];
  SourceAllocation.validate(allocations, requirements);
  return allocations;
};

// Earlier selections supply first; subsequent inventories fill only the shortfall.
export const allocateSupplies = (requirements, inventories) => {
  const remaining = new Map(requirements.map(item => [item.product, item.amount]));
  const sources = [];
  const keys = new Set();
  for (const { inventory, slot, contents, items: selectedItems } of inventories) {
    const key = `${inventory.label}:${inventory.id}:${slot}`;
    if (keys.has(key)) throw new Error('This inventory is already selected.');
    keys.add(key);
    const stock = new Map(contents.map(item => [Number(item.product), item.amount]));
    const selected = selectedItems && new Map(selectedItems.map(item => [Number(item.product), item.amount]));
    const items = [];
    for (const [product, needed] of remaining) {
      const amount = Math.min(needed, stock.get(product) || 0, selected ? selected.get(product) || 0 : Infinity);
      if (amount > 0) {
        items.push({ product, amount });
        remaining.set(product, needed - amount);
      }
    }
    if (items.length) sources.push({ inventory, slot, items });
  }
  const missing = [...remaining].filter(([, amount]) => amount > 0).map(([product, amount]) => ({ product, amount }));
  return { sources, missing };
};
