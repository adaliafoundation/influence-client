import useBlockTime from '~/hooks/useBlockTime';
import useSourceArrivals from '~/hooks/useSourceArrivals';
import { formatTimer, getCrewAbilityBonuses, locationsArrToObj } from '~/lib/utils';
import { useContext, useState } from 'react';
import { Asteroid, BuildingModule, Crewmate, Entity, Lot, Permission } from '@influenceth/sdk';
import WarningAlert from '~/components/WarningAlert';
import { getModuleInstallationRestriction } from '~/lib/moduleRemoval';
import GenericDialog from '~/components/GenericDialog';
import BuildingModuleCard from '~/components/BuildingModuleCard';
import MaterialSources, { useMaterialSources } from '~/components/MaterialSources';
import ChainTransactionContext from '~/contexts/ChainTransactionContext';
import useCrewContext from '~/hooks/useCrewContext';
import { recipeInputs } from '~/lib/processSources';

export default function ModuleInstallationDialog({ building, state, slot, moduleType: type, asteroidId, onClose }) {
  const [selections, setSelections] = useState([]);
  const { crew, authorize, recheckAuthorization } = useCrewContext();
  const { execute, getStatus } = useContext(ChainTransactionContext);
  const requirements = type ? recipeInputs(BuildingModule.getType(type).inputs) : [];
  const supply = useMaterialSources(requirements, selections);
  const blockTime = useBlockTime();
  const travelBonus = getCrewAbilityBonuses(Crewmate.ABILITY_IDS.HOPPER_TRANSPORT_TIME, crew).totalBonus;
  const distanceBonus = getCrewAbilityBonuses(Crewmate.ABILITY_IDS.FREE_TRANSPORT_DISTANCE, crew).totalBonus;
  const constructionBonus = getCrewAbilityBonuses(Crewmate.ABILITY_IDS.CONSTRUCTION_TIME, crew).totalBonus;
  const lotId = locationsArrToObj(building.Location?.locations || []).lotId;
  const arrivals = useSourceArrivals({ supplies: supply, asteroidId, lotId, crew, now: blockTime, travelBonus, distanceBonus });
  const eligible = !!type && BuildingModule.getType(type).buildingTypes.includes(state.layout.buildingType)
    && state.layout.modules.filter(module => module.type === type).length < BuildingModule.getType(type).max
    && slot >= 1 && slot <= BuildingModule.BUILDINGS[state.layout.buildingType].slots
    && !state.layout.modules.some(module => module.slot === slot) && !state.pending;
  const quote = eligible && BuildingModule.getInstallationQuote({ buildingType: state.layout.buildingType, layout: state.layout,
    moduleType: type, slot, bonusFixed64: BigInt(Math.floor(constructionBonus * 2 ** 32)), timeAcceleration: crew._timeAcceleration });
  const crewTravel = lotId && crew?._location?.lotId ? Asteroid.getLotTravelTimeReal(asteroidId,
    Lot.toIndex(crew._location.lotId), Lot.toIndex(lotId), travelBonus, distanceBonus, crew._timeAcceleration) : 0;
  const duration = quote ? Math.max(crewTravel, arrivals.duration) + Number(quote.duration) : 0;
  const canSupply = supply.activeEntities.every(entity => authorize('can', [crew, entity, Permission.IDS.REMOVE_PRODUCTS], [crew, entity]).status === 'allowed');
  const canControl = authorize('controls', [crew, building], [crew, building]).status === 'allowed';
  const payload = { building: { label: Entity.IDS.BUILDING, id: building.id }, caller_crew: { label: Entity.IDS.CREW, id: crew?.id } };
  const restriction = getModuleInstallationRestriction(building);
  const pending = getStatus('ModuleInstallStart', payload) === 'pending';
  const install = async () => {
    if (!eligible || arrivals.error || restriction || !type || !supply.ready || state.pending) return;
    if ((await recheckAuthorization('controls', [crew, building], [crew, building])).status !== 'allowed') return;
    for (const entity of supply.activeEntities) {
      if ((await recheckAuthorization('can', [crew, entity, Permission.IDS.REMOVE_PRODUCTS], [crew, entity])).status !== 'allowed') return;
    }
    await execute('ModuleInstallStart', { ...payload, slot, module_type: BuildingModule.getTypeId(type), sources: supply.sources });
  };
  return <GenericDialog title="Install Module" onReject={onClose} onConfirm={install} confirmText="Install"
    isTransaction loading={pending} disabled={!eligible || !supply.ready || !canSupply || !canControl || !!state.pending || !!restriction || !!arrivals.error}>
    {restriction && <WarningAlert severity="warning"><div>{restriction}</div></WarningAlert>}
    <BuildingModuleCard type={type} showEffect />
    {!eligible && <WarningAlert severity="warning"><div>This module can no longer be installed in this slot. Return to building management to review its configuration.</div></WarningAlert>}
    {type && <MaterialSources asteroidId={asteroidId} building={building} requirements={requirements}
      selections={selections} onChange={setSelections} disabled={pending} />}
    {type && supply.ready && !arrivals.error && <p>Installation time: {formatTimer(duration)}</p>}
    {type && supply.ready && arrivals.error && <WarningAlert>{arrivals.error}</WarningAlert>}
  </GenericDialog>;
}
