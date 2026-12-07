import { useCallback, useMemo } from 'react';

import { FormLotAgreementIcon, SwayIcon } from '~/components/Icons';
import useAgreementManager from '~/hooks/actionManagers/useAgreementManager';
import useStore from '~/hooks/useStore';
import useCrewContext from '~/hooks/useCrewContext';
import useAsteroid from '~/hooks/useAsteroid';
import useBlockTime from '~/hooks/useBlockTime';
import { daysToSeconds, formatFixed } from '~/lib/utils';
import { STARTER_LOT_LEASE_TERM, isStarterLotLeaseCandidate } from '~/lib/starterPacks';
import {
  getPreferredLotLease,
  toSway
} from '~/lib/leaseUtils';
import ActionButton from './ActionButton';
import { Lot, Permission } from '@influenceth/sdk';
import { COACHMARK_IDS } from '~/contexts/CoachmarkContext';
import useCoachmarkRefSetter from '~/hooks/useCoachmarkRefSetter';
import theme from '~/theme';

// TODO: arguably, it would be more consistent to show this button in a disabled state, at least in some conditions
const isVisible = ({ asteroid, lot, blockTime, crew, authorize }) => {
  const rawPolicy = lot && Permission.getPolicyDetails(lot, undefined, blockTime)[Permission.IDS.USE_LOT];
  const policy = rawPolicy && { ...rawPolicy, policyDetails: {
    ...rawPolicy.policyDetails, rate: toSway(rawPolicy.policyDetails?.rate),
    initialTerm: Number(rawPolicy.policyDetails?.initialTerm || 0) / 86400
  } };
  return !!getPreferredLotLease({ asteroid, lot, crew, policy, blockTime, authorize }).action;
};

const FormLotLeaseAgreement = ({ lot, simulation, simulationActions = [], _disabled }) => {
  const { crew, authorize } = useCrewContext();
  const blockTime = useBlockTime();
  const { data: asteroid } = useAsteroid(Lot.toPosition(lot.id).asteroidId);
  const { currentPolicy, pendingChange } = useAgreementManager(lot, Permission.IDS.USE_LOT);
  const choice = getPreferredLotLease({ asteroid, lot, crew, policy: currentPolicy, blockTime, authorize });
  const setCoachmarkRef = useCoachmarkRefSetter();

  const onSetAction = useStore(s => s.dispatchActionDialog);

  const handleClick = useCallback(() => {
    onSetAction('FORM_AGREEMENT', { entity: lot, permission: Permission.IDS.USE_LOT, leaseChoice: choice.action, leaseTerm: choice.restoreCost === null ? undefined : choice.term });
  }, [onSetAction, lot, choice.action, choice.restoreCost, choice.term]);

  const disabledReason = useMemo(() => {
    if (_disabled) return 'loading...';
    if (pendingChange) return 'updating...';
    if (simulation) {
      if (lot?.building || lot?.surfaceShip) return 'occupied by another crew';
      if (!simulationActions.includes('FormLotLeaseAgreement')) return 'simulation restricted';
    }
    return '';
  }, [_disabled, lot?.building, lot?.surfaceShip, pendingChange, simulation, simulationActions]);

  const buttonProps = useMemo(() => {
    const leaseRate = formatFixed(choice.action === 'restore'
      ? toSway(choice.auction.expiredAgreement.rate) * 24 : (currentPolicy?.policyDetails?.rate || 0) * 24);
    const auctionStatus = choice.auction;

    if (lot?.building && auctionStatus?.expiredAgreement) {
      if (choice.action === 'restore') {
        return {
          label: (
            <>
              Restore Expired Lease<br/>
              (<SwayIcon />{leaseRate} / day)
            </>
          ),
          overrideColor: theme.colors.red
        };
      }

      return {
        label: (
          <>
            Lease Auctioned Lot (<SwayIcon />{formatFixed(toSway(auctionStatus.auctionPrice), 2)})<br/>
            plus Lease (<SwayIcon />{leaseRate} / day)
          </>
        )
      };
    }

    if (
      currentPolicy?.policyType === Permission.POLICY_IDS.PREPAID
      && daysToSeconds(currentPolicy?.policyDetails?.initialTerm || 0) <= STARTER_LOT_LEASE_TERM
      && isStarterLotLeaseCandidate({ asteroid, crew, lot, permission: Permission.IDS.USE_LOT })
    ) {
      return { label: 'Use Starter Lot Lease' };
    }

    return {
      label: <>Lease Lot (<SwayIcon />{leaseRate} / day)</>,
    };
  }, [asteroid, blockTime, crew, currentPolicy?.policyDetails?.initialTerm, currentPolicy?.policyDetails?.rate, currentPolicy?.policyType, lot, choice.action, choice.auction.expiredAgreement?.rate]);

  if (!choice.action) return null;

  return (
    <ActionButton
      ref={setCoachmarkRef(COACHMARK_IDS.actionButtonLease)}
      {...buttonProps}
      labelAddendum={disabledReason}
      flags={{
        attention: simulation && !disabledReason,
        disabled: _disabled || disabledReason,
        loading: pendingChange
      }}
      icon={<FormLotAgreementIcon />}
      onClick={handleClick} />
  );
};

const actionDefinition = { Component: FormLotLeaseAgreement, isVisible };

export default actionDefinition;
