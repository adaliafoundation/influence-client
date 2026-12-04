import useSimulationState from './useSimulationState';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Entity } from '@influenceth/sdk';

import api from '~/lib/api';
import { getDeliveryEndpoints } from '~/lib/inventoryLogistics';
import { safeEntityId } from '~/lib/utils';
import { entitiesCacheKey } from '~/lib/cacheKey';


// cache by endpoint entity + status, filter before response
// (to avoid redundant cache data)
const useDeliveries = ({ destination, destinationSlot, origin, originSlot, status } = {}) => {

  const simulation = useSimulationState();
  const cacheKey = useMemo(() => {
    const k = {};
    if (destination) k.destination = safeEntityId(destination);
    if (origin) k.origin = safeEntityId(origin);
    if (status) k.status = status;
    return k;
  }, [ destination, origin, status ]);

  const { data: fetchedData, isLoading: fetching, } = useQuery({
    queryKey: entitiesCacheKey(Entity.IDS.DELIVERY, cacheKey),
    queryFn: () => api.getDeliveries(destination, origin, status),
    enabled: !!(destination || origin) && !simulation
  });

  const isLoading = simulation ? false : fetching;
  const simulated = !!simulation;
  const simulatedDeliveries = simulation?.moduleDeliveries;
  const destinationId = destination?.id;
  const destinationLabel = destination?.label;
  const originId = origin?.id;
  const originLabel = origin?.label;
  const rawData = useMemo(() => simulated ? (simulatedDeliveries || []).filter(item =>
    (!destinationId || (item.Delivery.dest.id === destinationId && item.Delivery.dest.label === destinationLabel))
    && (!originId || (item.Delivery.origin.id === originId && item.Delivery.origin.label === originLabel))
    && (!status || (Array.isArray(status) ? status.includes(item.Delivery.status) : status === item.Delivery.status))) : fetchedData, [simulated, simulatedDeliveries, destinationId, destinationLabel, originId, originLabel, status, fetchedData]);
  return useMemo(() => ({
    data: isLoading ? undefined : (rawData || []).filter((d) => {
      const endpoints = getDeliveryEndpoints(d.Delivery);
      if (destinationSlot && endpoints.destSlot !== destinationSlot) return false;
      if (originSlot && endpoints.originSlot !== originSlot) return false;
      return true;
    }),
    isLoading
  }), [rawData, isLoading, destinationSlot, originSlot]);
};

export default useDeliveries;
