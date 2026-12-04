import { useContext, useMemo } from 'react';

import SessionContext from '~/contexts/SessionContext';
import SIMULATION_CONFIG from '~/simulation/simulationConfig';
import useStore from '~/hooks/useStore';


const useSession = (includeSimulationOverrides = true) => {
  const context = useContext(SessionContext);

  const simulationEnabled = useStore(s => s.simulationEnabled);
  const simulationState = useStore(s => s.simulation);

  const [simulationOverrides, overrideBlockTime] = useMemo(() => {
    if (includeSimulationOverrides && simulationEnabled && !context?.accountAddress) {
      return [
        simulationState,
        Math.floor(Date.now() / 100e3) * 100 + (simulationState.timeOffset || 0)
      ];
    }
    return [null, null];
  }, [context?.accountAddress, includeSimulationOverrides, simulationEnabled, simulationState]);

  return useMemo(() => {
    if (simulationOverrides) {
      return {
        ...context,
        accountAddress: SIMULATION_CONFIG.accountAddress,
        authenticated: true,
        authenticating: false,
        // token
        // chainId
        // provider
        // walletAccount
        // walletId
        // blockNumber
        blockTime: overrideBlockTime,
        _isSimulation: true,
      };
    }
    return context;
  }, [context, simulationOverrides, overrideBlockTime]);
};

export default useSession;
