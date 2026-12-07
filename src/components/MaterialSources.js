import styled from 'styled-components';
import AssetBlock from './AssetBlock';
import { CloseIcon } from './Icons';
import { useState } from 'react';
import useMaterialSources from '~/hooks/useMaterialSources';
import { Product } from '@influenceth/sdk';
import Button from './ButtonAlt';
import EntityName from './EntityName';
import WarningAlert from './WarningAlert';
import { InventorySelectionDialog, formatResourceAmount } from '~/game/interface/hud/actionDialogs/components';

const Sources = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  width: 100%;
  & > p { margin: 0; }
`;
const SourceHeader = styled.div`
  align-items: center;
  display: flex;
  gap: 8px;
  justify-content: space-between;
  & > span { color: white; overflow-wrap: anywhere; }
`;
const SourceContents = styled.div`
  color: ${p => p.theme.colors.main};
  font-size: 13px;
  line-height: 1.5;
`;

export { default as useMaterialSources } from '~/hooks/useMaterialSources';

export default function MaterialSources({ asteroidId, building, requirements, selections, onChange, disabled, allocations, addButtonLabel = 'Add Inventory', showMissing = true, children }) {
  const [open, setOpen] = useState(false);
  const supply = useMaterialSources(requirements, selections);
  return <Sources>
    {selections.map((selection, index) => <AssetBlock key={`${selection.label}:${selection.id}:${selection.slot}`}>
      <SourceHeader>
        <span><EntityName id={selection.id} label={selection.label} /></span>
        {!disabled && <Button size="icon" aria-label={`Remove source ${index + 1}`}
          onClick={() => onChange(selections.filter((_, i) => i !== index))}><CloseIcon /></Button>}
      </SourceHeader>
      <SourceContents>{(allocations || supply.sources).find(source => source.inventory.label === selection.label && source.inventory.id === selection.id && source.slot === selection.slot)
        ?.items.map(item => <div key={item.product}>{formatResourceAmount(item.amount, item.product)} {Product.TYPES[item.product].name}</div>)}</SourceContents>
    </AssetBlock>)}
    <Button disabled={disabled} onClick={() => setOpen(true)}>{addButtonLabel}</Button>
    {children}
    {supply.loading ? <p>Checking supplies…</p> : supply.error ? <WarningAlert><div>Unable to check supplies.</div></WarningAlert>
      : showMissing && !disabled && supply.missing.length > 0 && <p>Still needed: {supply.missing.map(item => `${formatResourceAmount(item.amount, item.product)} ${Product.TYPES[item.product].name}`).join(', ')}</p>}
    <InventorySelectionDialog asteroidId={asteroidId} otherEntity={building} allowOtherEntity excludeSites isSourcing
      requirements={requirements} initialSelections={selections}
      open={open} onClose={() => setOpen(false)} onSelected={onChange} />
  </Sources>;
}
