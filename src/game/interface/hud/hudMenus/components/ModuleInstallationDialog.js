import useBlockTime from '~/hooks/useBlockTime';
import useSourceArrivals from '~/hooks/useSourceArrivals';
import { formatTimer, getCrewAbilityBonuses, locationsArrToObj } from '~/lib/utils';
import { useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import useAsteroid from '~/hooks/useAsteroid';
import useLot from '~/hooks/useLot';
import useEntity from '~/hooks/useEntity';
import useStore from '~/hooks/useStore';
import ActionSubmissionProvider from '~/components/ActionSubmissionProvider';
import { useActionSubmission } from '~/contexts/ActionSubmissionContext';
import Button from '~/components/ButtonAlt';
import { ConstructIcon, TransferToSiteIcon, MarketBuyIcon } from '~/components/Icons';
import { ActionDialogInner, ActionDialogShell } from '../../ActionDialog';
import { ActionDialogBody, ActionDialogHeader, ActionDialogFooter, ActionDialogStats, BuildingRequirementsSection, FlexSection, FlexSectionBlock, FlexSectionSpacer, MultiSourceWrapper, InventorySelectionDialog, formatTimeRequirements } from '../../actionDialogs/components';
import actionStage from '~/lib/actionStages';
import { Asteroid, BuildingModule, Crewmate, Entity, Lot, Permission } from '@influenceth/sdk';
import WarningAlert from '~/components/WarningAlert';
import { getModuleInstallationRestriction } from '~/lib/moduleRemoval';
import BuildingModuleCard from '~/components/BuildingModuleCard';
import MaterialSources, { useMaterialSources } from '~/components/MaterialSources';
import ChainTransactionContext from '~/contexts/ChainTransactionContext';
import useCrewContext from '~/hooks/useCrewContext';
import { recipeInputs } from '~/lib/processSources';

function ModuleInstallationContent({ building, state, slot, moduleType: type, asteroidId, onClose }) {
  const [selections, setSelections] = useState([]);
  const submission = useActionSubmission();
  const [marketPickerOpen, setMarketPickerOpen] = useState(false);
  const [marketSelection, setMarketSelection] = useState();
  const { data: marketDestination } = useEntity(marketSelection);
  const { crew, authorize, recheckAuthorization } = useCrewContext();
  const { execute, getStatus } = useContext(ChainTransactionContext);
  const requirements = type ? recipeInputs(BuildingModule.getType(type).inputs) : [];
  const supply = useMaterialSources(requirements, selections);
  const blockTime = useBlockTime();
  const { data: asteroid } = useAsteroid(asteroidId);
  const setAction = useStore(s => s.dispatchActionDialog);
  const travelBonus = getCrewAbilityBonuses(Crewmate.ABILITY_IDS.HOPPER_TRANSPORT_TIME, crew).totalBonus;
  const distanceBonus = getCrewAbilityBonuses(Crewmate.ABILITY_IDS.FREE_TRANSPORT_DISTANCE, crew).totalBonus;
  const constructionBonus = getCrewAbilityBonuses(Crewmate.ABILITY_IDS.CONSTRUCTION_TIME, crew).totalBonus;
  const lotId = locationsArrToObj(building.Location?.locations || []).lotId;
  const { data: lot } = useLot(lotId);
  const arrivals = useSourceArrivals({ supplies: supply, asteroidId, lotId, crew, now: blockTime, travelBonus, distanceBonus });
  const eligible = !!type && BuildingModule.getType(type).buildingTypes.includes(state.layout.buildingType)
    && state.layout.modules.filter(module => module.type === type).length < BuildingModule.getType(type).max
    && slot >= 1 && slot <= BuildingModule.BUILDINGS[state.layout.buildingType].slots
    && !state.layout.modules.some(module => module.slot === slot) && !state.pending;
  const quote = eligible && BuildingModule.getInstallationQuote({ buildingType: state.layout.buildingType, layout: state.layout,
    moduleType: type, slot, bonusFixed64: BigInt(Math.floor(constructionBonus * 2 ** 32)), timeAcceleration: crew._timeAcceleration });
  const crewTravel = lotId && crew?._location?.lotId ? Asteroid.getLotTravelTimeReal(asteroidId,
    Lot.toIndex(crew._location.lotId), Lot.toIndex(lotId), travelBonus, distanceBonus, crew._timeAcceleration) : 0;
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
  const stage = pending ? actionStage.STARTING : actionStage.NOT_STARTED;
  const work = quote ? Number(quote.duration) : 0;
  const materialWait = Math.max(0, arrivals.duration - crewTravel);
  const crewTime = formatTimeRequirements([
    [crewTravel, 'Travel to Building'], [materialWait, 'Await Materials'],
    [Math.ceil(work / 8), 'Module Installation'], [crewTravel, 'Return to Crew Station']
  ]);
  const taskTime = formatTimeRequirements([
    [Math.max(crewTravel, arrivals.duration), 'Await Crew and Materials'], [work, 'Module Installation']
  ]);
  const displayedRequirements = requirements.map(item => ({
    i: item.product, totalRequired: item.amount, inTransit: 0,
    inInventory: supply.sources.reduce((total, source) => total + (source.items.find(product => product.product === item.product)?.amount || 0), 0)
  }));
  useEffect(() => {
    if (!marketDestination || !marketSelection) return;
    onClose();
    setAction('SHOPPING_LIST', { destination: marketDestination, destinationSlot: marketSelection.slot,
      preselect: { processId: BuildingModule.getType(type).processType } });
  }, [marketDestination, marketSelection, onClose, setAction, type]);
  return <ActionDialogShell><ActionDialogInner actionImage="Construction" stage={stage}>
    <ActionDialogHeader action={{ icon: <ConstructIcon />, label: 'Install Module' }} actionCrew={crew}
      location={{ asteroid, lot }} delayUntil={crew?.Crew?.readyAt} crewAvailableTime={crewTime}
      taskCompleteTime={taskTime} onClose={submission.requestClose} stage={stage} />
    <ActionDialogBody>
      {restriction && <WarningAlert severity="warning"><div>{restriction}</div></WarningAlert>}
      {!eligible && <WarningAlert severity="warning"><div>This module can no longer be installed in this slot. Return to building management to review its configuration.</div></WarningAlert>}
      <FlexSection>
        <FlexSectionBlock bodyStyle={{ height: 'auto', padding: 0 }}><BuildingModuleCard type={type} showEffect /></FlexSectionBlock>
        <FlexSectionSpacer />
        <MultiSourceWrapper>
          {type && <MaterialSources asteroidId={asteroidId} building={building} requirements={requirements}
            selections={selections} onChange={setSelections} disabled={pending || submission.busy} showMissing={false}
            addButtonLabel={<><TransferToSiteIcon /> <span>Source from Inventory</span></>}>
            <Button disabled={pending || submission.busy} onClick={() => setMarketPickerOpen(true)}><MarketBuyIcon /> <span>Source from Market</span></Button>
          </MaterialSources>}
        </MultiSourceWrapper>
      </FlexSection>
      <BuildingRequirementsSection label="Construction Materials" mode="gathering"
        requirementsMet={supply.ready} requirements={displayedRequirements} />
      {type && supply.ready && arrivals.error && <WarningAlert>{arrivals.error}</WarningAlert>}
      <ActionDialogStats stage={stage} stats={[
        { label: 'Crew Travel', value: formatTimer(crewTravel * 2), isTimeStat: true },
        { label: 'Material Transport', value: formatTimer(arrivals.duration), isTimeStat: true },
        { label: 'Installation Time', value: formatTimer(work), isTimeStat: true }
      ]} />
    </ActionDialogBody>
    <InventorySelectionDialog asteroidId={asteroidId} otherEntity={building} allowOtherEntity excludeSites
      itemIds={requirements.map(item => item.product)} itemIdsRequireAllAllowed
      open={marketPickerOpen} onClose={() => setMarketPickerOpen(false)} onSelected={selection => {
        setMarketSelection(selection);
        setMarketPickerOpen(false);
      }} />
    <ActionDialogFooter onClose={onClose} onGo={install} goLabel="Install" stage={stage}
      crewAvailableTime={crewTime} taskCompleteTime={taskTime} isSequenceable waitForCrewReady
      disabled={!eligible || !supply.ready || !canSupply || !canControl || !!state.pending || !!restriction || !!arrivals.error} />
  </ActionDialogInner></ActionDialogShell>;
}

export default function ModuleInstallationDialog(props) {
  return createPortal(<ActionSubmissionProvider onClose={props.onClose} onSuccess={props.onClose}>
    <ModuleInstallationContent {...props} />
  </ActionSubmissionProvider>, document.body);
}
