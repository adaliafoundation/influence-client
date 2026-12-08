import useFailureReporter from '../useFailureReporter';
import { reportFailure } from '../../lib/errorReporting';
import api from '~/lib/api';
import { getDeliveryEndpoints } from '~/lib/inventoryLogistics';
import { refreshDeliveryAcceptance } from '~/lib/deliveryAuthorization';
import useStore from '~/hooks/useStore';
import { useCallback, useContext, useMemo } from 'react';
import { Delivery, Entity, Permission } from '@influenceth/sdk';

import ChainTransactionContext from '~/contexts/ChainTransactionContext';
import useBlockTime from '~/hooks/useBlockTime';
import useCrewContext from '~/hooks/useCrewContext';
import useDeliveries from '~/hooks/useDeliveries';
import useUnresolvedActivities from '~/hooks/useUnresolvedActivities';
import actionStages from '~/lib/actionStages';
import useEntity from '../useEntity';

// start delivery:
//  - button loading
//  - actionItem (transaction) links back to origin and opens delivery

// once started, only accessible via actionItem
//  - no buttons loading
//  - actionItem links to destination and opens delivery

// { destination, destinationSlot, origin, originSlot, deliveryId }
// must include destination OR origin OR deliveryId
// if more input is included, will filter to those results
const managedStatuses = [Delivery.STATUSES.ON_HOLD, Delivery.STATUSES.PACKAGED, Delivery.STATUSES.SENT, Delivery.STATUSES.RETURNING];

const useDeliveryManager = ({ destination, destinationSlot, origin, originSlot, deliveryId, txHash }) => {
  const reportBlocked = useFailureReporter();
  const createAlert = useStore((state) => state.dispatchAlertLogged);
  const blockTime = useBlockTime();
  const { getStatus, execute } = useContext(ChainTransactionContext);
  const { crew, crewCan, pendingTransactions, recheckAuthorization } = useCrewContext();

  const { data: deliveryById, isLoading: deliveryIsLoading } = useEntity(deliveryId ? { label: Entity.IDS.DELIVERY, id: deliveryId } : undefined)
  const { data: deliveriesByLoc, isLoading: deliveriesIsLoading } = useDeliveries({ destination, destinationSlot, origin, originSlot, status: managedStatuses });

  const { data: destActionItems } = useUnresolvedActivities(destination || deliveryById?.Delivery?.destination);
  const { data: origActionItems } = useUnresolvedActivities(origin || deliveryById?.Delivery?.origin);

  const actionItems = useMemo(() => {
    const deliveryIds = [];
    return [
      ...(destActionItems || []),
      ...(origActionItems || []),
    ].reduce((acc, cur) => {
      const id = cur.event?.returnValues?.delivery?.id;
      if (!deliveryIds.includes(id)) {
        deliveryIds.push(id);
        acc.push(cur);
      }
      return acc;
    }, [])
  }, [destActionItems, origActionItems]);

  const [deliveries, isLoading] = useMemo(() => {
    if (deliveryId) {
      return [
        deliveryIsLoading
          ? undefined
          : (deliveryById ? [deliveryById] : []).filter((d) => managedStatuses.includes(d.Delivery.status)),
        deliveryIsLoading
      ];
    }
    return [
      deliveriesIsLoading ? undefined : deliveriesByLoc,
      deliveriesIsLoading
    ];
  }, [deliveryId, deliveryById, deliveryIsLoading, deliveriesByLoc, deliveriesIsLoading]);

  const payload = useMemo(() => ({
    caller_crew: { id: crew?.id, label: Entity.IDS.CREW }
  }), [crew?.id]);

  const pendingDeliveries = useMemo(() => {
    return pendingTransactions.flatMap(tx => ['SendDelivery', 'PackageDelivery'].includes(tx.key) && Array.isArray(tx.vars)
      ? tx.vars.map(vars => ({ ...tx, vars })) : [tx]).filter(({ key, vars, ...pendingProps }) => (txHash && txHash === pendingProps.txHash) || (
      (key === 'SendDelivery' || key === 'PackageDelivery')
      && (
        (!destination || (vars.dest.label === destination.label && vars.dest.id === destination.id))
        && (!destinationSlot || vars.dest_slot === destinationSlot)
        && (!origin || (vars.origin.label === origin.label && vars.origin.id === origin.id))
        && (!originSlot || vars.origin_slot === originSlot)
      )
    ));
  }, [destination, destinationSlot, origin, originSlot, pendingTransactions, txHash]);

  const [currentDeliveries, currentDeliveriesVersion] = useMemo(() => {
    const active = [...(deliveries || [])];
    // TODO: filter by crew
    // TODO: filter by incomplete
    if (pendingDeliveries) active.push(...pendingDeliveries);
    const allDeliveries = active.map((delivery) => {
      let current = {
        _cachedData: null,
        _isAccessible: false,
        _originLot: null,
        caller: null,
        callerCrew: null,
        deliveryId: null,
        dest: null,
        destSlot: null,
        isProposal: false,
        origin: null,
        originSlot: null,
        contents: null,
        startTime: null,
        status: Delivery.STATUSES.IN_PROGRESS,
        finishTime: null,
      };

      // status flow
      // READY > (PACKAGING > PACKAGED) > DEPARTING > IN_TRANSIT > READY_TO_FINISH > FINISHING > FINISHED
      //       < (CANCELING <         )
      let status = 'READY';
      let stage = actionStages.NOT_STARTED;

      // default to pending tx value
      current.callerCrew = delivery.vars?.caller_crew;

      // if deliveryId, treat lot as destination and assume in progress or done
      if (delivery.id > 0) {
        let actionItem = (actionItems || []).find((item) => item.event.name === (delivery.Delivery.status === Delivery.STATUSES.RETURNING ? 'DeliveryReturnStarted' : 'DeliverySent') && item.event.returnValues.delivery.id === delivery.id);
        if (actionItem) {
          current._cachedData = actionItem.data;
          current._originLot = actionItem.data.origin?.Location?.locations?.find((l) => l.label === Entity.IDS.LOT);
          current.caller = actionItem.event.returnValues.caller;
          current.callerCrew = actionItem.event.returnValues.callerCrew;
          current.isSent = true;
          current.startTime = actionItem.event.timestamp;
          current._isAccessible = destination && (
            (actionItem.event.returnValues.callerCrew.id === crew?.id)
            || crewCan(Permission.IDS.REMOVE_PRODUCTS, destination)
          );
        } else {
          actionItem = (actionItems || []).find((item) => item.event.name === 'DeliveryPackaged' && item.event.returnValues.delivery.id === delivery.id);
          if (actionItem) {
            current._cachedData = actionItem.data;
            current.caller = actionItem.event.returnValues.caller;
            current.callerCrew = actionItem.event.returnValues.callerCrew;
            current.startTime = actionItem.event.timestamp;
            // TODO: need to handle canceling (if sender or if sender has since been banned)
            //  OR handle rejecting/accepting
            current._isAccessible = (
              (actionItem.event.returnValues.callerCrew.id === crew?.id)
              || (origin && crewCan(Permission.IDS.REMOVE_PRODUCTS, origin))
              || (destination && crewCan(Permission.IDS.ADD_PRODUCTS, destination))
            );
          }
        }
        current.isReturning = delivery.Delivery.status === Delivery.STATUSES.RETURNING;
        current.isSent = [Delivery.STATUSES.SENT, Delivery.STATUSES.RETURNING].includes(delivery.Delivery.status);
        const endpoints = getDeliveryEndpoints(delivery.Delivery);
        current.deliveryId = delivery.id;
        current.dest = endpoints.dest;
        current.destSlot = endpoints.destSlot;
        current.origin = endpoints.origin;
        current.originSlot = endpoints.originSlot;
        current.contents = delivery.Delivery.contents;
        current.price = delivery.PrivateSale?.amount;
        current.isProposal = delivery.PrivateSale && !current.isSent;
        current.finishTime = current.isProposal ? current.startTime : delivery.Delivery.finishTime;
        current.status = delivery.Delivery.status;

        if (delivery.Delivery.status === Delivery.STATUSES.COMPLETE) {
          status = 'FINISHED';
          stage = actionStages.COMPLETED;
        } else {
          if (getStatus('AcceptDelivery', { ...payload, delivery: { id: delivery.id, label: Entity.IDS.DELIVERY } }) === 'pending') {
            status = 'DEPARTING';
            stage = actionStages.STARTING;
          } else if (getStatus('CancelDelivery', { ...payload, delivery: { id: delivery.id, label: Entity.IDS.DELIVERY } }) === 'pending') {
            status = 'CANCELING';
            stage = actionStages.STARTING;
          } else if (getStatus('ReceiveDelivery', { ...payload, delivery: { id: delivery.id, label: Entity.IDS.DELIVERY } }) === 'pending') {
            status = 'FINISHING';
            stage = actionStages.COMPLETING;
          } else if (current.isProposal) {
            status = 'PACKAGED';
            stage = actionStages.READY_TO_COMPLETE;
          } else if (delivery.Delivery.finishTime && delivery.Delivery.finishTime <= blockTime) {
            status = 'READY_TO_FINISH';
            stage = actionStages.READY_TO_COMPLETE;
          } else {
            status = 'IN_TRANSIT';
            stage = actionStages.IN_PROGRESS;
          }
        }

      // if no deliveryId yet, must be the pending start / package
      } else {
        current.dest = delivery.vars.dest;
        current.destSlot = delivery.vars.dest_slot;
        current.origin = delivery.vars.origin;
        current.originSlot = delivery.vars.origin_slot;
        current.contents = (delivery.vars.products || []).map((p) => ({ product: Number(p.product), amount: p.amount }));
        current.price = delivery.vars.price;
        current.txHash = delivery.txHash;
        current.isProposal = (delivery.key === 'PackageDelivery');
        status = current.isProposal ? 'PACKAGING' : 'DEPARTING';
        stage = actionStages.STARTING;
      }

      return {
        action: current,  // TODO? status === 'READY' ? null : current,
        status,
        stage
      };
    });
    return [allDeliveries, Date.now()];
  }, [actionItems, blockTime, crew?.id, crewCan, deliveries, pendingDeliveries, getStatus, payload]);

  const acceptDelivery = useCallback(async (selectedDeliveryId, meta) => {
    const current = currentDeliveries.find((d) => d.action.deliveryId === (selectedDeliveryId || deliveryId));
    if (!current?.action) return;
    try {
      const sale = await refreshDeliveryAcceptance({ api, deliveryId: selectedDeliveryId || deliveryId, expectedPrice: current.action.price });
      const target = sale.delivery.Delivery.dest;
      const decision = await recheckAuthorization('acceptDelivery', [crew, target], [crew, target]);
      if (decision.status !== 'allowed') {
        reportFailure(createAlert, decision, { message: decision.status === 'denied' ? 'accessChanged' : 'accessUnavailable' });
        return decision;
      }
      return execute('AcceptDelivery', {
        caller: sale.recipient, price: sale.price,
        delivery: { id: selectedDeliveryId || deliveryId, label: Entity.IDS.DELIVERY }, ...payload
      }, meta);
    } catch (error) {
      reportFailure(createAlert, error, { message: 'actionFailed' });
    }
  }, [currentDeliveries, deliveryId, execute, payload, crew, recheckAuthorization, createAlert]);

  const cancelDelivery = useCallback((selectedDeliveryId, meta) => {
    return execute(
      'CancelDelivery',
      {
        delivery: { id: selectedDeliveryId || deliveryId, label: Entity.IDS.DELIVERY },
        ...payload,
      },
      meta
    );
  }, [execute, payload, crew, recheckAuthorization]);

  const packageDelivery = useCallback(async ({ origin, originSlot, destination, destinationSlot, contents, price }, meta) => {
    const decision = await recheckAuthorization('packageDelivery', [crew, origin], [crew, origin]);
    if (decision.status !== 'allowed') return reportBlocked(decision);
    return execute(
      'PackageDelivery',
      {
        origin,
        origin_slot: originSlot,
        products: Object.keys(contents).map((product) => ({ product, amount: Math.floor(contents[product]) })),
        dest: destination,
        dest_slot: destinationSlot,
        price: price * 1e6,
        ...payload,
      },
      meta
    );
  }, [reportBlocked, execute, payload, crew, recheckAuthorization]);

  const startDelivery = useCallback(({ origin, originSlot, destination, destinationSlot, contents }, meta) => {
    return execute(
      'SendDelivery',
      {
        origin,
        origin_slot: originSlot,
        products: Object.keys(contents).map((product) => ({ product, amount: Math.floor(contents[product]) })),
        dest: destination,
        dest_slot: destinationSlot,
        ...payload,
      },
      meta
    );
  }, [execute, payload]);

  const finishDelivery = useCallback((selectedDeliveryId, meta) => {
    return execute(
      'ReceiveDelivery',
      {
        delivery: { id: selectedDeliveryId || deliveryId, label: Entity.IDS.DELIVERY },
        ...payload
      },
      meta
    )
  }, [execute, payload, deliveryId]);

  return {
    isLoading,
    currentDeliveryActions: currentDeliveries,
    currentVersion: currentDeliveriesVersion,

    acceptDelivery,
    cancelDelivery,
    packageDelivery,
    startDelivery,
    finishDelivery
  };
};

export default useDeliveryManager;
