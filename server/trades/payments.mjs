// Real provider integration is deliberately unavailable until a product has been
// signed and its adapter verified. There is no environment flag, browser route,
// or staff operation that can manufacture a paid state.
export function createPaymentCapability(){return{status:()=>({available:false,status:'not_configured',label:'线上支付待开通',message:'平台尚未签约支付机构，暂不能收款、托管或放款。合同确认后将保持待付款，请勿将站外转账当作平台保障。'})};}
