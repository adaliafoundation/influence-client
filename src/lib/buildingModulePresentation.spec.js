const { TextEncoder, TextDecoder } = require('util');
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
const { Building, BuildingModule } = require('@influenceth/sdk');
const { getBuildingModuleMetrics, getModulePreview } = require('./buildingModulePresentation');
const layout = (id, types = []) => ({...BuildingModule.getInitialLayout(id,{legacyEligible:false}), modules:types.map((type,i)=>({slot:i+1,type,virtual:false}))});
test('aggregates a five-slot spaceport and previews a marginal capacity expansion',()=>{
 const current=layout(Building.IDS.SPACEPORT,['SPACEPORT_CAPACITY','SPACEPORT_CAPACITY','SPACEPORT_TRAFFIC_CONTROL']);
 expect(getBuildingModuleMetrics(current).find(m=>m.key==='dock').value).toBe(30);
 expect(getBuildingModuleMetrics(current).find(m=>m.key==='congestion').value).toBe(50);
 expect(getModulePreview(current,'SPACEPORT_CAPACITY',4).find(m=>m.key==='dock').value).toBe(40);
 expect(getModulePreview(current,'SPACEPORT_TRAFFIC_CONTROL',4)).toBeNull();
});
test('efficiency and parallelism remain distinct metrics',()=>{
 const current=layout(Building.IDS.EXTRACTOR,['EXTRACTOR_EFFICIENCY']);
 expect(getBuildingModuleMetrics(current).find(m=>m.key==='speed').value).toBe(150);
 const next=getModulePreview(current,'EXTRACTOR_LINE',2);
 expect(next.find(m=>m.key==='speed').value).toBe(150);
 expect(next.find(m=>m.key==='extraction').value).toBe(2);
 expect(getModulePreview(current,'EXTRACTOR_LINE',undefined)).toBeNull();
});
