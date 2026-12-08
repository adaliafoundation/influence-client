import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { Asteroid, Crewmate, Inventory, Permission, Product } from '@influenceth/sdk';
import Button from '~/components/ButtonAlt';
import IconButton from '~/components/IconButton';
import AssetBlock from '~/components/AssetBlock';
import EntityName from '~/components/EntityName';
import HorizontalGallery from '~/components/HorizontalGallery';
import ResourceThumbnail from '~/components/ResourceThumbnail';
import { CloseIcon, ForwardIcon, SurfaceTransferIcon, TransferToSiteIcon } from '~/components/Icons';
import ChainTransactionContext from '~/contexts/ChainTransactionContext';
import { useActionSubmission } from '~/contexts/ActionSubmissionContext';
import useCrewContext from '~/hooks/useCrewContext';
import useEntity from '~/hooks/useEntity';
import useMaterialSources from '~/hooks/useMaterialSources';
import useBuildingModules from '~/hooks/useBuildingModules';
import useBuildingConstruction from '~/hooks/useBuildingConstruction';
import useDeliveryManager from '~/hooks/actionManagers/useDeliveryManager';
import useInventoryV2 from '~/hooks/useInventoryV2';
import useBlockTime from '~/hooks/useBlockTime';
import useFailureReporter from '~/hooks/useFailureReporter';
import { withBuildingCapabilities } from '~/lib/buildingCapabilities';
import { cargoTotals, quoteShipmentPlan, shipmentKey, shipmentVariables, validateShipmentPlan } from '~/lib/shipmentPlan';
import { sumSelectedItems } from '~/lib/inventorySelection';
import { getCrewAbilityBonuses, locationsArrToObj, formatTimer, reactBool } from '~/lib/utils';
import actionStage from '~/lib/actionStages';
import { ActionDialogInner, useAsteroidAndLot } from '../ActionDialog';
import { ActionDialogHeader, ActionDialogBody, ActionDialogFooter, FlexSection, InventoryInputBlock,
  InventorySelectionDialog, ResourceGridSection, Section, SectionTitle, WarningAlert, SwayInputBlockInner,
  getBuildingRequirements, formatMass, formatVolume, formatResourceAmount, formatSurfaceDistance, formatTimeRequirements } from './components';

const SourceButton = styled(Button)`
  max-width: 320px;
  margin-top: 12px;
`;
const Shipment = styled(AssetBlock)`
  margin-bottom: 12px;
  padding: 12px;
  color: white;
`;
const Route = styled.div`
  align-items: center;
  display: grid;
  gap: 10px;
  grid-template-columns: minmax(0, 1fr) 24px minmax(0, 1fr) auto;
  & > div { min-width: 0; }
  small { color: #777; display: block; font-size: 11px; }
  & > svg { color: ${p => p.theme.colors.main}; }
`;
const Cargo = styled.div`
  align-items: center;
  display: flex;
  gap: 5px;
  white-space: nowrap;
`;
const RouteStats = styled.div`
  color: #999;
  display: flex;
  flex-wrap: wrap;
  font-size: 13px;
  gap: 16px;
  margin-top: 8px;
`;
const emptySelections = [];

export function ShipmentPlanner({ asteroid, initialOrigin, initialDestination, constructionLot, ...props }) {
  const { crew, authorize, recheckAuthorization } = useCrewContext();
  const { execute } = useContext(ChainTransactionContext);
  const submission = useActionSubmission();
  const reportBlocked = useFailureReporter();
  const inventoryV2 = useInventoryV2();
  const now = useBlockTime();
  const [selections, setSelections] = useState(emptySelections);
  const [destinationRef, setDestinationRef] = useState();
  const [sourcePickerOpen, setSourcePickerOpen] = useState(false);
  const [destinationPickerOpen, setDestinationPickerOpen] = useState(false);
  const [prices, setPrices] = useState({});
  const initialized = useRef(false);
  const { data: target } = useEntity(destinationRef);
  const targetModules = useBuildingModules(target);
  const destination = withBuildingCapabilities(target, targetModules.data);
  const destinationSlot = destinationRef?.slot;
  const destinationInventory = destination?.Inventories?.find(inventory => inventory.slot === destinationSlot);
  const destinationLocation = locationsArrToObj(destination?.Location?.locations || []);
  const deliveryManager = useDeliveryManager({ destination, destinationSlot });
  const construction = useBuildingConstruction(constructionLot?.building?.Building?.buildingType);
  const buildingRequirements = constructionLot ? getBuildingRequirements(destination, deliveryManager.currentDeliveryActions, construction) : null;
  const requirements = buildingRequirements?.map(item => ({ product: Number(item.i), amount: item.inNeed }));
  const supplies = useMaterialSources(requirements, selections);
  const bonuses = useMemo(() => ({
    travel: getCrewAbilityBonuses(Crewmate.ABILITY_IDS.HOPPER_TRANSPORT_TIME, crew).totalBonus,
    distance: getCrewAbilityBonuses(Crewmate.ABILITY_IDS.FREE_TRANSPORT_DISTANCE, crew).totalBonus
  }), [crew]);

  useEffect(() => {
    if (initialized.current) return;
    if ((props.origin && !initialOrigin) || ((props.destination || props.construction) && !initialDestination)) return;
    if (initialDestination) {
      const available = initialDestination.Inventories.filter(inventory => inventory.status === Inventory.STATUSES.AVAILABLE);
      const slot = props.destinationSlot || available.find(inventory => Inventory.TYPES[inventory.inventoryType].category === Inventory.CATEGORIES.PRIMARY)?.slot || available[0]?.slot;
      setDestinationRef({ id: initialDestination.id, label: initialDestination.label, slot });
    }
    if (initialOrigin) {
      const slot = props.originSlot || initialOrigin.Inventories.find(inventory => inventory.status === Inventory.STATUSES.AVAILABLE && Inventory.TYPES[inventory.inventoryType].category === Inventory.CATEGORIES.PRIMARY)?.slot;
      setSelections([{ id: initialOrigin.id, label: initialOrigin.label, slot,
        items: Object.entries(props.preselect?.selectedItems || {}).map(([product, amount]) => ({ product: Number(product), amount })) }]);
    }
    initialized.current = true;
  }, [initialOrigin, initialDestination, props.origin, props.destination, props.construction, props.originSlot, props.destinationSlot, props.preselect]);

  const access = authorize('can', [crew, destination, Permission.IDS.ADD_PRODUCTS], [crew, destination].filter(Boolean));
  const proposal = access.status === 'denied';
  const canRemove = supplies.activeEntities.every(entity => authorize('can', [crew, entity, Permission.IDS.REMOVE_PRODUCTS], [crew, entity]).status === 'allowed');
  let error;
  let routes = [];
  const items = sumSelectedItems(supplies.sources);
  let totals = { ...cargoTotals(items), items };
  try {
    if (supplies.error) throw new Error('Unable to check selected source inventories.');
    if (!requirements && supplies.missing.length && !supplies.loading) throw new Error('Selected goods are no longer available. Review the source quantities.');
    if (destination && supplies.sources.length) {
      if (targetModules.error || (targetModules.modulesEnabled && !targetModules.data)) throw new Error('Checking destination inventory capacity…');
      if (supplies.loading || supplies.error) throw new Error('Checking selected source inventories…');
      totals = validateShipmentPlan({ sources: supplies.sources, entities: supplies.entities, destination, destinationSlot,
        bonuses: crew?._inventoryBonuses, inventoryV2, requirements, pendingDeliveries: deliveryManager.currentDeliveryActions });
      routes = quoteShipmentPlan({ sources: supplies.sources, entities: supplies.entities, destination, destinationSlot,
        bonuses: crew?._inventoryBonuses, now, inventoryV2, getTrip: entity => {
          const location = locationsArrToObj(entity.Location?.locations || []);
          if (location.asteroidId !== asteroid.id || destinationLocation.asteroidId !== asteroid.id || location.lotIndex == null || destinationLocation.lotIndex == null) {
            throw new Error('Waiting for shipment location details.');
          }
          return { distance: Asteroid.getLotDistance(asteroid.id, location.lotIndex, destinationLocation.lotIndex),
            travel: Asteroid.getLotTravelTimeReal(asteroid.id, location.lotIndex, destinationLocation.lotIndex, bonuses.travel, bonuses.distance, crew._timeAcceleration) };
        } });
    }
  } catch (failure) { error = failure.message; }
  const currentReview = { sources: supplies.sources, entities: supplies.entities, routes, totals, error, requirements, buildingRequirements, proposal };
  const snapshot = useRef(currentReview);
  if (!submission.busy) snapshot.current = currentReview;
  const review = snapshot.current;
  const duration = Math.max(0, ...review.routes.map(route => route.duration));
  const timing = formatTimeRequirements(duration);
  const stage = actionStage.NOT_STARTED;

  const send = async () => {
    if (review.error || !review.sources.length || !canRemove || access.status === 'unresolved') return;
    if (review.proposal) {
      for (const entity of supplies.activeEntities) {
        const decision = await recheckAuthorization('packageDelivery', [crew, entity], [crew, entity]);
        if (decision.status !== 'allowed') return reportBlocked(decision);
      }
    }
    const vars = shipmentVariables(review.sources, destination, destinationSlot, crew, review.proposal ? prices : undefined);
    if (constructionLot) submission.navigate('CONSTRUCT', { lotId: constructionLot.id });
    return execute(review.proposal ? 'PackageDelivery' : 'SendDelivery', vars.length === 1 ? vars[0] : vars,
      { asteroidId: asteroid.id, lotId: destinationLocation.lotId });
  };
  const updateDestination = ref => { setDestinationRef(ref); setPrices({}); };
  return <>
    <ActionDialogHeader action={{ icon: <SurfaceTransferIcon />, label: 'Surface Transfer', status: constructionLot ? 'Construction Supplies' : undefined }}
      actionCrew={crew} location={{ asteroid, lot: constructionLot }} stage={stage} onClose={props.onClose} taskCompleteTime={timing} />
    <ActionDialogBody>
      <FlexSection>
        <InventoryInputBlock title="Destination for All Shipments" entity={destination} inventorySlot={destinationSlot}
          inventoryBonuses={crew?._inventoryBonuses} onClick={() => setDestinationPickerOpen(true)}
          isSelected={!constructionLot} disabled={!!constructionLot || submission.busy} style={{ width: '100%' }}
          transferMass={review.totals.mass} transferVolume={review.totals.volume} stage={stage} />
      </FlexSection>
      {review.requirements && <ResourceGridSection label="Materials Remaining" responsive isGathering isRemaining
        items={review.buildingRequirements.map(item => ({ i: Number(item.i), numerator: Math.max(0, item.inNeed - (review.totals.items.find(product => product.product === Number(item.i))?.amount || 0)), denominator: item.totalRequired }))}
        summaryLabel="Remaining:" theming="warning" />}
      <ResourceGridSection label="Selected Cargo" responsive summaryLabel="Total Cargo:"
        items={review.totals.items.map(item => ({ i: item.product, numerator: item.amount }))} />
      <Section>
        <SectionTitle note={`${review.sources.length} origins → 1 destination`}>Shipments</SectionTitle>
        {review.sources.map((source, index) => {
          const key = shipmentKey(source);
          const route = review.routes[index];
          return <Shipment key={key}>
            <Route><div><small>ORIGIN</small><EntityName {...source.inventory} /></div><ForwardIcon />
              <div><small>DESTINATION</small><EntityName id={destination.id} label={destination.label} /></div>
              <IconButton borderless marginless aria-label="Remove shipment" disabled={submission.busy}
                onClick={() => setSelections(current => current.filter(ref => `${ref.label}:${ref.id}:${ref.slot}` !== key))}><CloseIcon /></IconButton>
            </Route>
            <HorizontalGallery label={`cargo from ${key}`}>
              {source.items.map(item => <Cargo key={item.product}><ResourceThumbnail resource={Product.TYPES[item.product]} borderless size="32px" />
                <span>{formatResourceAmount(item.amount, item.product)}</span></Cargo>)}
            </HorizontalGallery>
            <RouteStats><span>Distance {route ? formatSurfaceDistance(route.distance) : 'Checking…'}</span>
              <span>{review.proposal ? 'After acceptance' : 'Delivery time'} {route ? formatTimer(route.duration) : 'Checking…'}</span>
              {inventoryV2 && route && <span>Handling {formatTimer(route.handling + route.incomingHandling)}</span>}
              <Button size="small" disabled={submission.busy} onClick={() => setSourcePickerOpen(true)}>Edit items</Button>
            </RouteStats>
            {review.proposal && <SwayInputBlockInner inputLabel="REQUESTED SWAY" value={prices[key] || 0} disabled={submission.busy}
              helpText="Optional payment for this delivery. The receiving crew must accept the proposal."
              onChange={value => setPrices(current => ({ ...current, [key]: value }))} />}
          </Shipment>;
        })}
        <SourceButton disabled={!destinationInventory || submission.busy} onClick={() => setSourcePickerOpen(true)}><TransferToSiteIcon /> <span>Choose inventories &amp; items</span></SourceButton>
        <RouteStats><span>Total cargo {formatMass(review.totals.mass)} | {formatVolume(review.totals.volume)}</span></RouteStats>
        {review.proposal && <WarningAlert severity="warning"><div>Each shipment requires acceptance by a crew permitted to add products at the destination.</div></WarningAlert>}
        {review.error && <WarningAlert><div>{review.error}</div></WarningAlert>}
      </Section>
    </ActionDialogBody>
    <ActionDialogFooter onClose={props.onClose} onGo={send} stage={stage} taskCompleteTime={timing}
      goLabel={`${review.proposal ? 'Propose' : 'Send'} ${review.sources.length} Shipment${review.sources.length === 1 ? '' : 's'}`}
      disabled={!destinationInventory || !review.sources.length || !canRemove || access.status === 'unresolved' || !!review.error || !!(constructionLot && proposal)} />
    <InventorySelectionDialog open={sourcePickerOpen} onClose={() => setSourcePickerOpen(false)} onSelected={setSelections}
      asteroidId={asteroid.id} otherEntity={destination} otherInvSlot={destinationSlot} isSourcing selectItems
      initialSelections={selections} requirements={requirements} excludeSites />
    <InventorySelectionDialog open={destinationPickerOpen} onClose={() => setDestinationPickerOpen(false)} onSelected={updateDestination}
      asteroidId={asteroid.id} otherEntity={supplies.entities[0]} otherInvSlot={selections[0]?.slot}
      itemIds={totals.items.map(item => item.product)} itemIdsRequireAllAllowed limitToPrimary={initialDestination} />
  </>;
}

export default function Wrapper(props) {
  const { asteroid, lot, isLoading } = useAsteroidAndLot(props);
  const { data: initialOrigin, isLoading: originLoading } = useEntity(props.origin);
  const { data: initialDestination, isLoading: destinationLoading } = useEntity(props.construction ? lot?.building : props.destination);
  return <ActionDialogInner actionImage="SurfaceTransfer" stage={actionStage.NOT_STARTED}
    isLoading={reactBool(isLoading || originLoading || destinationLoading)}>
    {asteroid && <ShipmentPlanner {...props} asteroid={asteroid} initialOrigin={initialOrigin} initialDestination={initialDestination}
      constructionLot={props.construction ? lot : undefined} />}
  </ActionDialogInner>;
}
