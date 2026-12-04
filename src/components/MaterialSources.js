import styled from 'styled-components';
import AssetBlock from './AssetBlock';
import { CloseIcon } from './Icons';
import { useBuildingModuleStates } from '~/hooks/useBuildingModules';
import { withBuildingCapabilities } from '~/lib/buildingCapabilities';
import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { Product, SourceAllocation } from '@influenceth/sdk';
import Button from './ButtonAlt';
import EntityName from './EntityName';
import WarningAlert from './WarningAlert';
import { entityQueryOptions } from '~/hooks/useEntity';
import { allocateSupplies } from '~/lib/processSources';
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

export const useMaterialSources = (requirements, selections) => {
  const queries = useQueries({ queries: selections.map(entityQueryOptions) });
  const moduleQueries = useBuildingModuleStates(queries.map(query => query.data));
  const loading = queries.some(query => query.isPending) || moduleQueries.some(query => query.modulesEnabled && !query.data && !query.error);
  const error = queries.find(query => query.error)?.error || moduleQueries.find(query => query.error)?.error;
  const entities = queries.map((query, index) => withBuildingCapabilities(query.data, moduleQueries[index].data));
  const inventories = selections.map((selection, index) => ({
    inventory: { label: selection.label, id: selection.id }, slot: selection.slot,
    contents: entities[index]?.Inventories?.find(inventory => inventory.slot === selection.slot)?.contents || []
  }));
  const allocation = allocateSupplies(requirements, inventories);
  const activeEntities = entities.filter((entity, index) => entity && allocation.sources.some(source =>
    source.inventory.label === selections[index].label && source.inventory.id === selections[index].id && source.slot === selections[index].slot));
  return { ...allocation, loading, error, entities, activeEntities,
    ready: !loading && !error && requirements.length > 0 && allocation.missing.length === 0 };
};

export default function MaterialSources({ asteroidId, building, requirements, selections, onChange, disabled, allocations }) {
  const [open, setOpen] = useState(false);
  const supply = useMaterialSources(requirements, selections);
  const add = selection => {
    if (!selection || selections.some(item => item.label === selection.label && item.id === selection.id && item.slot === selection.slot)) return;
    onChange([...selections, selection]);
  };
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
    <Button disabled={disabled || selections.length >= SourceAllocation.MAX_SOURCES} onClick={() => setOpen(true)}>Add Inventory</Button>
    {supply.loading ? <p>Checking supplies…</p> : supply.error ? <WarningAlert><div>Unable to check supplies.</div></WarningAlert>
      : !disabled && supply.missing.length > 0 && <p>Still needed: {supply.missing.map(item => `${formatResourceAmount(item.amount, item.product)} ${Product.TYPES[item.product].name}`).join(', ')}</p>}
    <InventorySelectionDialog asteroidId={asteroidId} otherEntity={building} allowOtherEntity excludeSites isSourcing
      itemIds={requirements.map(item => item.product)} requirePresenceOfItemIds
      excludedInventories={selections} open={open} onClose={() => setOpen(false)} onSelected={add} />
  </Sources>;
}
