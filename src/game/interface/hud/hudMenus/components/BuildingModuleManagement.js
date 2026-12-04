import { useState } from 'react';
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { BuildingModule, Product } from '@influenceth/sdk';
import Details from '~/components/DetailsModal';
import Button from '~/components/ButtonAlt';
import BuildingModuleArtwork from '~/components/BuildingModuleArtwork';
import BuildingModuleMetrics from '~/components/BuildingModuleMetrics';
import ResourceThumbnail from '~/components/ResourceThumbnail';
import { getBuildingIcon } from '~/lib/assetUtils';
import formatters from '~/lib/formatters';
import { getModuleName, getModuleDescription, getModuleTypes, getBuildingModuleMetrics, getModulePreview } from '~/lib/buildingModulePresentation';
import { formatResourceAmount } from '../../actionDialogs/components';

const Header = styled.div`
  display: grid; grid-template-columns: 1fr minmax(200px, 38%); align-items: center; gap: 25px;
  border-bottom: 1px solid #333; margin-bottom: 24px; padding-bottom: 20px;
  h2 { font-size: 30px; font-weight: 400; margin: 12px 0; }
  p { color: ${p => p.theme.colors.secondaryText}; }
  img { width: 100%; height: 210px; object-fit: contain; }
  @media (max-width: ${p => p.theme.breakpoints.mobile}px) { grid-template-columns: 1fr; img { grid-row: 1; height: 160px; } }
`;
const SectionHeader = styled.div`
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 15px; margin: 20px 0;
  h3 { font-size: 21px; font-weight: 400; margin: 0; }
  small { color: ${p => p.theme.colors.secondaryText}; }
`;
const ModuleRow = styled.div`
  display: flex; align-items: center; gap: 20px; padding: 10px 0; border-top: 1px solid #333;
  & > small { color: #777; width: 24px; }
  .art { width: 110px; height: 70px; flex-shrink: 0; }
  .description { flex: 1; h4 { margin: 0 0 8px; font-size: 17px; font-weight: 400; } p { font-size: 12px; color: ${p => p.theme.colors.secondaryText}; margin: 0; } }
  .empty { color: ${p => p.theme.colors.main}; display: flex; align-items: center; justify-content: center; font-size: 25px; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; }
  @media (max-width: 1000px) { flex-wrap: wrap; .actions { margin-left: auto; } }
`;
const GalleryNav = styled.div`
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 15px; margin-bottom: 22px;
  & > div { display: flex; align-items: center; gap: 15px; }
`;
const Hero = styled.div`
  display: grid; grid-template-columns: 1.1fr 1fr; align-items: center; gap: 35px;
  .art { height: 280px; } h2 { font-size: 32px; font-weight: 400; margin: 12px 0; }
  p { color: ${p => p.theme.colors.secondaryText}; font-size: 14px; line-height: 1.6; }
  small { color: ${p => p.theme.colors.secondaryText}; display: block; margin: 16px 0; }
  @media (max-width: ${p => p.theme.breakpoints.mobile}px) { grid-template-columns: 1fr; .art { height: 200px; } }
`;
const Materials = styled.div`
  display: grid; grid-template-columns: repeat(auto-fit, minmax(215px, 1fr)); gap: 16px 24px; padding-bottom: 25px;
  & > div { display: flex; align-items: center; gap: 12px; }
  .amount { display: flex; flex-direction: column; gap: 8px; font-size: 17px; }
  label { color: ${p => p.theme.colors.secondaryText}; font-size: 12px; }
`;
const Rule = styled.div`border-top: 1px solid #333; margin-top: 20px; padding-top: 5px;`;

export default function BuildingModuleManagement({ building, state, canControl, now, finishing, onFinish, onRecover, onInstall, onClose }) {
  const [gallery, setGallery] = useState(false);
  const [index, setIndex] = useState(0);
  const [requestedSlot, setRequestedSlot] = useState(null);
  const types = getModuleTypes(state.layout.buildingType);
  const type = types[index];
  const definition = BuildingModule.getType(type);
  const slots = BuildingModule.BUILDINGS[state.layout.buildingType].slots;
  const freeSlot = Array.from({ length: slots }, (_, i) => i + 1).find(slot =>
    !state.layout.modules.some(module => module.slot === slot) && state.pending?.slot !== slot);
  const slot = requestedSlot && !state.layout.modules.some(module => module.slot === requestedSlot)
    && state.pending?.slot !== requestedSlot ? requestedSlot : freeSlot;
  const metrics = getBuildingModuleMetrics(state.layout);
  const usedSlots = { key: 'slots', label: 'Expansion slots used', value: state.layout.modules.length, formatted: `${state.layout.modules.length} / ${slots}` };
  const count = state.layout.modules.filter(module => module.type === type).length;
  const next = getModulePreview(state.layout, type, slot);
  const reason = !canControl ? 'Your crew does not control this building.' : state.pending ? 'Finish or cancel the pending installation first.'
    : count >= definition.max ? 'Maximum of this module already installed.' : !slot ? 'All expansion slots are occupied.' : null;
  const openGallery = slot => { setRequestedSlot(slot); setGallery(true); };
  const install = () => onInstall({ slot, type });
  const name = formatters.buildingName(building);
  return createPortal(<Details title={`${name} > Building Management`} width="max" onClose={onClose}
    wrapperProps={{ style: { position: 'fixed', zIndex: 1000 } }}>
    {!gallery ? <>
      <Header><div><small>BUILDING MANAGEMENT</small><h2>{name}</h2><p>{state.layout.modules.length} / {slots} modules installed</p><BuildingModuleMetrics metrics={metrics} /></div><img src={getBuildingIcon(state.layout.buildingType, 'w1000')} alt={name} /></Header>
      <SectionHeader><h3>Building modules</h3><Button onClick={() => openGallery(null)}>Explore modules</Button></SectionHeader>
      {Array.from({ length: slots }, (_, i) => {
        const slot = i + 1;
        const installed = state.layout.modules.find(module => module.slot === slot);
        const pending = state.pending?.slot === slot ? state.pending : null;
        const moduleType = pending?.type || installed?.type;
        return <ModuleRow key={slot}><small>{String(slot).padStart(2, '0')}</small>
          <div className={`art ${moduleType ? '' : 'empty'}`}>{moduleType ? <BuildingModuleArtwork type={moduleType} name={getModuleName(moduleType)} /> : '＋'}</div>
          <div className="description"><h4>{moduleType ? getModuleName(moduleType) : 'Available module slot'}</h4><p>{pending ? (pending.finishTime <= BigInt(now || 0) ? 'Ready to finish' : 'Installing') : installed ? (installed.virtual ? 'Installed · no material recovery' : 'Installed') : 'Expand this building with a module.'}</p></div>
          <div className="actions">{pending ? <><Button disabled={!canControl || pending.finishTime > BigInt(now || 0) || finishing} onClick={onFinish}>Finish Installation</Button><Button disabled={!canControl} onClick={() => onRecover({ installation: pending })}>Cancel Installation</Button></>
            : installed ? <Button disabled={!canControl || !!state.pending} onClick={() => onRecover({ module: installed })}>Remove module</Button>
              : <Button onClick={() => openGallery(slot)}>Add module</Button>}</div>
        </ModuleRow>;
      })}
      <SectionHeader><small>Your built-in capability does not use a module slot.</small><Button disabled>Building upgrades · Coming later</Button></SectionHeader>
    </> : <>
      <GalleryNav><Button onClick={() => setGallery(false)}>Back to building</Button><div><Button disabled={types.length < 2} onClick={() => setIndex((index + types.length - 1) % types.length)}>← Previous</Button><span>{index + 1} / {types.length}</span><Button disabled={types.length < 2} onClick={() => setIndex((index + 1) % types.length)}>Next →</Button></div></GalleryNav>
      <Hero><div className="art"><BuildingModuleArtwork type={type} name={getModuleName(type)} /></div><div><small>BUILDING MODULE</small><h2>{getModuleName(type)}</h2><p>{getModuleDescription(type)}</p><small>1 expansion slot · {count} / {definition.max} installed</small><Button disabled={!!reason} onClick={install}>Install module</Button>{reason && <small>{reason}</small>}</div></Hero>
      <Rule><SectionHeader><h3>Building capability</h3><small>{next ? 'Current → With this module' : 'Current configuration'} · Before crew bonuses</small></SectionHeader><BuildingModuleMetrics metrics={[...metrics, usedSlots]} next={next && [...next, { ...usedSlots, value: usedSlots.value + 1, formatted: `${usedSlots.value + 1} / ${slots}` }]} /></Rule>
      <Rule><SectionHeader><h3>Construction materials</h3><small>{Object.keys(definition.inputs).length} products</small></SectionHeader><Materials>{Object.entries(definition.inputs).map(([id, amount]) => <div key={id}><ResourceThumbnail resource={Product.TYPES[id]} size="64px" /><div className="amount"><label>{Product.TYPES[id].name}</label><span>{formatResourceAmount(amount, Number(id))}</span></div></div>)}</Materials></Rule>
      <SectionHeader><small>Supply materials from one or more inventories.</small><Button disabled={!!reason} onClick={install}>Install module</Button></SectionHeader>
    </>}
  </Details>, document.body);
}
