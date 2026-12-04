import useEntity from '~/hooks/useEntity';
import useBlockTime from '~/hooks/useBlockTime';
import { getCrewAbilityBonuses } from '~/lib/utils';
import { getModuleRemovalRestriction } from '~/lib/moduleRemoval';
import { useContext, useState } from 'react';
import { BuildingModule, Crewmate, Entity, Permission } from '@influenceth/sdk';
import GenericDialog from '~/components/GenericDialog';
import Button from '~/components/ButtonAlt';
import EntityName from '~/components/EntityName';
import ChainTransactionContext from '~/contexts/ChainTransactionContext';
import useCrewContext from '~/hooks/useCrewContext';
import { DeconstructionMaterialsSection, InventorySelectionDialog } from '../../actionDialogs/components';

export default function ModuleRecoveryDialog({ building, state, module, installation, asteroidId, onClose }) {
  const [destination, setDestination] = useState(null);
  const { data: destinationEntity } = useEntity(destination ? { id: destination.id, label: destination.label } : undefined);
  const [selecting, setSelecting] = useState(false);
  const { crew, authorize, recheckAuthorization } = useCrewContext();
  const { execute, getStatus } = useContext(ChainTransactionContext);
  const now = useBlockTime();
  const restriction = module ? getModuleRemovalRestriction({ building, state, module, bonuses: crew?._inventoryBonuses, now }) : null;
  const bonus = getCrewAbilityBonuses(Crewmate.ABILITY_IDS.DECONSTRUCTION_YIELD, crew)?.totalBonus || 1;
  const recovered = BuildingModule.getRecovery(module || { ...installation, virtual: false }, {
    bonusFixed64: BigInt(Math.floor(bonus * 2 ** 32))
  });
  const itemsReturned = Object.entries(recovered).map(([i, totalRequired]) => ({ i: Number(i), totalRequired }));
  const virtual = !!module?.virtual;
  const key = installation ? 'ModuleInstallCancel' : 'ModuleDismantle';
  const payload = { building: { label: Entity.IDS.BUILDING, id: building.id },
    caller_crew: { label: Entity.IDS.CREW, id: crew?.id },
    ...(installation ? { operation_id: installation.operationId.toString() } : { slot: module.slot }) };
  const pending = getStatus(key, payload) === 'pending';
  const canControl = authorize('controls', [crew, building], [crew, building]).status === 'allowed';
  const canReceive = virtual || (destinationEntity && authorize('can', [crew, destinationEntity, Permission.IDS.ADD_PRODUCTS], [crew, destinationEntity]).status === 'allowed');
  const submit = async () => {
    if (restriction || !canReceive) return;
    if ((await recheckAuthorization('controls', [crew, building], [crew, building])).status !== 'allowed') return;
    if (!virtual && (await recheckAuthorization('can', [crew, destinationEntity, Permission.IDS.ADD_PRODUCTS], [crew, destinationEntity])).status !== 'allowed') return;
    await execute(key, { ...payload, destination: virtual ? { label: 0, id: 0 } : { label: destination.label, id: destination.id },
      destination_slot: virtual ? 0 : destination.slot });
  };
  const products = itemsReturned.filter(item => item.totalRequired > 0).map(item => item.i);
  return <GenericDialog title={installation ? 'Cancel Installation' : 'Remove Module'}
    onReject={onClose} onConfirm={submit} confirmText={installation ? 'Cancel Installation' : 'Remove'}
    isTransaction loading={pending} disabled={!canControl || !canReceive || !!restriction || (!virtual && !destination)}>
    <p>{virtual ? 'This restoration module returns no materials.'
      : 'Recovered materials will be delivered to the selected inventory.'}</p>
    {restriction && <p role="status">{restriction}</p>}
    {!virtual && <DeconstructionMaterialsSection label="Recovered Materials" itemsReturned={itemsReturned} />}
    {installation && <p>The return journey starts after all supplies arrive.</p>}
    {!virtual && <>
      {destination && <EntityName id={destination.id} label={destination.label} />}
      <Button disabled={pending} onClick={() => setSelecting(true)}>Select Recovery Inventory</Button>
      <InventorySelectionDialog asteroidId={asteroidId} otherEntity={building} allowOtherEntity itemIds={products} itemIdsRequireAllAllowed
        open={selecting} onClose={() => setSelecting(false)} onSelected={setDestination} />
    </>}
  </GenericDialog>;
}
