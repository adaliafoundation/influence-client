import { useCallback, useMemo } from 'react';
import { Deposit, Permission } from '@influenceth/sdk';

import { prospectingEnabled } from '../../../prospecting/store';
import { ExtractionIcon } from '~/components/Icons';
import useExtractionManager from '~/hooks/actionManagers/useExtractionManager';
import ActionButton, { getCrewDisabledReason } from './ActionButton';
import useCrewContext from '~/hooks/useCrewContext';
import useCoachmarkRefSetter from '~/hooks/useCoachmarkRefSetter';
import { COACHMARK_IDS } from '~/contexts/CoachmarkContext';
import { getProcessorLeaseConfig } from '~/lib/utils';

const labelDict = {
  READY: 'Extract Resource',
  EXTRACTING: 'Extracting...',
  READY_TO_FINISH: 'Finish Extraction',
  FINISHING: 'Finishing Extraction...'
};

const isVisible = ({ building, crew }) => {
  // zoomStatus === 'in'?
  return crew && building && building.Extractors?.length > 0;
};

const ExtractSlot = ({ extractor, onSetAction, asteroid, blockTime, crew, lot, preselect, simulation, simulationActions, _disabled }) => {
  const { crewAuthorization } = useCrewContext();
  const { accountCrewIds, crewCan } = useCrewContext();
  const { currentExtraction, extractionStatus } = useExtractionManager(lot?.id, extractor.slot);
  const setCoachmarkRef = useCoachmarkRefSetter();

  const handleClick = useCallback(() => {
    onSetAction('EXTRACT_RESOURCE', { preselect, extractorSlot: extractor.slot });
  }, [onSetAction, preselect, extractor.slot]);

  const prepaidLeaseConfig = useMemo(() => {
    return getProcessorLeaseConfig(lot?.building, Permission.IDS.EXTRACT_RESOURCES, crew, blockTime, crewAuthorization(Permission.IDS.EXTRACT_RESOURCES, lot?.building));
  }, [crewAuthorization, blockTime, crew, lot?.building])

  // badge shows full count of *useable* core samples of crew
  // TODO: this should ideally also check for pending use of samples (i.e. in core sample improvement)
  const myUsableSamples = useMemo(() => {
    // if no access to use extractor, then 0 usable samples
    if (!crewCan(Permission.IDS.EXTRACT_RESOURCES, lot?.building) && !prepaidLeaseConfig) return 0;
    
    // else, samples are usable if i control them or they are for sale
    // TODO: need to check delegation of the deposit controller
    return (lot?.deposits || []).filter((c) => (
      c.Deposit.status >= Deposit.STATUSES.SAMPLED
      && c.Deposit.remainingYield > 0
      && (crewCan(Permission.IDS.USE_DEPOSIT, c) || (c.PrivateSale?.amount > 0))
    ));
  }, [crewCan, lot?.building, lot?.deposits, prepaidLeaseConfig]);

  // const attention = !_disabled && (extractionStatus === 'READY_TO_FINISH' || (myUsableSamples?.length > 0) && extractionStatus === 'READY');
  const attention = !_disabled && (simulation || extractionStatus === 'READY_TO_FINISH');
  const badge = ((extractionStatus === 'READY' && !preselect) ? myUsableSamples?.length : 0);
  let disabledReason = useMemo(() => {
    if (_disabled) return 'loading...';
    if (extractionStatus === 'READY') {
      const crewDisabledReason = getCrewDisabledReason({ crewAuthorization,
        asteroid,
        blockTime,
        crew,
        isSequenceable: true,
        isAllowedInSimulation: simulationActions.includes('Extract'),
        prepaidLeaseConfig,
        permission: Permission.IDS.EXTRACT_RESOURCES,
        permissionTarget: lot?.building
      });
      if (crewDisabledReason) return crewDisabledReason;
      if (myUsableSamples?.length === 0 && !prospectingEnabled()) return 'requires core sample';
    } else if (!currentExtraction?._isAccessible) {
      return 'in use';
    }
  }, [crewAuthorization, _disabled, blockTime, crew, currentExtraction, extractionStatus, prepaidLeaseConfig, lot?.building, simulationActions, myUsableSamples?.length]);
  
  const loading = ['EXTRACTING', 'FINISHING'].includes(extractionStatus);
  return (
    <ActionButton
      ref={setCoachmarkRef(COACHMARK_IDS.actionButtonExtract)}
      label={`${labelDict[extractionStatus]}${lot.building.Extractors.length > 1 ? ` · Line ${extractor.slot}` : ''}`}
      labelAddendum={disabledReason}
      flags={{
        badge,
        disabled: disabledReason,
        attention: !disabledReason && attention,
        loading,
        finishTime: extractor.finishTime
      }}
      icon={<ExtractionIcon />}
      onClick={handleClick}
      prepaidLeaseConfig={prepaidLeaseConfig}
      sequenceDelay={!crew?._ready && extractionStatus === 'READY' ? crew?.Crew?.readyAt : null}
      badgeProps={{ isWide: true, overrideColor: '#a97c4f' }} />
  );
};

const Extract = props => (props.lot?.building?.Extractors || []).map(extractor =>
  <ExtractSlot key={extractor.slot} {...props} extractor={extractor} />);

const actionDefinition = { Component: Extract, isVisible };

export default actionDefinition;