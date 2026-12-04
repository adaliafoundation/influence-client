import { getMockBuildingInventories, getMockShipInventories } from './inventories';
import { trainingInventoryReservations } from './inventoryReservations';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building, Deposit, DryDock, Entity, Extractor, Inventory, Lot, Order, Permission, Processor, Ship } from '@influenceth/sdk';

import useSimulationState from '~/hooks/useSimulationState';
import SIMULATION_CONFIG from './simulationConfig';
import { useEffect, useMemo, useState } from 'react';
import { PLANNING_COMPONENTS } from '~/lib/planningEligibility';
import { entitiesCacheKey } from '~/lib/cacheKey';
import { entityToAgreements } from '~/lib/utils';
import { statuses as walletBuildingStatuses } from '~/hooks/useWalletBuildings';

export { getMockBuildingInventories } from './inventories';

const mockPermissionComponents = () => ({ Control: null, PublicPolicies: [], WhitelistAgreements: [], WhitelistAccountAgreements: [], PrepaidAgreements: [], ContractAgreements: [] });

const nowSec = () => Math.floor(Date.now() / 1e3);

const MockDataItem = ({ overwrite }) => {
  const queryClient = useQueryClient();
  const [overwriteAt, setOverwriteAt] = useState(-1);
  const [overwrittenAt, setOverwrittenAt] = useState(-1);

  // (this will listen to updates on that queryKey and assumes they will come from elsewhere in the application)
  const { dataUpdatedAt } = useQuery({
    queryKey: overwrite.queryKey,
    queryFn: () => null,
    enabled: false,
    staleTime: Infinity
  });

  // if new overwrite, always overwrite
  useEffect(() => {
    setOverwriteAt((dataUpdatedAt || 0) + 0.5);
  }, [overwrite]);

  // if new dataUpdatedAt, always overwrite UNLESS caused by the most recent overwrite
  useEffect(() => {
    if (dataUpdatedAt !== overwrittenAt) {
      setOverwriteAt((dataUpdatedAt || 0) + 0.5);
    }
  }, [dataUpdatedAt]);

  // transform and overwrite data
  useEffect(() => {
    const { queryKey, transformer } = overwrite;
    const transformedData = transformer(queryClient.getQueryData(queryKey));
    if (transformedData !== undefined) {
      setOverwrittenAt(overwriteAt);
      queryClient.setQueryData(
        queryKey,
        transformedData,
        { updatedAt: overwriteAt }
      );
    }
  }, [overwriteAt]);

  return null;
};

const MockDataManager = () => {
  const queryClient = useQueryClient();
  const simulation = useSimulationState();

  const overwrites = useMemo(() => {
    const myCrewEntity = Entity.formatEntity({ id: SIMULATION_CONFIG.crewId, label: Entity.IDS.CREW });

    const configs = [];

    for (const delivery of simulation.moduleDeliveries || []) {
      configs.push({ queryKey: ['entity', Entity.IDS.DELIVERY, delivery.id], transformer: () => delivery });
    }

    // sway balance
    configs.push({
      queryKey: [ 'walletBalance', 'sway', SIMULATION_CONFIG.accountAddress ],
      transformer: () => simulation.sway || 0
    });

    // lot-related
    if (simulation.lots) {
      
      // packed lot data
      configs.push({
        queryKey: [ 'asteroidPackedLotData', SIMULATION_CONFIG.asteroidId ],
        transformer: (data) => {
          if (data) {
            Object.keys(simulation.lots).forEach((lotId) => {
              const lotIndex = Lot.toIndex(lotId);
              let buildingType = 0;
              if (simulation.lots[lotId]?.shipId && !simulation.lots[lotId]?.shipIsUndocked) {
                buildingType = 15; // ship
              } else if (simulation.lots[lotId]?.buildingType) {
                if (simulation.lots[lotId]?.buildingStatus !== Building.CONSTRUCTION_STATUSES.OPERATIONAL) {
                  buildingType = 14; // construction site
                } else {
                  buildingType = simulation.lots[lotId]?.buildingType;
                }
              }
              data[lotIndex] = ((buildingType || 0) << 4) // capable type
                + (2 << 2) // leased
                + (0 << 1) // crew present
                + (0);     // samples for sale
            });
            return data;
          }
        }
      });

      // TODO: build out lots by id for quick access from transformers?
      // (i.e. can use entityToAgreements for agreements, etc)

      const simulatedAgreements = [];
      const simulatedBuildings = [];
      const simulatedLots = [];
      const simulatedShips = [];

      Object.keys(simulation.lots).forEach((stringLotId) => {
        const lotId = Number(stringLotId);
        const {
          buildingId,
          buildingStatus,
          buildingType,
          depositId,
          depositYield,
          depositYieldRemaining,
          depositResource,
          prospectingClaim,
          entityName,
          leaseRate,
          leaseTerm,
          inventoryContents,
          shipId,
          shipType = Ship.IDS.LIGHT_TRANSPORT,
          shipIsInFlight,
          shipIsUndocked,
        } = simulation.lots[lotId];

        const lotEntity = Entity.formatEntity({ id: lotId, label: Entity.IDS.LOT });
        const asteroidEntity = Entity.formatEntity({ id: Lot.toPosition(lotId)?.asteroidId, label: Entity.IDS.ASTEROID });
        
        const lot = {
          ...mockPermissionComponents(),
          ...lotEntity,
          UseLot: { tenant: myCrewEntity },
          PublicPolicies: [],
          WhitelistAgreements: [],
          WhitelistAccountAgreements: [],
          ContractAgreements: [],
          ContractPolicies: [],
          Location: { location: asteroidEntity, locations: [asteroidEntity] },
          PrepaidAgreements: [{
            permission: Permission.IDS.USE_LOT,
            permitted: myCrewEntity,
            endTime: nowSec() + parseInt(leaseTerm),
            initialTerm: 30 * 86400,
            noticePeriod: 30 * 86400,
            noticeTime: 0,
            rate: leaseRate,
            startTime: nowSec()
          }]
        };
        simulatedLots.push(lot);
        simulatedAgreements.push(...entityToAgreements(lot));

        // lot entity
        configs.push({
          queryKey: [ 'entity', Entity.IDS.LOT, lotId ],
          transformer: (data) => {
            return data ? { ...data, ...lot } : { ...lot }
          }
        });

        configs.push({
          queryKey: ['entity', Entity.IDS.LOT, lotId, { components: [...PLANNING_COMPONENTS].sort() }],
          transformer: () => lot
        });

        // if building id
        let building;
        if (buildingId) {
          building = {
            ...Entity.formatEntity({ id: buildingId, label: Entity.IDS.BUILDING }),
            Building: {
              buildingType,
              status: buildingStatus,
              plannedAt: nowSec(),
              finishTime: nowSec()
            },
            ...mockPermissionComponents(),
            Control: { controller: myCrewEntity },
            Inventories: getMockBuildingInventories(buildingType, buildingStatus, inventoryContents, simulation.lots[lotId].moduleLayout),
            Location: {
              location: lotEntity,
              locations: [lotEntity, asteroidEntity]
            },
            Name: { name: entityName || '' }
          };

          // per-building components
          switch(buildingType) {
            case Building.IDS.EXTRACTOR:
              building.Extractors = [{
                // TODO: ...
                // destination: {},
                // destinationSlot,
                // finishTime: nowSec() + 123456,
                // yield: 234567,
                slot: 1,
                status: Extractor.STATUSES.IDLE,
              }];
              break;
            case Building.IDS.REFINERY:
              building.Processors = [{
                // TODO: ...
                // destinationSlot,
                // finishTime: nowSec() + 123456,
                // outputProduct: 0,
                // recipes: 0,
                // runningProcess: 0,
                // secondaryEff: 0,
                processorType: Processor.IDS.REFINERY,
                slot: 1,
                status: Processor.STATUSES.IDLE,
              }];
              break;
            case Building.IDS.SHIPYARD:
              building.Processors = [{
                // TODO: ...
                // destinationSlot,
                // finishTime: nowSec() + 123456,
                // outputProduct: 0,
                // recipes: 0,
                // runningProcess: 0,
                // secondaryEff: 0,
                processorType: Processor.IDS.SHIPYARD,
                slot: 1,
                status: Processor.STATUSES.IDLE,
              }];
              building.DryDocks = [{
                dryDockType: DryDock.IDS.BASIC,
                slot: 1,
                status: DryDock.STATUSES.IDLE,
                // finishTime: nowSec(),
                // outputShip
              }];
              break;
          }

          Object.values(simulation.lots[lotId].extractionJobs || {}).forEach(job => {
            building.Extractors = (building.Extractors || []).filter(extractor => extractor.slot !== job.slot);
            building.Extractors.push(job);
          });
          Object.values(simulation.lots[lotId].processJobs || {}).forEach(job => {
            building.Processors ||= [];
            building.Processors = building.Processors.filter(processor => processor.slot !== job.slot);
            building.Processors.push(job);
          });
          Object.values(simulation.lots[lotId].assemblyJobs || {}).forEach(job => {
            building.DryDocks = (building.DryDocks || []).filter(dock => dock.slot !== job.slot);
            building.DryDocks.push(job);
            configs.push({ queryKey: ['entity', Entity.IDS.SHIP, job.outputShip.id], transformer: () => ({
              ...Entity.formatEntity(job.outputShip), ...mockPermissionComponents(), Control: { controller: myCrewEntity },
              Ship: { shipType: job.shipType, status: Ship.STATUSES.UNDER_CONSTRUCTION },
              Location: { location: Entity.formatEntity(building), locations: [Entity.formatEntity(building), lotEntity, asteroidEntity] }
            }) });
          });
          Object.assign(building, trainingInventoryReservations(simulation, building));
          simulatedBuildings.push(building);

          // building entity
          configs.push({
            queryKey: [ 'entity', Entity.IDS.BUILDING, Number(buildingId) ],
            transformer: (data) => building // not merging because choosing ids to avoid collisions
          });
        }

        let deposit;
        if (depositId) {
          deposit = {
            ...Entity.formatEntity({ id: depositId, label: Entity.IDS.DEPOSIT }),
            Deposit: {
              resource: depositResource || SIMULATION_CONFIG.resourceId,
              initialYield: depositYield,
              remainingYield: depositYieldRemaining,
              finishTime: nowSec() - 100,
              status: (
                depositYield
                ? (
                  depositYieldRemaining === depositYield ? Deposit.STATUSES.SAMPLED : Deposit.STATUSES.USED
                )
                : Deposit.STATUSES.SAMPLING
              )
            },
            ...(prospectingClaim ? { Claim: prospectingClaim } : {}),
            ...mockPermissionComponents(),
            Control: { controller: myCrewEntity },
            Location: {
              location: lotEntity,
              locations: [lotEntity, asteroidEntity]
            },
          };

          configs.push({
            queryKey: [ 'entity', Entity.IDS.DEPOSIT, Number(depositId) ],
            transformer: (data) => deposit
          });
        }

        let ship;
        if (shipId) {
          ship = {
            ...Entity.formatEntity({ id: shipId, label: Entity.IDS.SHIP }),
            ...mockPermissionComponents(),
            Control: { controller: myCrewEntity },
            Inventories: getMockShipInventories(shipType, inventoryContents),
            Location: (
              shipIsInFlight
              ? {
                location: { id: 1, label: Entity.IDS.SPACE },
                locations: [{ id: 1, label: Entity.IDS.SPACE }],
              }
              : (
                shipIsUndocked
                ? {
                  location: asteroidEntity,
                  locations: [asteroidEntity]
                }
                : {
                  location: lotEntity,
                  locations: [lotEntity, asteroidEntity]
                }
              )
            ),
            Name: { name: entityName || '' },
            Nft: { // TODO: use standard 
              owners: {
                ethereum: null,
                starknet: SIMULATION_CONFIG.accountAddress,
              },
              owner: SIMULATION_CONFIG.accountAddress,
              chain: "STARKNET"
            },
            Ship: {
              emergencyAt: 0,
              readyAt: nowSec() - 100,
              shipType,
              status: Ship.STATUSES.AVAILABLE,
              transitArrival: shipIsInFlight ? nowSec() + 86400 : 0,
              transitDeparture: shipIsInFlight ? nowSec() - 100 : 0,
              transitOrigin: shipIsInFlight ? { id: 1, label: Entity.IDS.ASTEROID } : undefined,
              transitDestination: shipIsInFlight ? { id: SIMULATION_CONFIG.destinationAsteroidId, label: Entity.IDS.ASTEROID } : undefined,
              variant: Ship.VARIANTS.STANDARD
            },
            Station: {
              population: simulation.crewLocation?.[0]?.label === Entity.IDS.SHIP ? 5 : 0,
              stationType: Ship.TYPES[shipType].stationType
            },
          };

          Object.assign(ship, trainingInventoryReservations(simulation, ship));
          simulatedShips.push(ship);

          configs.push({
            queryKey: [ 'entity', Entity.IDS.SHIP, Number(shipId) ],
            transformer: (data) => ship
          });
        }

        // lot entities...
        configs.push({
          queryKey: entitiesCacheKey(Entity.IDS.DEPOSIT, { lotId }),
          transformer: (data) => deposit ? [deposit] : [],
        });
        configs.push({
          queryKey: entitiesCacheKey(Entity.IDS.BUILDING, { lotId }),
          transformer: (data) => building ? [building] : []
        });
        configs.push({
          queryKey: entitiesCacheKey(Entity.IDS.SHIP, { lotId }),
          transformer: (data) => ship && !ship.shipIsUndocked ? [ship] : []
        });
      });

      // wallet agreements
      configs.push({
        queryKey: [ 'agreements', SIMULATION_CONFIG.accountAddress, [SIMULATION_CONFIG.crewId] ],
        transformer: (data) => simulatedAgreements
      });

      // wallet assets
      const controllerIds = [SIMULATION_CONFIG.crewId];
      // configs.push({
      //   queryKey: entitiesCacheKey(Entity.IDS.ASTEROID, { owner: accountAddress, controllerId: controllerIds }),
      //   transformer: (data) => data,
      // });
      configs.push({
        queryKey: entitiesCacheKey(Entity.IDS.BUILDING, { controllerId: controllerIds, status: walletBuildingStatuses }),
        transformer: (data) => simulatedBuildings,
      });
      configs.push({
        queryKey: entitiesCacheKey(Entity.IDS.SHIP, { owner: SIMULATION_CONFIG.accountAddress, controllerId: controllerIds }),
        transformer: (data) => simulatedShips,
      });

      ['Building', 'Dock', 'Station', 'Exchange', 'Inventories'].forEach(component => {
        configs.push({ queryKey: [...entitiesCacheKey(Entity.IDS.BUILDING, { asteroidId: SIMULATION_CONFIG.asteroidId,
          hasComponent: component, status: Building.CONSTRUCTION_STATUSES.OPERATIONAL }), 'simulation'],
          transformer: () => simulatedBuildings.filter(building => !!building[component]
            && building.Building.status === Building.CONSTRUCTION_STATUSES.OPERATIONAL) });
      });

      configs.push(
        { queryKey: [...entitiesCacheKey(Entity.IDS.BUILDING, { asteroidId: SIMULATION_CONFIG.asteroidId, hasComponent: 'Inventories' }), 'simulation'],
          transformer: () => simulatedBuildings },
        { queryKey: [...entitiesCacheKey(Entity.IDS.SHIP, { asteroidId: SIMULATION_CONFIG.asteroidId, hasComponent: 'Inventories', isOnSurface: true, status: Ship.STATUSES.AVAILABLE }), 'simulation'],
          transformer: () => simulatedShips }
      );

      // crew accessible inventories
      const invKeyObj = {
        asteroidId: SIMULATION_CONFIG.asteroidId,
        hasComponent: 'Inventories',
        permissionCrewId: SIMULATION_CONFIG.crewId,
        permissionAccount: SIMULATION_CONFIG.accountAddress
      };
      configs.push(
        {
          queryKey: entitiesCacheKey(Entity.IDS.BUILDING, { ...invKeyObj, hasPermission: Permission.IDS.ADD_PRODUCTS }),
          transformer: (data) => [...simulatedBuildings, ...simulatedShips].filter((b) => !!b.Inventories.find((i) => i.status === Inventory.STATUSES.AVAILABLE))
        },
        {
          queryKey: entitiesCacheKey(Entity.IDS.BUILDING, { ...invKeyObj, hasPermission: Permission.IDS.REMOVE_PRODUCTS }),
          transformer: (data) => [...simulatedBuildings, ...simulatedShips].filter((b) => !!b.Inventories.find((i) => i.status === Inventory.STATUSES.AVAILABLE))
        },
      );
    }

    // unresolved activities (action items)
    configs.push({
      queryKey: [ 'actionItems', SIMULATION_CONFIG.crewId ],
      transformer: (data) => (simulation.actionItems || [])
    });

    // unresolved activities (entities)
    const entityUnresolveds = {};
    (simulation.actionItems || []).forEach((actionItem) => {
      actionItem.entities.forEach(({ label, id }) => {
        const entityKey = `${label}|${id}`;
        if (!entityUnresolveds[entityKey]) entityUnresolveds[entityKey] = [];
        entityUnresolveds[entityKey].push(actionItem);
      })
    });
    Object.keys(entityUnresolveds).forEach((entityKey) => {
      configs.push({
        queryKey: [ 'activities', ...entityKey.split('|').map(Number), 'unresolved' ],
        transformer: (data) => entityUnresolveds[entityKey] || []
      });
    });
    
    // open orders
    configs.push({
      queryKey: [ 'crewOpenOrders', SIMULATION_CONFIG.crewId ],
      transformer: (data) => {
        if (!simulation.order) return data;

        const { exchange, caller, callerCrew, storage, ...order } = simulation.order;
        order.entity = Entity.formatEntity(exchange);
        order.crew = Entity.formatEntity(callerCrew);
        order.orderType = Order.IDS.LIMIT_SELL;
        order.storage = Entity.formatEntity(storage);
        order.status = Order.STATUSES.OPEN;
        order.initialCaller = caller;
        order.locations = [
          /* TODO: ? is more detail needed? */
          Entity.formatEntity({ id: SIMULATION_CONFIG.asteroidId, label: Entity.IDS.ASTEROID })
        ];
        return [order];
      }
    });

    return configs.map((c) => ({ ...c, key: JSON.stringify(c.queryKey) }));
  }, [simulation]);

  // on unmount, refetch all overwrites
  useEffect(() => {
    return () => {
      overwrites.forEach(({ queryKey }) => {
        queryClient.invalidateQueries({ queryKey, refetchType: 'active' });
      });
    };
  }, []);

  // console.log('configs', overwrites);


  // entity, entities
  // [ 'entity', label, id ],
  // entitiesCacheKey(label, ids?.join(',')),

  
  // TODO: ...
  // asteroid ships
  // entitiesCacheKey(Entity.IDS.SHIP, { asteroidId, status: Ship.STATUSES.AVAILABLE }),

  // crew orders
  // [ 'crewOpenOrders', controllerId ],

  // crew samples
  // entitiesCacheKey(Entity.IDS.DEPOSIT, { controllerId, isDepleted: false }),

  // deliveries
  // const cacheKey = useMemo(() => {
  //   const k = {};
  //   if (destination) k.destination = safeEntityId(destination);
  //   if (origin) k.origin = safeEntityId(origin);
  //   if (status) k.status = status;
  //   return k;
  // }, [ destination, origin, status ]);

  // const { data: rawData, isLoading, dataUpdatedAt } = useQuery(
  //   entitiesCacheKey(Entity.IDS.DELIVERY, cacheKey),

  // stationed crews
  // entitiesCacheKey(Entity.IDS.CREW, { stationUuid: entityUuid }),

  // asset search
  // [ 'search', esAssetType, query ],

  // asteroid buildings
  // entitiesCacheKey(Entity.IDS.BUILDING, { asteroidId, hasComponent: reqComponent, status: Building.CONSTRUCTION_STATUSES.OPERATIONAL }),

  // asteroid crew samples
  // entitiesCacheKey(Entity.IDS.DEPOSIT, { asteroidId, resourceId, controllerId, isDepleted: false }),

  // entity activities
  // [ 'activities', entity?.label, entity?.id ],

  // "busy item" not really necessary b/c fast forwarding
  // [ 'activities', entity?.label, entity?.id, 'busy' ]

  return overwrites.map((o) => <MockDataItem key={o.key} overwrite={o} />);
};

export default MockDataManager;
