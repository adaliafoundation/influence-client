import styled from 'styled-components';
const Metrics = styled.div`
  display: flex; flex-wrap: wrap; gap: 20px 30px; margin: 18px 0;
  & > div { display: flex; flex-direction: column; gap: 6px; }
  strong { font-size: 22px; font-weight: 400; }
  label { color: ${p => p.theme.colors.secondaryText}; font-size: 12px; }
  em { font-style: normal; color: ${p => p.theme.colors.success}; }
`;
export default function BuildingModuleMetrics({ metrics, next }) {
  return <Metrics>{metrics.map(metric => {
    const after = next?.find(item => item.key === metric.key);
    return <div key={metric.key}><strong>{metric.formatted}{after && after.value !== metric.value && <> → <em>{after.formatted}</em></>}</strong><label>{metric.label}</label></div>;
  })}{next?.filter(metric => !metrics.some(item => item.key === metric.key)).map(metric =>
    <div key={metric.key}><strong><em>{metric.formatted}</em></strong><label>{metric.label}</label></div>)}</Metrics>;
}
