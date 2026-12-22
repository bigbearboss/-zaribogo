import type { ConsultingAnalysis } from '../engine/consultingAnalysis';

export function bindPdf(container:Element,report:ConsultingAnalysis,onPdf?:()=>void){
  const root=container.querySelector<HTMLElement>('[data-report-access="full"]');
  const button=root?.querySelector<HTMLButtonElement>('[data-pdf]');
  const status=root?.querySelector<HTMLElement>('[data-pdf-status]');
  if(!root||!button||!status)return;
  button.onclick=async()=>{
    button.disabled=true;
    status.textContent='PDF를 만들고 있어요. 잠시만 기다려 주세요.';
    try{
      const {createReportPdf}=await import('./reportPdf');
      const bytes=await createReportPdf(report,root);
      if(!root.isConnected)return;
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/pdf'}));
      a.download='자리보고-'+report.createdAt.slice(0,10)+'.pdf';
      a.click();
      onPdf?.();
      status.textContent='PDF가 준비됐어요. 다운로드 폴더를 확인해 주세요.';
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }catch{status.textContent='PDF를 만들지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.';}
    finally{button.disabled=false;}
  };
}
