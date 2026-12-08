import { applyTrainingTransaction, trainingTransactionKeys } from './transactions';
import { getTrainingProductionTiming } from './productionTiming';
import useAsteroid from '~/hooks/useAsteroid';
import { getCrewAbilityBonuses } from '~/lib/utils';
import { useCallback, useEffect, useRef } from 'react';
import { Asteroid, Building, Crewmate, Entity, Lot, Process, Product, Ship } from '@influenceth/sdk';
import { camelCase } from 'lodash';

import useCrewContext from '~/hooks/useCrewContext';
import useGetActivityConfig from '~/hooks/useGetActivityConfig';
import useStore from '~/hooks/useStore';
import SIMULATION_CONFIG from './simulationConfig';
import useSimulationState from '~/hooks/useSimulationState';

const getUuid = () => String(performance.now()).replace('.', '');
const transformReturnValues = (obj) => {
  return Object.keys(obj).reduce((acc, k) => ({ ...acc, [camelCase(k)]: obj[k] }), {});
}
const nowSec = () => Math.floor(Date.now() / 1e3);

const MockTransactionManager = () => {
  const { crew, pendingTransactions } = useCrewContext();
  const simulation = useSimulationState();
  const { data: trainingAsteroid } = useAsteroid(SIMULATION_CONFIG.asteroidId);
  const getActivityConfig = useGetActivityConfig();

  const dispatchPendingTransactionComplete = useStore((s) => s.dispatchPendingTransactionComplete);
  const dispatchSimulationActionItems = useStore((s) => s.dispatchSimulationActionItems);
  const dispatchSimulationActionItemResolutions = useStore((s) => s.dispatchSimulationActionItemResolutions);

  const dispatchSimulationAddToInventory = useStore((s) => s.dispatchSimulationAddToInventory);
  const dispatchSimulationLotState = useStore((s) => s.dispatchSimulationLotState);
  const dispatchSimulationState = useStore((s) => s.dispatchSimulationState);

  const createAlert = useStore(s => s.dispatchAlertLogged);

  const simulateResultingEvent = useCallback((tx) => {
    if (trainingTransactionKeys.includes(tx.key)) {
      try {
        const current = useStore.getState().simulation;
        const ability = id => getCrewAbilityBonuses(id, crew).totalBonus;
        const processType = Process.TYPES[tx.vars.process]?.processorType;
        const processingAbility = processType === 1 ? Crewmate.ABILITY_IDS.REFINING_TIME
          : processType === 3 ? Crewmate.ABILITY_IDS.REACTION_TIME : Crewmate.ABILITY_IDS.MANUFACTURING_TIME;
        const resource = tx.meta?.resourceId;
        const asteroidBonus = resource ? Asteroid.Entity.getBonusByResource(trainingAsteroid, resource).totalBonus : 1;
        const now = Math.floor(Date.now() / 1000) + (current.timeOffset || 0);
        const next = applyTrainingTransaction(current, tx.key, tx.vars, Math.floor(Date.now() / 1000) + (current.timeOffset || 0), {
          timeAcceleration: crew._timeAcceleration, inventoryBonuses: crew._inventoryBonuses, asteroid: trainingAsteroid,
          getTiming: (job, snapshot = current) => getTrainingProductionTiming(snapshot, { crew, now,
            travelBonus: ability(Crewmate.ABILITY_IDS.HOPPER_TRANSPORT_TIME), distanceBonus: ability(Crewmate.ABILITY_IDS.FREE_TRANSPORT_DISTANCE) }, job),
          constructionBonus: ability(Crewmate.ABILITY_IDS.CONSTRUCTION_TIME),
          recoveryBonus: ability(Crewmate.ABILITY_IDS.DECONSTRUCTION_YIELD),
          assemblyBonus: ability(Crewmate.ABILITY_IDS.SHIP_INTEGRATION_TIME),
          processingBonus: ability(processingAbility), secondaryBonus: ability(Crewmate.ABILITY_IDS.SECONDARY_REFINING_YIELD),
          extractionBonus: ability(Crewmate.ABILITY_IDS.EXTRACTION_TIME) * asteroidBonus
        });
        const previousActivities = new Set((current.actionItems || []).map(item => item.id));
        next.actionItems = (next.actionItems || []).map(item => previousActivities.has(item.id) ? item : {
          ...item, data: { crew: { id: crew.id, label: crew.label, uuid: crew.uuid, Crew: crew.Crew, Location: crew.Location },
            crewmates: crew._crewmates.map(({ id, label, uuid, Crewmate }) => ({ id, label, uuid, Crewmate })),
            station: crew._station, ...item.data }
        });
        for (const field of ['lots', 'moduleDeliveries', 'moduleDeliveryNonce', 'taskReadyAt', 'crewReadyAt', 'actionItems', 'shipNonce']) {
          if (next[field] !== undefined) dispatchSimulationState(field, next[field]);
        }
      } catch (error) {
        createAlert({ type: 'GenericAlert', data: { content: error.message }, duration: 10000 });
        dispatchPendingTransactionComplete(tx.txHash, 'failed');
        return;
      }
      dispatchPendingTransactionComplete(tx.txHash);
      return;
    }
    const nowSec = () => Math.floor(Date.now() / 1000) + (simulation.timeOffset || 0);
    // let activities = [];
    let activityResolutions = [];
    let events = [];

    let createActionItem = false;
    let crewBusyTime = 0;
    let taskBusyTime = 0;
    switch(tx.key) {
      case 'AcceptPrepaidAgreement': {
        // update simulation state
        const { asteroidId, lotIndex } = Lot.toPosition(tx.vars.target.id);
        const closest = Asteroid.getClosestLots({
          centerLot: lotIndex,
          lotTally: Asteroid.getSurfaceArea(asteroidId),
          findTally: 4
        });

        // Simulation balances are numbers; agreement payments arrive as bigint microsway.
        const termPrice = Number(tx.vars.termPrice);
        const lotDetails = { leaseTerm: tx.vars.term, leaseRate: Math.floor(termPrice * 3600 / tx.vars.term) };
        const lotsLeased = { [tx.vars.target.id]: { ...lotDetails } };
        closest.forEach((lotIndex) => {
          lotsLeased[Lot.toId(asteroidId, lotIndex)] = { ...lotDetails };
        });
        dispatchSimulationState('lots', lotsLeased);
        dispatchSimulationState('sway', SIMULATION_CONFIG.startingSway - 5 * termPrice);

        // mimic event
        events.push({
          event: 'PrepaidAgreementAccepted',
          name: 'PrepaidAgreementAccepted',
          logIndex: 1,
          transactionIndex: 1,
          transactionHash: tx.txHash,
          timestamp: Math.floor(Date.now() / 1000),
          returnValues: transformReturnValues({
            ...tx.vars,
            initial_term: 30,
            notice_period: 30, // may not be accurate, but not important
            caller: SIMULATION_CONFIG.accountAddress
          }),
          _entities: [tx.vars.target, tx.vars.permitted, tx.vars.caller_crew]
        });
        break;
      }

      case 'ConstructionPlan': {
        const { asteroidId, lotIndex: destLotIndex } = Lot.toPosition(tx.vars.lot.id);
        const buildingId = SIMULATION_CONFIG.buildingIds[tx.vars.building_type];
        dispatchSimulationLotState(
          tx.vars.lot.id,
          {
            buildingId,
            buildingStatus: Building.CONSTRUCTION_STATUSES.PLANNED,
            buildingType: Number(tx.vars.building_type)
          }
        );

        // mimic event
        events.push({
          event: 'ConstructionPlanned',
          name: 'ConstructionPlanned',
          logIndex: 1,
          transactionIndex: 1,
          transactionHash: tx.txHash,
          timestamp: nowSec(),
          returnValues: transformReturnValues({
            ...tx.vars,
            asteroid: { id: asteroidId, label: Entity.IDS.ASTEROID },
            building: { id: buildingId, label: Entity.IDS.BUILDING },
            grace_period_end: nowSec() + 86400,
            caller: SIMULATION_CONFIG.accountAddress
          }),
          _entities: [
            { id: asteroidId, label: Entity.IDS.ASTEROID },
            { id: buildingId, label: Entity.IDS.BUILDING },
            tx.vars.lot,
            tx.vars.caller_crew
          ]
        });

        crewBusyTime = 2 * Asteroid.getLotTravelTimeReal(
          asteroidId, crew._location.lotIndex, destLotIndex, 1, 1, crew?._timeAcceleration
        );
        break;
      }

      case 'ConstructionStart': {
        dispatchSimulationLotState(tx.meta.lotId, { buildingStatus: Building.CONSTRUCTION_STATUSES.OPERATIONAL }); // TODO: under construction

        crewBusyTime = 0; // TODO: travel time + 20% construction time + return
        taskBusyTime = 86400; // TODO: travel time + construction time by type

        // mimic event
        const event = {
          event: 'ConstructionStarted',
          name: 'ConstructionStarted',
          logIndex: 1,
          transactionIndex: 1,
          transactionHash: tx.txHash,
          timestamp: nowSec(),
          returnValues: transformReturnValues({
            ...tx.vars,
            finish_time: nowSec() + taskBusyTime,
            caller: SIMULATION_CONFIG.accountAddress
          }),
          _entities: [ tx.vars.building, tx.vars.caller_crew ]
        };
        events.push(event);

        // TODO: action item?
        break;
      }

      case 'BulkFillSellOrder': {
        tx.vars.forEach((vars) => {
          simulateResultingEvent({
            key: 'FillSellOrder',
            vars,
            meta: tx.meta
          })
        });
        break;
      }

      case 'FillSellOrder': {
        // TODO: ...
        // dispatchSimulationState('deliveries', lotUpdate);
        dispatchSimulationAddToInventory(tx.vars.destination, tx.vars.destination_slot, tx.vars.product, tx.vars.amount);
        dispatchSimulationState('sway', -(tx.vars.payments.toExchange + tx.vars.payments.toPlayer), 'increment');

        // TODO: ...
        crewBusyTime = 3600;
        taskBusyTime = 0;

        // mimic event
        events.push({
          event: 'SellOrderFilled',
          name: 'SellOrderFilled',
          logIndex: 1,
          transactionIndex: 1,
          transactionHash: tx.txHash,
          timestamp: nowSec(),
          returnValues: transformReturnValues({
            ...tx.vars,
            caller: SIMULATION_CONFIG.accountAddress
          }),
          _entities: [ tx.vars.destination, tx.vars.exchange, tx.vars.storage, tx.vars.caller_crew ] // NOTE: missing seller
        });
        break;
      }

      case 'CreateSellOrder': {
        // remove product from warehouse
        dispatchSimulationAddToInventory(tx.vars.storage, tx.vars.storage_slot, tx.vars.product, -tx.vars.amount);

        // TODO: ...
        crewBusyTime = 0;
        taskBusyTime = 0;

        // create order
        const returnValues = transformReturnValues({
          ...tx.vars,
          valid_time: nowSec() - 100,
          maker_fee: 0, // TODO: ...
          caller: SIMULATION_CONFIG.accountAddress
        });
        dispatchSimulationState('order', returnValues);
        
        // mimic event
        events.push({
          event: 'SellOrderCreated',
          name: 'SellOrderCreated',
          logIndex: 1,
          transactionIndex: 1,
          transactionHash: tx.txHash,
          timestamp: nowSec(),
          returnValues,
          _entities: [ tx.vars.exchange, tx.vars.storage, tx.vars.caller_crew ]
        });
        break;
      }

      case 'SampleDepositStart': {
        // create deposit
        dispatchSimulationLotState(tx.vars.lot.id, { depositId: SIMULATION_CONFIG.depositId });

        // remove core drill
        dispatchSimulationAddToInventory(tx.vars.origin, tx.vars.origin_slot, Product.IDS.CORE_DRILL, -1);

        crewBusyTime = 0; // TODO: travel time
        taskBusyTime = 3600; // TODO: + travel time

        // mimic event
        const event = {
          event: 'SamplingDepositStartedV1',
          name: 'SamplingDepositStarted',
          logIndex: 1,
          transactionIndex: 1,
          transactionHash: tx.txHash,
          timestamp: nowSec(),
          returnValues: transformReturnValues({
            ...tx.vars,
            deposit: { id: SIMULATION_CONFIG.depositId, label: Entity.IDS.DEPOSIT },
            finish_time: nowSec() - 100,// + taskBusyTime,
            caller: SIMULATION_CONFIG.accountAddress
          }),
          _entities: [
            { id: SIMULATION_CONFIG.depositId, label: Entity.IDS.DEPOSIT },
            tx.vars.lot,
            tx.vars.origin, // NOTE: this is not in db entities
            tx.vars.caller_crew
          ]
        };
        events.push(event);

        // TODO: for events like these, would be better to set finish_time to actual finish_time,
        //  then have fast-forwarding cleanup set any "unready" to "ready"
        createActionItem = true;
        break;
      }

      case 'SampleDepositFinish': {
        const initialYield = 4621789; // TODO: real number for lots abundance? inflated number?

        // add yield to deposit
        const depositLotId = Object.keys(simulation.lots).find((k) => !!simulation.lots[k].depositId);
        dispatchSimulationLotState(depositLotId, { depositYield: initialYield, depositYieldRemaining: initialYield });

        // mimic event
        events.push({
          event: 'SamplingDepositFinished',
          name: 'SamplingDepositFinished',
          logIndex: 1,
          transactionIndex: 1,
          transactionHash: tx.txHash,
          timestamp: nowSec(),
          returnValues: transformReturnValues({
            ...tx.vars,
            initial_yield: initialYield,
            caller: SIMULATION_CONFIG.accountAddress
          }),
          _entities: [
            tx.vars.deposit,
            tx.vars.caller_crew
          ]
        });
        activityResolutions.push('SamplingDepositStarted')
        break;
      }

      case 'StationCrew': {
        dispatchSimulationState('crewLocation', [
          Entity.formatEntity(tx.vars.destination),
          Entity.formatEntity({ id: tx.meta.destLotId, label: Entity.IDS.LOT }),
          Entity.formatEntity({ id: 1, label: Entity.IDS.ASTEROID }),
        ]);

        crewBusyTime = 3600; // TODO: travel time

        // mimic event
        events.push({
          event: 'CrewStationedV1',
          name: 'CrewStationed',
          logIndex: 1,
          transactionIndex: 1,
          transactionHash: tx.txHash,
          timestamp: nowSec(),
          returnValues: transformReturnValues({
            ...tx.vars,
            origin_station: { id: 1, label: Entity.IDS.BUILDING },
            finish_time: nowSec() + crewBusyTime,
            destination_station: tx.vars.destination,
            caller: SIMULATION_CONFIG.accountAddress
          }),
          _entities: [
            tx.vars.destination,
            { id: 1, label: Entity.IDS.BUILDING },
            tx.vars.caller_crew
          ]
        });
        break;
      }

      case 'UndockShip': {
        const shipLotId = Object.keys(simulation.lots).find((lotId) => !!simulation.lots[lotId].shipId);
        dispatchSimulationState('crewLocation', [
          Entity.formatEntity(tx.vars.ship),
          Entity.formatEntity({ id: 1, label: Entity.IDS.ASTEROID }),
        ]);
        dispatchSimulationLotState(shipLotId, { shipId: SIMULATION_CONFIG.shipId, shipIsUndocked: true });

        // mimic event
        events.push({
          event: 'ShipUndocked',
          name: 'ShipUndocked',
          logIndex: 1,
          transactionIndex: 1,
          transactionHash: tx.txHash,
          timestamp: nowSec(),
          returnValues: transformReturnValues({
            ...tx.vars,
            dock: { id: shipLotId, label: Entity.IDS.LOT },
            caller: SIMULATION_CONFIG.accountAddress
          }),
          _entities: [
            { id: shipLotId, label: Entity.IDS.LOT },
            tx.vars.ship,
            tx.vars.caller_crew
          ]
        });
        break;
      }

      case 'InitializeAndStartTransit':
      case 'TransitBetweenStart': {

        // decrement propellant
        dispatchSimulationAddToInventory(
          { id: SIMULATION_CONFIG.shipId, label: Entity.IDS.SHIP },
          Ship.TYPES[Ship.IDS.LIGHT_TRANSPORT].propellantSlot,
          Product.IDS.HYDROGEN_PROPELLANT,
          -tx.meta.usedPropellantMass
        );
        
        // mark ship as inflight to destination (destination, arrival_time)
        const shipLotId = Object.keys(simulation.lots).find((lotId) => !!simulation.lots[lotId].shipId);
        dispatchSimulationLotState(shipLotId, { shipId: SIMULATION_CONFIG.shipId, shipIsUndocked: true, shipIsInFlight: true });

        dispatchSimulationState('crewLocation', [
          Entity.formatEntity({ id: SIMULATION_CONFIG.shipId, label: Entity.IDS.SHIP }),
          Entity.formatEntity({ id: 1, label: Entity.IDS.SPACE }),
        ]);
        
        // TODO: disable fast forwarding before this step
        crewBusyTime = 0; // TODO: ...
        taskBusyTime = 86400; // TODO: ...

        // mimic event
        events.push({
          event: 'TransitStarted',
          name: 'TransitStarted',
          logIndex: 1,
          transactionIndex: 1,
          transactionHash: tx.txHash,
          timestamp: nowSec(),
          returnValues: transformReturnValues({
            ...tx.vars,
            ship: { id: SIMULATION_CONFIG.shipId, label: Entity.IDS.SHIP },
            departure: tx.vars.departure_time,
            arrival: tx.vars.arrival_time,
            finish_time: nowSec() + taskBusyTime,
            caller: SIMULATION_CONFIG.accountAddress
          }),
          _entities: [
            { id: SIMULATION_CONFIG.shipId, label: Entity.IDS.SHIP },
            tx.vars.destination,
            tx.vars.origin,
            tx.vars.caller_crew
          ]
        });
        break;
      }

      case 'ChangeName': {
        // ship or building
        let lotId;
        if (tx.vars.entity.label === Entity.IDS.SHIP) {
          lotId = Object.keys(simulation.lots).find((i) => simulation.lots[i].shipId === tx.vars.entity.id);
        } else if (tx.vars.entity.label === Entity.IDS.BUILDING) {
          lotId = Object.keys(simulation.lots).find((i) => simulation.lots[i].buildingId === tx.vars.entity.id);
        } else {
          break;
        }
        dispatchSimulationLotState(lotId, { entityName: tx.vars.name });

        // mimic event
        events.push({
          event: 'NameChanged',
          name: 'NameChanged',
          logIndex: 1,
          transactionIndex: 1,
          transactionHash: tx.txHash,
          timestamp: nowSec(),
          returnValues: transformReturnValues({
            ...tx.vars,
            caller: SIMULATION_CONFIG.accountAddress
          }),
          _entities: [
            tx.vars.entity,
            tx.vars.caller_crew
          ]
        });
        break;
      }
    }

    // no need to invalidate data b/c no real updates made
    events.forEach(({ _entities, ...e }) => {
      const mockActivity = {
        id: getUuid(),
        // addresses: [],
        data: {
          crew: { id: crew.id, label: crew.label, uuid: crew.uuid, Crew: crew.Crew, Location: crew.Location },
          crewmates: crew._crewmates.map((c) => ({ id: c.id, label: c.label, uuid: c.uuid, Crewmate: c.Crewmate })),
          station: crew._station
        },
        entities: _entities || [],
        event: e,
        hash: getUuid(),
        hiddenBy: [],
        unresolvedFor: [{ id: crew.id, label: crew.label, uuid: crew.uuid }],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const config = getActivityConfig(mockActivity);
      // TODO: hydrate activity?
      // triggerAlert as needed
      if (config?.triggerAlert && config?.logContent) {
        createAlert({
          type: 'ActivityLog',
          data: {
            ...config.logContent,
            stackId: mockActivity.event?.name
          },
          duration: 10000,
        })
      }
      
      // dispatchSimulationState('activities', mockActivity, 'append');
      if (createActionItem) {
        dispatchSimulationActionItems([mockActivity]);
      }
      if (activityResolutions?.length) {
        dispatchSimulationActionItemResolutions(activityResolutions);
      }
      if (crewBusyTime) {
        dispatchSimulationState('crewReadyAt', nowSec() + crewBusyTime);
      }
      if (taskBusyTime) {
        dispatchSimulationState('taskReadyAt', nowSec() + taskBusyTime);
      }
    });

    // tx complete
    dispatchPendingTransactionComplete(tx.txHash);
  }, [simulation, crew, trainingAsteroid]);

  const processed = useRef([]);
  useEffect(() => {
    pendingTransactions.forEach((tx) => {
      if (!processed.current.includes(tx.txHash)) {
        processed.current.push(tx.txHash);
        
        // TODO: since fast forwarding in place, should we just skip processing state?
        setTimeout(() => {
          simulateResultingEvent(tx);
        }, 2000);
      }
    });
  }, [pendingTransactions]);

  return null;
};

export default MockTransactionManager;