import { BuildingModule } from '@influenceth/sdk';
import styled from 'styled-components';
import AssetBlock from './AssetBlock';
import BuildingModuleArtwork from './BuildingModuleArtwork';
import { getModuleName } from '~/lib/buildingModulePresentation';
import ThumbnailWithData from './AssetThumbnailWithData';

const Artwork = styled.div`
  align-items: center;
  display: flex;
  justify-content: center;
  flex: 0 0 92px;
  height: 92px;
  color: ${p => p.theme.colors.main};
  & > img { width: 100%; height: 100%; object-fit: contain; }
  & > svg { width: 48px; height: 48px; }
`;

export const moduleName = type => type.toLowerCase().split('_')
  .map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');

const capacityEffects = {
  SPACEPORT_CAPACITY: 'Add docking capacity.',
  MARKETPLACE_CAPACITY: 'Trade a wider range of products.',
  HABITAT_CAPACITY: 'Accommodate more crewmates.'
};

const effects = {
  CAPACITY: 'Expand storage capacity.',
  EFFICIENCY: 'Increase speed across all production lines.',
  LINE: 'Run another job in parallel.',
  ASSEMBLY_LINE: 'Run another production job in parallel.',
  DRY_DOCK: 'Assemble another ship in parallel.',
  CHANGEOVER: 'Reduce setup time across all production lines.',
  TRAFFIC_CONTROL: 'Improve spaceport operations.',
  COMMUNAL_FACILITIES: 'Expand shared habitat facilities.'
};

export default function BuildingModuleCard({ type, image, status, children, showEffect = false }) {
  return <AssetBlock>
    <ThumbnailWithData>
      <Artwork>{image ? <img src={image} alt={moduleName(type)} /> : <BuildingModuleArtwork type={type} name={type ? getModuleName(type) : undefined} />}</Artwork>
      <div className="asset-details"><h3>{type ? getModuleName(type) : 'Empty slot'}</h3>{status}{showEffect && type && <p>{capacityEffects[type] || effects[BuildingModule.getType(type).kind]}</p>}{children}</div>
    </ThumbnailWithData>
  </AssetBlock>;
}
