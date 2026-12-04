import React from 'react';
import { ThemeProvider } from 'styled-components';
import {render, screen, fireEvent} from '@testing-library/react';
import {Building, BuildingModule} from '@influenceth/sdk';
import Management from './BuildingModuleManagement';
jest.mock('~/components/DetailsModal',()=>({children,title})=><section aria-label={title}>{children}</section>,{virtual:true});
jest.mock('~/components/ButtonAlt',()=>({children,...props})=><button {...props}>{children}</button>,{virtual:true});
jest.mock('~/components/BuildingModuleArtwork',()=>({type})=><div>{type}</div>,{virtual:true});
jest.mock('~/components/BuildingModuleMetrics',()=>()=>null,{virtual:true});
jest.mock('~/components/ResourceThumbnail',()=>()=>null,{virtual:true});
jest.mock('~/lib/assetUtils',()=>({getBuildingIcon:()=>'/building.png'}),{virtual:true});
jest.mock('~/lib/formatters',()=>({buildingName:()=> 'Test building'}),{virtual:true});
jest.mock('~/lib/buildingModulePresentation',()=>require('../../../../../lib/buildingModulePresentation'),{virtual:true});
jest.mock('../../actionDialogs/components',()=>({formatResourceAmount:n=>String(n)}));
function show(id=Building.IDS.EXTRACTOR, modules=[]) {
 const onInstall=jest.fn();
 render(<ThemeProvider theme={{colors:{secondaryText:'#999'},breakpoints:{mobile:760}}}><Management building={{id:1}} state={{layout:{...BuildingModule.getInitialLayout(id,{legacyEligible:false}),modules}}} canControl now={0} onInstall={onInstall}/></ThemeProvider>);
 return onInstall;
}
test('showcase browses types and installs the chosen module directly into the requested slot',()=>{
 const install=show();
 fireEvent.click(screen.getAllByText('Add module')[1]);
 fireEvent.click(screen.getByText('Next →'));
 expect(screen.queryByText('View module')).toBeNull();
 fireEvent.click(screen.getAllByText('Install module')[0]);
 expect(install).toHaveBeenCalledWith({type:'EXTRACTOR_LINE',slot:2});
});
test('five-slot layouts render every available row',()=>{
 show(Building.IDS.SPACEPORT);
 expect(screen.getAllByText('Available module slot')).toHaveLength(5);
});
test('an installed maximum disables installation while remaining browsable',()=>{
 show(Building.IDS.SPACEPORT,[{slot:1,type:'SPACEPORT_TRAFFIC_CONTROL',virtual:false}]);
 fireEvent.click(screen.getByText('Explore modules'));
 fireEvent.click(screen.getByText('Next →'));
 expect(screen.getAllByText('Install module').every(button=>button.disabled)).toBe(true);
 expect(screen.getByText('Maximum of this module already installed.')).toBeTruthy();
});
