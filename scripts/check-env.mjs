import { loadEnv } from 'vite';

const env = { ...loadEnv('development', process.cwd(), ''), ...process.env };
const groups = [
  ['로그인 · 저장 · 크레딧', ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']],
  ['지도 · 장소 검색', ['VITE_KAKAO_MAP_APP_KEY']],
  ['현재 AIService 연동', ['VITE_AI_PROXY_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_SUPABASE_LEGACY_ANON_KEY']],
  ['외부 상권 CSV', ['VITE_CSV_BASE_URL']],
];
console.log(`Node ${process.versions.node} · 설정 상태 (값은 출력하지 않음)`);
for (const [feature, keys] of groups) {
  const missing = keys.filter(key => !env[key]?.trim());
  console.log(`${missing.length ? '미설정' : '설정됨'}: ${feature}${missing.length ? ' — ' + missing.join(', ') : ''}`);
}
console.log('설정됨은 연결 성공을 뜻하지 않습니다. 외부 서비스는 각각 확인해야 합니다.');
console.log('결제는 서버의 report-access 및 포트원 설정을 별도로 확인해야 합니다. 이 점검은 결제·환불을 실행하지 않습니다.');
console.log('경쟁점 조회는 Supabase report-access의 SEMAS_SERVICE_KEY를 사용합니다. 로컬에서 원격 등록 여부는 확인하지 않습니다.');
