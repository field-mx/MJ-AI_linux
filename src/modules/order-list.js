export function selectOrderPage(orders,{status='all',role='all',page=1,pageSize=12}={},userId){
 if(!['all','awaiting_deposit','awaiting_confirmation','cancelled','in_progress','delivered','completed'].includes(status))throw Error('订单状态无效');
 if(!['all','buyer','seller'].includes(role))throw Error('订单身份无效');
 const rows=orders.filter(o=>[o.buyerId,o.sellerId].includes(userId)&&(status==='all'||o.status===status)&&(role==='all'||(role==='buyer'?o.buyerId:o.sellerId)===userId));
 const current=Math.max(1,Math.min(Number.isSafeInteger(Number(page))?Number(page):1,Math.ceil(rows.length/pageSize)||1));
 return {items:rows.slice((current-1)*pageSize,current*pageSize),total:rows.length,page:current,pageSize};
}
