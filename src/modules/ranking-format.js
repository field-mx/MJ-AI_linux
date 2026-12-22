// Presentation only. Keep numeric source values for positioning, sorting and CSV export.
const decimal=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:false});
const speed=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2,useGrouping:false});
export const formatRankingValue=value=>Number.isFinite(value)?decimal.format(value):'暂无数据';
export const formatRankingSpeed=value=>Number.isFinite(value)?speed.format(value):'暂无数据';

export function comparisonValue(group,row,value){
 if(!group.id?.startsWith('benchmark:')||!Number.isFinite(value))return value;
 if(row.id.endsWith(':outputTokensPerSecond'))return formatRankingSpeed(value);
 return row.id.endsWith(':sampleCount')?value:formatRankingValue(value);
}
