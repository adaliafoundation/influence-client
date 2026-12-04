import useSimulationEnabled from './useSimulationEnabled';
import useConstants from './useConstants';

const useInventoryV2 = () => {
  const { data } = useConstants('INVENTORY_V2_ENABLED');
  const training = useSimulationEnabled();
  return data === true || training;
};

export default useInventoryV2;
