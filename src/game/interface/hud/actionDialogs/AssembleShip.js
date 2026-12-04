import useSourceArrivals from '~/hooks/useSourceArrivals';
import useBuildingModules from '~/hooks/useBuildingModules';
import { getAssemblyTimes, getModuleStartRestriction } from '~/lib/moduleProduction';
import MaterialSources, { useMaterialSources } from '~/components/MaterialSources';
import { recipeInputs } from '~/lib/processSources';
import useProductionAuthorization from '~/hooks/useProductionAuthorization';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Asteroid, Building, Crewmate, Entity, Lot, Permission, Product, Ship, Time } from '@influenceth/sdk';


import { ForwardIcon, AssembleShipIcon, InventoryIcon, LocationIcon, SwayIcon, AgreementIcon } from '~/components/Icons';
import useCrewContext from '~/hooks/useCrewContext';
import { reactBool, formatTimer, locationsArrToObj, getCrewAbilityBonuses, formatFixed, getProcessorLeaseSelections, getProcessorLeaseConfig } from '~/lib/utils';

import { ActionDialogFooter, ActionDialogHeader, ActionDialogStats, ActionDialogBody, FlexSection, FlexSectionSpacer, FlexSectionBlock, RecipeSlider, TransferDistanceDetails, ProcessInputSquareSection, formatMass, ProcessSelectionDialog, LotInputBlock, TravelBonusTooltip, getTripDetails, getBonusDirection, TimeBonusTooltip, InventorySelectionDialog, InventoryInputBlock, ShipImage, ProgressBarSection, LandingSelectionDialog, ProcessSelectionBlock, LeaseTooltip, LeaseDetailsLabel, AssetSellerIndicator, formatTimeRequirements } from './components';
import useLot from '~/hooks/useLot';
import { ActionDialogInner, useAsteroidAndLot } from '../ActionDialog';
import actionStages from '~/lib/actionStages';
import theme, { hexToRGB } from '~/theme';
import useDryDockManager from '~/hooks/actionManagers/useDryDockManager';
import useEntity from '~/hooks/useEntity';
import formatters from '~/lib/formatters';
import useActionCrew from '~/hooks/useActionCrew';
import useBlockTime from '~/hooks/useBlockTime';
import useCrew from '~/hooks/useCrew';

const SECTION_WIDTH = 1046;

const shipContructionProcesses = [Ship.IDS.SHUTTLE, Ship.IDS.LIGHT_TRANSPORT, Ship.IDS.HEAVY_TRANSPORT].map((i) => ({
  i,
  name: `${Ship.TYPES[i].name} Integration`,
  inputs: Ship.CONSTRUCTION_TYPES[i].requirements,
  outputs: null,
  batched: false,
  setupTime: Ship.CONSTRUCTION_TYPES[i].setupTime,
  recipeTime: Ship.CONSTRUCTION_TYPES[i].constructionTime
}));

const AssembleShip = ({ asteroid, lot, dryDockManager, stage, ...props }) => {
  const { currentAssembly, startShipAssembly, finishShipAssembly } = dryDockManager;

  const crew = useActionCrew(currentAssembly);
  const blockTime = useBlockTime();
  const modules = useBuildingModules(lot?.building);
  const moduleRestriction = getModuleStartRestriction(modules);
  const { crewAuthorization, authorize, crew: selectedCrew } = useCrewContext();

  const { data: buildingOwner } = useCrew(lot?.building?.Control?.controller?.id);

  const [selectedOrigins, setSelectedOrigins] = useState(() => currentAssembly?.sources?.map(source => ({ ...source.inventory, slot: source.slot }))
    || (currentAssembly?.origin ? [{ ...currentAssembly.origin, slot: currentAssembly.originSlot }] : []));
  const selectedOrigin = selectedOrigins[0];
  const setSelectedOrigin = selection => setSelectedOrigins(selection ? [selection] : []);
  const { data: origin } = useEntity(selectedOrigin);
  const originLotId = useMemo(() => origin && locationsArrToObj(origin?.Location?.locations || []).lotId, [origin]);
  const originLotIndex = useMemo(() => Lot.toIndex(originLotId), [originLotId]);
  const { data: originLot } = useLot(originLotId);
  const originSlot = selectedOrigin?.slot;
  // TODO: is both below and above needed? just using below in other Process action dialogs...


  const { data: currentDestinationEntity } = useEntity(currentAssembly?.destination ? { ...currentAssembly.destination } : undefined);
  const [selectedDestinationIndex, setSelectedDestinationIndex] = useState();
  const destinationLotId = Lot.toId(asteroid?.id, selectedDestinationIndex);
  const { data: destinationLot } = useLot(destinationLotId);
  const destination = destinationLot?.building || destinationLot;

  const assembledShip = currentAssembly?.shipId ? { id: currentAssembly.shipId, label: Entity.IDS.SHIP } : null;
  const destinationAccess = destination?.label === Entity.IDS.BUILDING
    ? authorize('spaceportProtection', [selectedCrew, assembledShip, destination], [selectedCrew, assembledShip, destination]).status === 'allowed'
    : !!destination;
  const amount = 1;
  const [shipType, setShipType] = useState(currentAssembly?.shipType);
  const [destinationSelectorOpen, setDestinationSelectorOpen] = useState(false);
  const [originSelectorOpen, setOriginSelectorOpen] = useState(false);
  const [processSelectorOpen, setProcessSelectorOpen] = useState(false);

  useEffect(() => {
    if (currentDestinationEntity) {
      setSelectedDestinationIndex(
        Lot.toIndex(currentDestinationEntity?.Location?.locations?.find((l) => l.label === Entity.IDS.LOT)?.lotId)
      )
    }
  }, [currentDestinationEntity]);

  // TODO: if shipType is changed, reset origin and originSlot?
  //  or at least re-eval which inputs are available in grid

  const process = shipType && shipContructionProcesses.find((p) => p.i === shipType);
  const requirements = process && amount > 0 ? recipeInputs(process.inputs, amount) : [];
  const supplies = useMaterialSources(requirements, selectedOrigins);
  const suppliedContents = new Map();
  supplies.entities.forEach((entity, index) => {
    entity?.Inventories?.find(inventory => inventory.slot === selectedOrigins[index].slot)?.contents?.forEach(item => {
      suppliedContents.set(item.product, (suppliedContents.get(item.product) || 0) + item.amount);
    });
  });
  const originInventory = selectedOrigins.length ? { slot: selectedOrigin.slot,
    contents: [...suppliedContents].map(([product, amount]) => ({ product, amount })) } : null;

  const shipConfig = shipType ? Ship.getType(shipType) : null;
  const shipConstruction = shipType ? Ship.getConstructionType(shipType) : null;

  const [crewTravelBonus, crewDistBonus, assemblyTimeBonus] = useMemo(() => {
    const bonusIds = [
      Crewmate.ABILITY_IDS.HOPPER_TRANSPORT_TIME,
      Crewmate.ABILITY_IDS.FREE_TRANSPORT_DISTANCE,
      Crewmate.ABILITY_IDS.SHIP_INTEGRATION_TIME,
    ];
    const abilities = getCrewAbilityBonuses(bonusIds, crew);
    return bonusIds.map((id) => abilities[id] || {});
  }, [crew]);

  const [assemblyTime, setupTime] = useMemo(() => {
    if (!shipConstruction) return [0, 0];
    const times = getAssemblyTimes({ shipType, bonus: assemblyTimeBonus.totalBonus,
      timeAcceleration: crew?._timeAcceleration, modules: modules.data });
    return [times.processing, times.setup];
  }, [crew?._timeAcceleration, assemblyTimeBonus, shipConstruction, shipType, modules.data]);

  const { totalTime: crewTravelTime, tripDetails } = useMemo(() => {
    if (!asteroid?.id || !crew?._location?.lotId || !lot?.id) return {};
    const crewLotIndex = Lot.toIndex(crew?._location?.lotId);
    return getTripDetails(asteroid.id, crewTravelBonus, crewDistBonus, crewLotIndex, [
      { label: 'Travel to Dry Dock', lotIndex: Lot.toIndex(lot.id) },
      { label: 'Return to Crew Station', lotIndex: crewLotIndex },
    ], crew?._timeAcceleration);
  }, [asteroid?.id, lot?.id, crew?._location?.lotId, crew?._timeAcceleration, crewTravelBonus, crewDistBonus]);

  const sourceArrivals = useSourceArrivals({ supplies, asteroidId: asteroid?.id, lotId: lot?.id, crew,
    now: blockTime, travelBonus: crewTravelBonus.totalBonus, distanceBonus: crewDistBonus.totalBonus });
  const inputTransportDistance = sourceArrivals.distance;
  const inputTransportTime = sourceArrivals.duration;

  const [outputTransportDistance] = useMemo(() => {
    if (!lot?.id || !destinationLot?.id) return [];
    return [
      Asteroid.getLotDistance(asteroid?.id, Lot.toIndex(lot?.id), Lot.toIndex(destinationLot?.id)) || 0,
      Asteroid.getLotTravelTimeReal(
        asteroid?.id,
        Lot.toIndex(lot?.id),
        Lot.toIndex(destinationLot?.id),
        crewTravelBonus.totalBonus,
        crewDistBonus.totalBonus,
        crew?._timeAcceleration
      )
    ];
  }, [asteroid?.id, lot?.id, crew?._timeAcceleration, destinationLot?.id, crewDistBonus, crewTravelBonus]);

  const [inputArr, inputMass, inputVolume] = useMemo(() => {
    if (!process || !amount) return [[], 0, 0, [], 0, 0];
    const inputArr = Object.keys(process?.inputs || {}).map(Number);
    return [
      inputArr,
      inputArr.reduce((sum, i) => sum + process.inputs[i] * (Product.TYPES[i].massPerUnit || 0), 0),
      inputArr.reduce((sum, i) => sum + process.inputs[i] * (Product.TYPES[i].volumePerUnit || 0), 0),
    ];
  }, [process]);

  const [crewTimeRequirement, estimatedTaskTimeRequirement] = useMemo(() => {
    const oneWayCrewTravelTime = crewTravelTime / 2;
    return [
      [
        [oneWayCrewTravelTime, 'Travel to Shipyard'],
        inputTransportTime > oneWayCrewTravelTime ? [inputTransportTime - oneWayCrewTravelTime, 'Delay for Input Arrival'] : null,
        [Time.getCrewLaborDuration(setupTime + assemblyTime), 'On-site Crew Labor'],
        [oneWayCrewTravelTime, 'Return to Station'],
      ],
      [
        [inputTransportTime, 'Receive Input Materials at Shipyard'],
        oneWayCrewTravelTime > inputTransportTime ? [oneWayCrewTravelTime - inputTransportTime, 'Delay for Crew Arrival'] : null,
        [setupTime, 'Prepare for Ship Assembly'],
        [assemblyTime, 'Assemble Ship'],
      ]
    ].map(formatTimeRequirements);
  }, [crewTravelTime, inputTransportTime, setupTime, assemblyTime]);

  const taskTimeRequirement = currentAssembly?.finishTime && currentAssembly?.startTime
    ? formatTimeRequirements(currentAssembly.finishTime - currentAssembly.startTime)
    : estimatedTaskTimeRequirement;

  const stats = useMemo(() => ([
    {
      label: 'Crew Travel',
      value: formatTimer(crewTravelTime),
      direction: getBonusDirection(crewTravelBonus),
      isTimeStat: true,
      tooltip: (
        <TravelBonusTooltip
          bonus={crewTravelBonus}
          totalTime={crewTravelTime}
          tripDetails={tripDetails}
          crewRequired="start" />
      )
    },
    {
      label: 'Assembly Time',
      value: formatTimer(assemblyTime),
      direction: getBonusDirection(assemblyTimeBonus),
      isTimeStat: true,
      tooltip: (
        <TimeBonusTooltip
          bonus={assemblyTimeBonus}
          title="Assembly Time"
          totalTime={assemblyTime}
          crewRequired="start" />
      )
    },
    {
      label: 'Transport Distance',
      value: `${formatFixed(inputTransportDistance, 1)} km`,
      direction: 0
    },
    {
      label: 'Transport Time',
      value: formatTimer(inputTransportTime),
      direction: getBonusDirection(crewTravelBonus),
      isTimeStat: true,
      tooltip: (
        <TimeBonusTooltip
          bonus={crewTravelBonus}
          title="Transport Time"
          totalTime={inputTransportTime}
          crewRequired="start" />
      )
    },
  ]), [assemblyTime, assemblyTimeBonus, crewTravelTime, crewTravelBonus, tripDetails, inputTransportDistance, inputTransportTime]);

  const prepaidLeaseConfig = useMemo(() => {
    return getProcessorLeaseConfig(lot?.building, Permission.IDS.ASSEMBLE_SHIP, crew, blockTime, crewAuthorization(Permission.IDS.ASSEMBLE_SHIP, lot?.building));
  }, [crewAuthorization, blockTime, crew, lot?.building]);

  const { leasePayment, desiredLeaseTerm, actualLeaseTerm } = useMemo(() => {
    return getProcessorLeaseSelections(
      prepaidLeaseConfig,
      taskTimeRequirement?.total || 0,
      crew?.Crew?.readyAt,
      blockTime
    );
  }, [blockTime, crew?.Crew?.readyAt, prepaidLeaseConfig, taskTimeRequirement?.total]);

  const productionAuthorization = useProductionAuthorization({
    kind: 'assemble', crew, facility: lot?.building, origin, sources: supplies.activeEntities,
    duration: taskTimeRequirement?.total, lease: leasePayment > 0 && { recipient: buildingOwner?.Crew?.delegatedTo, term: actualLeaseTerm, termPrice: leasePayment }
  });

  const onStart = useCallback(async () => {
    if (moduleRestriction) return;
    if ((await productionAuthorization.recheck()).status !== 'allowed') return;
    if (leasePayment && !buildingOwner?.Crew?.delegatedTo) return;
    return startShipAssembly(
      shipType,
      origin,
      originSlot,
      leasePayment > 0 && {
        recipient: buildingOwner.Crew.delegatedTo,
        term: actualLeaseTerm,
        termPrice: leasePayment,
      },
      supplies.sources
    );
  }, [moduleRestriction, supplies.sources, productionAuthorization,
    actualLeaseTerm,
    buildingOwner,
    leasePayment,
    shipType,
    origin,
    originSlot
  ]);

  const onFinish = useCallback(() => {
    return finishShipAssembly(destination);
  }, [destination]);

  const isOriginSufficient = supplies.ready && !sourceArrivals.error;

  return (
    <>
      <ActionDialogHeader
        action={{
          icon: <AssembleShipIcon />,
          label: 'Assemble Ship',
        }}
        actionCrew={crew}
        location={{ asteroid, lot }}
        delayUntil={currentAssembly?.startTime || crew?.Crew?.readyAt}
        crewAvailableTime={crewTimeRequirement}
        taskCompleteTime={taskTimeRequirement}
        onClose={props.onClose}
        stage={stage}
        wide />

      {/* TODO: conditional if lease */}
      <ActionDialogBody>
        <FlexSection style={{ marginBottom: 32, width: SECTION_WIDTH }}>
          <LotInputBlock
            lot={lot}
            title="Assembly Location"
            titleDetails={prepaidLeaseConfig && <LeaseDetailsLabel />}
            disabled={stage !== actionStages.NOT_STARTED}
            imageProps={prepaidLeaseConfig && {
              bottomBanner: leasePayment > 0 && (
                <>
                  <SwayIcon />
                  {formatFixed(leasePayment / 1e6, 1)}
                </> 
              ),
              iconBorderColor: `rgba(${theme.colors.successDarkRGB}, 0.5)`,
              iconBadge: <AgreementIcon />,
              iconBadgeCorner: theme.colors.successDark
            }}
            tooltip={prepaidLeaseConfig && (
              <LeaseTooltip
                desiredTerm={desiredLeaseTerm}
                permId={Permission.IDS.ASSEMBLE_SHIP}
                {...prepaidLeaseConfig}
              />
            )}
            addChildren={prepaidLeaseConfig && <AssetSellerIndicator crewId={lot?.building?.Control?.controller?.id} />}
            bodyStyle={prepaidLeaseConfig && { background: `rgba(${theme.colors.successDarkRGB}, 0.1)` }}
            style={{ width: 350 }}
          />

          <FlexSectionSpacer />

          <FlexSectionBlock
            title="Assembly Process"
            titleDetails={!shipConstruction ? undefined : (
              <span style={{ fontSize: '85%' }}>Setup Time: {formatTimer(setupTime)}</span>
            )}
            bodyStyle={{ padding: 0 }}
            style={{ alignSelf: 'flex-start', width: '592px' }}>

            <ProcessSelectionBlock
              onClick={stage === actionStages.NOT_STARTED ? () => setProcessSelectorOpen(true) : undefined}
              selectedProcess={process}
            />

            <RecipeSlider
              amount={1}
              disabled
              overrideSliderLabel={<div><b style={{ color: 'white' }}>1</b> Ship</div>}
              processingTime={assemblyTime || 0}
              min={0}
              max={1}
            />
          </FlexSectionBlock>
        </FlexSection>

        <FlexSection style={{ width: SECTION_WIDTH }}>

          <div style={{ width: 350 }}>
            <MaterialSources asteroidId={asteroid?.id} building={lot?.building} requirements={requirements}
              allocations={stage !== actionStages.NOT_STARTED ? currentAssembly?.sources : undefined}
              selections={selectedOrigins} onChange={setSelectedOrigins} disabled={!process || stage !== actionStages.NOT_STARTED} />

            {['READY_TO_COMPLETE', 'COMPLETING', 'COMPLETED'].includes(stage) && (
              <LotInputBlock
                title="Delivery Destination"
                titleDetails={<TransferDistanceDetails distance={outputTransportDistance} timeBonus={crewTravelBonus.totalBonus} distanceBonus={crewDistBonus.totalBonus} />}
                disabled={stage !== actionStages.READY_TO_COMPLETE}
                lot={destinationLot}
                isSelected={stage === actionStages.READY_TO_COMPLETE}
                onClick={() => { setDestinationSelectorOpen(true) }}
                style={{ marginBottom: 20, width: '100%' }}
                fallbackSublabel="Destination" />
            )}
          </div>

          <FlexSectionSpacer style={{ alignItems: 'flex-start', paddingTop: '54px' }}>
            <ForwardIcon />
          </FlexSectionSpacer>

          <div style={{ alignSelf: 'flex-start', width: '280px' }}>
            <ProcessInputSquareSection
              input
              title={
                process
                  ? <>Required: <b style={{ color: 'white', marginLeft: 4 }}>{inputArr.length || 0} Products</b></>
                  : `Requirements`
              }
              products={
                process
                  ? inputArr.map((i) => ({ i, recipe: process.inputs[i], amount: process.inputs[i] * amount }))
                  : []
              }
              source={originInventory}
              stage={stage}
              style={{ width: '100%' }} />
          </div>

          <FlexSectionSpacer />

          <div style={{ alignSelf: 'flex-start', height: '280px', width: '280px' }}>
            <FlexSectionBlock
              title={shipConstruction ? <>Produced: <b style={{ color: 'white', marginLeft: 4 }}>1 Ship</b></> : `Production`}
              bodyStyle={{ alignItems: 'center', display: 'flex', height: '252px', justifyContent: 'center', padding: 0 }}
              style={{ width: '100%' }}>
                {shipType && (
                  <ShipImage
                    iconBadge={`+${formatMass(shipConfig.hullMass)}`}
                    iconBadgeColor={theme.colors.green}
                    shipType={shipType}
                    size="w400"
                    style={{
                      background: `rgba(${hexToRGB(theme.colors.green)}, 0.15)`,
                      borderColor: `rgba(${hexToRGB(theme.colors.green)}, 0.15)`,
                      height: 175,
                      width: 250,
                    }} />
                )}
            </FlexSectionBlock>
          </div>
        </FlexSection>

        {stage !== actionStages.NOT_STARTED && (
          <ProgressBarSection
            finishTime={currentAssembly?.finishTime}
            startTime={currentAssembly?.startTime}
            stage={stage}
            title="Progress"
            totalTime={taskTimeRequirement?.total || 0}
            width="100%"
          />
        )}

        <ActionDialogStats
          stage={stage}
          stats={stats}
          wide
        />

      </ActionDialogBody>

      {stage === actionStages.NOT_STARTED && productionAuthorization.message && <p role="status">{productionAuthorization.message}</p>}
      {stage === actionStages.NOT_STARTED && moduleRestriction && <p role="status">{moduleRestriction}</p>}
      {stage === actionStages.NOT_STARTED && sourceArrivals.error && <p role="status">{sourceArrivals.error}</p>}
      <ActionDialogFooter
        crewAvailableTime={crewTimeRequirement}
        taskCompleteTime={taskTimeRequirement}
        disabled={!(
          (
            stage === actionStages.NOT_STARTED
            && process
            && !moduleRestriction
            && originInventory
            && isOriginSufficient
            && productionAuthorization.allowed
          )
          || (
            stage === actionStages.READY_TO_COMPLETE
            && destinationAccess
            && currentAssembly?._isAccessible
          )
        )}
        finalizeLabel="Deliver Ship"
        isSequenceable
        onFinalize={onFinish}
        goLabel={`${leasePayment ? 'Lease & ' : ''}Begin Assembly`}
        goLabelPrice={leasePayment}
        onGo={onStart}
        stage={stage}
        wide
        {...props} />

      {stage === actionStages.NOT_STARTED && (
        <>
          <ProcessSelectionDialog
            initialSelection={shipType}
            forceProcesses={shipContructionProcesses}
            onClose={() => setProcessSelectorOpen(false)}
            onSelected={setShipType}
            open={processSelectorOpen}
          />

          <InventorySelectionDialog
            asteroidId={asteroid.id}
            excludeSites
            otherEntity={lot.building}
            isSourcing
            itemIds={inputArr}
            onClose={() => setOriginSelectorOpen(false)}
            onSelected={setSelectedOrigin}
            open={originSelectorOpen}
            requirePresenceOfItemIds
          />
        </>
      )}
      {stage === actionStages.READY_TO_COMPLETE && (
        <LandingSelectionDialog
          asteroid={asteroid}
          deliveryMode
          initialSelection={selectedDestinationIndex}
          onClose={() => setDestinationSelectorOpen(false)}
          onSelected={setSelectedDestinationIndex}
          originLotIndex={Lot.toIndex(lot?.id)}
          open={destinationSelectorOpen}
          ship={{ ...assembledShip, Ship: { shipType } }}
        />
      )}
    </>
  );
};

const Wrapper = (props) => {
  const { asteroid, lot, isLoading } = useAsteroidAndLot(props);
  const dryDockManager = useDryDockManager(lot?.id, props.dryDockSlot || 1);
  const { actionStage } = dryDockManager;

  useEffect(() => {
    if (!asteroid || !lot) {
      if (!isLoading) {
        if (props.onClose) props.onClose();
      }
    }
  }, [asteroid, lot, isLoading]);

  return (
    <ActionDialogInner
      actionImage={`Production_${Building.IDS.SHIPYARD}`}
      isLoading={reactBool(isLoading)}
      stage={actionStage}
      extraWide>
      <AssembleShip
        asteroid={asteroid}
        lot={lot}
        dryDockManager={dryDockManager}
        stage={actionStage}
        {...props} />
    </ActionDialogInner>
  )
};

export default Wrapper;
