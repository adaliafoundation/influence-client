import useBuildingModules from '~/hooks/useBuildingModules';
import { getDemolitionModuleRestriction } from '~/lib/moduleRemoval';
import useInventoryV2 from '~/hooks/useInventoryV2';
import useBlockTime from '~/hooks/useBlockTime';
import { hasInventoryObligations, hasOpenBuyOrders } from '~/lib/inventoryLogistics';
import { useCallback, useMemo } from 'react';
import { Inventory } from '@influenceth/sdk';

import { DeconstructIcon } from '~/components/Icons';
import useConstructionManager from '~/hooks/actionManagers/useConstructionManager';
import ActionButton, { getCrewDisabledReason } from './ActionButton';

const labelDict = {
  OPERATIONAL: 'Deconstruct Building',
  DECONSTRUCTING: 'Deconstructing...'
};

const isVisible = ({ crewControls, constructionStatus, building, ship }) => {
  return building && !ship
    && crewControls(building)
    && ['OPERATIONAL', 'DECONSTRUCTING'].includes(constructionStatus);
};

const Deconstruct = ({ asteroid, crew, lot, onSetAction, _disabled }) => {
  const modules = useBuildingModules(lot?.building);
  const moduleRestriction = getDemolitionModuleRestriction(modules);
  const { constructionStatus } = useConstructionManager(lot?.id);

  const handleClick = useCallback(() => {
    onSetAction('DECONSTRUCT');
  }, [onSetAction]);

  const inventoryV2 = useInventoryV2();
  const blockTime = useBlockTime();

  const disabledReason = useMemo(() => {
    if (moduleRestriction) return moduleRestriction;
    if (_disabled) return 'loading...';

    if (
      (lot?.building?.Inventories || []).find((i) => i.status === Inventory.STATUSES.AVAILABLE && i.mass > 0)
      || lot?.building?.Dock?.dockedShips > 0
      || lot?.building?.Station?.population > 0
    ) return 'not empty';

    if (
      (lot?.building?.Extractors || []).find((e) => e.status > 0)
      || (lot?.building?.Processors || []).find((e) => e.status > 0)
      || (lot?.building?.DryDocks || []).find((e) => e.status > 0)
    ) return 'in operation';

    if (inventoryV2 && hasOpenBuyOrders(lot?.building)) return 'cancel open buy orders';

    if ((lot?.building?.Inventories || []).find((i) => i.status === Inventory.STATUSES.AVAILABLE && hasInventoryObligations(i, blockTime, inventoryV2))) {
      return 'pending inventory obligations';
    }

    if (constructionStatus === 'OPERATIONAL') {
      return getCrewDisabledReason({ asteroid, crew });
    }

    return null;
  }, [moduleRestriction, asteroid, crew, lot?.building, blockTime, inventoryV2]);

  return (
    <ActionButton
      label={`${labelDict[constructionStatus]}`}
      labelAddendum={disabledReason}
      flags={{
        disabled: _disabled || disabledReason,
        loading: constructionStatus === 'DECONSTRUCTING'
      }}
      icon={<DeconstructIcon />}
      onClick={handleClick} />
  );
};

const actionDefinition = { Component: Deconstruct, isVisible };

export default actionDefinition;