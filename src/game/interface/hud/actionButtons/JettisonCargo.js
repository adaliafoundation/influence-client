import useInventoryV2 from '~/hooks/useInventoryV2';
import useCrewContext from '~/hooks/useCrewContext';
import { useCallback, useMemo } from 'react';
import { Inventory, Permission } from '@influenceth/sdk';

import { JettisonCargoIcon } from '~/components/Icons';
import useJettisonCargoManager from '~/hooks/actionManagers/useJettisonCargoManager';
import theme from '~/theme';
import ActionButton, { getCrewDisabledReason } from './ActionButton';

const isVisible = ({ crew, lot, ship }) => false;
/* IF WANT TO EXPOSE IN MAIN TRAY: {
  const entity = ship || lot?.surfaceShip || lot?.building;
  return crew && ((entity?.Inventories || []).find((i) => i.status === Inventory.STATUSES.AVAILABLE));
};*/

const JettisonCargo = ({ asteroid, blockTime, crew, lot, ship, onSetAction, dialogProps = {}, _disabled, _disabledReason }) => {
  const inventoryV2 = useInventoryV2();
  const { crewAuthorization } = useCrewContext();
  const origin = useMemo(() => ship || lot?.surfaceShip || lot?.building, [ship, lot]);
  const { currentJettison } = useJettisonCargoManager(origin);

  const handleClick = useCallback(() => {
    onSetAction('JETTISON_CARGO', { origin, ...dialogProps });
  }, [crewAuthorization, dialogProps, origin]);

  const disabledReason = useMemo(() => {
    if (_disabledReason) return _disabledReason;
    if (_disabled) return 'loading...';
    if (currentJettison) return 'jettisoning...';
    const orbital = inventoryV2 && crew?._location?.shipId === origin?.id
      && !crew?._location?.lotId && !origin?.Ship?.transitDeparture;
    if (!crew?._location?.lotId && !orbital) return 'crew must be aboard the stationary source ship';
    
    const hasMass = (origin.Inventories || []).find((i) => i.status === Inventory.STATUSES.AVAILABLE && i.mass > 0);
    if (!hasMass) return 'inventory empty';

    return getCrewDisabledReason({ crewAuthorization,
      asteroid,
      blockTime,
      crew,
      permission: Permission.IDS.REMOVE_PRODUCTS,
      permissionTarget: origin,
      requireReady: !crew?._location?.lotId,
      requireSurface: !orbital
    });
  }, [crewAuthorization, asteroid, blockTime, crew, _disabled, _disabledReason, currentJettison, inventoryV2]);

  return (
    <ActionButton
      label="Jettison Selected"
      labelAddendum={disabledReason}
      flags={{
        disabled: _disabled || disabledReason,
        loading: currentJettison
      }}
      icon={<JettisonCargoIcon />}
      onClick={handleClick}
      overrideColor={theme.colors.red} />
  );
};

const actionDefinition = { Component: JettisonCargo, isVisible };

export default actionDefinition;
