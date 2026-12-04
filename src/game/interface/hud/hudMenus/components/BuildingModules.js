import ModuleRecoveryDialog from './ModuleRecoveryDialog';
import ChainTransactionContext from '~/contexts/ChainTransactionContext';
import useCrewContext from '~/hooks/useCrewContext';
import { useContext, useEffect, useState } from 'react';
import ModuleInstallationDialog from './ModuleInstallationDialog';
import { locationsArrToObj } from '~/lib/utils';
import { BuildingModule, Entity } from '@influenceth/sdk';
import Button from '~/components/ButtonAlt';
import WarningAlert from '~/components/WarningAlert';
import useBuildingModules from '~/hooks/useBuildingModules';
import useBlockTime from '~/hooks/useBlockTime';
import styled from 'styled-components';
import BuildingModuleManagement from './BuildingModuleManagement';
import BuildingModuleArtwork from '~/components/BuildingModuleArtwork';
import BuildingModuleMetrics from '~/components/BuildingModuleMetrics';
import { getBuildingModuleMetrics, getModuleName } from '~/lib/buildingModulePresentation';

const Overview = styled.section`
  border-bottom: 1px solid rgba(255,255,255,0.2); padding: 18px 0 20px; margin-bottom: 16px;
  header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  h3 { font-size: 16px; font-weight: 400; margin: 0; }
  header small { color: ${p => p.theme.colors.secondaryText}; }
`;
const SlotList = styled.div`margin: 16px 0; border-bottom: 1px solid #333;`;
const Slot = styled.div`
  display: flex; align-items: center; gap: 12px; border-top: 1px solid #333; min-height: 57px;
  & > small { font-size: 10px; color: #777; }
  .art { width: 65px; height: 48px; flex-shrink: 0; }
  .empty { display: flex; align-items: center; justify-content: center; color: #55737f; font-size: 20px; }
  .empty span { border: 1px dashed #35454c; padding: 0 6px; }
  .name { font-size: 12px; } .name small { display: block; color: #999; margin-top: 4px; }
`;

export default function BuildingModules({ building }) {
  const [recovery, setRecovery] = useState(null);
  const { execute, getStatus } = useContext(ChainTransactionContext);
  const { crew, authorize, recheckAuthorization } = useCrewContext();
  const canControl = authorize('controls', [crew, building], [crew, building]).status === 'allowed';
  const [installation, setInstallation] = useState(null);
  const [managing, setManaging] = useState(false);
  const { data, isFetching, error, refetch } = useBuildingModules(building);
  const now = useBlockTime();
  useEffect(() => {
    if (data?.pending) setInstallation(null);
    if (recovery?.installation && data && data.pending?.operationId !== recovery.installation.operationId) setRecovery(null);
    if (recovery?.module && data && !data.layout.modules.some(module => module.slot === recovery.module.slot)) setRecovery(null);
  }, [data, recovery]);
  const finishPayload = { building: { label: Entity.IDS.BUILDING, id: building.id },
    caller_crew: { label: Entity.IDS.CREW, id: crew?.id }, operation_id: data?.pending?.operationId.toString() };
  const finish = async () => {
    if ((await recheckAuthorization('controls', [crew, building], [crew, building])).status === 'allowed') {
      await execute('ModuleInstallFinish', finishPayload);
    }
  };
  if (!data && !isFetching && !error) return null;
  if (data && !data.enabled) return null;
  const slots = data ? BuildingModule.BUILDINGS[data.layout.buildingType].slots : 0;
  return <Overview aria-label="Building modules overview">
    <header><h3>BUILDING MODULES</h3>{data && <small>{data.layout.modules.length} / {slots} installed</small>}</header>
    {error ? <WarningAlert><div>Unable to load modules. <Button onClick={() => refetch()}>Retry</Button></div></WarningAlert>
      : !data ? <p>Loading modules…</p> : <>
        <BuildingModuleMetrics metrics={getBuildingModuleMetrics(data.layout)} />
        <SlotList>{Array.from({ length: slots }, (_, i) => {
          const slot = i + 1;
          const installed = data.layout.modules.find(module => module.slot === slot);
          const pending = data.pending?.slot === slot ? data.pending : null;
          const type = pending?.type || installed?.type;
          return <Slot key={slot}><small>{String(slot).padStart(2, '0')}</small>
            <div className={`art ${type ? '' : 'empty'}`}>{type ? <BuildingModuleArtwork type={type} name={getModuleName(type)} /> : <span aria-hidden="true">＋</span>}</div>
            <div className="name">{type ? getModuleName(type) : 'Empty module slot'}{pending && <small>{pending.finishTime <= BigInt(now || 0) ? 'Ready to finish' : 'Installing'}</small>}{installed?.virtual && <small>Installed · no material recovery</small>}</div>
          </Slot>;
        })}</SlotList>
        <Button onClick={() => setManaging(true)}>Manage building</Button>
      </>}
    {managing && data && <BuildingModuleManagement building={building} state={data} canControl={canControl} now={now}
      finishing={getStatus('ModuleInstallFinish', finishPayload) === 'pending'} onFinish={finish} onRecover={setRecovery}
      onInstall={setInstallation} onClose={() => setManaging(false)} />}
    {recovery && <ModuleRecoveryDialog building={building} state={data} {...recovery}
      asteroidId={locationsArrToObj(building.Location?.locations || []).asteroidId} onClose={() => setRecovery(null)} />}
    {installation && data && <ModuleInstallationDialog key={`${installation.slot}:${installation.type}`} building={building} state={data}
      slot={installation.slot} moduleType={installation.type}
      asteroidId={locationsArrToObj(building.Location?.locations || []).asteroidId} onClose={() => setInstallation(null)} />}
  </Overview>;
}
