import {loadLibrary,clearLibrary} from './ui/freeLibrary';
import { bindComparison } from './ui/bindComparison';
import { consultingReportHtml } from './ui/consultingReport';
import { supabase, SUPABASE_URL, SUPABASE_PUBLIC_KEY } from './services/supabase';
import { authService } from './services/AuthService';
import { focusDialog } from './ui/dialogFocus';
import { getReportAccess, listPurchasedReports, reportOrders, type ReportOrder } from './services/reportService';
import { escapeReportText as escapeReport } from './ui/reportFormat';

const isLayoutPreview = import.meta.env.DEV && new URLSearchParams(window.location.search).get('ui-preview') === 'mypage';
let releaseWithdrawFocus: (() => void) | undefined;
let releaseRefundFocus: (() => void) | undefined;


// ==========================================
// 1. State Management
// ==========================================
interface AppState {
    user: any;
    profile: any;
    credits: any;
    recentReports: any[];
    allReports: any[];
    currentView: 'dashboard' | 'reports' | 'billing' | 'profile' | 'report-detail';
}

const state: AppState = {
    user: null,
    profile: null,
    credits: null,
    recentReports: [],
    allReports: [],
    currentView: 'dashboard'
};

// ==========================================
// 2. DOM Elements
// ==========================================
const DOM = {
    // Views
    views: document.querySelectorAll('.mypage-view'),
    navLinks: document.querySelectorAll('.nav-link'),

    // States
    loadingState: document.getElementById('loadingState') as HTMLElement,
    errorState: document.getElementById('errorState') as HTMLElement,
    errorMessage: document.getElementById('errorMessage') as HTMLElement,

    // Actions
    btnLogout: document.getElementById('btnLogout') as HTMLButtonElement,
        btnWithdrawOpen: document.getElementById('btnWithdrawOpen') as HTMLButtonElement,
    btnRetry: document.getElementById('btnRetry') as HTMLButtonElement,
    btnBackToMain: document.getElementById('btnBackToMain') as HTMLButtonElement,
    btnAnalyzeNow: document.getElementById('btnAnalyzeNow') as HTMLButtonElement,
    btnStartFirst: document.getElementById('btnStartFirst') as HTMLButtonElement,
    btnViewAllReports: document.getElementById('btnViewAllReports') as HTMLButtonElement,
    btnBackToList: document.getElementById('btnBackToList') as HTMLButtonElement,
    financialPressureCard: document.getElementById('financialPressureCard') as HTMLElement,
    aiStrategySection: document.getElementById('aiStrategySection') as HTMLElement,
    detailRationale: document.getElementById('detailRationale') as HTMLElement,
    detailStrategy: document.getElementById('detailStrategy') as HTMLElement,

    // Dashboard widgets
    greetingMsg: document.getElementById('greetingMsg') as HTMLElement,
    recentReportsList: document.getElementById('recentReportsList') as HTMLElement,
    emptyRecentState: document.getElementById('emptyRecentState') as HTMLElement,

    // Billing & Refund
    paymentHistoryList: document.getElementById('paymentHistoryList') as HTMLElement,
    billingLoading: document.getElementById('billingLoading') as HTMLElement,
    billingEmptyState: document.getElementById('billingEmptyState') as HTMLElement,
    refundModal: document.getElementById('refundModal') as HTMLElement,
    btnRefundModalClose: document.getElementById('btnRefundModalClose') as HTMLButtonElement,
    btnRefundCancel: document.getElementById('btnRefundCancel') as HTMLButtonElement,
    btnRefundSubmit: document.getElementById('btnRefundSubmit') as HTMLButtonElement,
    refundProductName: document.getElementById('refundProductName') as HTMLElement,
    refundAmount: document.getElementById('refundAmount') as HTMLElement,
    refundOrderId: document.getElementById('refundOrderId') as HTMLElement,
    refundPaidAt: document.getElementById('refundPaidAt') as HTMLElement,
    refundReason: document.getElementById('refundReason') as HTMLTextAreaElement,
    refundReasonLength: document.getElementById('refundReasonLength') as HTMLElement,
    refundResultBox: document.getElementById('refundResultBox') as HTMLElement,
    refundResultIcon: document.getElementById('refundResultIcon') as HTMLElement,
    refundResultTitle: document.getElementById('refundResultTitle') as HTMLElement,
    refundResultDesc: document.getElementById('refundResultDesc') as HTMLElement,
    refundForm: document.getElementById('refundForm') as HTMLElement,
    refundModalActions: document.getElementById('refundModalActions') as HTMLElement,

    // Withdraw
    withdrawModal: document.getElementById('withdrawModal') as HTMLElement,
    btnWithdrawClose: document.getElementById('btnWithdrawClose') as HTMLButtonElement,
    btnWithdrawCancel: document.getElementById('btnWithdrawCancel') as HTMLButtonElement,
    btnWithdrawSubmit: document.getElementById('btnWithdrawSubmit') as HTMLButtonElement,
    withdrawReasonType: document.getElementById('withdrawReasonType') as HTMLSelectElement,
    withdrawReasonDetail: document.getElementById('withdrawReasonDetail') as HTMLTextAreaElement,
    withdrawReasonDetailLength: document.getElementById('withdrawReasonDetailLength') as HTMLElement,
    withdrawConfirmCheck: document.getElementById('withdrawConfirmCheck') as HTMLInputElement,
    withdrawForm: document.getElementById('withdrawForm') as HTMLElement,
    withdrawModalActions: document.getElementById('withdrawModalActions') as HTMLElement,
    withdrawResultBox: document.getElementById('withdrawResultBox') as HTMLElement,
    withdrawResultIcon: document.getElementById('withdrawResultIcon') as HTMLElement,
    withdrawResultTitle: document.getElementById('withdrawResultTitle') as HTMLElement,
    withdrawResultDesc: document.getElementById('withdrawResultDesc') as HTMLElement,
    
    // All Reports list
    allReportsList: document.getElementById('allReportsList') as HTMLElement,
    emptyAllState: document.getElementById('emptyAllState') as HTMLElement,
    searchInput: document.getElementById('searchInput') as HTMLInputElement,

    // Profile
    profileEmail: document.getElementById('profileEmail') as HTMLElement,
    profileName: document.getElementById('profileName') as HTMLElement,
    profilePlan: document.getElementById('profilePlan') as HTMLElement,

    // Detail
    detailTitle: document.getElementById('detailTitle') as HTMLElement,
    detailDate: document.getElementById('detailDate') as HTMLElement,
    detailGradeBadge: document.getElementById('detailGradeBadge') as HTMLElement,
    detailAddress: document.getElementById('detailAddress') as HTMLElement,
    detailOneLine: document.getElementById('detailOneLine') as HTMLElement,
    detailCriValue: document.getElementById('detailCriValue') as HTMLElement,
    detailRiskLevel: document.getElementById('detailRiskLevel') as HTMLElement,
    detailScoreBreakdown: document.getElementById('detailScoreBreakdown') as HTMLElement,
    detailStrengths: document.getElementById('detailStrengths') as HTMLElement,
    detailRisks: document.getElementById('detailRisks') as HTMLElement,
    detailPrecautions: document.getElementById('detailPrecautions') as HTMLElement,
    detailActions: document.getElementById('detailActions') as HTMLElement,
    detailFieldChecklist: document.getElementById('detailFieldChecklist') as HTMLElement,
    detailRealtorChecklist: document.getElementById('detailRealtorChecklist') as HTMLElement,
    detailFinalNote: document.getElementById('detailFinalNote') as HTMLElement,

    // Theme
    themeToggle: document.getElementById('themeToggle') as HTMLElement,
    themeKnob: document.getElementById('themeKnob') as HTMLElement,
};

// ==========================================
// 5. Initialization
// ==========================================
async function initMypage() {
    setupEventListeners();
    initTheme();
    showLoading();

    if (import.meta.env.DEV && isLayoutPreview) {
        const preview = await import('./dev/mypagePreview');
        state.user = preview.previewUser;
        state.profile = preview.previewProfile;
        state.credits = preview.previewCredits;
        state.recentReports = preview.previewReports;
        state.allReports = preview.previewReports;
        updateDashboardUI();
        updateProfileUI();
        renderAllReports(state.allReports);
        preview.showPreviewNotice();
        hideLoading();
        switchView('dashboard');
        return;
    }

    const params = new URLSearchParams(window.location.search);
    try {
        const { data, error } = await supabase.auth.getUser();

        if (error) {
            console.error('[mypage auth error]', error);
            window.location.href = '/index.html';
            return;
        }

        const user = data.user;

        if (!user) {
            window.location.href = '/index.html';
            return;
        }

        state.user = user;
        await Promise.all([
            fetchProfile(),
            fetchCredits(),
            fetchRecentReports()
        ]);

        await handleInactiveProfileRejoin();
        
        updateDashboardUI();
        updateProfileUI();
        hideLoading();
        switchView('dashboard');
        if (params.get('view') === 'billing') switchView('billing');
        authService.onAuthStateChange(async (nextUser) => {
            if (state.user?.id!==nextUser?.id) clearLibrary();
            if (!nextUser) {
                window.location.href = '/index.html';
                return;
            }

            if (state.user?.id === nextUser.id) return;

            state.user = nextUser;
            showLoading();

            try {
                await Promise.all([
    fetchProfile(),
    fetchCredits(),
    fetchRecentReports()
]);

await handleInactiveProfileRejoin();

updateDashboardUI();
updateProfileUI();
                hideLoading();
                switchView('dashboard');
            } catch (innerError) {
                console.error('Failed to refresh mypage after auth change:', innerError);
                showError('데이터를 다시 불러오는데 실패했습니다.');
            }
        });
    } catch (error) {
        console.error('Failed to initialize mypage:', error);
        showError('데이터를 불러오는데 실패했습니다.');
    }
}

// ==========================================
// 6. Data Fetching
// ==========================================
async function fetchProfile() {
    if (!state.user) return;

    const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', state.user.id)
        .single();

    if (error && error.code !== 'PGRST116') throw error;

    state.profile = data || {
        email: state.user.email,
        full_name: state.user.user_metadata?.full_name,
        plan_type: 'free'
    };
}

async function handleInactiveProfileRejoin() {
    if (!state.profile || state.profile.is_active !== false) return;

    const shouldRejoin = confirm(
        '탈퇴 처리된 계정입니다.\n\n' +
        '재가입을 진행하면:\n' +
        '- 남아 있던 크레딧은 복구되지 않고\n' +
        '- 과거 분석 기록은 회원 화면에서 보이지 않습니다.\n\n' +
        '재가입을 진행할까요?'
    );

    if (!shouldRejoin) {
        await authService.logout();
        window.location.href = '/index.html';
        throw new Error('withdrawn_account_cancelled');
    }

    const { data, error } = await supabase.rpc('reactivate_withdrawn_account');

    if (error || !(data as any)?.success) {
        throw new Error(
            (data as any)?.message ||
            error?.message ||
            '재가입 처리 중 오류가 발생했습니다.'
        );
    }

    await Promise.all([
        fetchProfile(),
        fetchCredits(),
        fetchRecentReports()
    ]);

    alert('재가입이 완료되었습니다. 과거 분석 기록은 보이지 않습니다.');
}

async function fetchCredits() {
    if (!state.user) return;

    const { data, error } = await supabase
        .from('usage_credits')
        .select('*')
        .eq('user_id', state.user.id)
        .single();

    if (error && error.code !== 'PGRST116') throw error;

    state.credits = data || { total_credits: 0, used_credits: 0 };
}

async function fetchRecentReports() {
    if (!state.user) return;

   const { data, error } = await supabase
    .from('analysis_results')
    .select('*')
    .eq('user_id', state.user.id)
    .eq('user_visible', true)
    .order('created_at', { ascending: false })
    .limit(3);

    if (error) throw error;

    const purchased = await listPurchasedReports();
    state.recentReports = [...(data || []), ...purchased.map(report => ({ ...report, source: 'deep' }))]
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 3);
}

async function fetchAllReports() {
    if (!state.user) return;

    const { data, error } = await supabase
    .from('analysis_results')
    .select('*')
    .eq('user_id', state.user.id)
    .eq('user_visible', true)
    .order('created_at', { ascending: false });

    if (error) throw error;

    const purchased = await listPurchasedReports(true);
    state.allReports = [...(data || []), ...purchased.map(report => ({ ...report, source: 'deep' }))]
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    renderAllReports(state.allReports);
}

// ==========================================
// 7. UI Updates
// ==========================================
function updateDashboardUI() {
    const name = state.profile?.full_name || state.user?.email?.split('@')[0] || '고객';
    DOM.greetingMsg.textContent = `${name}님, 안녕하세요.`;

    const balance = document.getElementById('legacyBalance')!;
    const remaining = Number(state.credits?.total_credits ?? 0) - Number(state.credits?.used_credits ?? 0);
    balance.hidden = !(remaining > 0);
    balance.textContent = remaining > 0 ? `기존 잔여 크레딧 ${remaining}회 · 새 보고서 결제 시 차감되지 않습니다.` : '';

    DOM.recentReportsList.innerHTML = '';

    if (state.recentReports.length === 0) {
        DOM.recentReportsList.classList.add('hidden');
        DOM.emptyRecentState.classList.remove('hidden');
    } else {
        DOM.emptyRecentState.classList.add('hidden');
        DOM.recentReportsList.classList.remove('hidden');

        DOM.recentReportsList.append(...state.recentReports.map(reportLink));
    }
}

function reportLink(report: typeof state.recentReports[number]) {
    const card = document.createElement('a');
    card.href = '#report-detail';
    card.className = 'report-card report-link';
    const date = new Date(report.created_at).toLocaleDateString('ko-KR');
    card.innerHTML = `
        <div class="report-card-meta"><span>${escapeReport(report.business_type || '상권 분석')}</span><span>${date}</span></div>
        <div class="report-card-header"><h4>${escapeReport(report.title)}</h4></div>
        ${report.location && report.location !== report.title ? `<p>${escapeReport(report.location)}</p>` : ''}
        <span class="report-next" aria-hidden="true">→</span>`;
    card.addEventListener('click', event => {
        event.preventDefault();
        openReportDetail(report);
    });
    return card;
}

function updateProfileUI() {
    document.getElementById("adminOverview")!.hidden = !(state.profile?.is_admin === true && state.profile?.is_active === true);
    DOM.profileEmail.textContent = state.profile?.email || state.user?.email || '-';
    DOM.profileName.textContent = state.profile?.full_name || '-';

    DOM.profilePlan.textContent = '건별 구매';
}

function renderAllReports(reports: any[]) {
    DOM.allReportsList.innerHTML = '';

    if (reports.length === 0) {
        DOM.allReportsList.classList.add('hidden');
        DOM.emptyAllState.classList.remove('hidden');
    } else {
        DOM.emptyAllState.classList.add('hidden');
        DOM.allReportsList.classList.remove('hidden');

        DOM.allReportsList.append(...reports.map(reportLink));
    }
}

function getDisplayRiskLevelLabel(level: string): string {
    if (level === "low") return "낮은 리스크";
    if (level === "medium") return "중간 리스크";
    if (level === "high") return "높은 리스크";
    return level || "-";
}

function renderListItems(container: HTMLElement | null, items: string[]) {
    if (!container) return;
    container.innerHTML = "";
    if (!items || items.length === 0) {
        container.innerHTML = '<li>데이터가 없습니다.</li>';
        return;
    }
    items.forEach(item => {
        const li = document.createElement("li");
        li.textContent = item;
        container.appendChild(li);
    });
}

function renderFinancialPressureCard(fp: any | null) {
    const card = DOM.financialPressureCard;
    if (!card) return;

    if (!fp) {
        card.style.display = 'none';
        card.classList.add('hidden');
        return;
    }

    const fmtMan = (n: number | null) => {
        if (n == null) return '입력 필요';
        return `${Math.round(n / 10_000).toLocaleString()}만원`;
    };
    const fmtPct = (r: number | null) => {
        if (r == null) return '입력 필요';
        return `${Math.round(r * 100)}%`;
    };
    const fmtMonths = (m: number | null) => {
        if (m == null) return '입력 필요';
        return `약 ${Math.round(m)}개월`;
    };

    const levelBadge = (level: string, labels: Record<string, string>) => {
        const text = labels[level] ?? '확인 필요';
        return `<span class="fp-level-badge fp-level-${level}">${text}</span>`;
    };

    const estTag = (isEst: boolean) =>
        isEst ? '<span class="fp-est-tag">추정</span>' : '';

    const rentLevelLabels = { stable: '안정', adequate: '적정', caution: '주의', risk: '위험' };
    const depositLevelLabels = { stable: '안정', adequate: '적정', caution: '주의', risk: '위험' };
    const premiumLevelLabels = { stable: '양호', adequate: '검토 필요', caution: '주의', risk: '위험' };
    const revLevelLabels = { stable: '충족', adequate: '근접', caution: '부족', risk: '크게 부족' };

    const premiumRow = fp.premium > 0
        ? `<div class="fp-row">
        <span class="fp-row-label">⬣ 권리금 회수 예상 기간 ${estTag(fp.premiumPaybackIsEstimated)}</span>
        <span class="fp-row-value">
          ${fp.premiumPaybackMonths != null ? fmtMonths(fp.premiumPaybackMonths) : '현장 확인 필요'}
          ${levelBadge(fp.premiumPaybackLevel, premiumLevelLabels)}
        </span>
      </div>`
        : `<div class="fp-row">
        <span class="fp-row-label">⬣ 권리금 회수 부담</span>
        <span class="fp-row-value"><span class="fp-na-text">권리금 없음</span></span>
      </div>`;

    card.innerHTML = `
    <div class="fp-card-inner">
      <div class="fp-card-header">
        <span class="fp-card-icon">💰</span>
        <div>
          <h4 class="fp-card-title">비용 부담 진단</h4>
          <p class="fp-card-subtitle">분석 시점 입력값 기반 비용 구조 진단</p>
        </div>
        <div class="fp-score-badge fp-score-${fp.financialPressureScore >= 65 ? 'high' : fp.financialPressureScore >= 35 ? 'mid' : 'low'}">
          부담 지수 ${fp.financialPressureScore}
        </div>
      </div>

      <div class="fp-section-label">📌 분석 기준 데이터</div>
      <div class="fp-input-summary">
        <div class="fp-input-item">
          <span class="fp-input-label">월세 ${estTag(fp.confidenceFlags?.rentIsEstimated)}</span>
          <span class="fp-input-val">${fp.monthlyRent > 0 ? fmtMan(fp.monthlyRent) : '미입력'}</span>
        </div>
        <div class="fp-input-item">
          <span class="fp-input-label">보증금 ${estTag(fp.confidenceFlags?.depositIsEstimated)}</span>
          <span class="fp-input-val">${fp.deposit > 0 ? fmtMan(fp.deposit) : '미입력'}</span>
        </div>
        <div class="fp-input-item">
          <span class="fp-input-label">권리금 ${estTag(fp.confidenceFlags?.premiumIsEstimated)}</span>
          <span class="fp-input-val">${fp.premium > 0 ? fmtMan(fp.premium) : '없음'}</span>
        </div>
        <div class="fp-input-item">
          <span class="fp-input-label">월 고정비 ${estTag(fp.confidenceFlags?.fixedCostIsEstimated)}</span>
          <span class="fp-input-val">${fmtMan(fp.estimatedMonthlyFixedCost)}</span>
        </div>
      </div>

      <div class="fp-section-label">📊 진단 결과</div>
      <div class="fp-indicators">
        <div class="fp-row">
          <span class="fp-row-label">A. 월세 부담률 ${estTag(fp.rentBurdenIsEstimated)}</span>
          <span class="fp-row-value">
            ${fp.rentBurdenRatio != null ? fmtPct(fp.rentBurdenRatio) : '-'}
            ${levelBadge(fp.rentBurdenLevel, rentLevelLabels)}
          </span>
        </div>
        <div class="fp-row">
          <span class="fp-row-label">B. 보증금 유동성 부담 ${estTag(fp.depositLiquidityIsEstimated)}</span>
          <span class="fp-row-value">
            ${fp.depositLiquidityMonths != null ? fmtMonths(fp.depositLiquidityMonths) : '-'}
            ${levelBadge(fp.depositLiquidityLevel, depositLevelLabels)}
          </span>
        </div>
        ${premiumRow}
        <div class="fp-row fp-row-highlight">
          <span class="fp-row-label">D. 안정권 진입 필요 월매출</span>
          <span class="fp-row-value">
            ${fp.targetMonthlyRevenue > 0 ? fmtMan(fp.targetMonthlyRevenue) + ' 이상' : '-'}
            ${levelBadge(fp.requiredRevenueLevel, revLevelLabels)}
          </span>
        </div>
      </div>
    </div>
  `;

    card.classList.remove('hidden');
    card.style.display = 'block';
}

let reportDetailRequest = 0;
async function openReportDetail(report: any) {
    const request = ++reportDetailRequest;
    if (report.source === 'deep') {
        showLoading();
        try {
            const access = await getReportAccess(report.id);
            if (request !== reportDetailRequest) return;
            if (!access.offer.purchased || !access.report) throw new Error('구매한 보고서의 열람 권한을 확인하지 못했습니다.');
            report = { ...report, result_data: { consulting: access.report } };
        } catch (error) {
            if (request === reportDetailRequest) alert(error instanceof Error ? error.message : '보고서를 불러오지 못했습니다.');
            return;
        } finally { if (request === reportDetailRequest) hideLoading(); }
    }
    const data = report.result_data || {};
    const legacy = document.getElementById('reportDetailContent');
    let consulting = document.getElementById('consultingReportDetail');
    if (!consulting && legacy) {
        consulting = document.createElement('div');
        consulting.id = 'consultingReportDetail';
        legacy.before(consulting);
    }
    if (legacy) legacy.hidden = data.consulting?.version === 3;
    if (consulting) consulting.hidden = data.consulting?.version !== 3;
    if (data.consulting?.version === 3 && consulting) {
        // This record was loaded from the signed-in user's saved reports. Preserve
        // existing ownership; do not relock previously stored full reports.
        consulting.innerHTML = consultingReportHtml(data.consulting, { access: 'full' });
        bindComparison(consulting,data.consulting,report.id);
        DOM.detailTitle.textContent = report.title || '사업성 검토';
        DOM.detailDate.textContent = new Date(report.created_at).toLocaleDateString('ko-KR');
        DOM.detailAddress.textContent = data.consulting.address;
        DOM.detailGradeBadge.textContent = '조건부 검토';
        DOM.detailGradeBadge.className = 'grade-badge';
        renderFinancialPressureCard(null);
        switchView('report-detail', true);
        return;
    }
    
    // Financial Pressure Card Rendering
    renderFinancialPressureCard(data.financial_pressure_detail || null);

    // Header Info
    DOM.detailTitle.textContent = report.title || "상권 분석 결과";
    DOM.detailDate.textContent = new Date(report.created_at).toLocaleDateString();
    
    // AI Strategy Section
    const rationale = data.summary?.decision_rationale || [];
    const strategy = data.summary?.strategic_advice || [];

    if (rationale.length > 0 || strategy.length > 0) {
        DOM.aiStrategySection.classList.remove('hidden');
        renderListItems(DOM.detailRationale, rationale);
        renderListItems(DOM.detailStrategy, strategy);
    } else {
        DOM.aiStrategySection.classList.add('hidden');
    }

    if (DOM.detailAddress) {
        const addr = data.location?.address || data.location?.placeName || report.location || "-";
        DOM.detailAddress.textContent = `📍 ${addr}`;
    }

    if (DOM.detailGradeBadge) {
        const grade = data.score?.grade || "-";
        DOM.detailGradeBadge.textContent = grade;
        DOM.detailGradeBadge.className = `grade-badge grade-${grade}`;
    }

    // Conclusion and CRI
    if (DOM.detailOneLine) DOM.detailOneLine.textContent = data.oneLineSummary || data.summary?.one_line || "-";
    
    if (DOM.detailCriValue) {
        const cri = data.cri || data.score?.total || 0;
        DOM.detailCriValue.textContent = typeof cri === 'number' ? Math.round(cri).toString() : String(cri);
    }

    if (DOM.detailRiskLevel) {
        const riskLevelStr = data.score?.risk_level || "-";
        DOM.detailRiskLevel.textContent = getDisplayRiskLevelLabel(riskLevelStr);
        DOM.detailRiskLevel.className = `risk-level-tag risk-${riskLevelStr}`;
    }

    // Breakdown Bars (optional data)
    if (DOM.detailScoreBreakdown) {
        DOM.detailScoreBreakdown.innerHTML = "";
        const bd = data.breakdown || {};
        const metrics = [
            { label: "시장 수요 (크면 위험 증가)", value: bd.market_demand || 0 },
            { label: "경쟁 강도", value: bd.competition || 0 },
            { label: "재무적 압박", value: bd.financial_pressure || 0 },
            { label: "구조적 안정성", value: bd.structural_stability || 0 }
        ];

        metrics.forEach(m => {
            const wrap = document.createElement("div");
            wrap.className = "cri-bar-item";
            wrap.innerHTML = `
                <div class="cri-bar-label">
                    <span>${m.label}</span>
                    <span>${Math.round(m.value)}</span>
                </div>
                <div class="cri-bar-bg">
                    <div class="cri-bar-fill" style="width: ${m.value}%"></div>
                </div>
            `;
            DOM.detailScoreBreakdown.appendChild(wrap);
        });
    }

    // Content Lists
    const strengths = data.summary?.strengths || [];
    renderListItems(DOM.detailStrengths, strengths);

    const risks = data.keyRisks || data.summary?.risk || [];
    renderListItems(DOM.detailRisks, risks);

    if (DOM.detailPrecautions) {
        DOM.detailPrecautions.textContent = data.precautions || data.summary?.precautions || "-";
    }

    const actions = data.recommendedActions || data.summary?.recommendations || [];
    renderListItems(DOM.detailActions, actions);

    const fieldCheck = data.field_checklist || data.summary?.field_checklist || [];
    renderListItems(DOM.detailFieldChecklist, fieldCheck);

    const realtorCheck = data.realtor_checklist || data.summary?.realtor_checklist || [];
    renderListItems(DOM.detailRealtorChecklist, realtorCheck);

    if (DOM.detailFinalNote) {
        DOM.detailFinalNote.textContent = data.summary?.local_verification_note || 
            "현장 중심의 확인이 언제나 예측 데이터보다 우선되어야 합니다.";
    }

    switchView('report-detail', true);
}


// ==========================================
// 10. Navigation & Setup
// ==========================================
function switchView(viewId: string, focusContent = false) {
    if (!isLayoutPreview && (viewId==='dashboard'||viewId==='reports')) {
        const anchor=document.querySelector(viewId==='dashboard'?'.recent-reports-section':'.reports-filter');
        anchor?.before(document.getElementById('freeLibrary')!);
        void loadLibrary();
        if(location.hash==='#freeLibrary') requestAnimationFrame(()=>document.getElementById('freeLibrary')?.scrollIntoView());
    }
    state.currentView = viewId as any;

    DOM.views.forEach(view => {
        view.classList.remove('active');
        view.classList.add('hidden');
    });

    const target = document.getElementById(`view-${viewId}`);
    if (target) {
        target.classList.remove('hidden');
        target.classList.add('active');
    }

    DOM.navLinks.forEach(link => {
        if (link.getAttribute('data-target') === (viewId === 'report-detail' ? 'reports' : viewId)) {
            link.classList.add('active');
            link.setAttribute('aria-current', 'page');
        } else {
            link.classList.remove('active');
            link.removeAttribute('aria-current');
        }
    });

    if (focusContent && target) {
        const main = document.getElementById('mypageContent');
        main?.focus({ preventScroll: true });
        main?.scrollIntoView({ block: 'start' });
    }

    if (viewId === 'reports' && state.allReports.length === 0 && !isLayoutPreview) {
        DOM.allReportsList.setAttribute('aria-busy','true');
        fetchAllReports().catch(() => {
            DOM.emptyAllState.classList.add('hidden');
            DOM.allReportsList.classList.remove('hidden');
            DOM.allReportsList.textContent='저장·구매 목록을 불러오지 못했습니다. 다시 시도해 주세요.';
        }).finally(()=>DOM.allReportsList.removeAttribute('aria-busy'));
    }

    if (viewId === 'billing') {
        loadPaymentHistory();
    }
}

let eventListenersAttached = false;
function setupEventListeners() {
    if (eventListenersAttached) return;
    eventListenersAttached = true;
    DOM.navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const target = (e.currentTarget as HTMLElement).getAttribute('data-target');
            if (target) switchView(target, true);
        });
    });

    const goMain = () => window.location.href = '/index.html';

    DOM.btnBackToMain.addEventListener('click', () => location.assign('/?analyze=1'));
    DOM.btnAnalyzeNow.addEventListener('click', () => location.assign('/?analyze=1'));
    DOM.btnStartFirst.addEventListener('click', () => location.assign('/?analyze=1'));

    DOM.btnLogout.addEventListener('click', async () => {
        if (isLayoutPreview) return;
        await authService.logout();
        goMain();
    });

        setupWithdrawModalListeners();
    DOM.btnViewAllReports.addEventListener('click', () => switchView('reports', true));
    DOM.btnBackToList.addEventListener('click', () => switchView('reports', true));


    DOM.btnRetry.addEventListener('click', () => {
        initMypage();
    });

    DOM.searchInput.addEventListener('input', (e) => {
        const term = (e.target as HTMLInputElement).value.toLowerCase();
        const filtered = state.allReports.filter(r =>
            String(r.title ?? '').toLowerCase().includes(term) ||
            String(r.location ?? '').toLowerCase().includes(term) ||
            String(r.business_type ?? '').toLowerCase().includes(term)
        );
        renderAllReports(filtered);
    });

    DOM.themeToggle.addEventListener('click', () => {
        const body = document.body;
        const currentTheme = body.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        body.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);
        DOM.themeKnob.textContent = newTheme === 'dark' ? '☀' : '☾';
        DOM.themeToggle.setAttribute('aria-label', newTheme === 'dark' ? '밝은 화면으로 전환' : '어두운 화면으로 전환');
    });
}

function initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'light';
    document.body.setAttribute('data-theme', savedTheme);
    DOM.themeKnob.textContent = savedTheme === 'dark' ? '☀' : '☾';
    DOM.themeToggle.setAttribute('aria-label', savedTheme === 'dark' ? '밝은 화면으로 전환' : '어두운 화면으로 전환');
}

function showLoading() {
    DOM.views.forEach(v => v.classList.remove('active'));
    DOM.errorState.classList.add('hidden');
    DOM.loadingState.classList.remove('hidden');
}

function hideLoading() {
    DOM.loadingState.classList.add('hidden');
}

function showError(msg: string) {
    hideLoading();
    DOM.views.forEach(v => v.classList.remove('active'));
    DOM.errorMessage.textContent = msg;
    DOM.errorState.classList.remove('hidden');
}

// ==========================================
// 11. 회원탈퇴
// ==========================================
let withdrawListenersAttached = false;

function openWithdrawModal() {
    DOM.withdrawReasonType.value = '';
    DOM.withdrawReasonDetail.value = '';
    DOM.withdrawReasonDetailLength.textContent = '0';
    DOM.withdrawConfirmCheck.checked = false;
    DOM.withdrawResultBox.className = 'withdraw-result-box hidden';
    DOM.withdrawForm.style.display = 'block';
    DOM.withdrawModalActions.style.display = 'flex';
    DOM.btnWithdrawSubmit.style.display = '';
    DOM.btnWithdrawSubmit.disabled = false;
    DOM.btnWithdrawSubmit.textContent = '탈퇴 진행';
    DOM.btnWithdrawCancel.textContent = '취소';

    if (isLayoutPreview) {
        DOM.btnWithdrawSubmit.disabled = true;
        DOM.btnWithdrawSubmit.textContent = '화면 예시 · 탈퇴 불가';
    }
    DOM.withdrawModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    releaseWithdrawFocus = focusDialog(DOM.withdrawModal, closeWithdrawModal, () => DOM.btnWithdrawClose.disabled);
}

function closeWithdrawModal() {
    if (DOM.btnWithdrawClose.disabled) return;
    releaseWithdrawFocus?.();
    releaseWithdrawFocus = undefined;
    DOM.withdrawModal.classList.add('hidden');
    document.body.style.overflow = '';
}

function setWithdrawLocked(locked: boolean) {
    DOM.btnWithdrawSubmit.disabled = locked;
    DOM.btnWithdrawCancel.disabled = locked;
    DOM.btnWithdrawClose.disabled = locked;
    DOM.withdrawReasonType.disabled = locked;
    DOM.withdrawReasonDetail.readOnly = locked;
    DOM.withdrawConfirmCheck.disabled = locked;
}

function showWithdrawResult(type: 'success' | 'error', message?: string) {
    if (type === 'success') {
        DOM.withdrawResultIcon.textContent = '✅';
        DOM.withdrawResultTitle.textContent = '회원탈퇴가 완료되었습니다';
        DOM.withdrawResultDesc.textContent = '잠시 후 자동으로 로그아웃됩니다.';
        DOM.withdrawResultBox.className = 'withdraw-result-box result-success';
        DOM.withdrawForm.style.display = 'none';
        DOM.btnWithdrawSubmit.style.display = 'none';
        DOM.btnWithdrawCancel.textContent = '닫기';
        return;
    }

    DOM.withdrawResultIcon.textContent = '❌';
    DOM.withdrawResultTitle.textContent = '회원탈퇴 처리에 실패했습니다';
    DOM.withdrawResultDesc.textContent = message || '잠시 후 다시 시도해주세요.';
    DOM.withdrawResultBox.className = 'withdraw-result-box result-error';
}

async function submitWithdrawRequest() {
    if (isLayoutPreview) return;
    const reasonType = DOM.withdrawReasonType.value.trim();
    const reasonDetail = DOM.withdrawReasonDetail.value.trim();
    const confirmed = DOM.withdrawConfirmCheck.checked;

    if (!reasonType) {
        DOM.withdrawReasonType.focus();
        return;
    }

    if (!confirmed) {
        DOM.withdrawConfirmCheck.focus();
        return;
    }

    setWithdrawLocked(true);
    DOM.btnWithdrawSubmit.textContent = '탈퇴 처리 중...';

    try {
        const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();

        if (refreshError) {
            throw new Error(`세션 갱신 실패: ${refreshError.message}`);
        }

        const session = refreshed.session;

        if (!session?.access_token) {
            throw new Error('로그인 세션을 확인할 수 없습니다. 다시 로그인 후 시도해주세요.');
        }

        const { data, error } = await supabase.functions.invoke('withdraw-account', {
            body: {
                reasonType,
                reasonDetail,
            },
        });

        let parsedMessage = (data as any)?.message;
        let parsedDetail = (data as any)?.detail;

        if (error && (error as any).context && typeof (error as any).context.json === 'function') {
            try {
                const errJson = await (error as any).context.json();
                parsedMessage = parsedMessage || errJson?.message;
                parsedDetail = parsedDetail || errJson?.detail;
                console.error('[withdraw invoke error json]', errJson);
            } catch (parseErr) {
                console.error('[withdraw invoke error parse failed]', parseErr);
            }
        }

        if (error || !(data as any)?.success) {
            console.error('[withdraw invoke error]', { error, data, parsedMessage, parsedDetail });
            throw new Error(
                parsedDetail ||
                parsedMessage ||
                (error as any)?.message ||
                '탈퇴 처리 중 오류가 발생했습니다.'
            );
        }

        showWithdrawResult('success');

        setTimeout(async () => {
            await authService.logout();
            window.location.href = '/index.html';
        }, 1400);
    } catch (err) {
        console.error('[submitWithdrawRequest]', err);
        showWithdrawResult(
            'error',
            err instanceof Error ? err.message : '알 수 없는 오류가 발생했습니다.'
        );
        setWithdrawLocked(false);
        DOM.btnWithdrawSubmit.textContent = '탈퇴 진행';
    }
}

function setupWithdrawModalListeners() {
    if (withdrawListenersAttached) return;
    withdrawListenersAttached = true;

    DOM.btnWithdrawOpen?.addEventListener('click', openWithdrawModal);
    DOM.btnWithdrawClose?.addEventListener('click', closeWithdrawModal);
    DOM.btnWithdrawCancel?.addEventListener('click', closeWithdrawModal);
    DOM.btnWithdrawSubmit?.addEventListener('click', submitWithdrawRequest);

    DOM.withdrawReasonDetail?.addEventListener('input', () => {
        DOM.withdrawReasonDetailLength.textContent = String(DOM.withdrawReasonDetail.value.length);
    });

    DOM.withdrawModal?.addEventListener('click', (e) => {
        if (e.target === DOM.withdrawModal) {
            closeWithdrawModal();
        }
    });
}

// Start
document.addEventListener('DOMContentLoaded', initMypage);

// ==========================================
// 12. 결제 내역 및 환불 요청
// ==========================================
interface PaymentRecord {
    id: string;
    order_id: string;
    product_id: string | null;
    amount: number;
    status: 'pending' | 'paid' | 'failed' | 'cancelled' | 'refund_requested' | 'refunded';
    paid_at: string | null;
    created_at: string;
    credit_products?: {
        name: string;
        total_credits: number;
    };
}

let activeRefundPayment: PaymentRecord | null = null;
let isLoadingPaymentHistory = false;
let needsPaymentHistoryRefresh = false;

function showBillingSkeletons() {
    if (!DOM.paymentHistoryList) return;
    DOM.paymentHistoryList.innerHTML = Array.from({ length: 3 })
        .map(() => '<div class="payment-card-skeleton"></div>')
        .join('');
}

function renderReportOrders(orders: ReportOrder[]) {
    const labels = { paid: '결제 완료', pending: '결제 확인 필요', cancelled: '취소 완료', partial: '부분 취소' };
    const list = document.createDocumentFragment();
    for (const order of orders) {
        const card = document.createElement('article');
        card.className = 'payment-history-card report-order';
        const href = '/?report=' + encodeURIComponent(order.id);
        const action = order.status === 'paid' ? '보고서 다시 보기' : '결제 상태 확인';
        card.innerHTML = `<div class="payment-card-body">
            <p class="order-meta">${new Date(order.createdAt).toLocaleDateString('ko-KR')} · ${labels[order.status]}</p>
            <strong class="payment-card-name">${escapeReport(order.title)}</strong>
            <p class="payment-card-order-id">주문번호 ${escapeReport(order.paymentId)}</p>
            </div>
            <div class="payment-card-amount">${order.amount.toLocaleString('ko-KR')}원</div>
            <div class="order-actions">
            ${['paid', 'pending'].includes(order.status) ? `<a href="${href}">${action} →</a>` : ''}
            ${order.status === 'paid' ? `<a href="mailto:contact@zaribogo.com?subject=환불%20문의%20${encodeURIComponent(order.paymentId)}">환불 문의</a>` : ''}
            </div>`;
        if (import.meta.env.DEV && isLayoutPreview) {
            card.querySelectorAll('a').forEach(a => a.addEventListener('click', e => e.preventDefault()));
        }
        list.append(card);
    }
    DOM.paymentHistoryList.prepend(list);
}

async function loadPaymentHistory() {
    if (import.meta.env.DEV && isLayoutPreview) {
        const preview = await import('./dev/mypagePreview');
        renderPaymentHistory(preview.previewPayments);
        renderReportOrders(preview.previewOrders);
        DOM.billingLoading.classList.add('hidden');
        setupRefundModalListeners();
        return;
    }
    if (!state.user || !DOM.paymentHistoryList || isLoadingPaymentHistory) return;
    isLoadingPaymentHistory = true;

    DOM.billingLoading.classList.remove('hidden');
    showBillingSkeletons();
    DOM.billingEmptyState.classList.add('hidden');

    try {
        const { data, error } = await supabase
            .from('payments')
            .select('id, order_id, product_id, amount, status, paid_at, created_at')
            .eq('user_id', state.user.id)
            .in('status', ['paid', 'cancelled', 'refund_requested', 'refunded'])
            .order('created_at', { ascending: false })
            .limit(20);

        DOM.billingLoading.classList.add('hidden');
        DOM.paymentHistoryList.innerHTML = '';

        if (error) {
            console.error('[loadPaymentHistory] payments error', error);
            DOM.paymentHistoryList.innerHTML =
                '<p style="color:var(--text-muted);font-size:0.85rem">결제 내역을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.</p>';
            return;
        }

        const payments = (data ?? []) as PaymentRecord[];
        const orders = await reportOrders();
        if (!payments.length && !orders.length) {
            DOM.billingEmptyState.classList.remove('hidden');
            return;
        }

        const productIds = Array.from(
            new Set(
                payments
                    .map(payment => payment.product_id)
                    .filter((id): id is string => Boolean(id))
            )
        );

        let productMap = new Map<string, { name: string; total_credits: number }>();

        if (productIds.length > 0) {
            const { data: productRows, error: productError } = await supabase
                .from('credit_products')
                .select('id, name, total_credits')
                .in('id', productIds);

            if (productError) {
                console.error('[loadPaymentHistory] credit_products error', productError);
            } else {
                productMap = new Map(
                    (productRows ?? []).map((row: any) => [
                        row.id,
                        { name: row.name, total_credits: row.total_credits },
                    ])
                );
            }
        }

        const enrichedPayments: PaymentRecord[] = payments.map(payment => ({
            ...payment,
            credit_products: payment.product_id ? productMap.get(payment.product_id) : undefined,
        }));

        renderPaymentHistory(enrichedPayments);
        renderReportOrders(orders);
        setupRefundModalListeners();
    } catch (err) {
        console.error('[loadPaymentHistory] unexpected error', err);
        DOM.billingLoading.classList.add('hidden');
        DOM.paymentHistoryList.innerHTML =
            '<p style="color:var(--text-muted);font-size:0.85rem">결제 내역을 불러오지 못했습니다.</p>';
    } finally {
        isLoadingPaymentHistory = false;
    }
}

function getStatusBadge(status: PaymentRecord['status']): string {
    const map: Record<string, [string, string]> = {
        paid: ['badge-paid', '● 결제 완료'],
        cancelled: ['badge-cancelled', '● 취소됨'],
        refund_requested: ['badge-refund-requested', '▲ 환불 요청됨'],
        refunded: ['badge-refunded', '◆ 환불 완료'],
        failed: ['badge-cancelled', '● 결제 실패'],
        pending: ['badge-cancelled', '∙ 처리 중'],
    };
    const [cls, label] = map[status] ?? ['badge-cancelled', status];
    return `<span class="payment-status-badge ${cls}">${label}</span>`;
}

function renderPaymentHistory(payments: PaymentRecord[]) {
    if (!DOM.paymentHistoryList) return;
    DOM.paymentHistoryList.innerHTML = '';

    payments.forEach(payment => {
        const productName = payment.credit_products?.name ?? '상품';
        const totalCredits = payment.credit_products?.total_credits;
        const paidDate = payment.paid_at
            ? new Date(payment.paid_at).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })
            : new Date(payment.created_at).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });

        const refundBtnHtml = payment.status === 'paid'
            ? `<button class="btn-request-refund" data-payment-id="${payment.id}">환불 요청</button>`
            : payment.status === 'refund_requested'
                ? `<span style="font-size:0.8rem;color:var(--text-muted);margin-top:10px;display:inline-block">운영팀 검토 중</span>`
                : payment.status === 'refunded'
                    ? `<span style="font-size:0.8rem;color:var(--text-muted);margin-top:10px;display:inline-block">✔ 환불 완료 (카드사 반영 대기 가능)</span>`
                    : '';

        const statusHintMap: Partial<Record<PaymentRecord['status'], string>> = {
            paid: '미사용 결제 건은 자동 환불 대상이 될 수 있습니다.',
            refund_requested: '운영팀 검토 후 이메일로 안내드립니다.',
            refunded: '카드사 반영까지 영업일 1~5일 소요될 수 있습니다.',
        };

        const statusHint = statusHintMap[payment.status]
            ? `<p class="payment-card-status-hint">${statusHintMap[payment.status]}</p>`
            : '';

        const card = document.createElement('div');
        card.className = 'payment-history-card';
        card.dataset.paymentId = payment.id;
        card.innerHTML = `
            <div class="payment-card-body">
                <div class="payment-card-top">
                    <span class="payment-card-name">${escapeReport(productName)}</span>
                    ${getStatusBadge(payment.status)}
                </div>
                <div class="payment-card-meta">
                    <span>${paidDate}</span>
                    ${totalCredits ? `<span>${totalCredits}회 크레딧</span>` : ''}
                </div>
                <p class="payment-card-order-id">주문번호: ${escapeReport(payment.order_id)}</p>
                ${refundBtnHtml}
                ${statusHint}
            </div>
            <div class="payment-card-amount">
                ${payment.amount.toLocaleString('ko-KR')}원
                ${totalCredits ? `<span class="amount-credits">${totalCredits}회 충전</span>` : ''}
            </div>
        `;

        const refundBtn = card.querySelector('.btn-request-refund') as HTMLButtonElement | null;
        if (refundBtn) {
            refundBtn.addEventListener('click', () => openRefundModal(payment));
        }

        DOM.paymentHistoryList.appendChild(card);
    });
}

// ==========================================
// 13. 환불 모달
// ==========================================
function openRefundModal(payment: PaymentRecord) {
    activeRefundPayment = payment;

    const productName = payment.credit_products?.name ?? '상품';
    const paidDate = payment.paid_at
        ? new Date(payment.paid_at).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })
        : '—';

    DOM.refundProductName.textContent = productName;
    DOM.refundAmount.textContent = `${payment.amount.toLocaleString('ko-KR')}원`;
    DOM.refundOrderId.textContent = payment.order_id;
    DOM.refundPaidAt.textContent = paidDate;

    DOM.refundReason.value = '';
    DOM.refundReasonLength.textContent = '0';
    DOM.refundResultBox.className = 'refund-result-box hidden';
    DOM.refundForm.style.display = 'block';
    DOM.refundModalActions.style.display = 'flex';
    DOM.btnRefundSubmit.disabled = false;
    DOM.btnRefundSubmit.style.display = '';
    DOM.btnRefundSubmit.textContent = '환불 요청하기';
    DOM.btnRefundCancel.textContent = '취소';

    if (isLayoutPreview) {
        DOM.btnRefundSubmit.disabled = true;
        DOM.btnRefundSubmit.textContent = '화면 예시 · 제출 불가';
    }
    DOM.refundModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    releaseRefundFocus = focusDialog(DOM.refundModal, closeRefundModal, () => DOM.btnRefundModalClose.disabled);
}

function closeRefundModal() {
    if (DOM.btnRefundModalClose.disabled) return;
    releaseRefundFocus?.();
    releaseRefundFocus = undefined;
    DOM.refundModal.classList.add('hidden');
    document.body.style.overflow = '';
    activeRefundPayment = null;

    if (needsPaymentHistoryRefresh) {
        needsPaymentHistoryRefresh = false;
        loadPaymentHistory();
    }
}

function setRefundSubmitLocked(locked: boolean) {
    DOM.btnRefundSubmit.disabled = locked;
    DOM.btnRefundModalClose.disabled = locked;
    DOM.btnRefundCancel.disabled = locked;
    DOM.refundReason.readOnly = locked;

    const inner = DOM.refundModal?.querySelector('.refund-modal') as HTMLElement | null;
    if (inner) inner.style.pointerEvents = locked ? 'none' : '';
}

async function submitRefundRequest() {
    if (isLayoutPreview) return;
    if (!activeRefundPayment) return;

    const reason = DOM.refundReason.value.trim();
    if (!reason) {
        DOM.refundReason.focus();
        DOM.refundReason.style.borderColor = 'rgb(248, 113, 113)';
        setTimeout(() => {
            DOM.refundReason.style.borderColor = '';
        }, 2000);
        return;
    }

    setRefundSubmitLocked(true);
    DOM.btnRefundSubmit.textContent = '요청 제출 중...';

    try {
        const {
            data: { session },
            error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) {
            throw new Error(`세션 확인 실패: ${sessionError.message}`);
        }

        if (!session?.access_token) {
            throw new Error('로그인이 만료됐어요. 다시 로그인한 뒤 환불을 요청해 주세요.');
        }

        const { data: responseData, error } = await supabase.functions.invoke('request-refund-review', {
            body: {
                orderId: activeRefundPayment.order_id,
                cancelReason: reason,
            },
        });

        let parsedError = responseData?.error;
        if (error && error.context && typeof error.context.json === 'function') {
            try {
                const errJson = await error.context.json();
                parsedError = parsedError || errJson?.error;
            } catch {
                // ignore
            }
        }

        const derivedErrorMessage =
            parsedError ||
            responseData?.detail ||
            error?.message ||
            '환불 요청 처리 중 오류가 발생했습니다.';

        if (
            typeof parsedError === 'string' &&
            parsedError.toLowerCase().includes('already exists')
        ) {
            showRefundResult('duplicate');
            updatePaymentCardStatus(activeRefundPayment.id, 'refund_requested');
            needsPaymentHistoryRefresh = true;
            return;
        }

        if (error || !responseData?.success) {
            throw new Error(derivedErrorMessage);
        }

        const autoRefundEligible = Boolean(responseData?.data?.autoRefundEligible);
        const autoRefundCompleted = Boolean(responseData?.data?.autoRefundCompleted);

        if (autoRefundCompleted) {
            showRefundResult('auto_refund_completed');
            updatePaymentCardStatus(activeRefundPayment.id, 'refunded');
            needsPaymentHistoryRefresh = true;
            return;
        }

        if (autoRefundEligible) {
            showRefundResult('auto_refund_pending');
            updatePaymentCardStatus(activeRefundPayment.id, 'refund_requested');
            needsPaymentHistoryRefresh = true;
            return;
        }

        showRefundResult('review_needed');
        updatePaymentCardStatus(activeRefundPayment.id, 'refund_requested');
        needsPaymentHistoryRefresh = true;
    } catch (err) {
        console.error('[submitRefundRequest]', err);
        showRefundResult(
            'error',
            err instanceof Error ? err.message : '오류가 발생했습니다.'
        );
    } finally {
        setRefundSubmitLocked(false);
        DOM.btnRefundSubmit.textContent = '환불 요청하기';
    }
}

type RefundResultType =
    | 'auto_refund_completed'
    | 'auto_refund_pending'
    | 'review_needed'
    | 'duplicate'
    | 'error';

function showRefundResult(type: RefundResultType, errMsg?: string) {
    const configs: Record<RefundResultType, { icon: string; title: string; desc: string; cls: string }> = {
        auto_refund_completed: {
            icon: '✅',
            title: '자동 환불이 완료되었습니다',
            desc: '분석 이력이 없는 결제 건으로 확인되어 자동 승인 및 환불 완료 처리되었습니다. 카드사 반영 시점에 따라 실제 입금 반영까지 영업일 1~5일 정도 소요될 수 있습니다.',
            cls: 'result-success',
        },
        auto_refund_pending: {
            icon: '🟢',
            title: '자동 환불이 승인되었습니다',
            desc: '분석 이력이 없는 결제 건으로 확인되었습니다. 환불이 정상 접수되었으며 카드사 반영까지는 영업일 기준 1~5일 정도 소요될 수 있습니다.',
            cls: 'result-success',
        },
        review_needed: {
            icon: '📋',
            title: '환불 요청이 접수되었습니다',
            desc: '이미 사용한 크레딧 또는 검토가 필요한 결제 건으로 확인되어 운영팀 검토 후 처리됩니다. 영업일 기준 1~3일 내 이메일로 안내드립니다.',
            cls: 'result-warning',
        },
        duplicate: {
            icon: '⚠️',
            title: '이미 요청된 환불 건입니다',
            desc: '해당 결제 건에는 이미 환불 요청이 접수되어 있습니다. 추가 문의는 contact@zaribogo.com으로 부탁드립니다.',
            cls: 'result-info',
        },
        error: {
            icon: '❌',
            title: '요청에 실패했습니다',
            desc: errMsg ?? '잠시 후 다시 시도하거나 contact@zaribogo.com으로 문의해주세요.',
            cls: 'result-error',
        },
    };

    const cfg = configs[type];
    DOM.refundResultIcon.textContent = cfg.icon;
    DOM.refundResultTitle.textContent = cfg.title;
    DOM.refundResultDesc.textContent = cfg.desc;
    DOM.refundResultBox.className = `refund-result-box ${cfg.cls}`;

    if (type === 'error') {
        return;
    }

    DOM.refundForm.style.display = 'none';
    DOM.btnRefundSubmit.style.display = 'none';
    DOM.btnRefundCancel.disabled = false;
    DOM.btnRefundCancel.textContent = '닫기';
}

function updatePaymentCardStatus(paymentId: string, newStatus: PaymentRecord['status']) {
    const card = DOM.paymentHistoryList?.querySelector(`[data-payment-id="${paymentId}"]`);
    if (!card) return;

    const badgeEl = card.querySelector('.payment-status-badge');
    if (badgeEl) {
        badgeEl.outerHTML = getStatusBadge(newStatus);
    }

    const refundBtn = card.querySelector('.btn-request-refund');
    if (!refundBtn) return;

    if (newStatus === 'refunded') {
        refundBtn.outerHTML =
            '<span style="font-size:0.8rem;color:var(--text-muted);margin-top:10px;display:inline-block">✔ 환불 완료 (카드사 반영 대기 가능)</span>';
        return;
    }

    if (newStatus === 'refund_requested') {
        refundBtn.outerHTML =
            '<span style="font-size:0.8rem;color:var(--text-muted);margin-top:10px;display:inline-block">운영팀 검토 중</span>';
        return;
    }

    refundBtn.outerHTML = '';
}

let refundListenersAttached = false;

function setupRefundModalListeners() {
    if (refundListenersAttached) return;
    refundListenersAttached = true;

    DOM.btnRefundModalClose?.addEventListener('click', closeRefundModal);
    DOM.btnRefundCancel?.addEventListener('click', closeRefundModal);
    DOM.btnRefundSubmit?.addEventListener('click', submitRefundRequest);

    DOM.refundReason?.addEventListener('input', () => {
        DOM.refundReasonLength.textContent = String(DOM.refundReason.value.length);
    });

    DOM.refundModal?.addEventListener('click', (e) => {
        if (e.target === DOM.refundModal) {
            closeRefundModal();
        }
    });
}
