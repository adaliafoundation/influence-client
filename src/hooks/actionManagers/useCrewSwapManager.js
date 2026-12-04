import { useCallback, useContext, useMemo } from 'react';
import { Entity } from '@influenceth/sdk';

import ChainTransactionContext from '~/contexts/ChainTransactionContext';
import useCrewContext from '~/hooks/useCrewContext';
import actionStages from '~/lib/actionStages';
import api from '~/lib/api';
import useFailureReporter from '../useFailureReporter';

const useCrewSwapManager = (props) => {
  const reportBlocked = useFailureReporter();
  const { crew } = useCrewContext();
  const { execute, getPendingTx } = useContext(ChainTransactionContext);

  const reorderRoster = useCallback(({ crewId, newRoster }) => {
    return execute('ArrangeCrew', {
      composition: newRoster,
      caller_crew: { id: crewId, label: Entity.IDS.CREW },
    })
  }, [execute]);

  const swapCrewmates = useCallback(async ({ crewId1, newRoster1, crewId2, newRoster2 }) => {
    const crews = await Promise.all([crewId1, crewId2].map(id => api.getEntityById({ label: Entity.IDS.CREW, id })));
    if (crews.some(entry => entry?.PendingFood?.effectiveAt > Date.now() / 1000)) {
      return reportBlocked({ status: 'blocked', reason: 'Wait until food arrives before exchanging crewmates.' });
    }
    return execute('ExchangeCrew', {
      crew1: { id: crewId1, label: Entity.IDS.CREW },
      comp1: newRoster1,
      _crew2: { id: crewId2, label: Entity.IDS.CREW },
      comp2: newRoster2
    })
  }, [execute, reportBlocked]);

  const getPendingChange = useCallback(
    () => {
      return getPendingTx('ArrangeCrew', { caller_crew: { id: crew?.id, label: Entity.IDS.CREW } })
        || getPendingTx('ExchangeCrew', {});
    },
    [crew?.id, getPendingTx]
  );

  const actionStage = useMemo(() => {
    return getPendingChange() ? actionStages.COMPLETING : actionStages.NOT_STARTED
  }, [getPendingChange]);

  return {
    reorderRoster,
    swapCrewmates,
    getPendingChange,
    actionStage
  };
};

export default useCrewSwapManager;
