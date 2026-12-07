import useSimulationEnabled from '~/hooks/useSimulationEnabled';
import { useCallback } from 'react';
import { Entity, Lot } from '@influenceth/sdk';
import useLot from '~/hooks/useLot';
import useCrewContext from '~/hooks/useCrewContext';
import api from '~/lib/api';
import { samplingDisabledReason } from './samplingEligibility';

export default function useSamplingEligibility({ active, asteroidId, originIndex, selected }) {
  const training = useSimulationEnabled();
  const originId = active && originIndex ? Lot.toId(asteroidId, originIndex) : undefined;
  const targetId = active && selected ? Lot.toId(asteroidId, selected.lot) : undefined;
  const { data: origin, isLoading: originLoading } = useLot(originId);
  const { data: target, isLoading: targetLoading } = useLot(targetId);
  const { crew, authorize, recheckAuthorization } = useCrewContext();
  const originAccess = authorize('lotUsage', [crew, origin], [crew, origin]);
  const disabledReason = samplingDisabledReason({
    hasOriginPermission: originAccess.status === 'allowed',
    extractors: target?.building?.Extractors || [],
    loading: originLoading || targetLoading || !origin || !target || originAccess.status === 'unresolved'
  });
  const recheck = useCallback(async () => {
    if (!origin || !targetId) return 'Choose a loaded section before sampling.';
    const permission = await recheckAuthorization('lotUsage', [crew, origin], [crew, origin]);
    const permissionReason = samplingDisabledReason({
      hasOriginPermission: permission.status === 'allowed',
      extractors: [], loading: permission.status === 'unresolved'
    });
    if (permissionReason) return permissionReason;
    if (training) return samplingDisabledReason({ hasOriginPermission: true, extractors: target?.building?.Extractors || [], loading: targetLoading });
    const targetEntity = Entity.formatEntity({ id: targetId, label: Entity.IDS.LOT });
    const buildings = await api.getEntities({ label: Entity.IDS.BUILDING,
      match: { 'Location.locations.uuid': targetEntity.uuid } });
    return samplingDisabledReason({ hasOriginPermission: true,
      extractors: buildings.flatMap((building) => building.Extractors || []), loading: false });
  }, [origin, targetId, target, targetLoading, training, crew, recheckAuthorization]);
  return { origin, originAccess, disabledReason, recheck };
}
