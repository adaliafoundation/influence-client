export const sameInventory = (a, b) => a.id === b.id && a.label === b.label && a.slot === b.slot;

export const sumSelectedItems = selections => {
  const amounts = new Map();
  for (const selection of selections) {
    for (const { product, amount } of selection.items || []) {
      if (amount > 0) amounts.set(Number(product), (amounts.get(Number(product)) || 0) + amount);
    }
  }
  return [...amounts].map(([product, amount]) => ({ product, amount }));
};

export const setInventoryItems = (selections, inventory, items) => {
  selections = selections.filter(selection => selection.items === undefined || selection.items.length > 0);
  const existing = selections.findIndex(selection => sameInventory(selection, inventory));
  const selected = { ...inventory, items: items.filter(item => item.amount > 0) };
  if (!selected.items.length) return selections.filter(selection => !sameInventory(selection, inventory));
  if (existing < 0) return [...selections, selected];
  return selections.map((selection, index) => index === existing ? selected : selection);
};
