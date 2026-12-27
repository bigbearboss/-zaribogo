import { bindQuickEstimate } from './ui/quickEstimate';
import {clearDraft,saveDraft,takeDraft} from './ui/loginDraft';
import { createFunnel } from './services/funnel';
import { bindPdf } from './ui/bindPdf';
import { compareSites } from './ui/siteReview';
import { bindComparison } from './ui/bindComparison';
import { showNearby } from './ui/nearby';
import { bindDemand } from './ui/demand';
import { readEconomicsInput, updateEstimate } from './ui/analysisForm';
import { consultingReportHtml } from './ui/consultingReport';
import { initReportOffer } from './ui/reportOffer';
import { freeConsultingReportHtml } from './ui/freeConsultingReport';
import { createFreeReport, getReportAccess, purchaseReport, type ReportAccess } from './services/reportService';
import { calculateUnitEconomics } from './engine/unitEconomics';
import { RiskEngine } from "./engine/RiskEngine";
import type { AnalysisHistoryItem } from "./engine/types";
import {
  applyModeToDocument,
  isQaModeActive,
  isTestRunnerActive,
} from "./engine/appMode";
import { loadKakaoMap } from "./services/kakaoMapLoader";
import { KakaoMapManager, KakaoPlaceResult } from "./map/KakaoMapManager";
import { authService } from "./services/AuthService";
import { historyService } from "./services/HistoryService";
import { supabase, SUPABASE_URL, SUPABASE_PUBLIC_KEY } from './services/supabase';
import { initAppShell, openAnalysisApp, showAnalysisPanel, setAnalysisNotice } from './ui/appShell';
import admCodeMap from "./engine/data/admCodeMap";

// Apply mode attributes to <html> element immediately so CSS can hide QA-only elements
applyModeToDocument();
let reportOfferActions = { get: getReportAccess, purchase: purchaseReport };
const entry = new URLSearchParams(location.search);
const funnel = SUPABASE_URL && SUPABASE_PUBLIC_KEY && !import.meta.env.DEV && !entry.has('ui-preview')
  ? createFunnel((name,args)=>supabase.rpc(name,args),entry) : undefined;
if (!entry.has('report') && !entry.has('checkout')) funnel?.visit();
initReportOffer({ onOffer: id=>funnel?.offer(id), isDemo: () => import.meta.env.DEV && reportOfferActions.purchase !== purchaseReport, get: id => reportOfferActions.get(id), purchase: (id, buyer, price) => reportOfferActions.purchase(id, buyer, price), opened: showReportAccess });

const getEl = (id: string) => document.getElementById(id);

let selectedHistoryForComparison: AnalysisHistoryItem[] = [];
const elements = {
  btnLogin: getEl("btnLogin"),
  btnLogout: getEl("btnLogout"),
  userInfo: getEl("userInfo"),
  userEmail: getEl("userEmail"),
  proBadge: getEl("proBadge"),
  btnUpgrade: getEl("btnUpgrade"),

  startAnalysis: getEl("startAnalysis") as HTMLButtonElement,
  themeToggle: getEl("themeToggle") as HTMLElement,
  radiusToggle: getEl("radiusToggle") as HTMLElement,

  qaToggleBtn: getEl("qaToggleBtn") as HTMLElement,
  qaPanel: getEl("qaPanel") as HTMLElement,
  qaCloseBtn: getEl("qaCloseBtn") as HTMLElement,
  qaScenarioContainer: getEl("qaScenarioContainer") as HTMLElement,

  judgmentReport: getEl("judgmentReport") as HTMLElement,

  businessType: getEl("businessType") as HTMLInputElement,
  businessTypeTrigger: getEl("businessTypeTrigger") as HTMLElement,
  businessTypeDropdown: getEl("businessTypeDropdown") as HTMLElement,
  sectorSearchInput: getEl("sectorSearchInput") as HTMLInputElement,
  selectedSectorLabel: getEl("selectedSectorLabel") as HTMLElement,
  recommendedSectors: getEl("recommendedSectors") as HTMLElement,
  allSectors: getEl("allSectors") as HTMLElement,

  comparisonSection: getEl("comparisonSection") as HTMLElement,
  comparisonContent: getEl("comparisonContent") as HTMLElement,

  zentropaReportContainer: getEl("zentropaReportContainer") as HTMLElement,
  legacyDashboardContent: getEl("legacyDashboardContent") as HTMLElement,
};

let isSelectingAddress = false; // [Guard] 주소 선택 처리 중 플래그

// [DEBUG FLAGS] 원인 분석을 위한 디버그 스위치
const DEBUG_DISABLE_META_RESOLVE = false;
const DEBUG_DISABLE_MAP_UPDATE = false;
const DEBUG_MINIMAL_ADDRESS_CLICK_ONLY = false;

const RECOMMENDED_SECTORS = [
  { code: "cafe", name: "☕ 카페/커피전문점" },
  { code: "restaurant_korean", name: "🍱 일반음식점 (한식)" },
  { code: "restaurant_western", name: "🍝 일반음식점 (양식/일식)" },
  { code: "convenience", name: "🏪 편의점" },
  { code: "retail", name: "🛍️ 일반 소매점" },
  { code: "beauty", name: "💇 미용/헤어숍" },
];

function initSectors() {
  renderRecommendedSectors();

  elements.businessTypeTrigger?.addEventListener("click", (e) => {
    e.stopPropagation();
    elements.businessTypeDropdown?.classList.toggle("hidden");
    if (!elements.businessTypeDropdown?.classList.contains("hidden")) {
      elements.sectorSearchInput?.focus();
      renderAllSectors();
    }
  });

  document.addEventListener("click", () => {
    elements.businessTypeDropdown?.classList.add("hidden");
  });

  elements.businessTypeDropdown?.addEventListener("click", (e) => e.stopPropagation());
  elements.businessTypeDropdown?.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      elements.businessTypeDropdown.classList.add("hidden");
      elements.businessTypeTrigger?.focus();
    }
  });

  elements.sectorSearchInput?.addEventListener("input", () => {
    filterSectors();
  });
}

function renderRecommendedSectors() {
  if (!elements.recommendedSectors) return;
  elements.recommendedSectors.innerHTML = RECOMMENDED_SECTORS.map(
    (s) => `<button type="button" class="sector-item" data-code="${s.code}">${s.name}</button>`
  ).join("");

  elements.recommendedSectors.querySelectorAll(".sector-item").forEach((item) => {
    item.addEventListener("click", () =>
      selectSector((item as HTMLElement).dataset.code!, item.textContent!)
    );
  });
}

function renderAllSectors(filter = "") {
  if (!elements.allSectors) return;

  const all = RiskEngine.getAllProfiles();

  if (all.length === 0) {
    elements.allSectors.innerHTML = `<div class="sector-item-hint">업종 데이터를 불러오는 중 오류가 발생했습니다.</div>`;
    return;
  }

  const filtered = filter
    ? all.filter(
        (s) =>
          (s.display_name_ko && s.display_name_ko.includes(filter)) ||
          (s.display_name_en &&
            s.display_name_en.toLowerCase().includes(filter.toLowerCase())) ||
          (s.internal_code && s.internal_code.includes(filter))
      )
    : all.slice(0, 50);

  if (filtered.length === 0) {
    elements.allSectors.innerHTML = `<div class="sector-item-hint">검색 결과가 없습니다.</div>`;
    return;
  }

  elements.allSectors.innerHTML = filtered
    .map((s) => `<button type="button" class="sector-item" data-code="${s.internal_code}">${s.display_name_ko}</button>`)
    .join("");

  elements.allSectors.querySelectorAll(".sector-item").forEach((item) => {
    item.addEventListener("click", () =>
      selectSector((item as HTMLElement).dataset.code!, item.textContent!)
    );
  });
}

function filterSectors() {
  const val = elements.sectorSearchInput.value.trim();
  renderAllSectors(val);
}

function selectSector(code: string, label: string) {
  if (!elements.businessType) return;

  elements.businessType.value = code;
  elements.selectedSectorLabel.textContent = label;
  elements.businessTypeDropdown.classList.add("hidden");
  elements.businessTypeTrigger?.focus({ preventScroll: true });

  document.querySelectorAll(".sector-item").forEach((el) => {
    el.classList.toggle("active", (el as HTMLElement).dataset.code === code);
  });

  resetAnalysisView();
}

function restoreStateFromUrl(): boolean {
  const params = new URLSearchParams(window.location.search);
  const lat = parseFloat(params.get("lat") || "");
  const lng = parseFloat(params.get("lng") || "");
  const radius = parseInt(params.get("radius") || "");
  const sector = params.get("sector");

  if (!isNaN(lat) && !isNaN(lng)) {
    if (!isNaN(radius)) setRadius(radius);
    if (sector) {
      elements.businessType.value = sector;
      const rec = RECOMMENDED_SECTORS.find((r) => r.code === sector);
      elements.selectedSectorLabel.textContent = rec ? rec.name : `업종 코드: ${sector}`;
    }

    handleLocationSelect({
  lat,
  lng,
  label: "공유된 위치",
  source: "url_params",
  address: "공유된 위치",
  placeName: "공유된 위치",
});
    return true;
  }
  return false;
}

interface LocationState {
  lat: number;
  lng: number;
  address: string;
  placeName: string;
  source: "map_click" | "keyword_search" | "address_search" | "history" | "default" | "url_params";
  sidoName?: string;
  sigunguName?: string;
  dongName?: string;
  admCd?: string;
}

function normalizeSidoName(value?: string): string {
  return (value || "")
    .replace(/\s+/g, "")
    .replace("특별자치시", "")
    .replace("특별자치도", "")
    .replace("특별시", "")
    .replace("광역시", "")
    .replace(/도$/, "")
    .trim();
}

function normalizeSigunguName(value?: string): string {
  return (value || "")
    .replace(/\s+/g, "")
    .trim();
}

function normalizeDongName(value?: string): string {
  return (value || "")
    .replace(/\s+/g, "")
    .replace(/\(.+\)$/g, "")
    .trim();
}

const admCodeMapIndex = new Map<string, string>();
const sidoSigunguIndex = new Map<string, { dongName: string; admCd: string }[]>();

(admCodeMap as any[]).forEach((row) => {
  const s = normalizeSidoName(row.sidoName);
  const sg = normalizeSigunguName(row.sigunguName);
  const d = normalizeDongName(row.dongName);
  
  const key = `${s}|${sg}|${d}`;
  admCodeMapIndex.set(key, row.admCd);

  const parentKey = `${s}|${sg}`;
  if (!sidoSigunguIndex.has(parentKey)) {
    sidoSigunguIndex.set(parentKey, []);
  }
  const list = sidoSigunguIndex.get(parentKey)!;
  if (list.length < 50) { // Keep list small for debug purposes
    list.push({ dongName: row.dongName, admCd: row.admCd });
  }
});

/**
 * 임시 매핑 함수
 * 다음 단계에서 실제 admCode 테이블(JSON/CSV) 연결 예정
 */
function resolveAdmCdFromAddress(
  sidoName?: string,
  sigunguName?: string,
  dongName?: string
): string | undefined {
  const normalized = {
    sido: normalizeSidoName(sidoName),
    sigungu: normalizeSigunguName(sigunguName),
    dong: normalizeDongName(dongName),
  };

  const key = `${normalized.sido}|${normalized.sigungu}|${normalized.dong}`;

  const admCd = admCodeMapIndex.get(key);

  if (!admCd) {
    const parentKey = `${normalized.sido}|${normalized.sigungu}`;
    const candidates = sidoSigunguIndex.get(parentKey) || [];

    console.warn(`[ADM DEBUG] no exact match for [${key}]. candidates count in ${parentKey} = ${candidates.length}`);
    return undefined;
  }

  console.log("[ADM] resolved admCd", admCd);
  return admCd;
}

let currentRadius = 500;

let currentLocation: LocationState = {
  lat: 37.5657,
  lng: 126.9769,
  address: "서울특별시 중구 태평로1가 31",
  placeName: "서울시청",
  source: "default",
  sidoName: "서울특별시",
  sigunguName: "중구",
  dongName: "태평로1가",
  admCd: undefined,
};

function previewEditedConditions() {
  elements.zentropaReportContainer?.classList.add('hidden');
  elements.legacyDashboardContent?.classList.remove('hidden');
  resetAnalysisView();
}

function resetAnalysisView() {
  elements.judgmentReport?.classList.add('hidden');
  updateEstimate();
}

function showAnalysisProgress() {
  if (!elements.judgmentReport) return;

  elements.judgmentReport.classList.remove("hidden");
  elements.judgmentReport.innerHTML = `
    <div class="analysis-progress-card">
      <div class="analysis-progress-badge">자료 확인 중</div>
      <h3>상권 자료와 입력 비용을 확인하고 있습니다.</h3>
      <p>확인된 자료와 미확인 항목을 나누어 계약 전 검토 내용을 정리합니다.</p>
    </div>
  `;
}

function showAnalysisCompleteToast(message: string = "분석 결과가 준비되었습니다.") {
  const existing = document.querySelector(".analysis-complete-toast");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.className = "analysis-complete-toast";
  toast.textContent = message;

  document.body.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add("visible");
  });

  setTimeout(() => {
    toast.classList.remove("visible");
    setTimeout(() => toast.remove(), 250);
  }, 2200);
}

async function renderHistory() {
  const container = document.getElementById("kakaoRecentHistory");
  if (!container) return;

  const history = await historyService.getHistory();
  const selectedCount = selectedHistoryForComparison.length;
  const countBadge = `<span class="selection-counter">${selectedCount}/2 선택됨</span>`;

  if (history.length === 0) {
    container.innerHTML = '<span class="history-empty">최근 확인한 자리가 없습니다.</span>';
    return;
  }

  container.innerHTML = `
        <div class="history-header">${countBadge}</div>
        <div class="history-chips">
            ${history
              .map((h, i) => {
                try {
                  const isSelected = selectedHistoryForComparison.some(
                    (item) => item.timestamp === h.timestamp
                  );

                  const indName =
                    typeof h.industry === "string"
                      ? h.industry
                      : h.industry?.name || "알 수 없는 업종";

                  return `
                        <div class="history-chip ${isSelected ? "selected" : ""}" data-idx="${i}">
                            <div class="history-info">
                                <span class="history-name">${h.location.placeName || h.location.address}</span>
                                <span class="history-sub">${indName} | ${h.radius}m</span>
                            </div>
                            <button class="comp-add-btn">${isSelected ? "비교 해제" : "비교 추가"}</button>
                        </div>
                    `;
                } catch {
                  return "";
                }
              })
              .join("")}
        </div>
    `;

  container.querySelectorAll(".history-chip").forEach((el) => {
    const idx = Number((el as HTMLElement).dataset.idx);
    const item = history[idx];

    el.querySelector(".comp-add-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleComparison(item);
    });

    el.addEventListener("click", () => {
      handleLocationSelect({
  lat: item.location.lat,
  lng: item.location.lng,
  label: item.location.placeName || item.location.address,
  source: "history",
  address: item.location.address,
  placeName: item.location.placeName,
  sidoName: (item.location as any).sidoName,
  sigunguName: (item.location as any).sigunguName,
  dongName: (item.location as any).dongName,
});
    });
  });
}

function toggleComparison(item: AnalysisHistoryItem) {
  const idx = selectedHistoryForComparison.findIndex((h) => h.timestamp === item.timestamp);
  if (idx > -1) {
    selectedHistoryForComparison.splice(idx, 1);
  } else {
    if (selectedHistoryForComparison.length >= 2) {
      alert("후보지는 한 번에 두 곳까지 비교할 수 있어요.");
      return;
    }
    selectedHistoryForComparison.push(item);
  }
  renderHistory();
  renderComparison();
}

function renderComparison() {
  if (!elements.comparisonSection || !elements.comparisonContent) return;

  if (selectedHistoryForComparison.length < 2) {
    elements.comparisonSection.classList.add("hidden");
    return;
  }

  elements.comparisonSection.classList.remove("hidden");

  const [h1, h2] = selectedHistoryForComparison;

  let conclusion = "";
  if (h1.analysis.cri < h2.analysis.cri) {
    const diff = h2.analysis.cri - h1.analysis.cri;
    conclusion = `
            <div class="comp-summary-premium">
                <p><strong>${h1.location.placeName || h1.location.address}</strong> 후보지가 <strong>${h2.location.placeName || h2.location.address}</strong>보다 CRI 지수가 ${diff.toFixed(
      0
    )}점 낮아 상대적으로 우수한 입지 조건을 갖추고 있습니다.</p>
                <p class="comp-logic-text">💡 ${
                  h1.analysis.layerScores.marketDemand.score >
                  h2.analysis.layerScores.marketDemand.score
                    ? "풍부한 배후 수요(객관적 지표)"
                    : "안정적인 경쟁 환경(시장 과밀도 낮음)"
                }를 바탕으로 리스크 대비 수익성 확보가 더 수월할 것으로 판단됩니다.</p>
            </div>
        `;
  } else {
    const diff = h1.analysis.cri - h2.analysis.cri;
    conclusion = `
            <div class="comp-summary-premium">
                <p><strong>${h2.location.placeName || h2.location.address}</strong> 후보지가 <strong>${h1.location.placeName || h1.location.address}</strong>보다 지표상 우위에 있습니다. (CRI 격차: ${diff.toFixed(
      0
    )}점)</p>
                <p class="comp-logic-text">💡 ${
                  h2.analysis.layerScores.competitiveStructure.score <
                  h1.analysis.layerScores.competitiveStructure.score
                    ? "상대적으로 낮은 경쟁 밀도"
                    : "높은 상권 활성도"
                } 덕분에 시장 안착 및 초기 운영의 난위도가 더 낮을 것으로 예상됩니다.</p>
            </div>
        `;
  }

  elements.comparisonContent.innerHTML = `
        <div class="comp-table-wrapper">
            <table class="comp-table">
                <thead>
                    <tr>
                        <th>비교 항목</th>
                        <th>${h1.location.placeName || h1.location.address}</th>
                        <th>${h2.location.placeName || h2.location.address}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td>업종 / 반경</td>
                        <td>${typeof h1.industry === "string" ? h1.industry : h1.industry.name} / ${h1.radius}m</td>
                        <td>${typeof h2.industry === "string" ? h2.industry : h2.industry.name} / ${h2.radius}m</td>
                    </tr>
                    <tr>
                        <td>종합 지수 (CRI)</td>
                        <td class="score-cell ${h1.analysis.cri < h2.analysis.cri ? "better" : ""}">${h1.analysis.cri}점</td>
                        <td class="score-cell ${h2.analysis.cri < h1.analysis.cri ? "better" : ""}">${h2.analysis.cri}점</td>
                    </tr>
                    <tr>
                        <td>종합 판단</td>
                        <td class="tier-cell">${h1.analysis.riskTier}</td>
                        <td class="tier-cell">${h2.analysis.riskTier}</td>
                    </tr>
                    <tr>
                        <td>경쟁 강도</td>
                        <td>${h1.analysis.layerScores.competitiveStructure.score}점</td>
                        <td>${h2.analysis.layerScores.competitiveStructure.score}점</td>
                    </tr>
                    <tr>
                        <td>수요 지표</td>
                        <td>${h1.analysis.layerScores.marketDemand.score}점</td>
                        <td>${h2.analysis.layerScores.marketDemand.score}점</td>
                    </tr>
                    <tr class="ai-row">
                        <td>AI 한 줄 요약</td>
                        <td><p class="ai-mini-text">${h1.aiResult?.oneLineSummary || "-"}</p></td>
                        <td><p class="ai-mini-text">${h2.aiResult?.oneLineSummary || "-"}</p></td>
                    </tr>
                </tbody>
            </table>
        </div>
        <div class="comp-conclusion">
            <span class="conclusion-badge">💡 판단 결론</span>
            <p>${conclusion}</p>
        </div>
    `;
}

async function handleStartAnalysisClick() {
  const btn = elements.startAnalysis;
  if (btn?.disabled) return;
  funnel?.start(!!authService.getUser());
  setAnalysisNotice();
  if (btn) {
    btn.disabled = true;
    btn.textContent = "로그인 확인 중…";
  }

  try {
    if (!SUPABASE_URL || !SUPABASE_PUBLIC_KEY) {
      setAnalysisNotice("현재 분석 서비스에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.");
      return;
    }
    // A signed-out visitor is a normal state, not an uncaught getUser error.
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) {
      setAnalysisNotice('이 탭에서 20분 이내에 로그인하면 입력한 조건을 이어갈 수 있어요.');
      const next=document.getElementById('continueLogin')!;
      next.hidden=false;
      next.focus();
      return;
    }
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    const user = authData.user;
    if (!user) {
      setAnalysisNotice("로그인이 만료되었습니다. 다시 로그인해 주세요.");
      return;
    }

    funnel?.login();
    showAnalysisProgress();
    if (btn) btn.textContent = "무료 요약을 만들고 있어요…";
    await runAnalysis(user.id);
  } catch (error: unknown) {
    console.error("[handleStartAnalysisClick] Error:", error);
    setAnalysisNotice(error instanceof Error ? error.message : "분석 처리 중 문제가 발생했습니다. 다시 시도해 주세요.");
    resetAnalysisView();
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "무료 요약 보기";
    }
  }
}

function mountReport(content: string) {
  const panel = elements.zentropaReportContainer;
  if (!panel) return;
  elements.legacyDashboardContent?.classList.add('hidden');
  panel.classList.remove('hidden');
  const previous = document.getElementById('previousReport');
  if (previous) {
    previous.hidden = false;
    previous.onclick = () => {
      elements.legacyDashboardContent?.classList.add('hidden');
      panel.classList.remove('hidden');
    };
  }
  panel.innerHTML = content + `<div class="consult-controls"><button id="consultChange" type="button">비용·분석 조건 수정</button><a href="/mypage.html">내 보고서 목록</a></div>`;
  bindDemand(panel);
  panel.querySelector('#consultChange')?.addEventListener('click', () => showAnalysisPanel('inputs', true));
}

const sites = new Map<string,Parameters<typeof showNearby>[1]>();
function showReportAccess(access: ReportAccess) {
  const full = access.offer.purchased && access.report;
  mountReport(full ? consultingReportHtml(full, { access: 'full' }) : freeConsultingReportHtml(access.preview, access));
  if(!full){
    const link=elements.zentropaReportContainer.querySelector<HTMLAnchorElement>('.consult-controls a')!;
    link.id='openFreeLibrary';
    link.href='/mypage.html#freeLibrary';
    link.textContent='무료 요약 보관함 · 후보지 비교';

  }
  if(full) {
    bindComparison(elements.zentropaReportContainer,full,access.id,()=>funnel?.pdf(access.id));
    funnel?.full(access.id);
  }
  const {site, radiusM, industry, competition} = access.preview;
  const origin = site ? {...site,radius:radiusM,industryName:industry} : sites.get(access.id);
  const panel = elements.zentropaReportContainer;
  const article = panel.querySelector('.consult-report');
  if (origin) void loadKakaoMap().then(() => {
    if (article && panel.contains(article)) showNearby(panel, origin, competition.status !== 'available', access.preview);
  }).catch(() => { /* A saved report is readable even when maps are unavailable. */ });
  const url = new URL(window.location.href); url.searchParams.set('report', access.id);
  if (url.searchParams.get('checkout') === 'return') {
    for (const key of ['checkout','paymentId','transactionType','txId','code','message','pgCode','pgMessage']) url.searchParams.delete(key);
  }
  history.replaceState(null, '', url);
  showAnalysisPanel('results', true);
  setAnalysisNotice(full ? '구매한 심층 보고서입니다. 마이페이지에서 무료로 다시 볼 수 있어요.' :
    access.offer.orderStatus === 'pending' ? '결제 완료 여부를 확인 중입니다. 아래에서 열람 상태를 다시 확인해 주세요.' :
    '무료 요약입니다. 아래에서 이 자리의 심층 보고서를 확인하세요.');
}

let resumedReportKey = '';
async function resumeReportFromUrl() {
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('ui-preview')) return;
  const reportId = new URLSearchParams(window.location.search).get('report');
  if (!reportId || !/^[0-9a-f-]{36}$/i.test(reportId)) return;
  const { data } = await supabase.auth.getSession();
  if (!data.session?.user) return;
  const key = `${data.session.user.id}:${reportId}`;
  if (key === resumedReportKey) return;
  resumedReportKey = key; openAnalysisApp();
  setAnalysisNotice('저장된 열람 상태를 확인하고 있습니다.');
  try { showReportAccess(await getReportAccess(reportId)); }
  catch (error) { resumedReportKey = ''; setAnalysisNotice(error instanceof Error ? error.message : '보고서를 불러오지 못했습니다.'); }
}

async function runAnalysis(userId: string) {
  if (isSelectingAddress) throw new Error('주소 선택이 완료되면 다시 눌러 주세요.');
  const location = { ...currentLocation };
  const radius = currentRadius;
  const industryCode = elements.businessType.value;
  const industryName = elements.selectedSectorLabel?.textContent?.trim() || '선택 업종';
  if (!industryCode) throw new Error('분석할 업종을 선택해 주세요.');
  if (location.source === 'default') throw new Error('실제로 검토할 위치를 먼저 선택해 주세요.');
  const financial = readEconomicsInput();
  calculateUnitEconomics(financial); // Validate before requesting external data.
  if (!userId) throw new Error('로그인 정보를 확인할 수 없습니다.');
  const access = await createFreeReport({ location: { lat: location.lat, lng: location.lng,
    address: location.address || location.placeName || '선택 위치' }, radiusM: radius,
    industryCode, industryName, financial }, userId);
  sites.set(access.id, {lat:location.lat,lng:location.lng,radius,industryCode,industryName});
  showReportAccess(access);
  funnel?.complete(access.id);
  showAnalysisCompleteToast('무료 요약이 준비되었습니다.');
}

bindQuickEstimate(previewEditedConditions);
elements.startAnalysis?.addEventListener("click", handleStartAnalysisClick);
elements.businessType?.addEventListener("change", previewEditedConditions);
document.querySelector('#analysisInputs')?.addEventListener('input', event => {
  if (event.target instanceof HTMLInputElement && event.target.type === 'number') previewEditedConditions();
});

elements.qaToggleBtn?.addEventListener("click", () => {
  elements.qaPanel?.classList.toggle("hidden");
});
elements.qaCloseBtn?.addEventListener("click", () => {
  elements.qaPanel?.classList.add("hidden");
});

const qaScenarios = [
  { id: "QA01", name: "🏢 강남 오피스 (경쟁 극도)" },
  { id: "QA02", name: "🏡 신도시 주거 (가족 위주)" },
  { id: "QA03", name: "🎓 홍대 대학가 (청년 압도적)" },
  { id: "QA04", name: "🚉 구도심 역세권 (안정 유동)" },
  { id: "QA05", name: "🏢 지방 대단지 (세대수 극대)" },
  { id: "QA06", name: "🚗 외곽 국도변 (차량 유입)" },
  { id: "QA07", name: "🏦 여의도 금융가 (직장인)" },
  { id: "QA08", name: "🛒 전통시장 인근 (가족 밀집)" },
  { id: "QA09", name: "🎪 성수동 팝업거리 (변동성 극대)" },
  { id: "QA10", name: "🏗️ 신규 택지지구 (독점 가능)" },
];

if (isQaModeActive() && elements.qaScenarioContainer) {
  qaScenarios.forEach((sc) => {
    const btn = document.createElement("button");
    btn.className = "qa-case-btn";
    btn.textContent = sc.name;
    btn.addEventListener("click", () => {

      if (elements.businessType) {
        const randomRec =
          RECOMMENDED_SECTORS[Math.floor(Math.random() * RECOMMENDED_SECTORS.length)];
        selectSector(randomRec.code, randomRec.name);
      }

      const getElVal = (id: string, val: string) => {
        const el = document.getElementById(id) as HTMLInputElement;
        if (el) el.value = val;
      };
      getElVal("rent", (Math.floor(10 + Math.random() * 40) * 100000).toString());
      getElVal("albiCount", Math.floor(Math.random() * 4).toString());
      getElVal("managerCount", Math.floor(Math.random() * 2).toString());

      updateEstimate();
      window.scrollTo({ top: 0, behavior: "smooth" });
      elements.qaPanel?.classList.add("hidden");
    });
    elements.qaScenarioContainer.appendChild(btn);
  });
}

function setRadius(radius: number) {
  const buttons = Array.from(elements.radiusToggle.querySelectorAll<HTMLButtonElement>('[data-radius]'));
  if (!buttons.some(button => Number(button.dataset.radius) === radius)) return;
  currentRadius = radius;
  for (const button of buttons) {
    const selected = Number(button.dataset.radius) === radius;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  mapManager.updateRadius(radius);
  updateEstimate();
}
elements.radiusToggle?.addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-radius]');
  if (!button || Number(button.dataset.radius) === currentRadius) return;
  setRadius(Number(button.dataset.radius));
  previewEditedConditions();
});

// Follow the preference already used by My Page.
try {
  if (localStorage.getItem('theme') === 'dark') {
    document.body.setAttribute('data-theme', 'dark');
    elements.themeToggle?.setAttribute('aria-pressed','true');
  }
} catch { /* Private browsing may disable storage. */ }
elements.themeToggle?.addEventListener("click", () => {
  const currentTheme = document.body.getAttribute("data-theme");
  const newTheme = currentTheme === "dark" ? "light" : "dark";
  document.body.setAttribute("data-theme", newTheme);
  try { localStorage.setItem('theme',newTheme); } catch { /* Keep the current page usable. */ }
  elements.themeToggle?.setAttribute("aria-pressed", String(newTheme === "dark"));
});

if (isTestRunnerActive()) {
  import("./engine/testCases/testCaseRunner").then(({ TestCaseRunner }) => {
    const runner = new TestCaseRunner();
    const runBtn = document.getElementById("runAllTestsBtn") as HTMLButtonElement | null;
    const statusEl = document.getElementById("testRunnerStatus");
    const resultsEl = document.getElementById("testRunnerResults");

    runBtn?.addEventListener("click", async () => {
      if (!runBtn || !resultsEl) return;
      runBtn.disabled = true;
      runBtn.textContent = "⏳ 실행 중...";
      if (statusEl) statusEl.textContent = "준비 중...";

      await runner
        .runAll((idx, total, result) => {
          if (statusEl)
            statusEl.textContent = `[${idx}/${total}] ${result.name} → ${
              result.pass ? "✅ Pass" : "❌ Fail"
            }`;
        })
        .then((results) => {
          if (resultsEl) TestCaseRunner.renderResultTable(results, resultsEl);
          const passed = results.filter((r: any) => r.pass).length;
          if (statusEl) statusEl.textContent = `완료: ${passed}/${results.length} passed`;
          if (runBtn) {
            runBtn.disabled = false;
            runBtn.textContent = "↺ Re-run";
          }
        });
    });
  });
}

const mapManager = new KakaoMapManager();

function handleLocationSelect(params: {
  lat: number;
  lng: number;
  label: string;
  source?: LocationState["source"];
  address?: string;
  placeName?: string;
  sidoName?: string;
  sigunguName?: string;
  dongName?: string;
}): void {
  console.log("[address] handleLocationSelect start", params.label);
  const {
    lat,
    lng,
    label,
    source = "map_click",
    address,
    placeName,
    sidoName,
    sigunguName,
    dongName,
  } = params;

  // 1. ADM resolve (DEBUG_DISABLE_META_RESOLVE 시 생략)
  let admCd: string | undefined = undefined;
  if (DEBUG_DISABLE_META_RESOLVE) {
    console.log("[address] meta resolve skipped by debug flag (ADM)");
  } else {
    admCd = resolveAdmCdFromAddress(sidoName, sigunguName, dongName);
  }

  currentLocation = {
    lat,
    lng,
    address: address || label,
    placeName: placeName || label,
    source,
    sidoName,
    sigunguName,
    dongName,
    admCd,
  };

  // 2. Map Update (DEBUG_DISABLE_MAP_UPDATE 시 생략)
  if (DEBUG_DISABLE_MAP_UPDATE) {
    console.log("[address] map update skipped by debug flag");
  } else {
    mapManager.setMarker(lat, lng, currentRadius);
  }

  const labelEl = document.getElementById("kakaoSelectedLabel");
  if (labelEl) labelEl.textContent = label;

  const locationSearchEl = document.getElementById("locationSearch") as HTMLInputElement | null;
  if (locationSearchEl) {
    if (DEBUG_DISABLE_META_RESOLVE) {
      console.log("[address] locationSearch update skipped by debug flag");
    } else {
      locationSearchEl.value = label;
    }
  }

console.log("[KakaoMap] Location Selected", {
  lat,
  lng,
  label,
  source,
  placeName: currentLocation.placeName,
  address: currentLocation.address,
  sidoName: currentLocation.sidoName,
  sigunguName: currentLocation.sigunguName,
  dongName: currentLocation.dongName,
  admCd: currentLocation.admCd,
});

if (source !== "default" && source !== "url_params") previewEditedConditions();

console.log("[address] handleLocationSelect done");
}

(window as any)._onHistorySelect = (loc: LocationState) => {
  currentLocation = loc;
  console.log("[HistorySelect] restored location", {
  lat: loc.lat,
  lng: loc.lng,
  address: loc.address,
  placeName: loc.placeName,
  sidoName: loc.sidoName,
  sigunguName: loc.sigunguName,
  dongName: loc.dongName,
  admCd: loc.admCd,
});
  mapManager.setMarker(loc.lat, loc.lng, currentRadius);

  const labelEl = document.getElementById("kakaoSelectedLabel");
  if (labelEl) labelEl.textContent = loc.placeName || loc.address;

  const searchInput = document.getElementById("kakaoSearchInput") as HTMLInputElement | null;
  if (searchInput) searchInput.value = loc.placeName || loc.address;

  resetAnalysisView();
};

// Form controls must also work when a map key is absent or the SDK is offline.
initSectors();

console.log("[Main] App starting...");

loadKakaoMap()
  .then(() => {
    console.log("[Main] SDK Loaded. Initializing Map Manager...");
    mapManager.init("kakaoMapContainer", currentLocation.lat, currentLocation.lng);
    mapManager.setMarker(currentLocation.lat, currentLocation.lng, currentRadius);
   mapManager.onLocationSelect = (
  lat: number,
  lng: number,
  label: string,
  meta?: {
    sidoName?: string;
    sigunguName?: string;
    dongName?: string;
  }
) => {
  handleLocationSelect({
    lat,
    lng,
    label,
    source: "map_click",
    address: label,
    placeName: label,
    sidoName: meta?.sidoName,
    sigunguName: meta?.sigunguName,
    dongName: meta?.dongName,
  });
};

    console.log("[Main] Initializing secondary features...");
    renderHistory();

    if (!restoreStateFromUrl()) {
      console.log("[Main] No URL state found.");
    }

    resetAnalysisView();

    const searchInput = document.getElementById("kakaoSearchInput") as HTMLInputElement | null;
    const searchBtn = document.getElementById("kakaoSearchBtn") as HTMLButtonElement | null;
    const resultsListEl = document.getElementById("kakaoSearchResults");

    getEl('searchIconBtn')?.addEventListener('click', () => searchBtn?.click());
    let searchResults: KakaoPlaceResult[] = [];

    // [NEW] 검색 결과 드롭다운을 즉시 닫고 초기화하는 함수
    function closeSearchResults() {
      if (!resultsListEl) return;
      console.log("[search] close results");
      resultsListEl.innerHTML = "";
      resultsListEl.style.display = "none";
      resultsListEl.hidden = true;
      resultsListEl.classList.add("hidden");
    }

    async function doSearch() {
      if (isSelectingAddress) {
        console.log("[search] input ignored while selecting");
        return;
      }
      const query = searchInput?.value.trim();
      if (!query || !resultsListEl) return;
      console.log(`[Search] Query: ${query}`);

      const keywordResults = await mapManager.searchKeyword(query);
      const addressResults = await mapManager.searchAddress(query);

      searchResults = [...keywordResults, ...addressResults].slice(0, 10);
      console.log(`[Search] Found ${searchResults.length} results.`);

      if (searchResults.length === 0) {
        resultsListEl.innerHTML = '<li class="kakao-no-result">검색 결과가 없습니다.</li>';
        resultsListEl.style.display = "block";
        resultsListEl.hidden = false;
        resultsListEl.classList.remove("hidden");
        return;
      }

      if (isSelectingAddress) {
        console.log("[search] render skipped while selecting");
        return;
      }

      resultsListEl.innerHTML = searchResults
        .map(
          (r, i) => `
                <li class="kakao-result-item" data-idx="${i}">
                    <strong>${r.placeName}</strong>
                    <span>${r.roadAddressName || r.addressName}</span>
                </li>`
        )
        .join("");
      resultsListEl.style.display = "block";
      resultsListEl.hidden = false;
      resultsListEl.classList.remove("hidden");
    }

    searchBtn?.addEventListener("click", () => doSearch());
    searchInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") doSearch();
    });
    
    // 주소 선택 중 추가 이벤트 방지
    searchInput?.addEventListener("input", () => {
      if (isSelectingAddress) console.log("[search] input ignored while selecting");
    });
    searchInput?.addEventListener("focus", () => {
      if (isSelectingAddress) console.log("[search] focus ignored while selecting");
    });

    resultsListEl?.addEventListener("click", async (e) => {
      // 1. 기본 동작 및 버블링 차단
      e.preventDefault();
      e.stopPropagation();

      // [DEBUG] MINIMAL CLICK ONLY
      if (DEBUG_MINIMAL_ADDRESS_CLICK_ONLY) {
        console.log("[debug] minimal address click only");
        closeSearchResults();
        if (searchInput) {
           searchInput.blur();
        }
        return;
      }

      // 2. 가드 체크
      if (isSelectingAddress) return;
      isSelectingAddress = true;

      try {
        const item = (e.target as HTMLElement).closest(".kakao-result-item") as HTMLElement | null;
        if (!item) {
          isSelectingAddress = false;
          return;
        }

        const idx = Number(item.dataset.idx);
        const r = searchResults[idx];
        if (!r) {
          isSelectingAddress = false;
          return;
        }

        console.log("[address] result clicked", r.placeName);

        // 3. UI 즉시 정리 (가장 먼저 실행)
        console.log("[address] dropdown closed before select");
        closeSearchResults();
        if (searchInput) {
          searchInput.value = r.placeName;
          searchInput.blur(); // 포커스 해제로 연쇄 이벤트 방지
        }

        // 4. 위치 선택 처리 (최소 데이터로 즉시 반영)
        let meta: { address?: string; sidoName?: string; sigunguName?: string; dongName?: string } = {
          address: r.roadAddressName || r.addressName || r.placeName,
          sidoName: r.sidoName,
          sigunguName: r.sigunguName,
          dongName: r.dongName,
        };

        handleLocationSelect({
          lat: r.lat,
          lng: r.lng,
          label: r.placeName,
          source: "keyword_search",
          address: meta.address,
          placeName: r.placeName,
          sidoName: meta.sidoName,
          sigunguName: meta.sigunguName,
          dongName: meta.dongName,
        });

        // 5. 상세 주소 정보(Meta) 보완 (DEBUG_DISABLE_META_RESOLVE 시 전체 생략)
        if (DEBUG_DISABLE_META_RESOLVE) {
          console.log("[address] meta resolve skipped by debug flag");
        } else if (!meta.sidoName || !meta.sigunguName || !meta.dongName) {
          console.log("[address] Detailed meta missing, resolving in background...");
          setTimeout(async () => {
             try {
               const resolved = await mapManager.resolveAddressMeta(r.lat, r.lng);
               if (resolved && (resolved.sidoName || resolved.dongName)) {
                 console.log("[address] Background meta resolved", resolved);
                 currentLocation = { ...currentLocation, ...resolved };
               }
             } catch (err) {
               console.warn("[address] Background meta resolution failed", err);
             }
          }, 100);
        }

        console.log("[address] dropdown closed after select");
        closeSearchResults();

      } catch (err) {
        console.error("[address] selection failed", err);
      } finally {
        isSelectingAddress = false;
      }
    });
    renderHistory();

    document.addEventListener("click", (e) => {
      if (
        resultsListEl &&
        !resultsListEl.contains(e.target as Node) &&
        e.target !== searchInput &&
        e.target !== searchBtn
      ) {
        resultsListEl.style.display = "none";
      }
    });
  })
  .catch((err: Error) => {
    console.error("[Main] Map initialization stack failed:", err);
    KakaoMapManager.showError("kakaoMapContainer", "지도를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
  });

setRadius(currentRadius);
initAppShell();
const startVisit = () => funnel?.start(!!authService.getUser());
document.querySelectorAll('.btn-start-app').forEach(button=>button.addEventListener('click',startVisit));
if (entry.get('analyze') === '1') { openAnalysisApp(); startVisit(); }

const navLogin = document.querySelector<HTMLButtonElement>('.btn-nav-login');
navLogin?.addEventListener('click', () => {
  if (authService.getUser()) window.location.href = '/mypage.html';
  else login();
});
getEl('editEstimate')?.addEventListener('click', () => showAnalysisPanel('inputs', true));

function updateAuthUI() {
  const user = authService.getUser();
  if(user){
    document.getElementById('continueLogin')!.hidden=true;
    if(entry.has('report')||entry.has('checkout')||entry.has('lat'))clearDraft();
    else {
      const d=takeDraft();
      if(d){
        openAnalysisApp();
        setRadius(d.radius);
        if(d.location)handleLocationSelect({...d.location,label:d.location.placeName||d.location.address,source:'history'});
        if(d.sector)selectSector(d.sector,d.label);
        resetAnalysisView();
        showAnalysisPanel('inputs',true);
        setAnalysisNotice('입력한 조건을 복원했어요. 확인 후 무료 요약 보기를 눌러 주세요.');
        startVisit();
      }
    }
    funnel?.login();
  }
  if (navLogin) {
    navLogin.innerHTML = user ? '마이페이지' : '로그인<span> / 회원가입</span>';
    navLogin.setAttribute('aria-label', user ? '마이페이지' : '로그인 / 회원가입');
  }
  if (user) {
    elements.btnLogin?.classList.add("hidden");
    elements.userInfo?.classList.remove("hidden");
    if (elements.userEmail) {
      elements.userEmail.textContent = user.email || "사용자";
    }

    const isPro = (user as any)?.user_metadata?.is_pro || false;
    elements.proBadge?.classList.toggle("hidden", !isPro);
    elements.btnUpgrade?.classList.toggle("hidden", isPro);
  } else {
    elements.btnLogin?.classList.remove("hidden");
    elements.userInfo?.classList.add("hidden");
    elements.proBadge?.classList.add("hidden");
    elements.btnUpgrade?.classList.add("hidden");
  }
}

document.getElementById('continueLogin')?.addEventListener('click',login);
async function login() {
  clearDraft();
  if(isSelectingAddress){
    setAnalysisNotice('주소 선택이 끝난 뒤 로그인해 주세요.');
    return;
  }
  if(document.body.classList.contains('analysis-active')){
    const {lat,lng,address,placeName,source}=currentLocation;
    const saved=saveDraft({location:source==='default'?null:{lat,lng,address,placeName},
      radius:currentRadius,sector:elements.businessType.value,label:elements.selectedSectorLabel.textContent||''});
    if(!saved&&!confirm('이 브라우저에서는 입력값을 보관할 수 없어요. 로그인 후 다시 입력할까요?'))return;
  }
  if(!await authService.login().catch(()=>false)){
    clearDraft();
    setAnalysisNotice('로그인을 시작하지 못했어요. 다시 시도해 주세요.');
  }
}

function logout() {
  clearDraft();
  authService.logout();
}

function upgradeToPro() {
  alert("아직 지원하지 않는 기능이에요. 분석 결과에서 계약 전 확인 사항을 살펴보세요.");
}

elements.btnLogin?.addEventListener("click", login);
elements.btnLogout?.addEventListener("click", logout);
elements.btnUpgrade?.addEventListener("click", upgradeToPro);

updateAuthUI();
authService.onAuthStateChange(() => {
  void resumeReportFromUrl();
  updateAuthUI();
  renderHistory();
});
// Layout fixtures are development-only and never run analysis, save data or spend credits.
if (import.meta.env.DEV) {
  const preview = new URLSearchParams(window.location.search).get('ui-preview');
  if (preview === 'report-ready' || preview === 'report-empty' || preview === 'report-error') {
    openAnalysisApp();
    import('./dev/reportAccessPreview').then(async ({ createReportAccessPreview }) => {
      reportOfferActions = createReportAccessPreview(preview === 'report-empty' ? 'empty' : preview === 'report-error' ? 'error' : 'ready');
      showReportAccess(await reportOfferActions.get('33333333-3333-4333-8333-333333333333'));
      const notice = document.createElement('p'); notice.className = 'ui-preview-notice';
      notice.textContent = '화면 검토용 가상 구매 흐름입니다. 실제 결제·저장이 발생하지 않습니다.';
      elements.zentropaReportContainer?.before(notice);
    });
  }
  if (preview === 'app' || preview === 'report' || preview === 'report-full') {
    openAnalysisApp();
    if (preview === 'report' || preview === 'report-full') {
      import('./dev/responsivePreview').then(({ createPreviewAnalysis, comparisonExample }) => {
        currentLocation = { ...currentLocation, address: '레이아웃 검토용 예시 주소', placeName: '예시 후보지' };
        if (elements.selectedSectorLabel) elements.selectedSectorLabel.textContent = '카페 · 화면 검토용';
        const fixture = createPreviewAnalysis();
        if (fixture.consulting) mountReport(consultingReportHtml(fixture.consulting, { access: preview === 'report-full' ? 'full' : 'free' }));
        if (fixture.consulting && preview === 'report-full') {
          const a=fixture.consulting;
          bindPdf(elements.zentropaReportContainer,a);
          const panel=elements.zentropaReportContainer.querySelector('.site-compare')!;
          const button=panel.querySelector('button')!;
          button.textContent='가상역 앞과 비교하기';
          button.onclick=()=>{
            panel.querySelector('[role=status]')!.innerHTML=compareSites(a,comparisonExample(a));
          };
        }
        const notice = document.createElement('p');
        notice.className = 'ui-preview-notice';
        notice.textContent = '화면 검토용 예시입니다. 실제 상권 분석 결과가 아니며 저장·결제가 발생하지 않습니다.';
        elements.zentropaReportContainer?.prepend(notice);
        showAnalysisPanel('results');
      });
    }
  }
}

// A report URL is only an identifier; the server verifies ownership on every read.
void resumeReportFromUrl();
