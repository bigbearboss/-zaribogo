type Step = 'visit' | 'start' | 'signed' | 'summary' | 'offer';
type Channel = 'direct' | 'naver' | 'google' | 'threads' | 'social' | 'other' | 'qa';
type State = { day:string; channel:Channel; steps:Step[] };
type Send = (name:string, args:Record<string,string>) => PromiseLike<unknown>;

function channel(params: URLSearchParams): Channel {
  const source = params.get('utm_source')?.toLowerCase();
  if (source === 'internal_qa' || params.get('utm_medium')?.toLowerCase() === 'test') return 'qa';
  if (!source) return 'direct';
  if (source === 'naver' || source === 'google' || source === 'threads') return source;
  return ['instagram','facebook','kakao','youtube'].includes(source) ? 'social' : 'other';
}

// One local flag per step, per browser tab and KST day. Never send a visitor ID.
export function createFunnel(send:Send, params:URLSearchParams, now=Date.now) {
  const key = 'zb.funnel.v1';
  const source = channel(params);
  let state:State | undefined;
  let created:string | undefined;
  const emit = (name:string,args:Record<string,string>) => {
    void Promise.resolve().then(()=>send(name,args)).catch(()=>{}); // Never delay a report or retry a count.
  };
  function read() {
    const day = new Date(now()+9*3600000).toISOString().slice(0,10);
    if (!state) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
        if (saved?.day===day && Array.isArray(saved.steps) &&
          ['qa','direct','naver','google','threads','social','other'].includes(saved.channel)) state=saved;
      } catch { /* Storage may be disabled. */ }
    }
    if (!state || state.day!==day) {
      state={day,channel:source,steps:[]};
      created=undefined;
    }
    if (source==='qa' && state.channel!=='qa') state={day,channel:'qa',steps:[]};
    return state;
  }
  function step(name:Step, id?:string) {
    const s=read();
    if (s.steps.includes(name)) return;
    s.steps.push(name);
    try { sessionStorage.setItem(key,JSON.stringify(s)); } catch { /* In-memory flags remain active. */ }
    emit('funnel_step_v1',{p_channel:s.channel,p_step:name,...id && {p_report:id}});
  }
  function report(kind:'summary'|'offer'|'full'|'pdf',id:string) {
    if (read().channel!=='qa') emit('report_event_v1',{p_report:id,p_kind:kind});
  }
  function start(signed:boolean) {
    step('visit'); step('start');
    if (signed) step('signed');
  }
  return {
    visit() { step('visit'); },
    start,
    login() { if (read().steps.includes('start')) step('signed'); },
    complete(id:string) {
      start(true);
      created=id;
      step('summary',id);
      report('summary',id);
    },
    offer(id:string) {
      report('offer',id);
      if (created===id) step('offer',id);
    },
    full(id:string) { report('full',id); },
    pdf(id:string) { report('pdf',id); }
  };
}
