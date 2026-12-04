import styled from 'styled-components';
import { ConstructIcon } from './Icons';
import efficiency from '~/assets/images/modules/extractor-efficiency.png';
import extractionLine from '~/assets/images/modules/extractor-line.png';

import refineryEfficiency from '~/assets/images/modules/refinery-efficiency.png';
import refineryLine from '~/assets/images/modules/refinery-line.png';
import refineryChangeover from '~/assets/images/modules/refinery-changeover.png';

import bioreactorEfficiency from '~/assets/images/modules/bioreactor-efficiency.png';
import bioreactorLine from '~/assets/images/modules/bioreactor-line.png';
import bioreactorChangeover from '~/assets/images/modules/bioreactor-changeover.png';

import factoryEfficiency from '~/assets/images/modules/factory-efficiency.png';
import factoryLine from '~/assets/images/modules/factory-line.png';
import factoryChangeover from '~/assets/images/modules/factory-changeover.png';

import habitatCapacity from '~/assets/images/modules/habitat-capacity.png';
import habitatCommunal from '~/assets/images/modules/habitat-communal.png';

import marketplaceCapacity from '~/assets/images/modules/marketplace-capacity.png';

import shipyardEfficiency from '~/assets/images/modules/shipyard-efficiency.png';
import shipyardAssemblyLine from '~/assets/images/modules/shipyard-assembly-line.png';
import shipyardDryDock from '~/assets/images/modules/shipyard-dry-dock.png';
import shipyardChangeover from '~/assets/images/modules/shipyard-changeover.png';

import spaceportCapacity from '~/assets/images/modules/spaceport-capacity.png';
import spaceportTrafficControl from '~/assets/images/modules/spaceport-traffic-control.png';
import warehouseCapacity from '~/assets/images/modules/warehouse-capacity.png';
import tankCapacity from '~/assets/images/modules/tank-capacity.png';

// Keep module image sources centralized for the future IPFS artwork bundle.
const images = {
  EXTRACTOR_EFFICIENCY: efficiency,
  EXTRACTOR_LINE: extractionLine,
  REFINERY_EFFICIENCY: refineryEfficiency,
  REFINERY_LINE: refineryLine,
  REFINERY_CHANGEOVER: refineryChangeover,
  BIOREACTOR_EFFICIENCY: bioreactorEfficiency,
  BIOREACTOR_LINE: bioreactorLine,
  BIOREACTOR_CHANGEOVER: bioreactorChangeover,
  FACTORY_EFFICIENCY: factoryEfficiency,
  FACTORY_LINE: factoryLine,
  FACTORY_CHANGEOVER: factoryChangeover,
  HABITAT_CAPACITY: habitatCapacity,
  HABITAT_COMMUNAL_FACILITIES: habitatCommunal,
  MARKETPLACE_CAPACITY: marketplaceCapacity,
  SHIPYARD_EFFICIENCY: shipyardEfficiency,
  SHIPYARD_ASSEMBLY_LINE: shipyardAssemblyLine,
  SHIPYARD_DRY_DOCK: shipyardDryDock,
  SHIPYARD_CHANGEOVER: shipyardChangeover,
  SPACEPORT_CAPACITY: spaceportCapacity,
  SPACEPORT_TRAFFIC_CONTROL: spaceportTrafficControl,
  WAREHOUSE_CAPACITY: warehouseCapacity,
  TANK_FARM_CAPACITY: tankCapacity
};
const Frame = styled.div`
  align-items: center;
  display: flex;
  justify-content: center;
  color: ${p => p.theme.colors.main};
  height: 100%;
  width: 100%;
  & > img { height: 100%; width: 100%; object-fit: contain; }
  & > svg { width: 45%; height: 45%; max-width: 90px; max-height: 90px; opacity: 0.6; }
`;

export default function BuildingModuleArtwork({ type, name }) {
  return <Frame>{images[type]
    ? <img src={images[type]} alt={name || 'Building module'} />
    : <ConstructIcon aria-label="Module artwork coming soon" />}</Frame>;
}
