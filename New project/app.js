const STORE_NAME = "monitoringSaldoTunggakan";
const DB_NAME = "monitoring-saldo-db";
const DB_VERSION = 1;
const CLOUD_STATE_ID = "main";
const PUBLISH_BATCH_SIZE = 500;
let storedCloudStamp = null;
const DEBT_UPDATE_SIGNAL_ID = "debt-update-signal";
const MOBILE_MENU_TABS = new Set(["aktivasi-hp", "sync-status", "premium", "receipt-history", "invoice"]);
const MOBILE_MENU_PASSWORD_DIGEST = "91d101db5c3b9baec42369bb66a8ae92c35a6e16f8a128e21c1b2e2821fac4c5";
const AUTH_SESSION_LOADER_DURATION_MS = 4000;
const authSessionLoaderStartedAt = Date.now();
let authSessionLoaderTimer = null;
const SALDO_AVERAGE_FIELDS = [
  { key: "kogol0Berjalan", label: "KOGOL 0 Berjalan" },
  { key: "kogol0Tunggakan", label: "KOGOL 0 Tunggakan" },
  { key: "kogol3Perkantoran", label: "KOGOL 3 Perkantoran" },
  { key: "kogol3Pju", label: "KOGOL 3 PJU" },
  { key: "kogol4", label: "KOGOL 4" },
];
const COMPARISON_KOLOK_KEYS = ["A", "B", "C", "D", "E", "F", "G", "J"];
const LPB_PETUGAS = [
  { username: "14390.adri01", biller: "ADRI", coordinator: "WANDA EKA S" },
  { username: "14390.anang01", biller: "ANANG RIDWAN", coordinator: "WANDA EKA S" },
  { username: "14390.cecep01", biller: "CECEP HIDAYAT", coordinator: "WANDA EKA S" },
  { username: "14390.agust01", biller: "DEDI YANTO", coordinator: "WANDA EKA S" },
  { username: "14390.istifar01", biller: "M. ROBY MASHRUR", coordinator: "WANDA EKA S" },
  { username: "14390.maulana01", biller: "MUHAMMAD TOHIR", coordinator: "WANDA EKA S" },
  { username: "14390.suwardi02", biller: "SUWARDI", coordinator: "WANDA EKA S" },
  { username: "14390.bowo02", biller: "TRI RIBOWO", coordinator: "WANDA EKA S" },
  { username: "14390.ilvan", biller: "ILVAN HALMAHERA", coordinator: "WANDA EKA S" },
  { username: "14390.amrizal02", biller: "AMRIZAL", coordinator: "RIZAL FATONI" },
  { username: "14390.sopian02", biller: "ARBAIN", coordinator: "RIZAL FATONI" },
  { username: "14390.bun02", biller: "BUNJAMIN", coordinator: "RIZAL FATONI" },
  { username: "14390.sari02", biller: "DWI WIBOWO", coordinator: "RIZAL FATONI" },
  { username: "14390.eko01", biller: "EKO DARWANTO", coordinator: "RIZAL FATONI" },
  { username: "14390.hasim02", biller: "HASIM", coordinator: "RIZAL FATONI" },
  { username: "14390.herman02", biller: "RAHUL FARISTA R", coordinator: "RIZAL FATONI" },
  { username: "14390.vera01", biller: "NICO DIAN HADINATA", coordinator: "RIZAL FATONI" },
];
const PERFORMANCE_SALDO_GROUPS = [">41500", "<41500-6600"];
const PERFORMANCE_PARTICIPANTS = [
  ...LPB_PETUGAS.map((item) => item.biller),
  ...PERFORMANCE_SALDO_GROUPS,
];

function petugasLookupKey(value) {
  return cleanText(value).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function resolvePerformancePetugas(value) {
  const key = petugasLookupKey(value);
  if (!key) return "";

  if (key === "41500") return ">41500";
  if (key === "415006600") return "<41500-6600";
  if (key === "TRIWIBOWO") return "TRI RIBOWO";

  for (const item of LPB_PETUGAS) {
    const billerKey = petugasLookupKey(item.biller);
    const usernameKey = petugasLookupKey(item.username);
    const shortUsername = usernameKey.replace(/^14390/, "").replace(/\d+$/, "");
    if (key === billerKey || key === usernameKey || key === shortUsername) return item.biller;
    if (key.startsWith("14390") && usernameKey.startsWith(key)) return item.biller;
  }
  return "";
}
const WORK_MOTIVATION_QUOTES = [
  "Kerja yang rapi hari ini membuat masalah besok jauh lebih ringan.",
  "Disiplin kecil yang dilakukan konsisten akan mengalahkan semangat besar yang hanya sesekali.",
  "Data yang tertib adalah awal dari keputusan yang tepat.",
  "Fokus pada pekerjaan yang bisa diselesaikan hari ini, lalu tuntaskan dengan hati tenang.",
  "Pelayanan yang baik dimulai dari pekerjaan yang dicatat dengan benar.",
  "Jangan menunggu semua mudah; mulai dari yang paling penting dan bergerak pelan tapi pasti.",
  "Kualitas kerja terlihat dari hal kecil yang tetap dikerjakan dengan sungguh-sungguh.",
  "Target besar menjadi dekat ketika pekerjaan harian tidak ditunda.",
  "Orang yang teliti bukan yang tidak pernah salah, tetapi yang mau memeriksa sebelum selesai.",
  "Hari kerja yang baik dimulai dari niat yang jelas dan data yang siap.",
  "Semangat boleh naik turun, tetapi tanggung jawab harus tetap jalan.",
  "Satu laporan yang akurat bisa membantu banyak keputusan menjadi lebih baik.",
  "Bekerja cepat itu baik, bekerja benar jauh lebih penting.",
  "Jaga ritme, jaga fokus, dan selesaikan satu pekerjaan sampai tuntas.",
  "Setiap data yang diperbarui adalah bagian kecil dari pelayanan yang lebih besar.",
];

const state = {
  dil: [],
  awal: [],
  akhir: [],
  struk: [],
  uploadMeta: {},
  report: [],
  totals: emptyTotals(),
  anomalies: [],
  remainingByPetugas: new Map(),
  pendingExport: null,
  activeTab: "overview",
  uploadView: "database",
  supabaseClient: null,
  user: null,
  profile: null,
  premiumUsers: [],
  premiumPayments: [],
  saldoAkhirRataRata: emptySaldoAverageState(),
  dailyPelunasan: emptyDailyPelunasanState(),
  kogolDashboard: emptyKogolDashboardState(),
  comparisonMonitoring: emptyComparisonMonitoringState(),
  lpbMonitoring: emptyLpbMonitoringState(),
  saldoAverageSaveTimer: null,
  dailyPelunasanSaveTimer: null,
  kogolDashboardSaveTimer: null,
  comparisonMonitoringSaveTimer: null,
  lpbSaveTimer: null,
  syncStatusRows: [],
  invoiceMode: "single",
  selectedInvoiceIds: new Set(),
  petugasRows: [],
  mobileMenuUnlocked: false,
  mobileMenuPendingTab: "",
  eisSaldoPreview: null,
};

let lpbActiveView = "table";
let lpbMapFilter = "all";
let lpbCoordinateMapInstance = null;
let lpbCoordinateLayer = null;
let lpbCoordinateMarkers = new Map();

const els = {
  appShell: document.querySelector("#appShell"),
  authSessionLoader: document.querySelector("#authSessionLoader"),
  authGate: document.querySelector("#authGate"),
  gateEmailInput: document.querySelector("#gateEmailInput"),
  gatePasswordInput: document.querySelector("#gatePasswordInput"),
  gateLoginButton: document.querySelector("#gateLoginButton"),
  gateLoginStatus: document.querySelector("#gateLoginStatus"),
  dilInput: document.querySelector("#dilInput"),
  awalInput: document.querySelector("#awalInput"),
  akhirInput: document.querySelector("#akhirInput"),
  standAwalInput: document.querySelector("#standAwalInput"),
  standAkhirInput: document.querySelector("#standAkhirInput"),
  dilStatus: document.querySelector("#dilStatus"),
  awalStatus: document.querySelector("#awalStatus"),
  akhirStatus: document.querySelector("#akhirStatus"),
  standAwalStatus: document.querySelector("#standAwalStatus"),
  standAkhirStatus: document.querySelector("#standAkhirStatus"),
  tableBody: document.querySelector("#tableBody"),
  tableFoot: document.querySelector("#tableFoot"),
  tableDate: document.querySelector("#tableDate"),
  reportDate: document.querySelector("#reportDate"),
  overviewQuote: document.querySelector("#overviewQuote"),
  overviewOfficerList: document.querySelector("#overviewOfficerList"),
  overviewDilStatus: document.querySelector("#overviewDilStatus"),
  overviewAwalStatus: document.querySelector("#overviewAwalStatus"),
  overviewAkhirStatus: document.querySelector("#overviewAkhirStatus"),
  lpbDashboardMonth: document.querySelector("#lpbDashboardMonth"),
  lpbDashboardRefresh: document.querySelector("#lpbDashboardRefresh"),
  lpbOverviewPanel: document.querySelector("#lpbOverviewPanel"),
  lpbOverviewStatus: document.querySelector("#lpbOverviewStatus"),
  lpbOverviewRealization: document.querySelector("#lpbOverviewRealization"),
  lpbOverviewRealizationDetail: document.querySelector("#lpbOverviewRealizationDetail"),
  lpbOverviewTarget: document.querySelector("#lpbOverviewTarget"),
  lpbOverviewRemaining: document.querySelector("#lpbOverviewRemaining"),
  lpbOverviewPercent: document.querySelector("#lpbOverviewPercent"),
  lpbOverviewPercentBar: document.querySelector("#lpbOverviewPercentBar"),
  lpbOverviewPercentageCard: document.querySelector("#lpbOverviewPercentageCard"),
  searchInput: document.querySelector("#searchInput"),
  sortSelect: document.querySelector("#sortSelect"),
  exportButton: document.querySelector("#exportButton"),
  exportJpgButton: document.querySelector("#exportJpgButton"),
  resetButton: document.querySelector("#resetButton"),
  onlineButton: document.querySelector("#onlineButton"),
  onlinePanel: document.querySelector("#onlinePanel"),
  onlineStatus: document.querySelector("#onlineStatus"),
  progressPanel: document.querySelector("#progressPanel"),
  progressTitle: document.querySelector("#progressTitle"),
  progressPercent: document.querySelector("#progressPercent"),
  progressFill: document.querySelector("#progressFill"),
  progressText: document.querySelector("#progressText"),
  uploadPanelTitle: document.querySelector("#uploadPanelTitle"),
  uploadPanelDescription: document.querySelector("#uploadPanelDescription"),
  uploadPanels: [...document.querySelectorAll("[data-upload-panel]")],
  premiumAccessForm: document.querySelector("#premiumAccessForm"),
  premiumUserSelect: document.querySelector("#premiumUserSelect"),
  premiumPackageSelect: document.querySelector("#premiumPackageSelect"),
  premiumStartDate: document.querySelector("#premiumStartDate"),
  premiumEndDate: document.querySelector("#premiumEndDate"),
  premiumAdminNote: document.querySelector("#premiumAdminNote"),
  premiumFormHint: document.querySelector("#premiumFormHint"),
  premiumFormStatus: document.querySelector("#premiumFormStatus"),
  resetPremiumFormButton: document.querySelector("#resetPremiumFormButton"),
  refreshPremiumUsersButton: document.querySelector("#refreshPremiumUsersButton"),
  premiumSearchInput: document.querySelector("#premiumSearchInput"),
  premiumStatusFilter: document.querySelector("#premiumStatusFilter"),
  premiumMonitoringStatus: document.querySelector("#premiumMonitoringStatus"),
  premiumUsersTableBody: document.querySelector("#premiumUsersTableBody"),
  premiumActiveCount: document.querySelector("#premiumActiveCount"),
  premiumExpiringCount: document.querySelector("#premiumExpiringCount"),
  premiumExpiredCount: document.querySelector("#premiumExpiredCount"),
  premiumInactiveCount: document.querySelector("#premiumInactiveCount"),
  premiumDurationButtons: [...document.querySelectorAll("[data-premium-duration]")],
  premiumPaymentMonth: document.querySelector("#premiumPaymentMonth"),
  premiumPaymentStatus: document.querySelector("#premiumPaymentStatus"),
  premiumPaymentsTableBody: document.querySelector("#premiumPaymentsTableBody"),
  premiumPaymentTotalCount: document.querySelector("#premiumPaymentTotalCount"),
  premiumPaymentPaidCount: document.querySelector("#premiumPaymentPaidCount"),
  premiumPaymentUnpaidCount: document.querySelector("#premiumPaymentUnpaidCount"),
  premiumPaymentRevenue: document.querySelector("#premiumPaymentRevenue"),
  exportPremiumPaymentsButton: document.querySelector("#exportPremiumPaymentsButton"),
  loginForm: document.querySelector("#loginForm"),
  emailInput: document.querySelector("#emailInput"),
  passwordInput: document.querySelector("#passwordInput"),
  loginButton: document.querySelector("#loginButton"),
  syncActions: document.querySelector("#syncActions"),
  loadCloudButton: document.querySelector("#loadCloudButton"),
  saveCloudButton: document.querySelector("#saveCloudButton"),
  logoutButton: document.querySelector("#logoutButton"),
  topProfile: document.querySelector(".top-profile"),
  profileMenuButton: document.querySelector("#profileMenuButton"),
  profileMenu: document.querySelector("#profileMenu"),
  exportModal: document.querySelector("#exportModal"),
  exportModalTitle: document.querySelector("#exportModalTitle"),
  exportModalSubtitle: document.querySelector("#exportModalSubtitle"),
  exportModalBody: document.querySelector("#exportModalBody"),
  closeModalButton: document.querySelector("#closeModalButton"),
  cancelExportButton: document.querySelector("#cancelExportButton"),
  confirmExportButton: document.querySelector("#confirmExportButton"),
  anomalyToggle: document.querySelector("#anomalyToggle"),
  anomalyBody: document.querySelector("#anomalyBody"),
  anomalyList: document.querySelector("#anomalyList"),
  anomalyCount: document.querySelector("#anomalyCount"),
  metricAwal: document.querySelector("#metricAwal"),
  metricAkhir: document.querySelector("#metricAkhir"),
  metricPelunasan: document.querySelector("#metricPelunasan"),
  metricPersen: document.querySelector("#metricPersen"),
  standUploadPanel: document.querySelector(".stand-upload-layout"),
  summaryGrid: document.querySelector(".summary-grid"),
  toolbar: document.querySelector(".toolbar"),
  anomalySection: document.querySelector(".anomaly-section"),
  saldoAverageAwalFields: document.querySelector('[data-saldo-group="awal"]'),
  saldoAverageAkhirFields: document.querySelector('[data-saldo-group="akhir"]'),
  saldoAverageTarget: document.querySelector("#saldoAverageTarget"),
  saldoAverageAwalTotal: document.querySelector("#saldoAverageAwalTotal"),
  saldoAverageAkhirTotal: document.querySelector("#saldoAverageAkhirTotal"),
  saldoAverageCurrent: document.querySelector("#saldoAverageCurrent"),
  saldoAverageGap: document.querySelector("#saldoAverageGap"),
  saldoAverageReportText: document.querySelector("#saldoAverageReportText"),
  copySaldoAverageButton: document.querySelector("#copySaldoAverageButton"),
  useEndingAsBeginningButton: document.querySelector("#useEndingAsBeginningButton"),
  saldoAverageCopyStatus: document.querySelector("#saldoAverageCopyStatus"),
  saldoEisPasteInput: document.querySelector("#saldoEisPasteInput"),
  parseSaldoEisButton: document.querySelector("#parseSaldoEisButton"),
  resetSaldoEisButton: document.querySelector("#resetSaldoEisButton"),
  applySaldoEisButton: document.querySelector("#applySaldoEisButton"),
  saldoEisStatusBadge: document.querySelector("#saldoEisStatusBadge"),
  saldoEisMessage: document.querySelector("#saldoEisMessage"),
  saldoEisKogol0: document.querySelector("#saldoEisKogol0"),
  saldoEisKogol3: document.querySelector("#saldoEisKogol3"),
  saldoEisKogol4: document.querySelector("#saldoEisKogol4"),
  testSaldoWhatsAppButton: document.querySelector("#testSaldoWhatsAppButton"),
  dailyMonthInput: document.querySelector("#dailyMonthInput"),
  dailyDateSelect: document.querySelector("#dailyDateSelect"),
  dailySaldoInput: document.querySelector("#dailySaldoInput"),
  seedDailyOpeningButton: document.querySelector("#seedDailyOpeningButton"),
  dailyStatus: document.querySelector("#dailyStatus"),
  dailyTableDate: document.querySelector("#dailyTableDate"),
  dailyTableHead: document.querySelector("#dailyTableHead"),
  dailyTableBody: document.querySelector("#dailyTableBody"),
  undoDailyUploadButton: document.querySelector("#undoDailyUploadButton"),
  exportDailyExcelTopButton: document.querySelector("#exportDailyExcelTopButton"),
  exportDailyJpgTopButton: document.querySelector("#exportDailyJpgTopButton"),
  kogolMonthInput: document.querySelector("#kogolMonthInput"),
  kogol3AwalInput: document.querySelector("#kogol3AwalInput"),
  kogol3Input: document.querySelector("#kogol3Input"),
  kogol4AwalInput: document.querySelector("#kogol4AwalInput"),
  kogol4Input: document.querySelector("#kogol4Input"),
  kogolUploadStatus: document.querySelector("#kogolUploadStatus"),
  comparisonMonthInput: document.querySelector("#comparisonMonthInput"),
  comparisonDailyAwalDateSelect: document.querySelector("#comparisonDailyAwalDateSelect"),
  comparisonDailyAkhirDateSelect: document.querySelector("#comparisonDailyAkhirDateSelect"),
  comparisonLastMonthDateSelect: document.querySelector("#comparisonLastMonthDateSelect"),
  comparisonDailyAwalInput: document.querySelector("#comparisonDailyAwalInput"),
  comparisonDailyAkhirInput: document.querySelector("#comparisonDailyAkhirInput"),
  comparisonLastMonthInput: document.querySelector("#comparisonLastMonthInput"),
  comparisonDailyAwalStatus: document.querySelector("#comparisonDailyAwalStatus"),
  comparisonDailyAkhirStatus: document.querySelector("#comparisonDailyAkhirStatus"),
  comparisonLastMonthStatus: document.querySelector("#comparisonLastMonthStatus"),
  comparisonPanelTitle: document.querySelector("#comparisonPanelTitle"),
  comparisonReportTitle: document.querySelector("#comparisonReportTitle"),
  comparisonTableHead: document.querySelector("#comparisonTableHead"),
  comparisonTableBody: document.querySelector("#comparisonTableBody"),
  comparisonTableFoot: document.querySelector("#comparisonTableFoot"),
  comparisonTableDate: document.querySelector("#comparisonTableDate"),
  exportComparisonExcelButton: document.querySelector("#exportComparisonExcelButton"),
  exportComparisonJpgButton: document.querySelector("#exportComparisonJpgButton"),
  lpbPreviousInput: document.querySelector("#lpbPreviousInput"),
  lpbLatestInput: document.querySelector("#lpbLatestInput"),
  lpbPreviousStatus: document.querySelector("#lpbPreviousStatus"),
  lpbLatestStatus: document.querySelector("#lpbLatestStatus"),
  lpbStartDateInput: document.querySelector("#lpbStartDateInput"),
  lpbEndDateInput: document.querySelector("#lpbEndDateInput"),
  lpbTargetInput: document.querySelector("#lpbTargetInput"),
  lpbLatestCount: document.querySelector("#lpbLatestCount"),
  lpbDuplicateCount: document.querySelector("#lpbDuplicateCount"),
  lpbEligibleCount: document.querySelector("#lpbEligibleCount"),
  lpbTableDate: document.querySelector("#lpbTableDate"),
  lpbTableHead: document.querySelector("#lpbTableHead"),
  lpbTableBody: document.querySelector("#lpbTableBody"),
  lpbViewButtons: [...document.querySelectorAll("[data-lpb-view]")],
  lpbViewPanels: [...document.querySelectorAll("[data-lpb-view-panel]")],
  lpbMapFilterButtons: [...document.querySelectorAll("[data-lpb-map-filter]")],
  lpbCoordinateMap: document.querySelector("#lpbCoordinateMap"),
  lpbCoordinateMapEmpty: document.querySelector("#lpbCoordinateMapEmpty"),
  lpbCoordinateStatus: document.querySelector("#lpbCoordinateStatus"),
  lpbCoordinateValidCount: document.querySelector("#lpbCoordinateValidCount"),
  lpbCoordinateUniqueCount: document.querySelector("#lpbCoordinateUniqueCount"),
  lpbCoordinateDuplicateCount: document.querySelector("#lpbCoordinateDuplicateCount"),
  lpbCoordinateMissingCount: document.querySelector("#lpbCoordinateMissingCount"),
  lpbDuplicateBadge: document.querySelector("#lpbDuplicateBadge"),
  lpbDuplicateList: document.querySelector("#lpbDuplicateList"),
  exportLpbExcelButton: document.querySelector("#exportLpbExcelButton"),
  exportLpbJpgButton: document.querySelector("#exportLpbJpgButton"),
  invoiceForm: document.querySelector("#invoiceForm"),
  invoiceIdpel: document.querySelector("#invoiceIdpel"),
  invoiceNama: document.querySelector("#invoiceNama"),
  invoiceKodeKedudukan: document.querySelector("#invoiceKodeKedudukan"),
  invoiceAlamat: document.querySelector("#invoiceAlamat"),
  invoiceTarif: document.querySelector("#invoiceTarif"),
  invoiceDaya: document.querySelector("#invoiceDaya"),
  invoiceRekening: document.querySelector("#invoiceRekening"),
  invoiceKota: document.querySelector("#invoiceKota"),
  invoiceTagihan: document.querySelector("#invoiceTagihan"),
  invoiceTerlambat: document.querySelector("#invoiceTerlambat"),
  invoiceAdminFee: document.querySelector("#invoiceAdminFee"),
  invoiceManager: document.querySelector("#invoiceManager"),
  invoiceStatus: document.querySelector("#invoiceStatus"),
  invoicePrintArea: document.querySelector("#invoicePrintArea"),
  invoiceSingleControls: document.querySelector("#invoiceSingleControls"),
  invoiceBatchControls: document.querySelector("#invoiceBatchControls"),
  invoiceModeButtons: [...document.querySelectorAll("[data-invoice-mode]")],
  invoiceCustomerList: document.querySelector("#invoiceCustomerList"),
  invoiceBatchSummary: document.querySelector("#invoiceBatchSummary"),
  selectAllInvoiceCustomersButton: document.querySelector("#selectAllInvoiceCustomersButton"),
  clearInvoiceCustomersButton: document.querySelector("#clearInvoiceCustomersButton"),
  refreshInvoicePreviewButton: document.querySelector("#refreshInvoicePreviewButton"),
  printInvoiceButton: document.querySelector("#printInvoiceButton"),
  loadInvoiceCustomerButton: document.querySelector("#loadInvoiceCustomerButton"),
  refreshSyncStatusButton: document.querySelector("#refreshSyncStatusButton"),
  syncStatusSummary: document.querySelector("#syncStatusSummary"),
  syncStatusUpdatedAt: document.querySelector("#syncStatusUpdatedAt"),
  syncStatusTableBody: document.querySelector("#syncStatusTableBody"),
  latestAppVersionInput: document.querySelector("#latestAppVersionInput"),
  minimumAppVersionInput: document.querySelector("#minimumAppVersionInput"),
  appDownloadUrlInput: document.querySelector("#appDownloadUrlInput"),
  forceAppUpdateInput: document.querySelector("#forceAppUpdateInput"),
  saveAppReleaseButton: document.querySelector("#saveAppReleaseButton"),
  appReleaseStatus: document.querySelector("#appReleaseStatus"),
  workspaceTabTitle: document.querySelector("#workspaceTabTitle"),
  workspaceLayout: document.querySelector(".workspace-layout"),
  menuToggleButton: document.querySelector("#menuToggleButton"),
  sidebarToggleButton: document.querySelector("#sidebarToggleButton"),
  mobileMenuGroup: document.querySelector('[data-protected-menu="mobile"]'),
  mobileMenuToggle: document.querySelector("#mobileMenuToggle"),
  mobileMenuLockIndicator: document.querySelector("#mobileMenuLockIndicator"),
  mobileMenuLockModal: document.querySelector("#mobileMenuLockModal"),
  mobileMenuLockForm: document.querySelector("#mobileMenuLockForm"),
  mobileMenuPasswordInput: document.querySelector("#mobileMenuPasswordInput"),
  mobileMenuLockStatus: document.querySelector("#mobileMenuLockStatus"),
  closeMobileMenuLockButton: document.querySelector("#closeMobileMenuLockButton"),
  cancelMobileMenuLockButton: document.querySelector("#cancelMobileMenuLockButton"),
  confirmMobileMenuLockButton: document.querySelector("#confirmMobileMenuLockButton"),
  treeToggleButtons: [...document.querySelectorAll("[data-tree-toggle]")],
  gpxMenu: document.querySelector("#gpxMenu"),
  adminOnlyMenus: [...document.querySelectorAll(".admin-only-menu")],
  tabButtons: [...document.querySelectorAll("[data-tab]")],
  tabPanels: [...document.querySelectorAll("[data-tab-panel]")],
};

const hpController = window.MonalisaHP?.create(() => state) ?? {
  authorized: () => false, reset() {}, open() {},
  syncRole() { const menu = document.getElementById("hpMenu"); if (menu) menu.hidden = true; },
};
const receiptHistoryController = window.SimontokReceiptHistory.create({ getState: () => state });
const gpxController = window.MonalisaGpxUI?.create({
  getState: () => state, officers: LPB_PETUGAS, sortRows: sortRemainingRows,
});
const debtPerformanceController = window.SimontokDebtPerformance.create({
  getState: () => state,
  getOfficerNames: () => PERFORMANCE_PARTICIPANTS,
});
const kogol0DetailController = window.SimontokKogol0Detail.create({
  getState: () => state,
  getOfficerNames: () => PERFORMANCE_PARTICIPANTS,
});
const MAIN_MENU_STORAGE_KEY = "monalisa-sidebar-collapsed-v1";
const MAIN_MENU_COMPACT_QUERY = "(max-width: 1040px)";
let kogolSnapshotCache = { month: "", rows: [], loaded: false };
const kogolDashboardController = window.SimontokKogolDashboard.create({
  getState: () => state,
  onMonthChange: syncKogolDashboardMonth,
  onOpenGroup: (summary) => {
    if (state.profile?.role !== "admin") return;
    switchTab("kogol0-detail");
    kogol0DetailController.open(summary, { showDashboardBack: true });
  },
  onRecordsChange: (rows, month, loaded) => {
    kogolSnapshotCache = { month, rows, loaded };
    setKogolUploadStatus();
  },
});
boot();

async function boot() {
  if (els.sortSelect) els.sortSelect.value = "persenDesc";
  setReportDate();
  renderSaldoAverageInputs();
  initializeDailyPelunasanControls();
  initializeKogolDashboardControls();
  initializeLpbMonitoring();
  initializeInvoiceForm();
  resetPremiumForm();
  initializePremiumPaymentMonth();
  attachEvents();
  initializeMainMenu();
  window.lucide?.createIcons({ attrs: { "stroke-width": 1.8 } });
  initSupabase();
  await hydrate();
  await hydrateSession();
  syncDailyUndoButton();
  if (state.profile?.role === "petugas") {
    await loadPetugasData();
  } else {
    if (state.profile?.role === "admin") {
      await loadCloudData({ silentIfEmpty: true, automatic: true });
    } else {
      recompute();
    }
  }
  await debtPerformanceController.load({ silent: true });
  await kogolDashboardController.load({ silent: true });
}

function initializeInvoiceForm() {
  if (!els.invoiceForm) return;
  if (els.invoiceRekening && !els.invoiceRekening.value) {
    els.invoiceRekening.value = formatInvoiceMonth(new Date());
  }
  renderInvoicePreview();
}

function attachEvents() {
  els.dilInput.addEventListener("change", (event) => handleUpload(event, "dil"));
  els.awalInput.addEventListener("change", (event) => handleUpload(event, "awal"));
  els.akhirInput.addEventListener("change", (event) => handleUpload(event, "akhir"));
  els.standAwalInput?.addEventListener("change", (event) => handleStandUpload(event, "standAwal"));
  els.standAkhirInput?.addEventListener("change", (event) => handleStandUpload(event, "standAkhir"));
  els.searchInput.addEventListener("input", render);
  els.sortSelect.addEventListener("change", render);
  els.exportButton.addEventListener("click", exportReport);
  els.exportJpgButton?.addEventListener("click", exportReportJpg);
  els.resetButton.addEventListener("click", resetData);
  els.onlineButton.addEventListener("click", () => {
    switchTab("online");
    openOnlinePanel();
  });
  els.gateLoginButton?.addEventListener("click", () => loginOnline("gate"));
  els.gatePasswordInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") loginOnline("gate");
  });
  els.loginButton.addEventListener("click", () => loginOnline("panel"));
  els.logoutButton.addEventListener("click", () => {
    setProfileMenu(false);
    logoutOnline();
  });
  els.profileMenuButton?.addEventListener("click", toggleProfileMenu);
  els.menuToggleButton?.addEventListener("click", toggleMainMenu);
  els.sidebarToggleButton?.addEventListener("click", toggleMainMenu);
  els.loadCloudButton.addEventListener("click", loadCloudData);
  els.saveCloudButton.addEventListener("click", saveCloudData);
  els.premiumAccessForm?.addEventListener("submit", savePremiumAccess);
  els.premiumUserSelect?.addEventListener("change", handlePremiumUserSelection);
  els.resetPremiumFormButton?.addEventListener("click", resetPremiumForm);
  els.refreshPremiumUsersButton?.addEventListener("click", loadPremiumAdminData);
  els.premiumSearchInput?.addEventListener("input", renderPremiumUsers);
  els.premiumStatusFilter?.addEventListener("change", renderPremiumUsers);
  els.premiumUsersTableBody?.addEventListener("click", handlePremiumTableClick);
  els.premiumPaymentMonth?.addEventListener("change", loadPremiumPayments);
  els.exportPremiumPaymentsButton?.addEventListener("click", exportPremiumPaymentsExcel);
  els.premiumPaymentsTableBody?.addEventListener("click", handlePremiumPaymentClick);
  els.premiumDurationButtons.forEach((button) => {
    button.addEventListener("click", () => setPremiumDuration(Number(button.dataset.premiumDuration)));
  });
  els.tableBody.addEventListener("click", handleCountClick);
  els.tableFoot.addEventListener("click", handleCountClick);
  els.overviewOfficerList?.addEventListener("click", handleOverviewOfficerClick);
  els.closeModalButton.addEventListener("click", closeExportModal);
  els.cancelExportButton.addEventListener("click", closeExportModal);
  els.confirmExportButton.addEventListener("click", confirmPendingExport);
  els.exportModal.addEventListener("click", (event) => {
    if (event.target === els.exportModal) closeExportModal();
  });
  els.anomalyToggle.addEventListener("click", () => {
    els.anomalyBody.hidden = !els.anomalyBody.hidden;
  });
  els.saldoAverageAwalFields?.addEventListener("input", handleSaldoAverageInput);
  els.saldoAverageAkhirFields?.addEventListener("input", handleSaldoAverageInput);
  els.saldoAverageTarget?.addEventListener("input", handleSaldoAverageInput);
  els.copySaldoAverageButton?.addEventListener("click", copySaldoAverageReport);
  els.useEndingAsBeginningButton?.addEventListener("click", useEndingSaldoAsBeginning);
  els.parseSaldoEisButton?.addEventListener("click", parseSaldoEisPaste);
  els.resetSaldoEisButton?.addEventListener("click", resetSaldoEisImport);
  els.applySaldoEisButton?.addEventListener("click", applySaldoEisPreview);
  els.testSaldoWhatsAppButton?.addEventListener("click", testSaldoAverageWhatsApp);
  els.dailyMonthInput?.addEventListener("change", handleDailyMonthChange);
  els.dailyDateSelect?.addEventListener("change", handleDailyDateChange);
  els.dailySaldoInput?.addEventListener("change", handleDailySaldoUpload);
  els.seedDailyOpeningButton?.addEventListener("click", seedDailyOpeningFromMonitoring);
  els.undoDailyUploadButton?.addEventListener("click", undoDailyPelunasanUpload);
  els.exportDailyExcelTopButton?.addEventListener("click", exportDailyPelunasanExcel);
  els.exportDailyJpgTopButton?.addEventListener("click", exportDailyPelunasanJpg);
  els.kogolMonthInput?.addEventListener("change", handleKogolMonthChange);
  els.lpbDashboardMonth?.addEventListener("change", handleKogolMonthChange);
  els.lpbDashboardRefresh?.addEventListener("click", renderLpbOverview);
  els.kogol3AwalInput?.addEventListener("change", (event) => handleKogolUpload(event, "kogol3", "awal"));
  els.kogol3Input?.addEventListener("change", (event) => handleKogolUpload(event, "kogol3", "akhir"));
  els.kogol4AwalInput?.addEventListener("change", (event) => handleKogolUpload(event, "kogol4", "awal"));
  els.kogol4Input?.addEventListener("change", (event) => handleKogolUpload(event, "kogol4", "akhir"));
  els.comparisonMonthInput?.addEventListener("change", handleComparisonMonthChange);
  els.comparisonDailyAwalDateSelect?.addEventListener("change", (event) => handleComparisonDateChange(event, "selectedDailyAwalDate"));
  els.comparisonDailyAkhirDateSelect?.addEventListener("change", (event) => handleComparisonDateChange(event, "selectedDailyAkhirDate"));
  els.comparisonLastMonthDateSelect?.addEventListener("change", (event) => handleComparisonDateChange(event, "selectedLastMonthDate"));
  els.comparisonDailyAwalInput?.addEventListener("change", (event) => handleComparisonUpload(event, "dailyAwal"));
  els.comparisonDailyAkhirInput?.addEventListener("change", (event) => handleComparisonUpload(event, "dailyAkhir"));
  els.comparisonLastMonthInput?.addEventListener("change", (event) => handleComparisonUpload(event, "lastMonth"));
  els.exportComparisonExcelButton?.addEventListener("click", exportComparisonMonitoringExcel);
  els.exportComparisonJpgButton?.addEventListener("click", exportComparisonMonitoringJpg);
  els.lpbPreviousInput?.addEventListener("change", (event) => handleLpbUpload(event, "previous"));
  els.lpbLatestInput?.addEventListener("change", (event) => handleLpbUpload(event, "latest"));
  els.lpbStartDateInput?.addEventListener("change", () => handleLpbDateChange("start"));
  els.lpbEndDateInput?.addEventListener("change", () => handleLpbDateChange("end"));
  els.lpbTargetInput?.addEventListener("input", handleLpbTargetChange);
  els.exportLpbExcelButton?.addEventListener("click", exportLpbExcel);
  els.exportLpbJpgButton?.addEventListener("click", exportLpbJpg);
  els.lpbViewButtons.forEach((button) => {
    button.addEventListener("click", () => setLpbView(button.dataset.lpbView));
  });
  els.lpbMapFilterButtons.forEach((button) => {
    button.addEventListener("click", () => setLpbMapFilter(button.dataset.lpbMapFilter));
  });
  els.lpbDuplicateList?.addEventListener("click", handleLpbDuplicateFocus);
  els.dailyTableBody?.addEventListener("click", handleDailyDetailClick);
  els.invoiceForm?.addEventListener("input", () => {
    updateInvoiceBatchSummary();
    renderInvoicePreview();
  });
  els.refreshInvoicePreviewButton?.addEventListener("click", renderInvoicePreview);
  els.printInvoiceButton?.addEventListener("click", printInvoice);
  els.loadInvoiceCustomerButton?.addEventListener("click", loadInvoiceCustomer);
  els.invoiceModeButtons.forEach((button) => {
    button.addEventListener("click", () => setInvoiceMode(button.dataset.invoiceMode));
  });
  els.invoiceCustomerList?.addEventListener("change", handleInvoiceCustomerSelection);
  els.selectAllInvoiceCustomersButton?.addEventListener("click", selectAllVisibleInvoiceCustomers);
  els.clearInvoiceCustomersButton?.addEventListener("click", clearInvoiceCustomerSelection);
  els.refreshSyncStatusButton?.addEventListener("click", loadSyncStatus);
  els.saveAppReleaseButton?.addEventListener("click", saveAppRelease);
  els.mobileMenuLockForm?.addEventListener("submit", verifyMobileMenuPassword);
  els.closeMobileMenuLockButton?.addEventListener("click", closeMobileMenuLock);
  els.cancelMobileMenuLockButton?.addEventListener("click", closeMobileMenuLock);
  els.mobileMenuLockModal?.addEventListener("click", (event) => {
    if (event.target === els.mobileMenuLockModal) closeMobileMenuLock();
  });
  els.invoiceIdpel?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      loadInvoiceCustomer();
    }
  });
  els.treeToggleButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const group = button.closest(".tree-group");
      const expandedFromRail = !isCompactMenuViewport() && els.workspaceLayout?.classList.contains("is-menu-collapsed");
      if (expandedFromRail) {
        setMainMenuCollapsed(false);
        group?.classList.add("is-open");
        button.setAttribute("aria-expanded", "true");
      }
      if (button === els.mobileMenuToggle && !state.mobileMenuUnlocked) {
        openMobileMenuLock();
        return;
      }
      if (expandedFromRail) return;
      group?.classList.toggle("is-open");
      button.setAttribute("aria-expanded", String(Boolean(group?.classList.contains("is-open"))));
    });
  });
  els.tabButtons.forEach((button) => {
    if (button.hasAttribute("data-tree-toggle")) return;
    button.addEventListener("click", () => {
      const requestedTab = button.dataset.tab;
      if (requestedTab === "upload") setUploadView(button.dataset.uploadView);
      switchTab(requestedTab);
      if (requestedTab === "kogol0-detail" || (requestedTab === "laporan" && state.profile?.role === "admin")) {
        openCurrentKogol0Detail({ showDashboardBack: false });
      }
      if (isCompactMenuViewport()) setMainMenuCollapsed(true, { persist: false });
    });
  });
  initializeTableMaximizeButtons();
  document.addEventListener("click", (event) => {
    if (!els.topProfile?.contains(event.target)) setProfileMenu(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (!els.mobileMenuLockModal?.hidden) closeMobileMenuLock();
      closeMaximizedTable();
      setProfileMenu(false);
    }
  });
}

function setProfileMenu(open) {
  if (!els.profileMenu || !els.profileMenuButton) return;
  els.profileMenu.hidden = !open;
  els.profileMenuButton.setAttribute("aria-expanded", String(open));
}

function toggleProfileMenu() {
  setProfileMenu(els.profileMenu?.hidden ?? true);
}

function initializeTableMaximizeButtons() {
  document.querySelectorAll(".table-section").forEach((section) => {
    const heading = section.querySelector(".report-heading");
    if (!heading || heading.querySelector("[data-table-maximize]")) return;
    let actions = heading.querySelector(".daily-report-actions, .table-heading-actions");
    if (!actions) {
      actions = document.createElement("div");
      actions.className = "table-heading-actions";
      heading.appendChild(actions);
    }
    const button = document.createElement("button");
    button.className = "button secondary table-maximize-button";
    button.type = "button";
    button.dataset.tableMaximize = "true";
    button.textContent = "Maximize";
    button.addEventListener("click", () => toggleTableMaximize(section));
    actions.prepend(button);
  });
}

function isCompactMenuViewport() {
  return window.matchMedia(MAIN_MENU_COMPACT_QUERY).matches;
}

function readStoredMainMenuState() {
  try {
    return window.localStorage.getItem(MAIN_MENU_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function setMainMenuCollapsed(collapsed, { persist = true } = {}) {
  if (!els.workspaceLayout) return;
  els.workspaceLayout.classList.toggle("is-menu-collapsed", collapsed);
  els.menuToggleButton?.setAttribute("aria-expanded", String(!collapsed));
  els.sidebarToggleButton?.setAttribute("aria-expanded", String(!collapsed));
  const label = collapsed ? "Buka menu utama" : "Tutup menu utama";
  if (els.menuToggleButton) els.menuToggleButton.setAttribute("aria-label", label);
  if (els.sidebarToggleButton) {
    els.sidebarToggleButton.setAttribute("aria-label", label);
    els.sidebarToggleButton.title = label;
    els.sidebarToggleButton.innerHTML = `<i data-lucide="${collapsed ? "panel-left-open" : "panel-left-close"}" aria-hidden="true"></i>`;
    window.lucide?.createIcons({ attrs: { "stroke-width": 1.8 } });
  }
  if (persist && !isCompactMenuViewport()) {
    try {
      window.localStorage.setItem(MAIN_MENU_STORAGE_KEY, String(collapsed));
    } catch {
      // The layout still works when local storage is unavailable.
    }
  }
}

function toggleMainMenu() {
  if (!els.workspaceLayout) return;
  setMainMenuCollapsed(!els.workspaceLayout.classList.contains("is-menu-collapsed"));
}

function initializeMainMenu() {
  if (!els.workspaceLayout) return;
  const media = window.matchMedia(MAIN_MENU_COMPACT_QUERY);
  setMainMenuCollapsed(media.matches || readStoredMainMenuState(), { persist: false });
  let wasCompact = media.matches;
  const syncMenuForViewport = () => {
    const compact = media.matches;
    if (compact === wasCompact) return;
    wasCompact = compact;
    setMainMenuCollapsed(compact || readStoredMainMenuState(), { persist: false });
  };
  media.addEventListener?.("change", syncMenuForViewport);
  window.addEventListener("resize", syncMenuForViewport);
}

function toggleTableMaximize(section) {
  const isActive = section.classList.contains("is-maximized");
  closeMaximizedTable();
  if (isActive) return;
  section.classList.add("is-maximized");
  document.body.classList.add("table-maximize-open");
  updateMaximizeButton(section, true);
}

function closeMaximizedTable() {
  document.querySelectorAll(".table-section.is-maximized").forEach((section) => {
    section.classList.remove("is-maximized");
    updateMaximizeButton(section, false);
  });
  document.body.classList.remove("table-maximize-open");
}

function updateMaximizeButton(section, active) {
  const button = section.querySelector("[data-table-maximize]");
  if (!button) return;
  button.textContent = active ? "Tutup Maximize" : "Maximize";
}

function switchTab(tabName) {
  if (tabName === "aktivasi-hp" && !hpController.authorized()) return;
  if (tabName?.startsWith("gpx-") && !gpxController?.authorized()) return;
  if (tabName === "kogol") tabName = "upload";
  if (tabName === "laporan" && state.profile?.role === "admin") tabName = "kogol0-detail";
  if (!tabName) return;
  if (MOBILE_MENU_TABS.has(tabName) && !state.mobileMenuUnlocked) {
    openMobileMenuLock(tabName);
    return;
  }
  if (state.activeTab === "aktivasi-hp" && tabName !== state.activeTab) hpController.reset();
  state.activeTab = tabName;
  els.tabButtons.forEach((button) => {
    const combinedMonitoringNav = button.hasAttribute("data-primary-nav")
      && ["kogol0-detail", "laporan"].includes(tabName);
    const active = (button.dataset.tab === tabName || combinedMonitoringNav)
      && (!button.dataset.uploadView || button.dataset.uploadView === state.uploadView);
    const isRepeatedSubMenu = button.classList.contains("tree-child");
    const isDashboardSubMenu = button.classList.contains("dashboard-nav-child");
    const isOverviewCard = button.classList.contains("overview-card");
    const shouldHighlight = active && !isOverviewCard
      && (!isRepeatedSubMenu || isDashboardSubMenu || button.hasAttribute("data-primary-nav") || document.activeElement === button);
    button.classList.toggle("is-active", shouldHighlight);
    button.setAttribute("aria-selected", active ? "true" : "false");
  });
  els.treeToggleButtons.forEach((button) => {
    const group = button.closest(".tree-group");
    const active = Boolean(group?.querySelector(".tree-child.is-active"));
    button.classList.toggle("is-active", active);
    if (active) group?.classList.add("is-open");
  });
  els.tabPanels.forEach((panel) => {
    panel.hidden = panel.dataset.tabPanel !== tabName;
    panel.classList.toggle("is-active", panel.dataset.tabPanel === tabName);
  });
  if (els.workspaceTabTitle) els.workspaceTabTitle.textContent = tabTitle(tabName);
  if (tabName.startsWith("gpx-")) gpxController.open(tabName);
  if (tabName === "upload") renderUploadView();
  if (tabName === "comparison") renderComparisonMonitoring();
  if (tabName === "lpb") renderLpbMonitoring();
  if (tabName === "lpb-overview") renderLpbOverview();
  if (tabName === "premium") {
    resetPremiumMonitoringFilters();
    loadPremiumAdminData();
  }
  if (tabName === "receipt-history") receiptHistoryController.load();
  if (tabName === "overview") {
    debtPerformanceController.load({ silent: true });
    kogolDashboardController.load({ silent: true });
  }
  if (tabName === "upload") {
    renderKogolDashboardControls();
    kogolDashboardController.setMonth(state.kogolDashboard.selectedMonth);
  }
  if (tabName === "aktivasi-hp") hpController.open();
  if (tabName === "sync-status") {
    loadSyncStatus();
    loadAppRelease();
  }
  updateHeaderActions();
}

async function openCurrentKogol0Detail({ showDashboardBack = false } = {}) {
  if (state.profile?.role !== "admin") return;
  const month = state.kogolDashboard.selectedMonth;
  let summary = window.SimontokKogolDashboard.buildSummary(kogolSnapshotCache.rows, month)
    .find((item) => item.key === "KOGOL_0");
  if (!summary?.closing) {
    await kogolDashboardController.load({ silent: true, force: true });
    summary = window.SimontokKogolDashboard.buildSummary(kogolSnapshotCache.rows, month)
      .find((item) => item.key === "KOGOL_0");
  }
  await kogol0DetailController.open(summary, { showDashboardBack });
}

function openMobileMenuLock(pendingTab = "") {
  if (!els.mobileMenuLockModal || !els.mobileMenuPasswordInput) return;
  if (state.profile?.role !== "admin") {
    alert("Menu Aplikasi Mobile hanya dapat dibuka oleh admin.");
    return;
  }
  state.mobileMenuPendingTab = MOBILE_MENU_TABS.has(pendingTab) ? pendingTab : "";
  if (els.mobileMenuLockStatus) els.mobileMenuLockStatus.textContent = "";
  els.mobileMenuPasswordInput.value = "";
  els.mobileMenuLockModal.hidden = false;
  document.body.classList.add("mobile-menu-lock-open");
  requestAnimationFrame(() => els.mobileMenuPasswordInput?.focus());
}

function closeMobileMenuLock() {
  if (!els.mobileMenuLockModal) return;
  els.mobileMenuLockModal.hidden = true;
  document.body.classList.remove("mobile-menu-lock-open");
  state.mobileMenuPendingTab = "";
  if (els.mobileMenuPasswordInput) els.mobileMenuPasswordInput.value = "";
  if (els.mobileMenuLockStatus) els.mobileMenuLockStatus.textContent = "";
  els.mobileMenuToggle?.focus();
}

async function verifyMobileMenuPassword(event) {
  event.preventDefault();
  const password = els.mobileMenuPasswordInput?.value || "";
  if (!password) {
    if (els.mobileMenuLockStatus) els.mobileMenuLockStatus.textContent = "Masukkan password menu.";
    els.mobileMenuPasswordInput?.focus();
    return;
  }

  const pendingTab = state.mobileMenuPendingTab;
  if (els.confirmMobileMenuLockButton) {
    els.confirmMobileMenuLockButton.disabled = true;
    els.confirmMobileMenuLockButton.classList.add("is-loading");
  }
  if (els.mobileMenuPasswordInput) els.mobileMenuPasswordInput.disabled = true;
  if (els.mobileMenuLockStatus) els.mobileMenuLockStatus.textContent = "Memeriksa password...";

  try {
    const digest = await hashMobileMenuPassword(password);
    if (digest !== MOBILE_MENU_PASSWORD_DIGEST) throw new Error("INVALID_MOBILE_MENU_PASSWORD");
    state.mobileMenuUnlocked = true;
    updateMobileMenuLockUi();
    closeMobileMenuLock();
    els.mobileMenuGroup?.classList.add("is-open");
    els.mobileMenuToggle?.setAttribute("aria-expanded", "true");
    if (pendingTab) switchTab(pendingTab);
  } catch (error) {
    if (els.mobileMenuLockStatus) els.mobileMenuLockStatus.textContent = "Password salah. Coba lagi.";
    if (els.mobileMenuPasswordInput) {
      els.mobileMenuPasswordInput.value = "";
      els.mobileMenuPasswordInput.focus();
    }
  } finally {
    if (els.confirmMobileMenuLockButton) {
      els.confirmMobileMenuLockButton.disabled = false;
      els.confirmMobileMenuLockButton.classList.remove("is-loading");
    }
    if (els.mobileMenuPasswordInput) els.mobileMenuPasswordInput.disabled = false;
  }
}

async function hashMobileMenuPassword(value) {
  const bytes = new TextEncoder().encode(String(value || ""));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function updateMobileMenuLockUi() {
  const unlocked = Boolean(state.mobileMenuUnlocked);
  els.mobileMenuGroup?.classList.toggle("is-locked", !unlocked);
  if (els.mobileMenuLockIndicator) els.mobileMenuLockIndicator.hidden = unlocked;
  els.mobileMenuToggle?.setAttribute("aria-haspopup", unlocked ? "false" : "dialog");
}

function resetMobileMenuLock() {
  hpController.reset();
  state.mobileMenuUnlocked = false;
  state.mobileMenuPendingTab = "";
  els.mobileMenuGroup?.classList.remove("is-open");
  els.mobileMenuToggle?.setAttribute("aria-expanded", "false");
  updateMobileMenuLockUi();
  if (els.mobileMenuLockModal && !els.mobileMenuLockModal.hidden) closeMobileMenuLock();
}

function setUploadView(viewName) {
  state.uploadView = viewName === "stand-meter" ? "stand-meter" : "database";
}

function renderUploadView() {
  const standView = state.uploadView === "stand-meter";
  els.uploadPanels.forEach((panel) => {
    panel.hidden = panel.dataset.uploadPanel !== state.uploadView
      || (panel === els.standUploadPanel && state.profile?.role === "petugas");
  });
  if (els.uploadPanelTitle) {
    els.uploadPanelTitle.textContent = standView ? "UPLOAD STAND" : "UPLOAD DATABASE";
  }
  if (els.uploadPanelDescription) {
    els.uploadPanelDescription.textContent = standView
      ? "Upload file Excel dengan susunan kolom IDPEL dan STAND."
      : "Silahkan Upload Data Exel Anda Sesuai Format yang berlaku.";
  }
}

function tabTitle(tabName) {
  const titles = {
    overview: "Dashboard Tunggakan",
    "lpb-overview": "Dashboard LPB",
    "gpx-master": "Master Koordinat",
    "gpx-convert": "Convert GPX",
    "kogol0-detail": "Monitoring Kogol 0",
    upload: state.uploadView === "stand-meter" ? "Upload Stand" : "Upload Data",
    laporan: "Monitoring Kogol 0",
    "pelunasan-harian": "Upload Saldo Harian",
    kogol: "Dashboard Kogol",
    comparison: "Perbandingan Saldo Dengan Bulan Lalu",
    lpb: "Monitoring LPB",
    "saldo-rata": "Saldo Akhir Rata Rata",
    online: "Online & Sinkron",
    invoice: "Cetak Invoice",
    "sync-status": "Status Sinkron Petugas",
    "aktivasi-hp": "Aktivasi HP",
    premium: "Premium",
    "receipt-history": "Riwayat Cetak",
  };
  return titles[tabName] || "Overview";
}

function loadInvoiceCustomer() {
  const idpel = normalizeId(els.invoiceIdpel?.value);
  if (!idpel) {
    setInvoiceStatus("Isi ID Pelanggan terlebih dahulu.");
    return;
  }
  const customer = findInvoiceCustomer(idpel);
  if (!customer) {
    setInvoiceStatus(`IDPEL ${idpel} belum ditemukan di data upload. Silakan isi manual.`);
    renderInvoicePreview();
    return;
  }
  if (els.invoiceNama) els.invoiceNama.value = customer.nama || "";
  if (els.invoiceAlamat) els.invoiceAlamat.value = customer.alamat || "";
  if (els.invoiceTarif) els.invoiceTarif.value = customer.tarif || "";
  if (els.invoiceDaya) els.invoiceDaya.value = customer.daya || "";
  if (els.invoiceKodeKedudukan) {
    els.invoiceKodeKedudukan.value = formatInvoiceKodeKedudukan(customer.kolok, customer.koked);
  }
  if (els.invoiceTagihan) els.invoiceTagihan.value = customer.rptag ? formatIntegerInput(customer.rptag) : "0";
  if (els.invoiceTerlambat) els.invoiceTerlambat.value = customer.rpbk ? formatIntegerInput(customer.rpbk) : "0";
  setInvoiceStatus(`Data IDPEL ${idpel} berhasil dimuat ke invoice.`);
  renderInvoicePreview();
}

function findInvoiceCustomer(idpel) {
  const key = normalizeId(idpel);
  const saldo = [...state.akhir, ...state.awal].find((row) => normalizeId(row.idpel) === key);
  const dil = state.dil.find((row) => normalizeId(row.idpel) === key);
  if (!saldo && !dil) return null;
  return {
    idpel: key,
    nama: saldo?.nama || dil?.nama || "",
    alamat: saldo?.alamat || "",
    tarif: saldo?.tarif || "",
    daya: saldo?.daya || "",
    koked: saldo?.koked || dil?.koked || "",
    kolok: saldo?.kolok || dil?.kolok || "",
    rptag: Number(saldo?.rptag || 0),
    rpbk: Number(saldo?.rpbk || 0),
  };
}

function renderInvoicePreview() {
  if (!els.invoicePrintArea) return;
  const invoices = getInvoicesForPreview();
  if (!invoices.length) {
    els.invoicePrintArea.innerHTML = `<div class="invoice-empty-preview">Pilih pelanggan yang akan dicetak.</div>`;
    return;
  }
  const sheets = [];
  for (let index = 0; index < invoices.length; index += 2) {
    const first = invoices[index];
    const second = invoices[index + 1];
    sheets.push(`
      <section class="invoice-sheet">
        ${buildInvoiceHtml(first)}
        ${second ? buildInvoiceHtml(second) : '<div class="invoice-document invoice-document-empty" aria-hidden="true"></div>'}
      </section>
    `);
  }
  els.invoicePrintArea.innerHTML = sheets.join("");
}

function readInvoiceForm() {
  const tagihan = parseFlexibleRupiah(els.invoiceTagihan?.value || 0);
  const terlambat = parseFlexibleRupiah(els.invoiceTerlambat?.value || 0);
  const admin = parseFlexibleRupiah(els.invoiceAdminFee?.value || 0);
  return {
    idpel: cleanText(els.invoiceIdpel?.value || ""),
    nama: cleanText(els.invoiceNama?.value || ""),
    kodeKedudukan: cleanText(els.invoiceKodeKedudukan?.value || ""),
    alamat: cleanText(els.invoiceAlamat?.value || ""),
    tarif: cleanText(els.invoiceTarif?.value || ""),
    daya: cleanText(els.invoiceDaya?.value || ""),
    rekening: cleanText(els.invoiceRekening?.value || formatInvoiceMonth(new Date())).toUpperCase(),
    kota: cleanText(els.invoiceKota?.value || "Sabak"),
    tagihan,
    terlambat,
    admin,
    total: tagihan + terlambat + admin,
    manager: cleanText(els.invoiceManager?.value || "MARWAN MASALAN").toUpperCase(),
  };
}

function getInvoicesForPreview() {
  if (state.invoiceMode === "single") return [readInvoiceForm()];
  const admin = parseFlexibleRupiah(els.invoiceAdminFee?.value || 0);
  const shared = {
    rekening: cleanText(els.invoiceRekening?.value || formatInvoiceMonth(new Date())).toUpperCase(),
    kota: cleanText(els.invoiceKota?.value || "Sabak"),
    manager: cleanText(els.invoiceManager?.value || "MARWAN MASALAN").toUpperCase(),
    admin,
  };
  const customers = getInvoiceCustomers();
  return customers
    .filter((customer) => state.selectedInvoiceIds.has(customer.idpel))
    .map((customer) => ({
      ...customer,
      kodeKedudukan: formatInvoiceKodeKedudukan(customer.kolok, customer.koked),
      tagihan: customer.rptag,
      terlambat: customer.rpbk,
      total: customer.rptag + customer.rpbk + admin,
      ...shared,
    }));
}

function buildInvoiceHtml(data) {
  const tarifDaya = [data.tarif, data.daya].filter(Boolean).join("/");
  const safe = (value) => escapeHtml(value || "");
  return `
    <article class="invoice-document">
      <header class="invoice-letterhead">
        <div>PT. PLN (PERSERO) UID S2JB</div>
        <div>UP3 JAMBI</div>
        <div>ULP SABAK</div>
      </header>
      <div class="invoice-title">AYO BAYAR LISTRIK DI AWAL BULAN</div>
      <div class="invoice-address">Kepada Yth.</div>
      <div class="invoice-data-row"><span>Nama</span><b>:</b><strong class="invoice-fit">${safe(data.nama)}</strong></div>
      <div class="invoice-data-split">
        <div class="invoice-data-row"><span>ID Pelanggan</span><b>:</b><strong>${safe(data.idpel)}</strong></div>
        <div class="invoice-data-row invoice-code-row"><span>Kode kedudukan</span><b>:</b><strong class="invoice-fit">${safe(data.kodeKedudukan)}</strong></div>
      </div>
      <div class="invoice-data-row"><span>Alamat</span><b>:</b><strong class="invoice-fit">${safe(data.alamat)}</strong></div>
      <div class="invoice-data-row"><span>Tarip / daya</span><b>:</b><strong>${safe(tarifDaya)}</strong></div>
      ${buildInvoiceMoneyHtml("Rekening", data.rekening, data.tagihan)}
      ${buildInvoiceMoneyHtml("Jumlah Biaya Keterlambatan s.d bulan", "", data.terlambat)}
      ${buildInvoiceMoneyHtml("Jumlah Tagihan ( belum termasuk biaya Administrasi )", "", data.total, true)}
      <p class="invoice-notice">Dengan ini kami informasikan tagihan listrik saudara/i sesuai dengan data di atas. Kami menghimbau agar dapat melunasi tagihan rekening listrik sebelum tanggal 20 setiap bulannya dan bila telat dari tempo yang sudah di tentukan maka akan <strong>kami lakukan pemutusan sementara dan migrasi ke KWH Prabayar.</strong> Terimakasih bagi pelanggan yang sudah tepat waktu,selamat menikmati aliran listrik. "<strong>SALAM LISTRIK UNTUK KEHIDUPAN YANG LEBIH BAIK</strong>".</p>
      <div class="invoice-lower">
        <section class="invoice-receipt">
          <div class="invoice-receipt-title">BUKTI PENGANTARAN</div>
          ${buildInvoiceReceiptLine("Nama Penerima")}
          ${buildInvoiceReceiptLine("No. HP Pelanggan")}
          ${buildInvoiceReceiptLine("Komitmen Bayar")}
          ${buildInvoiceReceiptLine("Tanda Tangan")}
        </section>
        <section class="invoice-signature">
          <div><span>${safe(data.kota)},</span><span>${safe(formatInvoicePeriodForSignature(data.rekening))}</span></div>
          <div>Manager</div>
          <strong>${safe(data.manager)}</strong>
        </section>
      </div>
      <footer class="invoice-footer">"ABAIKAN PEMBERITAHUAN INI JIKA SUDAH MEMBAYAR TAGIHAN"</footer>
    </article>
  `;
}

function formatInvoiceKodeKedudukan(kolok, koked) {
  return `${cleanText(kolok || "")}${cleanText(koked || "")}`;
}

function buildInvoiceMoneyHtml(label, value, amount, total = false) {
  return `
    <div class="invoice-money-row${value ? " invoice-money-account" : ""}${total ? " invoice-money-total" : ""}">
      <div class="invoice-money-label"><span>${escapeHtml(label)}</span><b>:</b>${value ? `<strong>${escapeHtml(value)}</strong>` : ""}</div>
      <div class="invoice-money-value"><span>Rp :</span><strong>${formatInvoiceMoney(amount)}</strong></div>
    </div>
  `;
}

function buildInvoiceReceiptLine(label) {
  return `<div class="invoice-receipt-line"><span>${escapeHtml(label)}</span><b>:</b><i></i></div>`;
}

function formatInvoicePeriodForSignature(value) {
  return String(value || "")
    .toLocaleLowerCase("id-ID")
    .replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

function formatInvoiceMoney(value) {
  return formatNumber(Math.round(Number(value || 0)));
}

function formatInvoiceMonth(value) {
  return new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
  }).format(value).toUpperCase();
}

function setInvoiceMode(mode) {
  state.invoiceMode = mode === "batch" ? "batch" : "single";
  els.invoiceSingleControls.hidden = state.invoiceMode !== "single";
  els.invoiceBatchControls.hidden = state.invoiceMode !== "batch";
  els.invoiceModeButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.invoiceMode === state.invoiceMode);
  });
  if (state.invoiceMode === "batch") renderInvoiceBatchControls();
  renderInvoicePreview();
}

function getInvoiceCustomers() {
  const dilMap = new Map(state.dil.map((row) => [normalizeId(row.idpel), row]));
  const seen = new Set();
  return state.akhir
    .map((saldo) => {
      const idpel = normalizeId(saldo.idpel);
      const dil = dilMap.get(idpel) || {};
      return {
        idpel,
        nama: saldo.nama || dil.nama || "",
        alamat: saldo.alamat || "",
        tarif: saldo.tarif || "",
        daya: saldo.daya || "",
        koked: saldo.koked || dil.koked || "",
        kolok: saldo.kolok || dil.kolok || "TANPA KOLOK",
        petugas: cleanText(saldo.petugas || dil.petugas || "TANPA PETUGAS").toUpperCase(),
        rptag: Number(saldo.rptag || 0),
        rpbk: Number(saldo.rpbk || 0),
      };
    })
    .filter((customer) => customer.idpel && !seen.has(customer.idpel) && seen.add(customer.idpel))
    .sort((a, b) => compareInvoiceText(a.petugas, b.petugas) || compareInvoiceCustomerAsApk(a, b));
}

function renderInvoiceBatchControls() {
  const customers = getInvoiceCustomers();
  const validIds = new Set(customers.map((customer) => customer.idpel));
  state.selectedInvoiceIds = new Set([...state.selectedInvoiceIds].filter((idpel) => validIds.has(idpel)));
  renderInvoiceCustomerList();
}

function compareInvoiceCustomerAsApk(first, second) {
  const kolokCompare = compareInvoiceText(first.kolok, second.kolok);
  if (kolokCompare !== 0) return kolokCompare;
  const firstKoked = String(first.koked || "").trim();
  const secondKoked = String(second.koked || "").trim();
  const firstIsNumber = /^[+-]?\d+$/.test(firstKoked);
  const secondIsNumber = /^[+-]?\d+$/.test(secondKoked);
  if (firstIsNumber && secondIsNumber) {
    const numberCompare = Number(firstKoked) - Number(secondKoked);
    if (numberCompare !== 0) return numberCompare;
  } else {
    const textCompare = compareInvoiceText(firstKoked, secondKoked);
    if (textCompare !== 0) return textCompare;
  }
  return compareInvoiceText(first.idpel, second.idpel);
}

function compareInvoiceText(first, second) {
  const a = String(first || "").toUpperCase();
  const b = String(second || "").toUpperCase();
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function renderInvoiceCustomerList() {
  if (!els.invoiceCustomerList) return;
  const customers = getInvoiceCustomers();
  const byPetugas = new Map();
  customers.forEach((customer) => {
    if (!byPetugas.has(customer.petugas)) byPetugas.set(customer.petugas, []);
    byPetugas.get(customer.petugas).push(customer);
  });
  els.invoiceCustomerList.innerHTML = customers.length
    ? [...byPetugas.entries()].map(([petugas, petugasRows], petugasIndex) => {
        const byKolok = new Map();
        petugasRows.forEach((customer) => {
          if (!byKolok.has(customer.kolok)) byKolok.set(customer.kolok, []);
          byKolok.get(customer.kolok).push(customer);
        });
        const petugasChecked = petugasRows.every((customer) => state.selectedInvoiceIds.has(customer.idpel));
        return `
          <details class="invoice-petugas-group"${petugasIndex === 0 ? " open" : ""}>
            <summary><span>${escapeHtml(petugas)}</span><b>${formatNumber(petugasRows.length)} pelanggan</b></summary>
            <label class="invoice-group-select">
              <input type="checkbox" data-select-petugas="${escapeHtml(petugas)}"${petugasChecked ? " checked" : ""} />
              <span>Pilih semua pelanggan ${escapeHtml(petugas)}</span>
            </label>
            <div class="invoice-kolok-list">
              ${[...byKolok.entries()].map(([kolok, kolokRows]) => {
                const kolokChecked = kolokRows.every((customer) => state.selectedInvoiceIds.has(customer.idpel));
                return `
                  <details class="invoice-kolok-group">
                    <summary><span>KOLOK ${escapeHtml(kolok)}</span><b>${formatNumber(kolokRows.length)}</b></summary>
                    <label class="invoice-group-select invoice-kolok-select">
                      <input type="checkbox" data-select-kolok="${escapeHtml(kolok)}" data-petugas="${escapeHtml(petugas)}"${kolokChecked ? " checked" : ""} />
                      <span>Pilih seluruh KOLOK ${escapeHtml(kolok)}</span>
                    </label>
                    ${kolokRows.map((customer) => renderInvoiceCustomerOption(customer)).join("")}
                  </details>
                `;
              }).join("")}
            </div>
          </details>
        `;
      }).join("")
    : `<p class="invoice-list-empty">Tidak ada pelanggan pada KOLOK ini.</p>`;
  updateInvoiceBatchSummary();
}

function renderInvoiceCustomerOption(customer) {
  return `
    <label class="invoice-customer-option">
      <input type="checkbox" data-customer-id value="${escapeHtml(customer.idpel)}"${state.selectedInvoiceIds.has(customer.idpel) ? " checked" : ""} />
      <span><strong>${escapeHtml(customer.idpel)}</strong><small>${escapeHtml(customer.nama || "Tanpa nama")} · KOKED ${escapeHtml(customer.koked || "-")}</small></span>
      <b>${escapeHtml(formatRupiah(customer.rptag + customer.rpbk))}</b>
    </label>
  `;
}

function handleInvoiceCustomerSelection(event) {
  const checkbox = event.target.closest('input[type="checkbox"]');
  if (!checkbox) return;
  const customers = getInvoiceCustomers();
  let affected = [];
  if (checkbox.dataset.selectPetugas) {
    affected = customers.filter((customer) => customer.petugas === checkbox.dataset.selectPetugas);
  } else if (checkbox.dataset.selectKolok) {
    affected = customers.filter((customer) => (
      customer.petugas === checkbox.dataset.petugas && customer.kolok === checkbox.dataset.selectKolok
    ));
  } else if (checkbox.dataset.customerId !== undefined) {
    affected = customers.filter((customer) => customer.idpel === checkbox.value);
  }
  affected.forEach((customer) => {
    if (checkbox.checked) state.selectedInvoiceIds.add(customer.idpel);
    else state.selectedInvoiceIds.delete(customer.idpel);
  });
  if (checkbox.dataset.selectPetugas || checkbox.dataset.selectKolok) renderInvoiceCustomerList();
  updateInvoiceBatchSummary();
  renderInvoicePreview();
}

function selectAllVisibleInvoiceCustomers() {
  getInvoiceCustomers().forEach((customer) => state.selectedInvoiceIds.add(customer.idpel));
  renderInvoiceCustomerList();
  renderInvoicePreview();
}

function clearInvoiceCustomerSelection() {
  state.selectedInvoiceIds.clear();
  renderInvoiceCustomerList();
  renderInvoicePreview();
}

function updateInvoiceBatchSummary() {
  if (!els.invoiceBatchSummary) return;
  const admin = parseFlexibleRupiah(els.invoiceAdminFee?.value || 0);
  const selected = getInvoiceCustomers().filter((customer) => state.selectedInvoiceIds.has(customer.idpel));
  const total = selected.reduce((sum, customer) => sum + customer.rptag + customer.rpbk + admin, 0);
  els.invoiceBatchSummary.textContent = selected.length
    ? `${formatNumber(selected.length)} pelanggan dipilih · Total ${formatRupiah(total)}`
    : "Belum ada pelanggan dipilih.";
}

function printInvoice() {
  renderInvoicePreview();
  if (state.invoiceMode === "batch" && !state.selectedInvoiceIds.size) {
    setInvoiceStatus("Pilih minimal satu pelanggan untuk dicetak.");
    return;
  }
  document.body.classList.add("invoice-printing");
  window.setTimeout(() => window.print(), 100);
  window.setTimeout(() => document.body.classList.remove("invoice-printing"), 1200);
}

function setInvoiceStatus(message) {
  if (els.invoiceStatus) els.invoiceStatus.textContent = message;
}

async function hydrate() {
  const saved = await getStoredData();
  storedCloudStamp = saved.cloudStamp || null;
  state.dil = saved.dil || [];
  state.awal = saved.awal || [];
  state.akhir = saved.akhir || [];
  state.struk = saved.struk || [];
  state.uploadMeta = normalizeUploadMeta(saved.uploadMeta);
  state.saldoAkhirRataRata = normalizeSaldoAverageState(saved.saldoAkhirRataRata);
  state.dailyPelunasan = normalizeDailyPelunasanState(saved.dailyPelunasan);
  state.kogolDashboard = normalizeKogolDashboardState(saved.kogolDashboard);
  state.comparisonMonitoring = normalizeComparisonMonitoringState(saved.comparisonMonitoring);
  state.lpbMonitoring = normalizeLpbMonitoringState(saved.lpbMonitoring);
  updateFileStatuses();
  renderSaldoAverage();
  syncDailyPelunasanControls();
  renderKogolDashboardControls();
  renderDailyPelunasanTable();
  renderComparisonMonitoring();
  renderLpbMonitoring();
  if (state.invoiceMode === "batch") renderInvoiceBatchControls();
  renderInvoicePreview();
}

function initSupabase() {
  const config = window.MONITORING_SUPABASE || {};
  if (!config.url || !config.anonKey || !window.supabase?.createClient) {
    setOnlineStatus("Supabase belum dikonfigurasi. Isi supabase-config.js untuk mode online.");
    return;
  }

  state.supabaseClient = window.supabase.createClient(config.url, config.anonKey);
  setOnlineStatus("Supabase siap. Silakan login untuk sinkronisasi online.");
}

function openOnlinePanel() {
  els.onlinePanel.hidden = false;
  els.onlinePanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function hydrateSession() {
  if (!state.supabaseClient) {
    updateOnlineUi();
    return;
  }

  try {
    const { data } = await state.supabaseClient.auth.getSession();
    state.user = data.session?.user || null;
  } catch (error) {
    setOnlineStatus(`Gagal memulihkan session: ${describeLoginError(error)}`);
    state.user = null;
  }
  if (state.user) await loadProfile();
  if (redirectReceiptOperator()) return;
  updateOnlineUi();
}

function redirectReceiptOperator() {
  if (state.profile?.role !== "receipt_operator") return false;
  window.location.replace("./cetak-struk.html");
  return true;
}

async function loginOnline(source = "panel") {
  if (!state.supabaseClient) {
    const message = "Supabase belum dikonfigurasi. Isi supabase-config.js terlebih dahulu.";
    setGateStatus(message);
    alert(message);
    return;
  }

  const fields = source === "gate"
    ? { emailInput: els.gateEmailInput, passwordInput: els.gatePasswordInput }
    : { emailInput: els.emailInput, passwordInput: els.passwordInput };
  const email = fields.emailInput?.value.trim() || "";
  const password = fields.passwordInput?.value || "";
  if (!email || !password) {
    const message = "Isi email dan password.";
    setGateStatus(message);
    alert(message);
    return;
  }

  setOnlineStatus("Login...");
  setGateStatus("Login...");
  let loginData = null;
  let loginError = null;
  try {
    const { data, error } = await state.supabaseClient.auth.signInWithPassword({ email, password });
    loginData = data;
    loginError = error;
  } catch (error) {
    loginError = error;
  }

  if (loginError) {
    const sessionUser = await getCurrentSessionUser();
    if (sessionUser) {
      state.user = sessionUser;
      await loadProfile();
      if (redirectReceiptOperator()) return;
      updateOnlineUi();
      setOnlineStatus(`Sudah login sebagai ${state.user.email}. Tidak perlu login ulang.`);
      setGateStatus("");
      return;
    }
    const fallback = await loginOnlineViaRest(email, password);
    if (fallback.error) {
      const message = describeLoginError(fallback.error || loginError);
      setOnlineStatus(`Login gagal: ${message}`);
      setGateStatus(`Login gagal: ${message}`);
      return;
    }
    loginData = fallback.data;
  }

  state.user = loginData?.user || loginData?.session?.user || null;
  if (!state.user) {
    const message = "Login gagal: respons Supabase tidak berisi data user.";
    setOnlineStatus(message);
    setGateStatus(message);
    return;
  }
  await loadProfile();
  if (redirectReceiptOperator()) return;
  if (els.passwordInput) els.passwordInput.value = "";
  if (els.gatePasswordInput) els.gatePasswordInput.value = "";
  updateOnlineUi();
  if (state.profile?.role === "petugas") {
    await loadPetugasData();
  } else {
    await loadCloudData({ silentIfEmpty: true, automatic: true });
  }
  await debtPerformanceController.load({ silent: true });
}

async function loginOnlineViaRest(email, password) {
  const config = window.MONITORING_SUPABASE || {};
  try {
    const response = await fetch(`${config.url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: config.anonKey,
        Authorization: `Bearer ${config.anonKey}`,
      },
      body: JSON.stringify({ email, password }),
    });
    const text = await response.text();
    const payload = text ? safeJsonParse(text) : {};
    if (!response.ok) {
      return { error: payload || { message: text || `HTTP ${response.status}` } };
    }
    if (payload?.access_token && payload?.refresh_token) {
      await state.supabaseClient.auth.setSession({
        access_token: payload.access_token,
        refresh_token: payload.refresh_token,
      });
    }
    return {
      data: {
        user: payload?.user || null,
        session: payload?.access_token ? {
          access_token: payload.access_token,
          refresh_token: payload.refresh_token,
          user: payload?.user || null,
        } : null,
      },
      error: null,
    };
  } catch (error) {
    return { data: null, error };
  }
}

async function getCurrentSessionUser() {
  if (!state.supabaseClient) return null;
  try {
    const { data } = await state.supabaseClient.auth.getSession();
    return data?.session?.user || null;
  } catch {
    return state.user || null;
  }
}

function safeJsonParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function describeLoginError(error) {
  if (!error) return "Tidak ada detail error dari Supabase.";
  if (typeof error === "string") return error;
  const message = error.message || error.error_description || error.msg || error.error;
  if (message && /failed to fetch|networkerror|load failed/i.test(message)) {
    return "Tidak bisa menghubungi Supabase. Coba refresh halaman, cek internet, atau tunggu sebentar kalau Supabase sedang lambat.";
  }
  if (message && /upstream connect error|delayed connect error|remote connection failure|server unavailable|503/i.test(message)) {
    return "Server Supabase sedang tidak tersedia. Cek dashboard Supabase apakah project sedang paused/starting, atau tunggu beberapa menit lalu coba lagi.";
  }
  if (message) return message;
  if (error.status === 503 || error.statusCode === 503) {
    return "Server Supabase sedang tidak tersedia. Cek dashboard Supabase apakah project sedang paused/starting, atau tunggu beberapa menit lalu coba lagi.";
  }
  if (error.status || error.statusCode) return `HTTP ${error.status || error.statusCode}`;
  try {
    const json = JSON.stringify(error);
    return json && json !== "{}" ? json : "Tidak bisa menghubungi Supabase. Cek koneksi internet, URL Supabase, dan anon key.";
  } catch {
    return "Tidak bisa membaca detail error login.";
  }
}

function describeSupabaseError(error) {
  if (!error) return "Tidak ada detail error.";
  if (typeof error === "string") return error;
  const message = error.message || error.error_description || error.msg || error.error || error.details || error.hint;
  if (message) return message;
  try {
    const json = JSON.stringify(error);
    return json && json !== "{}" ? json : "Tidak ada detail error dari Supabase.";
  } catch {
    return "Tidak bisa membaca detail error Supabase.";
  }
}

async function logoutOnline() {
  if (!state.supabaseClient) return;
  await state.supabaseClient.auth.signOut();
  resetMobileMenuLock();
  state.user = null;
  state.profile = null;
  receiptHistoryController.reset();
  debtPerformanceController.reset();
  kogolDashboardController.reset();
  kogol0DetailController.reset();
  state.premiumUsers = [];
  updateOnlineUi();
  renderPremiumUsers();
  recompute();
}

async function loadProfile() {
  if (!state.supabaseClient || !state.user) return;

  let data = null;
  let error = null;
  try {
    const result = await state.supabaseClient
      .from("monitoring_profiles")
      .select("role, petugas, email, premium_package, premium_active_until")
      .eq("user_id", state.user.id)
      .maybeSingle();
    data = result.data;
    error = result.error;
  } catch (caughtError) {
    error = caughtError;
  }

  if (error) {
    state.profile = makeFallbackAdminProfile();
    setOnlineStatus(`Profil admin tidak terbaca, akses admin sementara aktif. Detail: ${describeSupabaseError(error)}`);
    return;
  }

  if (!data) {
    const operatorResult = await state.supabaseClient
      .from("monitoring_receipt_operators")
      .select("user_id,email")
      .eq("user_id", state.user.id)
      .maybeSingle();
    if (!operatorResult.error && operatorResult.data) {
      state.profile = { role: "receipt_operator", email: operatorResult.data.email, petugas: "" };
      return;
    }
  }
  state.profile = data || makeFallbackAdminProfile();
}

function makeFallbackAdminProfile() {
  return {
    role: "admin",
    petugas: "",
    email: state.user?.email || "",
    premium_package: null,
    premium_active_until: null,
    fallback: true,
  };
}

function cloudCacheScope() {
  const project = window.MONITORING_SUPABASE?.url;
  if (!project || !state.user?.id || state.profile?.role !== "admin" || state.profile.fallback) return null;
  return JSON.stringify([project, CLOUD_STATE_ID, state.user.id]);
}

async function readCloudState(automatic, scope) {
  const select = (fields) => state.supabaseClient
    .from("monitoring_app_state")
    .select(fields)
    .eq("id", CLOUD_STATE_ID)
    .order("updated_at", { ascending: false })
    .limit(1);

  const stamp = storedCloudStamp;
  if (automatic && scope && stamp?.scope === scope && stamp.updatedAt) {
    try {
      const { data, error } = await select("updated_at");
      if (!error && data?.[0]?.updated_at === stamp.updatedAt) {
        // Another tab may have saved a local draft since this tab opened.
        const saved = await getStoredData();
        if (storedCloudStamp === stamp && cloudCacheScope() === scope &&
            saved.cloudStamp?.scope === scope && saved.cloudStamp.updatedAt === stamp.updatedAt) {
          return { data: [{ payload: saved, updated_at: stamp.updatedAt }], fromCache: true };
        }
      }
    } catch {
      // A failed version check must not suppress the normal request or REST fallback.
    }
  }
  return select("payload, updated_at");
}

async function loadCloudData(options = {}) {
  if (!ensureOnlineReady()) return;
  if (state.profile?.role === "petugas") {
    await loadPetugasData();
    return;
  }

  startProgress(options.automatic ? "Memuat Data Online" : "Ambil Data Online", "Mengambil data dari Supabase...");
  setOnlineStatus("Mengambil data online...");
  const scope = cloudCacheScope();
  const { data, error, fromCache } = await readCloudState(options.automatic, scope);
  if (scope && scope !== cloudCacheScope()) return;

  let row = normalizeCloudStateRow(data) || recoverCloudStateRow(error);
  if (error) {
    if (!row) {
      updateProgress(35, "Mencoba jalur cadangan data online...");
      const fallback = await fetchCloudStateViaRest();
      row = fallback.row;
      if (!row) {
        const message = describeSupabaseError(fallback.error || error);
        failProgress(`Gagal ambil data online: ${message}`);
        setOnlineStatus(`Gagal ambil data online: ${message}`);
        return;
      }
    }
    setOnlineStatus("Data online terbaca dari respons Supabase cadangan.");
  }

  if (!row?.payload) {
    finishProgress(options.silentIfEmpty ? "Login berhasil. Belum ada data online." : "Belum ada data online.");
    setOnlineStatus(options.silentIfEmpty ? "Login berhasil. Belum ada data online." : "Belum ada data online.");
    recompute();
    return;
  }

  updateProgress(45, "Memuat DIL, saldo, dan stand meter...");
  let payload;
  try {
    payload = await decodeCloudPayload(row.payload);
  } catch (error) {
    failProgress(`Gagal membaca data online: ${error.message}`);
    setOnlineStatus(`Gagal membaca data online: ${error.message}`);
    return;
  }
  if (scope && scope !== cloudCacheScope()) return;
  const lightweightMode = payload.storageMode === "lightweight";
  if (!lightweightMode) {
    state.dil = payload.dil || [];
    state.awal = payload.awal || [];
    state.akhir = payload.akhir || [];
    state.struk = payload.struk || [];
  }
  state.uploadMeta = normalizeUploadMeta(payload.uploadMeta);
  state.saldoAkhirRataRata = normalizeSaldoAverageState(payload.saldoAkhirRataRata);
  state.kogolDashboard = normalizeKogolDashboardState(payload.kogolDashboard);
  state.lpbMonitoring = normalizeLpbMonitoringState(payload.lpbMonitoring);
  if (!lightweightMode) {
    state.dailyPelunasan = normalizeDailyPelunasanState(payload.dailyPelunasan);
    state.comparisonMonitoring = normalizeComparisonMonitoringState(payload.comparisonMonitoring);
  }
  if (!fromCache) {
    updateProgress(70, "Menyimpan data ke browser...");
    const cacheable = !error && !lightweightMode && scope && scope === cloudCacheScope() && row.updated_at;
    await saveStoredData(cacheable ? { scope, updatedAt: row.updated_at } : null);
  }
  updateProgress(85, "Menghitung ulang laporan...");
  recompute();
  renderSaldoAverage();
  syncDailyPelunasanControls();
  renderKogolDashboardControls();
  syncDailyUndoButton();
  renderDailyPelunasanTable();
  renderComparisonMonitoring();
  renderLpbMonitoring();
  const loadMessage = lightweightMode
    ? `Data online ringan dimuat. DIL/saldo besar tetap memakai data lokal browser. Update terakhir: ${formatDateTime(row.updated_at)}.`
    : `Data online dimuat. Update terakhir: ${formatDateTime(row.updated_at)}.`;
  finishProgress(loadMessage);
  setOnlineStatus(loadMessage);
}

function normalizeCloudStateRow(data) {
  if (Array.isArray(data)) return data.find((row) => row?.payload) || data[0] || null;
  return data || null;
}

async function fetchCloudStateViaRest() {
  const config = window.MONITORING_SUPABASE || {};
  try {
    const { data: sessionData } = await state.supabaseClient.auth.getSession();
    const token = sessionData?.session?.access_token || config.anonKey;
    const url = `${config.url}/rest/v1/monitoring_app_state?select=payload,updated_at&id=eq.${encodeURIComponent(CLOUD_STATE_ID)}&order=updated_at.desc&limit=1`;
    const response = await fetch(url, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${token}`,
      },
    });
    const text = await response.text();
    const payload = text ? safeJsonParse(text) : [];
    if (!response.ok) {
      return { row: null, error: payload || { message: text || `HTTP ${response.status}` } };
    }
    return { row: normalizeCloudStateRow(payload), error: null };
  } catch (error) {
    return { row: null, error };
  }
}

function recoverCloudStateRow(error) {
  const parsed = parseJsonFromError(error);
  if (Array.isArray(parsed)) return parsed.find((row) => row?.payload) || null;
  if (parsed?.payload) return parsed;
  if (parsed?.data && Array.isArray(parsed.data)) return parsed.data.find((row) => row?.payload) || null;
  return null;
}

function parseJsonFromError(error) {
  const candidates = [
    error?.message,
    error?.details,
    error?.hint,
    typeof error === "string" ? error : "",
  ].filter(Boolean);

  for (const candidate of candidates) {
    const text = String(candidate).trim();
    const jsonStart = Math.min(
      ...[text.indexOf("["), text.indexOf("{")].filter((index) => index >= 0)
    );
    if (!Number.isFinite(jsonStart)) continue;
    const parsed = safeJsonParse(text.slice(jsonStart));
    if (parsed && !parsed.message) return parsed;
  }
  return null;
}

async function loadPetugasData() {
  if (!ensureOnlineReady()) return;

  setOnlineStatus("Mengambil data tunggakan petugas...");
  const { data, error } = await state.supabaseClient
    .from("monitoring_remaining_customers")
    .select("petugas,idpel,nama,tarif,daya,alamat,lembar,kolok,koked,rptag")
    .eq("report_id", CLOUD_STATE_ID)
    .order("kolok", { ascending: true })
    .order("koked", { ascending: true });

  if (error) {
    setOnlineStatus(`Gagal ambil data petugas: ${error.message}`);
    return;
  }

  renderPetugasRows(data || []);
  setOnlineStatus(`${formatNumber((data || []).length)} pelanggan tersisa dimuat untuk ${state.profile?.petugas || "petugas ini"}.`);
}

async function loadPremiumUsers() {
  if (!state.supabaseClient || !state.user || state.profile?.role !== "admin") {
    state.premiumUsers = [];
    renderPremiumUsers();
    return;
  }

  if (els.premiumMonitoringStatus) els.premiumMonitoringStatus.textContent = "Memuat pengguna premium...";
  const { data, error } = await state.supabaseClient.rpc("admin_list_premium_users");

  if (error) {
    if (els.premiumMonitoringStatus) {
      els.premiumMonitoringStatus.textContent = `Gagal memuat data: ${error.message}. Pastikan migrasi premium admin sudah dijalankan.`;
    }
    state.premiumUsers = [];
    renderPremiumUsers();
    return;
  }

  state.premiumUsers = data || [];
  syncPremiumUserOptions();
  renderPremiumUsers();
}

function initializePremiumPaymentMonth() {
  if (!els.premiumPaymentMonth) return;
  els.premiumPaymentMonth.value = formatLocalIsoDate(new Date()).slice(0, 7);
}

async function loadPremiumAdminData() {
  await Promise.all([loadPremiumUsers(), loadPremiumPayments()]);
}

function resetPremiumMonitoringFilters() {
  if (els.premiumSearchInput) els.premiumSearchInput.value = "";
  if (els.premiumStatusFilter) els.premiumStatusFilter.value = "all";

  const clearDelayedAutofill = () => {
    if (state.activeTab !== "premium" || !els.premiumSearchInput) return;
    if (document.activeElement === els.premiumSearchInput || !els.premiumSearchInput.value) return;
    els.premiumSearchInput.value = "";
    renderPremiumUsers();
  };

  requestAnimationFrame(clearDelayedAutofill);
  setTimeout(clearDelayedAutofill, 250);
  setTimeout(clearDelayedAutofill, 1000);
}

async function loadPremiumPayments() {
  if (!state.supabaseClient || !state.user || state.profile?.role !== "admin") {
    state.premiumPayments = [];
    renderPremiumPayments();
    return;
  }

  const selectedMonth = els.premiumPaymentMonth?.value || formatLocalIsoDate(new Date()).slice(0, 7);
  if (els.premiumPaymentStatus) els.premiumPaymentStatus.textContent = "Memuat rekap pembayaran...";
  const { data, error } = await state.supabaseClient.rpc("admin_list_premium_payments", {
    p_billing_month: `${selectedMonth}-01`,
  });

  if (error) {
    state.premiumPayments = [];
    renderPremiumPayments();
    if (els.premiumPaymentStatus) {
      els.premiumPaymentStatus.textContent = `Gagal memuat rekap: ${error.message}. Jalankan migrasi database step 18.`;
    }
    return;
  }

  state.premiumPayments = data || [];
  renderPremiumPayments();
}

function syncPremiumUserOptions() {
  if (!els.premiumUserSelect) return;
  const selected = els.premiumUserSelect.value;
  const options = state.premiumUsers.map((row) => {
    const label = `${row.petugas || row.username || row.email} (${row.username || row.email})`;
    return `<option value="${escapeHtml(row.user_id)}">${escapeHtml(label)}</option>`;
  }).join("");
  els.premiumUserSelect.innerHTML = `<option value="">Pilih pengguna</option>${options}`;
  if (state.premiumUsers.some((row) => row.user_id === selected)) els.premiumUserSelect.value = selected;
}

function renderPremiumUsers() {
  if (!els.premiumUsersTableBody) return;
  const users = state.premiumUsers || [];
  const statusCounts = users.reduce((counts, row) => {
    const status = premiumAccessStatus(row);
    counts[status] = (counts[status] || 0) + 1;
    return counts;
  }, {});
  if (els.premiumActiveCount) els.premiumActiveCount.textContent = formatNumber((statusCounts.active || 0) + (statusCounts.expiring || 0));
  if (els.premiumExpiringCount) els.premiumExpiringCount.textContent = formatNumber(statusCounts.expiring || 0);
  if (els.premiumExpiredCount) els.premiumExpiredCount.textContent = formatNumber(statusCounts.expired || 0);
  if (els.premiumInactiveCount) els.premiumInactiveCount.textContent = formatNumber(statusCounts.inactive || 0);

  const query = cleanText(els.premiumSearchInput?.value).toLowerCase();
  const filter = els.premiumStatusFilter?.value || "all";
  const filtered = users.filter((row) => {
    const haystack = `${row.petugas || ""} ${row.username || ""} ${row.email || ""}`.toLowerCase();
    const status = premiumAccessStatus(row);
    return (!query || haystack.includes(query)) && (filter === "all" || filter === status || (filter === "active" && status === "expiring"));
  });

  if (els.premiumMonitoringStatus) {
    els.premiumMonitoringStatus.textContent = `${formatNumber(filtered.length)} dari ${formatNumber(users.length)} pengguna ditampilkan.`;
  }
  if (!filtered.length) {
    els.premiumUsersTableBody.innerHTML = '<tr><td class="empty-state" colspan="7">Tidak ada pengguna yang sesuai.</td></tr>';
    return;
  }

  els.premiumUsersTableBody.innerHTML = filtered.map((row) => {
    const status = premiumAccessStatus(row);
    const remaining = Number(row.days_remaining);
    const period = row.premium_active_until
      ? `${row.premium_active_from ? formatShortDate(row.premium_active_from) : "-"}<br><strong>s.d. ${formatShortDate(row.premium_active_until)}</strong>`
      : "Belum diatur";
    const remainingText = status === "inactive"
      ? "-"
      : status === "expired"
        ? `${formatNumber(Math.abs(remaining || 0))} hari lewat`
        : `${formatNumber(Math.max(0, remaining || 0))} hari`;
    return `
      <tr>
        <td><strong>${escapeHtml(row.petugas || row.username || "-")}</strong><small>${escapeHtml(row.username || row.email || "-")}</small></td>
        <td><span class="premium-package-chip">${escapeHtml(premiumPackageLabel(row.premium_package))}</span></td>
        <td>${period}</td>
        <td>${remainingText}</td>
        <td><span class="premium-status-badge is-${status}">${premiumAccessStatusLabel(status)}</span></td>
        <td>${row.premium_device_id ? '<span class="premium-device-state is-bound">Terikat</span>' : '<span class="premium-device-state">Belum terikat</span>'}</td>
        <td>
          <div class="premium-row-actions">
            <button class="icon-button" type="button" data-premium-edit="${escapeHtml(row.user_id)}" title="Atur atau perpanjang" aria-label="Atur premium"><i data-lucide="pencil" aria-hidden="true"></i></button>
            ${row.premium_device_id ? `<button class="icon-button" type="button" data-premium-reset-device="${escapeHtml(row.user_id)}" title="Reset perangkat" aria-label="Reset perangkat"><i data-lucide="rotate-ccw" aria-hidden="true"></i></button>` : ""}
            ${status !== "inactive" ? `<button class="icon-button is-danger" type="button" data-premium-disable="${escapeHtml(row.user_id)}" title="Nonaktifkan premium" aria-label="Nonaktifkan premium"><i data-lucide="ban" aria-hidden="true"></i></button>` : ""}
          </div>
        </td>
      </tr>`;
  }).join("");
  window.lucide?.createIcons({ attrs: { "stroke-width": 1.8 } });
}

function renderPremiumPayments() {
  if (!els.premiumPaymentsTableBody) return;
  const rows = state.premiumPayments || [];
  const paidRows = rows.filter((row) => row.paid_at);
  const revenue = paidRows.reduce((total, row) => total + Number(row.amount || 0), 0);

  if (els.premiumPaymentTotalCount) els.premiumPaymentTotalCount.textContent = formatNumber(rows.length);
  if (els.premiumPaymentPaidCount) els.premiumPaymentPaidCount.textContent = formatNumber(paidRows.length);
  if (els.premiumPaymentUnpaidCount) els.premiumPaymentUnpaidCount.textContent = formatNumber(rows.length - paidRows.length);
  if (els.premiumPaymentRevenue) els.premiumPaymentRevenue.textContent = formatRupiah(revenue);
  if (els.premiumPaymentStatus) {
    const monthLabel = formatPremiumBillingMonth(els.premiumPaymentMonth?.value);
    els.premiumPaymentStatus.textContent = `${formatNumber(paidRows.length)} dari ${formatNumber(rows.length)} biller sudah membayar untuk ${monthLabel}.`;
  }

  if (!rows.length) {
    els.premiumPaymentsTableBody.innerHTML = '<tr><td class="empty-state" colspan="8">Belum ada pengguna premium yang ditagihkan pada bulan ini.</td></tr>';
    return;
  }

  els.premiumPaymentsTableBody.innerHTML = rows.map((row) => {
    const status = row.payment_status || (row.paid_at ? "paid" : "unpaid");
    const paymentDate = row.paid_at || recommendedPremiumPaymentDate(row);
    return `
      <tr data-premium-payment-user="${escapeHtml(row.user_id)}">
        <td><strong>${escapeHtml(row.petugas || row.username || "-")}</strong><small>${escapeHtml(row.username || "-")}</small></td>
        <td><span class="premium-package-chip">${escapeHtml(premiumPackageLabel(row.package_code))}</span></td>
        <td><strong>${formatRupiah(Number(row.amount || 0))}</strong></td>
        <td>${formatShortDate(row.due_start)}<small>s.d. ${formatShortDate(row.due_end)}</small></td>
        <td><input class="premium-payment-date" data-payment-date type="date" min="${escapeHtml(row.due_start || "")}" max="${premiumPaymentToday()}" value="${escapeHtml(paymentDate)}" /></td>
        <td><span class="premium-payment-badge is-${status}">${premiumPaymentStatusLabel(status)}</span></td>
        <td><input class="premium-payment-note" data-payment-note type="text" maxlength="120" value="${escapeHtml(row.payment_note || "")}" placeholder="Catatan" /></td>
        <td>
          <div class="premium-payment-actions">
            <button class="button secondary" type="button" data-premium-payment-save="${escapeHtml(row.user_id)}"><i data-lucide="save" aria-hidden="true"></i>Simpan</button>
            ${row.paid_at ? `<button class="icon-button is-danger" type="button" data-premium-payment-unpay="${escapeHtml(row.user_id)}" title="Batalkan pembayaran" aria-label="Batalkan pembayaran"><i data-lucide="undo-2" aria-hidden="true"></i></button>` : ""}
          </div>
        </td>
      </tr>`;
  }).join("");
  window.lucide?.createIcons({ attrs: { "stroke-width": 1.8 } });
}

function recommendedPremiumPaymentDate(row) {
  if (!row?.due_start || !row?.due_end) return "";
  const today = premiumPaymentToday();
  if (today < row.due_start) return row.due_start;
  return today;
}

function premiumPaymentToday() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const value = (type) => parts.find((part) => part.type === type).value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function formatPremiumBillingMonth(value) {
  if (!/^\d{4}-\d{2}$/.test(String(value || ""))) return "bulan terpilih";
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" })
    .format(new Date(`${value}-01T00:00:00`));
}

function premiumPaymentStatusLabel(status) {
  if (status === "paid") return "Sudah bayar";
  if (status === "overdue") return "Terlambat";
  return "Belum bayar";
}

function exportPremiumPaymentsExcel() {
  const rows = state.premiumPayments || [];
  if (!rows.length) {
    alert("Belum ada data pembayaran premium untuk bulan yang dipilih.");
    return;
  }
  if (!window.XLSX) {
    alert("Fitur Excel belum siap. Muat ulang halaman lalu coba kembali.");
    return;
  }

  const selectedMonth = els.premiumPaymentMonth?.value || formatLocalIsoDate(new Date()).slice(0, 7);
  const monthLabel = formatPremiumBillingMonth(selectedMonth);
  const paidRows = rows.filter((row) => row.paid_at);
  const revenue = paidRows.reduce((total, row) => total + Number(row.amount || 0), 0);
  const matrix = [
    ["REKAP PEMBAYARAN PREMIUM BILLER"],
    [`Periode: ${monthLabel}`],
    [],
    ["Total Biller", rows.length, "Sudah Bayar", paidRows.length, "Belum Bayar", rows.length - paidRows.length, "Penerimaan", revenue],
    [],
    ["No", "Petugas", "Username", "Paket", "Tagihan", "Mulai Pembayaran", "Batas Pembayaran", "Tanggal Bayar", "Status", "Catatan"],
    ...rows.map((row, index) => {
      const status = row.payment_status || (row.paid_at ? "paid" : "unpaid");
      return [
        index + 1,
        row.petugas || row.username || "-",
        row.username || "-",
        premiumPackageLabel(row.package_code),
        Number(row.amount || 0),
        excelDateValue(row.due_start),
        excelDateValue(row.due_end),
        excelDateValue(row.paid_at),
        premiumPaymentStatusLabel(status),
        row.payment_note || "",
      ];
    }),
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(matrix);
  worksheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } },
  ];
  worksheet["!cols"] = [
    { wch: 6 }, { wch: 24 }, { wch: 20 }, { wch: 24 }, { wch: 14 },
    { wch: 18 }, { wch: 18 }, { wch: 16 }, { wch: 15 }, { wch: 30 },
  ];
  worksheet["!autofilter"] = { ref: `A6:J${matrix.length}` };
  worksheet["!freeze"] = { xSplit: 0, ySplit: 6, topLeftCell: "A7", activePane: "bottomLeft", state: "frozen" };

  const currencyCells = ["H4"];
  for (let rowIndex = 7; rowIndex <= matrix.length; rowIndex += 1) currencyCells.push(`E${rowIndex}`);
  currencyCells.forEach((ref) => {
    if (worksheet[ref]) worksheet[ref].z = '"Rp" #,##0';
  });
  for (let rowIndex = 7; rowIndex <= matrix.length; rowIndex += 1) {
    ["F", "G", "H"].forEach((column) => {
      const cell = worksheet[`${column}${rowIndex}`];
      if (cell?.v instanceof Date) cell.z = "dd/mm/yyyy";
    });
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Pembayaran Premium");
  XLSX.writeFile(workbook, `rekap-pembayaran-premium-${selectedMonth}.xlsx`);
}

function excelDateValue(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return "";
  const [year, month, day] = String(value).split("-").map(Number);
  return new Date(year, month - 1, day);
}

async function handlePremiumPaymentClick(event) {
  const button = event.target.closest("button");
  if (!button) return;
  const userId = button.dataset.premiumPaymentSave || button.dataset.premiumPaymentUnpay;
  if (!userId) return;
  const rowElement = button.closest("tr");
  const payment = state.premiumPayments.find((row) => row.user_id === userId);
  if (!payment) return;

  if (button.dataset.premiumPaymentUnpay) {
    const label = payment.petugas || payment.username || "petugas ini";
    if (!confirm(`Batalkan status pembayaran ${label} untuk ${formatPremiumBillingMonth(els.premiumPaymentMonth?.value)}?`)) return;
    await savePremiumPaymentRecord(payment, null, rowElement?.querySelector("[data-payment-note]")?.value || "");
    return;
  }

  const paidAt = rowElement?.querySelector("[data-payment-date]")?.value || "";
  if (!paidAt) {
    alert("Pilih tanggal pembayaran terlebih dahulu.");
    return;
  }
  await savePremiumPaymentRecord(payment, paidAt, rowElement?.querySelector("[data-payment-note]")?.value || "");
}

async function savePremiumPaymentRecord(payment, paidAt, note) {
  if (!ensureAdmin()) return;
  const selectedMonth = els.premiumPaymentMonth?.value || formatLocalIsoDate(new Date()).slice(0, 7);
  const label = payment.petugas || payment.username || "petugas";
  if (els.premiumPaymentStatus) {
    els.premiumPaymentStatus.textContent = paidAt ? `Menyimpan pembayaran ${label}...` : `Membatalkan pembayaran ${label}...`;
  }
  const { error } = await state.supabaseClient.rpc("admin_set_premium_payment", {
    p_user_id: payment.user_id,
    p_billing_month: `${selectedMonth}-01`,
    p_paid_at: paidAt || null,
    p_note: cleanText(note),
  });
  if (error) {
    if (els.premiumPaymentStatus) els.premiumPaymentStatus.textContent = `Gagal menyimpan pembayaran: ${error.message}`;
    alert(`Gagal menyimpan pembayaran premium: ${error.message}`);
    return;
  }
  await loadPremiumPayments();
}

function premiumAccessStatus(row) {
  if (!row?.premium_package || row.premium_package === "FREE" || !row?.premium_active_until) return "inactive";
  const remaining = Number(row.days_remaining);
  if (!Number.isFinite(remaining)) {
    const today = new Date(`${formatLocalIsoDate(new Date())}T00:00:00`);
    const end = new Date(`${row.premium_active_until}T00:00:00`);
    const days = Math.floor((end - today) / 86400000);
    if (days < 0) return "expired";
    return days <= 7 ? "expiring" : "active";
  }
  if (remaining < 0) return "expired";
  return remaining <= 7 ? "expiring" : "active";
}

function premiumAccessStatusLabel(status) {
  if (status === "active") return "Aktif";
  if (status === "expiring") return "Segera berakhir";
  if (status === "expired") return "Kedaluwarsa";
  return "Belum premium";
}

function handlePremiumUserSelection() {
  const row = state.premiumUsers.find((item) => item.user_id === els.premiumUserSelect?.value);
  if (!row) {
    if (els.premiumFormHint) els.premiumFormHint.textContent = "Pilih pengguna yang akan diaktifkan.";
    return;
  }
  if (els.premiumPackageSelect) {
    els.premiumPackageSelect.value = row.premium_package === "BILLMAN_PRO" ? "BILLMAN_PRO" : "SIMONTOK_PREMIUM";
  }
  if (els.premiumStartDate) els.premiumStartDate.value = row.premium_active_from || formatLocalIsoDate(new Date());
  if (els.premiumEndDate) els.premiumEndDate.value = row.premium_active_until || addDaysDateString(new Date(), 30);
  if (els.premiumAdminNote) els.premiumAdminNote.value = row.premium_admin_note || "";
  if (els.premiumFormHint) els.premiumFormHint.textContent = `Mengatur ${row.petugas || row.username || row.email}.`;
  if (els.premiumFormStatus) els.premiumFormStatus.textContent = "Silakan periksa paket dan tanggal, lalu simpan.";
}

function resetPremiumForm() {
  els.premiumAccessForm?.reset();
  if (els.premiumStartDate) els.premiumStartDate.value = formatLocalIsoDate(new Date());
  if (els.premiumEndDate) els.premiumEndDate.value = addDaysDateString(new Date(), 30);
  if (els.premiumPackageSelect) els.premiumPackageSelect.value = "SIMONTOK_PREMIUM";
  if (els.premiumFormHint) els.premiumFormHint.textContent = "Pilih pengguna yang akan diaktifkan.";
  if (els.premiumFormStatus) els.premiumFormStatus.textContent = "Belum ada perubahan.";
}

function setPremiumDuration(days) {
  const startValue = els.premiumStartDate?.value || formatLocalIsoDate(new Date());
  const start = new Date(`${startValue}T00:00:00`);
  if (Number.isNaN(start.getTime())) return;
  if (els.premiumEndDate) els.premiumEndDate.value = addDaysDateString(start, days);
}

async function savePremiumAccess(event) {
  event.preventDefault();
  if (!ensureAdmin()) return;
  const userId = els.premiumUserSelect?.value;
  const packageCode = els.premiumPackageSelect?.value;
  const activeFrom = els.premiumStartDate?.value;
  const activeUntil = els.premiumEndDate?.value;
  if (!userId || !["SIMONTOK_PREMIUM", "BILLMAN_PRO"].includes(packageCode) || !activeFrom || !activeUntil) {
    alert("Lengkapi pengguna, paket, dan periode premium.");
    return;
  }
  if (activeUntil < activeFrom) {
    alert("Tanggal berakhir tidak boleh sebelum tanggal mulai.");
    return;
  }

  const row = state.premiumUsers.find((item) => item.user_id === userId);
  const label = row?.petugas || row?.username || "pengguna";
  if (els.premiumFormStatus) els.premiumFormStatus.textContent = `Menyimpan akses ${label}...`;
  const { error } = await state.supabaseClient.rpc("admin_set_premium_access", {
    p_user_id: userId,
    p_package: packageCode,
    p_active_from: activeFrom,
    p_active_until: activeUntil,
    p_note: cleanText(els.premiumAdminNote?.value),
  });
  if (error) {
    if (els.premiumFormStatus) els.premiumFormStatus.textContent = `Gagal menyimpan: ${error.message}`;
    alert(`Gagal menyimpan premium: ${error.message}`);
    return;
  }
  if (els.premiumFormStatus) els.premiumFormStatus.textContent = `Premium ${label} aktif sampai ${formatShortDate(activeUntil)}.`;
  await loadPremiumUsers();
}

async function handlePremiumTableClick(event) {
  const button = event.target.closest("button");
  if (!button) return;
  const editId = button.dataset.premiumEdit;
  const disableId = button.dataset.premiumDisable;
  const resetDeviceId = button.dataset.premiumResetDevice;
  if (editId) {
    els.premiumUserSelect.value = editId;
    handlePremiumUserSelection();
    els.premiumAccessForm?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (disableId) await disablePremiumAccess(disableId);
  if (resetDeviceId) await resetPremiumDevice(resetDeviceId);
}

async function disablePremiumAccess(userId) {
  if (!ensureAdmin()) return;
  const row = state.premiumUsers.find((item) => item.user_id === userId);
  const label = row?.petugas || row?.username || "pengguna ini";
  if (!confirm(`Nonaktifkan premium ${label}?`)) return;
  const { error } = await state.supabaseClient.rpc("admin_disable_premium_access", { p_user_id: userId });
  if (error) {
    alert(`Gagal menonaktifkan premium: ${error.message}`);
    return;
  }
  await loadPremiumUsers();
}

async function resetPremiumDevice(userId) {
  if (!ensureAdmin()) return;
  const row = state.premiumUsers.find((item) => item.user_id === userId);
  const label = row?.petugas || row?.username || "pengguna ini";
  if (!confirm(`Reset perangkat premium ${label}? Pengguna dapat mengikat perangkat baru saat membuka aplikasi.`)) return;
  const { error } = await state.supabaseClient.rpc("admin_reset_premium_device", { p_user_id: userId });
  if (error) {
    alert(`Gagal mereset perangkat: ${error.message}`);
    return;
  }
  await loadPremiumUsers();
}

function renderPetugasRows(rows) {
  state.petugasRows = rows;
  const totalRupiah = rows.reduce((sum, row) => sum + Number(row.rptag || 0), 0);
  if (els.metricAwal) els.metricAwal.textContent = formatNumber(rows.length);
  if (els.metricAkhir) els.metricAkhir.textContent = formatRupiah(totalRupiah);
  if (els.metricPelunasan) els.metricPelunasan.textContent = state.profile?.petugas || "-";
  if (els.metricPersen) els.metricPersen.textContent = "Petugas";

  els.tableFoot.innerHTML = rows.length ? `
    <tr>
      <td colspan="2">TOTAL</td>
      <td>${formatNumber(rows.length)}</td>
      <td colspan="5"></td>
      <td colspan="2">${formatRupiah(totalRupiah)}</td>
    </tr>
  ` : "";

  els.tableBody.innerHTML = rows.length
    ? rows.map((row, index) => `
      <tr>
        <td>${index + 1}</td>
        <td class="name-cell">${escapeHtml(row.nama || "")}</td>
        <td>${escapeHtml(row.idpel || "")}</td>
        <td>${escapeHtml(row.tarif || "")}</td>
        <td>${escapeHtml(row.daya || "")}</td>
        <td>${escapeHtml(row.lembar || "")}</td>
        <td>${escapeHtml(row.kolok || "")}</td>
        <td>${escapeHtml(row.koked || "")}</td>
        <td>${formatRupiah(row.rptag)}</td>
        <td>${escapeHtml(row.alamat || "")}</td>
      </tr>
    `).join("")
    : `<tr><td class="empty-state" colspan="10">Belum ada tunggakan untuk user ini.</td></tr>`;

  renderPetugasHeader();
  renderOverviewDashboard();
}

function renderPetugasHeader() {
  const thead = document.querySelector("#monitoringTable thead");
  thead.innerHTML = `
    <tr>
      <th>NO</th>
      <th>NAMA</th>
      <th>IDPEL</th>
      <th>TARIF</th>
      <th>DAYA</th>
      <th>LEMBAR</th>
      <th>KOLOK</th>
      <th>KOKED</th>
      <th>RPTAG</th>
      <th>ALAMAT</th>
    </tr>
  `;
}

function renderAdminHeader() {
  const thead = document.querySelector("#monitoringTable thead");
  thead.innerHTML = `
    <tr>
      <th rowspan="2">NO</th>
      <th rowspan="2">BILLER</th>
      <th colspan="2">SALDO AWAL</th>
      <th colspan="2">SALDO AKHIR</th>
      <th colspan="2">PELUNASAN TOTAL</th>
      <th colspan="2">PELUNASAN TAGIHAN (%)</th>
    </tr>
    <tr>
      <th>ID PEL</th>
      <th>RP TAGIHAN</th>
      <th>ID PEL</th>
      <th>RP TAGIHAN</th>
      <th>PEL</th>
      <th>TAGIHAN</th>
      <th>PEL</th>
      <th>TAGIHAN</th>
    </tr>
  `;
}

async function saveCloudData(options = {}) {
  if (!ensureOnlineReady()) return false;
  if (!ensureAdmin()) return false;

  const embeddedProgress = options.embeddedProgress === true;
  if (embeddedProgress) {
    updateProgress(68, "Menyimpan data utama ke Supabase...");
  } else {
    startProgress("Simpan ke Online", "Menyimpan data utama ke Supabase...");
  }
  setOnlineStatus("Menyimpan data ke online...");
  const cloudData = {
    dil: state.dil,
    awal: state.awal,
    akhir: state.akhir,
    struk: state.struk,
    uploadMeta: state.uploadMeta,
    saldoAkhirRataRata: state.saldoAkhirRataRata,
    dailyPelunasan: state.dailyPelunasan,
    kogolDashboard: state.kogolDashboard,
    comparisonMonitoring: state.comparisonMonitoring,
    lpbMonitoring: state.lpbMonitoring,
  };
  updateProgress(embeddedProgress ? 69 : 18, "Mengompres data lengkap untuk online...");
  let cloudPayload = await encodeCloudPayload(cloudData);

  let { error } = await state.supabaseClient
    .from("monitoring_app_state")
    .upsert({
      id: CLOUD_STATE_ID,
      payload: cloudPayload,
      updated_by: state.user.id,
      updated_at: new Date().toISOString(),
    });

  let stateSaveError = null;
  if (error) {
    if (isStatementTimeout(error)) {
      updateProgress(embeddedProgress ? 70 : 25, "Payload utama ditolak Supabase, menyimpan versi ringan...");
      cloudPayload = encodeLightweightCloudPayload(cloudData, error);
      const retry = await state.supabaseClient
        .from("monitoring_app_state")
        .upsert({
          id: CLOUD_STATE_ID,
          payload: cloudPayload,
          updated_by: state.user.id,
          updated_at: new Date().toISOString(),
        });
      error = retry.error;
    }

    if (error) {
      stateSaveError = error;
      setOnlineStatus(`Ringkasan online gagal disimpan, tetap mencoba publish data aplikasi: ${describeSupabaseError(error)}`);
    }
  }

  let publishResult = null;
  if (!options.skipPublish) {
    try {
      updateProgress(embeddedProgress ? 74 : 35, "Mempublish data pelanggan tersisa...");
      publishResult = await publishRemainingCustomers();
    } catch (publishError) {
      failProgress(`Gagal publish data petugas: ${publishError.message}`);
      setOnlineStatus(`Data utama tersimpan, tapi gagal publish data petugas: ${publishError.message}`);
      return false;
    }
  }

  if (options.publishReceiptMeters === true || (!options.skipPublish && options.publishReceiptMeters !== false)) {
    updateProgress(embeddedProgress ? 82 : 70, "Mempublish data stand meter struk...");
    await publishReceiptMeters();
  }

  if (!options.skipPublish || options.publishReceiptMeters === true) {
    try {
      updateProgress(embeddedProgress ? 90 : 82, "Menerbitkan paket offline cepat...");
      const offlineSnapshot = await publishOfflineSnapshot();
      if (publishResult && offlineSnapshot) publishResult.offlineSnapshot = offlineSnapshot;
    } catch (snapshotError) {
      setOnlineStatus(`Data Supabase tersimpan, tetapi snapshot R2 belum diperbarui: ${snapshotError.message}`);
    }
  }

  if (publishResult && options.notifyDebtUpdate !== false) {
    await writeDebtUpdateSignal(publishResult);
  }

  const savedMessage = stateSaveError
    ? `Data aplikasi berhasil dipublish, tapi ringkasan online gagal: ${describeSupabaseError(stateSaveError)}`
    : `Data online tersimpan: ${formatDateTime(new Date().toISOString())}.`;
  if (!embeddedProgress) finishProgress(savedMessage);
  setOnlineStatus(savedMessage);
  return true;
}

async function encodeCloudPayload(payload) {
  const basePayload = {
    schemaVersion: 2,
    savedAt: new Date().toISOString(),
    dil: payload.dil || [],
    awal: payload.awal || [],
    akhir: payload.akhir || [],
    struk: payload.struk || [],
    uploadMeta: normalizeUploadMeta(payload.uploadMeta),
    saldoAkhirRataRata: normalizeSaldoAverageState(payload.saldoAkhirRataRata),
    dailyPelunasan: normalizeDailyPelunasanState(payload.dailyPelunasan),
    comparisonMonitoring: normalizeComparisonMonitoringState(payload.comparisonMonitoring),
    lpbMonitoring: normalizeLpbMonitoringState(payload.lpbMonitoring),
  };

  if (!window.CompressionStream) return basePayload;

  try {
    const json = JSON.stringify(basePayload);
    const compressed = await compressText(json);
    return {
      schemaVersion: 2,
      encoding: "gzip-base64",
      savedAt: basePayload.savedAt,
      counts: {
        dil: basePayload.dil.length,
        awal: basePayload.awal.length,
        akhir: basePayload.akhir.length,
        struk: basePayload.struk.length,
        lpbLatest: basePayload.lpbMonitoring.latestRows.length,
      },
      data: compressed,
    };
  } catch (error) {
    console.warn("Gagal kompres payload online, memakai format biasa.", error);
    return basePayload;
  }
}

function encodeLightweightCloudPayload(payload, originalError = null) {
  return {
    schemaVersion: 3,
    storageMode: "lightweight",
    savedAt: new Date().toISOString(),
    warning: "Payload lengkap terlalu besar untuk disimpan ke monitoring_app_state. Data APK tetap dipublish ke tabel pelanggan tersisa.",
    lastError: originalError?.message || "",
    counts: {
      dil: payload.dil?.length || 0,
      awal: payload.awal?.length || 0,
      akhir: payload.akhir?.length || 0,
      struk: payload.struk?.length || 0,
    },
    uploadMeta: normalizeUploadMeta(payload.uploadMeta),
    saldoAkhirRataRata: normalizeSaldoAverageState(payload.saldoAkhirRataRata),
    dailyPelunasanMeta: summarizeDailyPelunasanState(payload.dailyPelunasan),
    comparisonMonitoringMeta: summarizeComparisonMonitoringState(payload.comparisonMonitoring),
    lpbMonitoring: normalizeLpbMonitoringState(payload.lpbMonitoring),
  };
}

function shouldUseLightweightCloudPayload(payload) {
  const rawRows = (payload.dil?.length || 0)
    + (payload.awal?.length || 0)
    + (payload.akhir?.length || 0)
    + (payload.struk?.length || 0);
  const lpbRows = (payload.lpbMonitoring?.previousIds?.length || 0)
    + (payload.lpbMonitoring?.latestRows?.length || 0);
  const snapshotRows = countSnapshotRows(payload.dailyPelunasan?.snapshots)
    + countSnapshotRows(payload.comparisonMonitoring?.dailyAwalSnapshots)
    + countSnapshotRows(payload.comparisonMonitoring?.dailyAkhirSnapshots)
    + countSnapshotRows(payload.comparisonMonitoring?.lastMonthSnapshots);
  return rawRows + snapshotRows + lpbRows > 8000;
}

function countSnapshotRows(snapshots) {
  if (!snapshots || typeof snapshots !== "object") return 0;
  return Object.values(snapshots).reduce((total, snapshot) => {
    if (Array.isArray(snapshot)) return total + snapshot.length;
    if (snapshot?.rows && Array.isArray(snapshot.rows)) return total + snapshot.rows.length;
    if (snapshot?.byPetugas && typeof snapshot.byPetugas === "object") return total + Object.keys(snapshot.byPetugas).length;
    return total;
  }, 0);
}

function summarizeDailyPelunasanState(value) {
  const daily = normalizeDailyPelunasanState(value);
  return {
    selectedMonth: daily.selectedMonth,
    selectedDate: daily.selectedDate,
    uploadedDates: Object.keys(daily.snapshots || {}).sort(),
  };
}

function summarizeComparisonMonitoringState(value) {
  const comparison = normalizeComparisonMonitoringState(value);
  return {
    selectedMonth: comparison.selectedMonth,
    selectedDailyAwalDate: comparison.selectedDailyAwalDate,
    selectedDailyAkhirDate: comparison.selectedDailyAkhirDate,
    selectedLastMonthDate: comparison.selectedLastMonthDate,
    dailyAwalDates: Object.keys(comparison.dailyAwalSnapshots || {}).sort(),
    dailyAkhirDates: Object.keys(comparison.dailyAkhirSnapshots || {}).sort(),
    lastMonthDates: Object.keys(comparison.lastMonthSnapshots || {}).sort(),
  };
}

function isStatementTimeout(error) {
  const text = [
    error?.message,
    error?.details,
    error?.hint,
    error?.code,
  ].filter(Boolean).join(" ").toLowerCase();
  return text.includes("statement timeout") || text.includes("57014") || text.includes("canceling statement");
}

async function decodeCloudPayload(payload) {
  if (typeof payload === "string") {
    payload = safeJsonParse(payload);
  }
  if (Array.isArray(payload)) {
    const row = payload.find((item) => item?.payload) || payload[0];
    payload = row?.payload || row || {};
  }
  if (payload?.payload) {
    payload = payload.payload;
  }
  if (!payload?.encoding || payload.encoding !== "gzip-base64" || !payload.data) {
    return payload || {};
  }

  if (!window.DecompressionStream) {
    throw new Error("Browser ini belum mendukung baca data online terkompres. Gunakan Chrome/Edge terbaru.");
  }

  const json = await decompressText(payload.data);
  return JSON.parse(json);
}

async function compressText(text) {
  const stream = new Blob([text], { type: "application/json" })
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  const blob = await new Response(stream).blob();
  return blobToBase64(blob);
}

async function decompressText(base64) {
  const bytes = base64ToBytes(base64);
  const stream = new Blob([bytes], { type: "application/gzip" })
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function base64ToBytes(base64) {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function publishRemainingCustomers() {
  if (!state.supabaseClient || !state.user || state.profile?.role !== "admin") return null;
  if (state.akhir.length && !state.akhir.some(isKogolZero)) {
    throw new Error("Saldo Akhir belum memiliki data Kogol 0. Upload ulang file Kogol 0 sebelum mempublikasikan ke APK.");
  }

  const uploadedAt = new Date().toISOString();
  const rows = [...state.remainingByPetugas.values()].flat().filter(isKogolZero).map((row) => ({
    report_id: CLOUD_STATE_ID,
    petugas: row.petugas,
    idpel: row.idpel,
    nama: row.nama,
    tarif: row.tarif,
    daya: row.daya,
    alamat: row.alamat,
    lembar: row.lembar || 0,
    kolok: row.kolok,
    koked: row.koked,
    rptag: row.rptag || 0,
    uploaded_at: uploadedAt,
  }));

  const { error: deleteError } = await state.supabaseClient
    .from("monitoring_remaining_customers")
    .delete()
    .eq("report_id", CLOUD_STATE_ID);

  if (deleteError) {
    throw new Error(deleteError.message);
  }

  if (!rows.length) return { uploadedAt, count: 0 };

  await insertInChunks("monitoring_remaining_customers", rows, PUBLISH_BATCH_SIZE, {
    label: "Mempublish data pelanggan tersisa",
    start: 38,
    end: 68,
  });

  return { uploadedAt, count: rows.length };
}

async function writeDebtUpdateSignal(publishResult) {
  if (!state.supabaseClient || !state.user || state.profile?.role !== "admin") return;

  const uploadedAt = publishResult?.uploadedAt || new Date().toISOString();
  const payload = {
    schemaVersion: 2,
    type: "debt-update-signal",
    uploadedAt,
    count: publishResult?.count || 0,
    offlineSnapshot: publishResult?.offlineSnapshot || null,
    uploadMeta: normalizeUploadMeta(state.uploadMeta),
    savedAt: new Date().toISOString(),
  };

  const { error } = await state.supabaseClient
    .from("monitoring_app_state")
    .upsert({
      id: DEBT_UPDATE_SIGNAL_ID,
      payload,
      updated_by: state.user.id,
      updated_at: uploadedAt,
    });

  if (error) {
    setOnlineStatus(`Data petugas dipublish, tapi sinyal update otomatis gagal: ${describeSupabaseError(error)}`);
  }

  await broadcastDebtUpdateSignal(payload);
  await sendDebtUpdatePush(payload);
}

async function sendDebtUpdatePush(payload) {
  if (!state.supabaseClient || state.profile?.role !== "admin") return;
  try {
    const { data, error } = await state.supabaseClient.functions.invoke("notify-debt-update", {
      body: {
        uploadedAt: payload.uploadedAt,
        count: payload.count || 0,
      },
    });
    if (error) throw error;
    if (data?.failed) {
      setOnlineStatus(`Data berhasil dipublish. Notifikasi terkirim ke ${formatNumber(data.sent || 0)} perangkat, ${formatNumber(data.failed)} gagal.`);
    }
  } catch (error) {
    setOnlineStatus(`Data berhasil dipublish, tetapi push notification gagal: ${describeSupabaseError(error)}`);
  }
}

async function broadcastDebtUpdateSignal(payload) {
  if (!state.supabaseClient) return;

  const channel = state.supabaseClient.channel("debt-update-signal", {
    config: { broadcast: { self: false } },
  });

  try {
    await new Promise((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        resolve();
      };
      const timer = window.setTimeout(finish, 2500);
      channel.subscribe(async (status) => {
        if (status !== "SUBSCRIBED") return;
        window.clearTimeout(timer);
        await channel.send({
          type: "broadcast",
          event: "debt-update",
          payload,
        });
        finish();
      });
    });
  } catch (error) {
    setOnlineStatus(`Data petugas dipublish, tapi broadcast update gagal: ${error.message || error}`);
  } finally {
    await state.supabaseClient.removeChannel(channel);
  }
}

async function publishReceiptMeters() {
  if (!state.supabaseClient || !state.user || state.profile?.role !== "admin") return;

  const rows = state.struk.map((row) => ({
    report_id: CLOUD_STATE_ID,
    idpel: row.idpel,
    stand_awal: row.standAwal,
    stand_akhir: row.standAkhir,
    uploaded_at: new Date().toISOString(),
  }));

  const { error: deleteError } = await state.supabaseClient
    .from("monitoring_receipt_meters")
    .delete()
    .eq("report_id", CLOUD_STATE_ID);

  if (deleteError) {
    setOnlineStatus(`Data utama tersimpan, tapi gagal reset stand meter: ${deleteError.message}`);
    return;
  }

  if (!rows.length) return;

  try {
    await insertInChunks("monitoring_receipt_meters", rows, PUBLISH_BATCH_SIZE, {
      label: "Mempublish data stand meter struk",
      start: 72,
      end: 86,
    });
  } catch (error) {
    setOnlineStatus(`Data utama tersimpan, tapi gagal upload stand meter: ${error.message}`);
  }
}

async function publishOfflineSnapshot() {
  const baseUrl = String(window.MONITORING_SUPABASE?.offlineSnapshotUrl || "").trim().replace(/\/+$/, "");
  if (!baseUrl) return null;

  const { data, error } = await state.supabaseClient.auth.getSession();
  if (error) throw new Error(`Sesi admin tidak dapat dibaca: ${error.message}`);
  const accessToken = data?.session?.access_token;
  if (!accessToken) throw new Error("Sesi admin sudah habis. Login ulang sebelum menerbitkan snapshot.");

  const response = await fetch(`${baseUrl}/v1/publish`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ requestedAt: new Date().toISOString() }),
  });
  const text = await response.text();
  const result = text ? safeJsonParse(text) : {};
  if (!response.ok) {
    throw new Error(result?.error || text || `Worker merespons HTTP ${response.status}`);
  }
  return result;
}

async function insertInChunks(tableName, rows, chunkSize = PUBLISH_BATCH_SIZE, progress = {}) {
  const total = rows.length;
  let index = 0;
  while (index < total) {
    const chunk = rows.slice(index, index + chunkSize);
    const { error, status } = await state.supabaseClient
      .from(tableName)
      .insert(chunk);

    // Retry only a rejected batch, never an ambiguous network failure.
    if (error && chunk.length > 100 && (status === 413 || error.code === "57014")) {
      chunkSize = 100;
      continue;
    }
    if (error) throw new Error(error.message);
    index += chunk.length;
    if (progress.label) {
      const done = index;
      const ratio = total ? done / total : 1;
      const start = progress.start ?? 0;
      const end = progress.end ?? start;
      updateProgress(
        Math.round(start + ratio * (end - start)),
        `${progress.label}: ${formatNumber(done)} dari ${formatNumber(total)} baris...`
      );
      await yieldUi();
    }
  }
}

async function autoSaveCloudData(options = {}) {
  if (!state.supabaseClient || !state.user || state.profile?.role !== "admin") return false;
  return saveCloudData(options);
}

function ensureOnlineReady() {
  if (!state.supabaseClient) {
    alert("Supabase belum dikonfigurasi.");
    return false;
  }

  if (!state.user) {
    alert("Login dulu untuk memakai data online.");
    return false;
  }

  return true;
}

function ensureAdmin() {
  if (state.profile?.role !== "admin") {
    alert("Hanya admin yang bisa upload dan menyimpan data online.");
    return false;
  }
  return true;
}

function updateOnlineUi() {
  const online = Boolean(state.user);
  receiptHistoryController.onAuthChange();
  kogolDashboardController.syncContext();
  finishAuthSessionLoader();
  if (els.authGate) els.authGate.hidden = online;
  if (els.appShell) els.appShell.hidden = !online;
  if (els.onlineButton) els.onlineButton.textContent = online ? "Online Aktif" : "Login Online";
  if (els.loginForm) els.loginForm.hidden = online;
  if (els.syncActions) els.syncActions.hidden = !online || state.profile?.role === "petugas";
  applyRoleView();
  updateHeaderActions();
  const adminStatus = state.profile?.fallback
    ? `Login sebagai ${state.user?.email || "-"}. Mode admin aktif. Catatan: profil tidak terbaca, jadi web memakai akses admin sementara.`
    : `Login sebagai ${state.user?.email || "-"}. Mode admin. Data online dimuat saat login dan upload otomatis tersimpan ke Supabase.`;
  setOnlineStatus(online
    ? state.profile?.role === "petugas"
      ? `Login sebagai ${state.user.email}. Mode petugas: ${state.profile.petugas || "-"}.`
      : adminStatus
    : state.supabaseClient
      ? "Supabase siap. Silakan login untuk sinkronisasi online."
      : "Supabase belum dikonfigurasi. Isi supabase-config.js untuk mode online.");
  setGateStatus(state.supabaseClient
    ? "Silakan login untuk membuka MONALISA Admin."
    : "Supabase belum dikonfigurasi. Isi supabase-config.js untuk mode online.");
}

function finishAuthSessionLoader() {
  if (!els.authSessionLoader || els.authSessionLoader.hidden) return;
  const remaining = AUTH_SESSION_LOADER_DURATION_MS - (Date.now() - authSessionLoaderStartedAt);
  clearTimeout(authSessionLoaderTimer);
  if (remaining <= 0) {
    els.authSessionLoader.hidden = true;
    return;
  }
  authSessionLoaderTimer = setTimeout(() => {
    els.authSessionLoader.hidden = true;
    authSessionLoaderTimer = null;
  }, remaining);
}

function setGateStatus(message) {
  if (els.gateLoginStatus) els.gateLoginStatus.textContent = message;
}

function applyRoleView() {
  const petugasMode = state.profile?.role === "petugas";
  const saldoAverageTab = document.querySelector('[data-tab="saldo-rata"]');
  const saldoAveragePanel = document.querySelector('[data-tab-panel="saldo-rata"]');
  const dailyTab = document.querySelector('[data-tab="pelunasan-harian"]');
  const dailyPanel = document.querySelector('[data-tab-panel="pelunasan-harian"]');
  const comparisonPanel = document.querySelector('[data-tab-panel="comparison"]');
  const kogolTab = document.querySelector('[data-tab="kogol"]');
  const kogolPanel = document.querySelector('[data-tab-panel="kogol"]');
  const lpbOverviewTab = document.querySelector('[data-tab="lpb-overview"]');
  const lpbOverviewPanel = document.querySelector('[data-tab-panel="lpb-overview"]');
  els.adminOnlyMenus.forEach((item) => {
    item.hidden = petugasMode;
  });
  hpController.syncRole();
  if (state.activeTab === "aktivasi-hp" && (!hpController.authorized() || !state.mobileMenuUnlocked)) switchTab("overview");
  const canUseGpx = gpxController?.authorized();
  if (els.gpxMenu) els.gpxMenu.hidden = !canUseGpx;
  if (!canUseGpx) {
    gpxController?.reset();
    if (state.activeTab?.startsWith("gpx-")) switchTab("overview");
  }
  if (saldoAverageTab) saldoAverageTab.hidden = petugasMode;
  if (saldoAveragePanel && petugasMode) saldoAveragePanel.hidden = true;
  if (dailyTab) dailyTab.hidden = petugasMode;
  if (dailyPanel && petugasMode) dailyPanel.hidden = true;
  if (comparisonPanel && petugasMode) comparisonPanel.hidden = true;
  if (kogolTab) kogolTab.hidden = petugasMode;
  if (kogolPanel && petugasMode) kogolPanel.hidden = true;
  if (lpbOverviewTab) lpbOverviewTab.hidden = petugasMode;
  if (lpbOverviewPanel && petugasMode) lpbOverviewPanel.hidden = true;
  if (petugasMode && ["saldo-rata", "pelunasan-harian", "comparison", "kogol", "lpb-overview", "premium", "sync-status", "receipt-history"].includes(state.activeTab)) switchTab("laporan");
  if (els.standUploadPanel) els.standUploadPanel.hidden = petugasMode || state.uploadView !== "stand-meter";
  if (els.summaryGrid) els.summaryGrid.hidden = petugasMode;
  if (els.toolbar) els.toolbar.hidden = false;
  if (els.anomalySection) els.anomalySection.hidden = petugasMode;
  updateHeaderActions();
}

function updateHeaderActions() {
  const petugasMode = state.profile?.role === "petugas";
  els.onlineButton.hidden = false;
  els.resetButton.hidden = petugasMode || state.activeTab !== "upload";
  els.exportButton.hidden = petugasMode || state.activeTab !== "laporan";
  if (els.exportJpgButton) els.exportJpgButton.hidden = petugasMode || state.activeTab !== "laporan";
}

function setOnlineStatus(message) {
  if (els.onlineStatus) els.onlineStatus.textContent = message;
}

let syncStatusRequest = null;
let syncStatusCheckedAt = 0;

async function loadSyncStatus() {
  if (!els.syncStatusTableBody) return;
  if (!state.supabaseClient || !state.user || state.profile?.role !== "admin") {
    els.syncStatusTableBody.innerHTML = '<tr><td class="empty-state" colspan="7">Login admin diperlukan.</td></tr>';
    return;
  }

  const user = state.user;
  if (syncStatusRequest === user) return;
  syncStatusRequest = user;
  syncStatusCheckedAt = Date.now();
  els.syncStatusTableBody.innerHTML = '<tr><td class="empty-state" colspan="7">Memuat status sinkron...</td></tr>';
  if (els.syncStatusSummary) els.syncStatusSummary.textContent = "Mengambil status perangkat petugas...";

  let result;
  try {
    result = await state.supabaseClient.rpc("get_monitoring_sync_status");
  } catch (error) {
    result = { error };
  } finally {
    if (syncStatusRequest === user) syncStatusRequest = null;
  }
  if (state.user !== user || state.profile?.role !== "admin") return;
  const { data, error } = result;

  if (error) {
    const message = describeSupabaseError(error);
    els.syncStatusTableBody.innerHTML = `<tr><td class="empty-state" colspan="7">Gagal memuat status: ${escapeHtml(message)}</td></tr>`;
    if (els.syncStatusSummary) els.syncStatusSummary.textContent = `Gagal memuat status: ${message}`;
    return;
  }

  state.syncStatusRows = data || [];
  renderSyncStatus();
}

async function loadAppRelease() {
  if (!els.appReleaseStatus || !state.supabaseClient || state.profile?.role !== "admin") return;
  els.appReleaseStatus.textContent = "Memuat pengaturan versi...";
  const { data, error } = await state.supabaseClient
    .from("monitoring_app_releases")
    .select("latest_version,minimum_version,download_url,force_update,updated_at")
    .eq("id", "android")
    .maybeSingle();

  if (error || !data) {
    els.appReleaseStatus.textContent = `Gagal memuat versi: ${describeSupabaseError(error)}`;
    return;
  }
  if (els.latestAppVersionInput) els.latestAppVersionInput.value = data.latest_version || "";
  if (els.minimumAppVersionInput) els.minimumAppVersionInput.value = data.minimum_version || "";
  if (els.appDownloadUrlInput) els.appDownloadUrlInput.value = data.download_url || "";
  if (els.forceAppUpdateInput) els.forceAppUpdateInput.checked = Boolean(data.force_update);
  els.appReleaseStatus.textContent = `${data.force_update ? "Update wajib aktif" : "Update wajib belum aktif"}. Terakhir diubah ${formatDateTime(data.updated_at)}.`;
}

async function saveAppRelease() {
  if (!state.supabaseClient || !state.user || state.profile?.role !== "admin") return;
  const latestVersion = els.latestAppVersionInput?.value.trim() || "";
  const minimumVersion = els.minimumAppVersionInput?.value.trim() || "";
  const downloadUrl = els.appDownloadUrlInput?.value.trim() || "";
  const forceUpdate = Boolean(els.forceAppUpdateInput?.checked);
  const versionPattern = /^\d+\.\d+\.\d+$/;

  if (!versionPattern.test(latestVersion) || !versionPattern.test(minimumVersion)) {
    els.appReleaseStatus.textContent = "Versi harus memakai format tiga angka, contoh 1.6.0.";
    return;
  }
  if (forceUpdate && !downloadUrl) {
    els.appReleaseStatus.textContent = "Isi URL APK sebelum mengaktifkan update wajib.";
    return;
  }

  els.saveAppReleaseButton.disabled = true;
  els.appReleaseStatus.textContent = "Menyimpan pengaturan versi...";
  const { error } = await state.supabaseClient
    .from("monitoring_app_releases")
    .update({
      latest_version: latestVersion,
      minimum_version: minimumVersion,
      download_url: downloadUrl,
      force_update: forceUpdate,
      updated_at: new Date().toISOString(),
      updated_by: state.user.id,
    })
    .eq("id", "android");
  els.saveAppReleaseButton.disabled = false;

  if (error) {
    els.appReleaseStatus.textContent = `Gagal menyimpan versi: ${describeSupabaseError(error)}`;
    return;
  }
  els.appReleaseStatus.textContent = forceUpdate
    ? `Update wajib aktif. APK di bawah versi ${minimumVersion} akan dikunci.`
    : "Pengaturan tersimpan. Update wajib belum aktif.";
}

function renderSyncStatus() {
  if (!els.syncStatusTableBody) return;
  const rows = state.syncStatusRows || [];
  if (!rows.length) {
    els.syncStatusTableBody.innerHTML = '<tr><td class="empty-state" colspan="7">Belum ada perangkat petugas yang melaporkan status.</td></tr>';
    if (els.syncStatusSummary) els.syncStatusSummary.textContent = "Belum ada perangkat pada APK versi yang mendukung status sinkron.";
    if (els.syncStatusUpdatedAt) els.syncStatusUpdatedAt.textContent = formatDateTime(new Date().toISOString());
    return;
  }

  const views = rows.map((row) => ({ row, status: syncStatusLabel(row) }));
  const updatedCount = views.filter((item) => item.status.key === "updated").length;
  const waitingCount = views.filter((item) => item.status.key === "waiting").length;
  const failedCount = views.filter((item) => item.status.key === "failed").length;
  const disconnectedCount = views.filter((item) => item.status.key === "idle").length;

  els.syncStatusTableBody.innerHTML = views.map(({ row, status }, index) => `
    <tr>
      <td>${index + 1}</td>
      <td class="name-cell">${escapeHtml(row.petugas || row.username || "-")}<br /><small>${escapeHtml(row.username || "-")}</small></td>
      <td><strong>${escapeHtml(status.label)}</strong>${row.last_error ? `<br /><small>${escapeHtml(row.last_error)}</small>` : ""}</td>
      <td>${formatDateTime(row.notification_sent_at)}</td>
      <td>${formatDateTime(row.synced_at)}</td>
      <td>${escapeHtml(row.app_version || "-")}</td>
      <td>${formatDateTime(row.last_seen_at)}</td>
    </tr>
  `).join("");

  if (els.syncStatusSummary) {
    els.syncStatusSummary.textContent = `${formatNumber(rows.length)} petugas. ${formatNumber(updatedCount)} sudah update, ${formatNumber(waitingCount)} menunggu, ${formatNumber(failedCount)} gagal, ${formatNumber(disconnectedCount)} belum terhubung.`;
  }
  if (els.syncStatusUpdatedAt) els.syncStatusUpdatedAt.textContent = `Diperiksa ${formatDateTime(new Date().toISOString())}`;
}

function syncStatusLabel(row) {
  if (row.notification_status === "belum_terhubung" || !row.last_seen_at) return { key: "idle", label: "Belum terhubung" };
  if (row.notification_status === "gagal") return { key: "failed", label: "Gagal kirim" };
  if (!row.notification_sent_at) return { key: "idle", label: "Belum ada notifikasi" };
  const sentAt = new Date(row.notification_sent_at).getTime();
  const syncedAt = row.synced_at ? new Date(row.synced_at).getTime() : 0;
  if (syncedAt >= sentAt || row.notification_status === "sudah_update") {
    return { key: "updated", label: "Sudah update" };
  }
  return { key: "waiting", label: "Menunggu update" };
}

function startProgress(title, text = "Menyiapkan proses.") {
  if (!els.progressPanel) return;
  els.progressPanel.hidden = false;
  updateProgress(0, text, title);
}

function updateProgress(percent, text, title) {
  if (!els.progressPanel) return;
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  if (title) els.progressTitle.textContent = title;
  els.progressPercent.textContent = `${value}%`;
  els.progressFill.style.width = `${value}%`;
  if (text) els.progressText.textContent = text;
}

function finishProgress(text = "Selesai.") {
  updateProgress(100, text);
  window.setTimeout(() => {
    if (els.progressPanel) els.progressPanel.hidden = true;
  }, 1400);
}

function failProgress(text = "Proses gagal.") {
  updateProgress(100, text);
}

function yieldUi() {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

async function handleUpload(event, kind) {
  const file = event.target.files?.[0];
  if (!file) return;

  const label = kind === "dil" ? "DIL" : kind === "awal" ? "Saldo Awal Kogol 0" : "Saldo Akhir Kogol 0";
  const snapshotDate = kind === "awal"
    ? `${state.kogolDashboard.selectedMonth}-01`
    : window.SimontokKogolDashboard.wibDate();
  startProgress(`Upload ${label}`, `Membaca file ${file.name}...`);
  try {
    if (kind === "akhir" && snapshotDate.endsWith("-01")) {
      throw new Error("Saldo akhir tanggal 1 belum dapat disimpan karena bertabrakan dengan baseline bulan ini.");
    }
    const rows = await readWorkbook(file, (percent) => {
      updateProgress(percent * 0.35, `Membaca file ${file.name}...`);
    });
    updateProgress(42, `Memproses ${formatNumber(rows.length)} baris ${label}...`);
    await yieldUi();
    const normalized = kind === "dil" ? normalizeDil(rows) : normalizeSaldo(rows);
    if (kind !== "dil" && !normalized.some((row) => row.kogol !== "")) {
      throw new Error("Kolom KOGOL tidak ditemukan. File Saldo Kogol 0 wajib memiliki kolom KOGOL agar data Kogol 3/4 tidak masuk APK.");
    }
    const nextRows = kind === "dil" ? normalized : normalized.filter(isKogolZero);
    if (!nextRows.length) throw new Error(`Tidak ada baris ${label} yang dapat dibaca.`);
    state[kind] = nextRows;
    state.uploadMeta[kind] = { uploadedAt: new Date().toISOString(), fileName: file.name };
    updateProgress(58, "Menyimpan data lokal...");
    await saveStoredData();
    updateProgress(66, "Menghitung ulang laporan...");
    recompute();
    updateProgress(72, "Sinkronisasi online otomatis...");
    const onlineSaved = await autoSaveCloudData({
      embeddedProgress: true,
      skipPublish: kind !== "akhir",
      notifyDebtUpdate: kind === "akhir",
      publishReceiptMeters: false,
    });
    let dashboardSaved = true;
    if (kind !== "dil") {
      dashboardSaved = await saveKogolSnapshot(snapshotDate, [{ kogolKey: "KOGOL_0", ...summarizeKogolRows(state[kind]) }], file.name, `kogol0${kind}`);
    }
    if (kind === "akhir") {
      switchTab("laporan");
      if (state.profile?.role === "admin") await openCurrentKogol0Detail();
    }
    finishProgress(`${label} selesai diproses: ${formatNumber(state[kind].length)} baris.${onlineSaved ? " Data online sudah otomatis tersimpan." : ""}${dashboardSaved ? "" : " Snapshot dashboard belum tersimpan; unggah ulang setelah koneksi pulih."}`);
  } catch (error) {
    failProgress(`Gagal membaca file ${file.name}: ${error.message}`);
    alert(`Gagal membaca file ${file.name}: ${error.message}`);
  } finally {
    event.target.value = "";
  }
}

async function handleStandUpload(event, kind) {
  const file = event.target.files?.[0];
  if (!file) return;

  const isAwal = kind === "standAwal";
  const label = isAwal ? "Stand Awal" : "Stand Akhir";
  startProgress(`Upload ${label}`, `Membaca file ${file.name}...`);
  try {
    const rows = await readWorkbook(file, (percent) => {
      updateProgress(percent * 0.35, `Membaca file ${file.name}...`);
    });
    updateProgress(42, `Memproses ${formatNumber(rows.length)} baris ${label}...`);
    await yieldUi();
    const snapshot = normalizeStandSnapshot(rows);
    if (!snapshot.length) {
      throw new Error("Tidak ada data IDPEL dan STAND yang dapat dibaca.");
    }
    state.struk = mergeStandSnapshot(state.struk, snapshot, kind);
    state.uploadMeta[kind] = { uploadedAt: new Date().toISOString(), fileName: file.name };
    updateProgress(58, "Menyimpan data lokal...");
    await saveStoredData();
    updateProgress(68, "Memperbarui status file...");
    updateFileStatuses();
    updateProgress(74, "Sinkronisasi online otomatis...");
    const onlineSaved = await autoSaveCloudData({
      embeddedProgress: true,
      skipPublish: true,
      notifyDebtUpdate: false,
      publishReceiptMeters: true,
    });
    finishProgress(`${label} selesai diproses: ${formatNumber(snapshot.length)} IDPEL.${onlineSaved ? " Data online sudah otomatis tersimpan." : ""}`);
    setOnlineStatus(`${label} dimuat: ${formatNumber(snapshot.length)} IDPEL.`);
  } catch (error) {
    failProgress(`Gagal membaca file ${file.name}: ${error.message}`);
    alert(`Gagal membaca file ${file.name}: ${error.message}`);
  } finally {
    event.target.value = "";
  }
}

function readWorkbook(file, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.min(100, (event.loaded / event.total) * 100));
    };
    reader.onload = () => {
      try {
        onProgress(100);
        const workbook = XLSX.read(reader.result, { type: "array", cellDates: false });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = sheetToObjects(sheet);
        resolve(rows);
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = () => reject(reader.error || new Error("File tidak bisa dibaca."));
    reader.readAsArrayBuffer(file);
  });
}

function sheetToObjects(sheet) {
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: false });
  const headerIndex = matrix.findIndex((row) => row.some((cell) => normalizeHeader(cell) === "IDPEL"));
  if (headerIndex === -1) {
    throw new Error("Header IDPEL tidak ditemukan.");
  }

  const headers = matrix[headerIndex].map((header, index) => {
    const normalized = cleanText(header);
    if (normalized) return normalized;

    // Beberapa ekspor XLS menaruh SATKER_MIV satu baris di atas IDPEL
    // karena header digabung secara vertikal. Ambil label terdekat di atasnya.
    for (let rowIndex = headerIndex - 1; rowIndex >= Math.max(0, headerIndex - 3); rowIndex -= 1) {
      const inherited = cleanText(matrix[rowIndex]?.[index]);
      if (inherited) return inherited;
    }
    return `KOLOM_${index + 1}`;
  });

  const rows = matrix.slice(headerIndex + 1)
    .filter((row) => row.some((cell) => String(cell).trim() !== ""))
    .map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ""])));
  Object.defineProperty(rows, "headers", {
    value: headers,
    enumerable: false,
    configurable: false,
    writable: false,
  });
  return rows;
}

function normalizeDil(rows) {
  return rows
    .map((row) => ({
      idpel: normalizeId(getValue(row, ["IDPEL", "ID PEL", "ID_PEL", "ID PELANGGAN"])),
      nama: cleanText(getValue(row, ["NAMA", "NAMA PELANGGAN"])),
      rbm: cleanText(getValue(row, ["RBM"])),
      kolok: cleanText(getValue(row, ["KOLOK", "KOL OK", "KODE LOKASI"], ["KOLOK"])),
      koked: cleanText(getValue(row, ["KOKED", "KO KED", "KODE KEDUDUKAN"], ["KOKED"])),
      petugas: cleanText(getValue(row, ["PETUGAS", "BILLER", "NAMA PETUGAS"], ["PETUGAS", "BILLER"])).toUpperCase(),
    }))
    .filter((row) => row.idpel);
}

function normalizeSaldo(rows) {
  return rows
    .map((row) => {
      const rptag = parseCurrency(getValue(row, ["RPTAG", "RP TAG", "RP TAGIHAN", "TAGIHAN"], ["RPTAG"]));
      const rpbk = parseCurrency(getValue(row, ["RPBK", "RP BK", "BIAYA KETERLAMBATAN"], ["RPBK"]));
      return {
        idpel: normalizeId(getValue(row, ["IDPEL", "ID PEL", "ID_PEL", "ID PELANGGAN", "NO IDPEL"])),
        nama: cleanText(getValue(row, ["NAMA", "NAMA PELANGGAN", "NAMA PEL"], ["NAMA"])),
        tarif: cleanText(getValue(row, ["TARIF"], ["TARIF"])),
        daya: cleanText(getValue(row, ["DAYA"], ["DAYA"])),
        alamat: cleanText(getValue(row, ["ALAMAT"], ["ALAMAT"])),
        lembar: parseCurrency(getValue(row, ["LEMBAR", "LBR", "JML LEMBAR"], ["LEMBAR"])),
        kogol: cleanText(getValue(row, ["KOGOL", "KO GOL", "KOGOL TAGIHAN"], ["KOGOL"])),
        kolok: cleanText(getValue(row, ["KOLOK", "KOL OK", "KODE LOKASI"])),
        koked: cleanText(getValue(row, ["KOKED", "KO KED", "KODE KEDUDUKAN"])),
        petugas: cleanText(getValue(row, ["PETUGAS", "BILLER", "NAMA PETUGAS"], ["PETUGAS", "BILLER"])).toUpperCase(),
        rptag,
        rpbk,
        rupiah: rptag + rpbk,
      };
    })
    .filter((row) => row.idpel);
}

function normalizeStruk(rows) {
  return rows
    .map((row) => ({
      idpel: normalizeId(getValue(row, ["IDPEL", "ID PEL", "ID_PEL", "ID PELANGGAN"])),
      standAwal: cleanText(getValue(row, ["STANDAWAL", "STAND AWAL", "STAND_AWAL"])),
      standAkhir: cleanText(getValue(row, ["STANDAKHIR", "STAND AKHIR", "STAND_AKHIR"])),
    }))
    .filter((row) => row.idpel);
}

function normalizeStandSnapshot(rows) {
  const byIdpel = new Map();
  rows.forEach((row) => {
    const idpel = normalizeId(getValue(row, ["IDPEL", "ID PEL", "ID_PEL", "ID PELANGGAN"]));
    const stand = cleanText(getValue(row, ["STAND", "STAND METER", "NILAI STAND"]));
    if (idpel && stand !== "") byIdpel.set(idpel, { idpel, stand });
  });
  return [...byIdpel.values()];
}

function mergeStandSnapshot(currentRows, snapshot, kind) {
  const isAwal = kind === "standAwal";
  const currentMap = new Map((currentRows || []).map((row) => [normalizeId(row.idpel), row]));
  const uploadedMap = new Map(snapshot.map((row) => [row.idpel, row.stand]));
  const ids = new Set(uploadedMap.keys());

  currentMap.forEach((row, idpel) => {
    const otherStand = isAwal ? row.standAkhir : row.standAwal;
    if (cleanText(otherStand) !== "") ids.add(idpel);
  });

  return [...ids].map((idpel) => {
    const current = currentMap.get(idpel) || {};
    return {
      idpel,
      standAwal: isAwal ? (uploadedMap.get(idpel) || "") : cleanText(current.standAwal),
      standAkhir: isAwal ? cleanText(current.standAkhir) : (uploadedMap.get(idpel) || ""),
    };
  });
}

function emptyLpbMonitoringState() {
  return {
    previousIds: [],
    latestRows: [],
    startDate: "",
    endDate: "",
    targetPerBiller: 501,
    uploadMeta: {},
  };
}

function normalizeLpbMonitoringState(value) {
  const source = value || {};
  const previousIds = [...new Set((source.previousIds || []).map(normalizeId).filter(Boolean))];
  const latestRows = (Array.isArray(source.latestRows) ? source.latestRows : [])
    .map((row) => {
      const coordinates = normalizeLpbCoordinatePair(row.latitude, row.longitude);
      return {
        idpel: normalizeId(row.idpel),
        readDate: normalizeLpbDate(row.readDate),
        username: cleanText(row.username).toLowerCase(),
        latitude: coordinates?.latitude ?? null,
        longitude: coordinates?.longitude ?? null,
      };
    })
    .filter((row) => row.idpel && row.readDate && row.username);
  const dates = latestRows.map((row) => row.readDate).sort();
  const minDate = dates[0] || "";
  const maxDate = dates[dates.length - 1] || "";
  return {
    previousIds,
    latestRows,
    startDate: isIsoDate(source.startDate) ? source.startDate : minDate,
    endDate: isIsoDate(source.endDate) ? source.endDate : maxDate,
    targetPerBiller: Math.max(0, Math.round(Number(source.targetPerBiller ?? 501) || 0)),
    uploadMeta: normalizeLpbUploadMeta(source.uploadMeta),
  };
}

function normalizeLpbUploadMeta(value) {
  const normalized = {};
  ["previous", "latest"].forEach((key) => {
    const item = value?.[key];
    if (!item?.uploadedAt) return;
    normalized[key] = { uploadedAt: item.uploadedAt, fileName: item.fileName || "" };
  });
  return normalized;
}

function initializeLpbMonitoring() {
  state.lpbMonitoring = normalizeLpbMonitoringState(state.lpbMonitoring);
  syncLpbControls();
  setLpbView(lpbActiveView);
}

function syncLpbControls() {
  if (els.lpbStartDateInput) els.lpbStartDateInput.value = state.lpbMonitoring.startDate || "";
  if (els.lpbEndDateInput) els.lpbEndDateInput.value = state.lpbMonitoring.endDate || "";
  if (els.lpbTargetInput) els.lpbTargetInput.value = state.lpbMonitoring.targetPerBiller;
  updateLpbUploadStatuses();
}

async function handleLpbUpload(event, kind) {
  const file = event.target.files?.[0];
  if (!file) return;
  const previous = kind === "previous";
  const label = previous ? "LPB Bulan Sebelumnya" : "LPB Bulan Terbaru";
  startProgress(`Upload ${label}`, `Membaca file ${file.name}...`);
  try {
    const rows = await readWorkbook(file, (percent) => updateProgress(percent * 0.35, `Membaca file ${file.name}...`));
    updateProgress(44, `Memproses ${formatNumber(rows.length)} baris ${label}...`);
    await yieldUi();
    if (previous) {
      const ids = normalizeLpbPreviousRows(rows);
      if (!ids.length) throw new Error("Kolom IDPEL tidak berisi data yang dapat dibaca.");
      state.lpbMonitoring.previousIds = ids;
    } else {
      const latestRows = normalizeLpbLatestRows(rows);
      if (!latestRows.length) throw new Error("Kolom IDPEL, TGLBACA, atau PETUGAS tidak dapat dibaca.");
      state.lpbMonitoring.latestRows = latestRows;
      const dates = latestRows.map((row) => row.readDate).sort();
      state.lpbMonitoring.startDate = dates[0];
      state.lpbMonitoring.endDate = dates[dates.length - 1];
    }
    state.lpbMonitoring.uploadMeta[kind] = { uploadedAt: new Date().toISOString(), fileName: file.name };
    updateProgress(60, "Menyimpan Monitoring LPB...");
    await saveStoredData();
    syncLpbControls();
    renderLpbMonitoring();
    updateProgress(74, "Sinkronisasi online otomatis...");
    const onlineSaved = await autoSaveCloudData({
      embeddedProgress: true,
      skipPublish: true,
      notifyDebtUpdate: false,
      publishReceiptMeters: false,
    });
    const count = previous ? state.lpbMonitoring.previousIds.length : state.lpbMonitoring.latestRows.length;
    finishProgress(`${label} selesai: ${formatNumber(count)} IDPEL.${onlineSaved ? " Data online sudah tersimpan." : ""}`);
  } catch (error) {
    failProgress(`Gagal membaca ${label}: ${error.message}`);
    alert(`Gagal membaca ${label}: ${error.message}`);
  } finally {
    event.target.value = "";
  }
}

function normalizeLpbPreviousRows(rows) {
  return [...new Set(rows
    .map((row) => normalizeId(getValue(row, ["IDPEL", "ID PEL", "ID_PEL", "ID PELANGGAN"])))
    .filter(Boolean))];
}

function normalizeLpbLatestRows(rows) {
  const byIdpel = new Map();
  rows.forEach((source) => {
    const coordinates = extractLpbCoordinates(source);
    const row = {
      idpel: normalizeId(getValue(source, ["IDPEL", "ID PEL", "ID_PEL", "ID PELANGGAN"])),
      readDate: normalizeLpbDate(getValue(source, ["TGLBACA", "TGL BACA", "TANGGAL BACA", "TANGGAL"])),
      username: cleanText(getValue(source, ["PETUGAS", "USER", "USERNAME", "USERID"])).toLowerCase(),
      latitude: coordinates?.latitude ?? null,
      longitude: coordinates?.longitude ?? null,
    };
    if (!row.idpel || !row.readDate || !row.username) return;
    const current = byIdpel.get(row.idpel);
    if (!current || row.readDate > current.readDate) byIdpel.set(row.idpel, row);
  });
  return [...byIdpel.values()];
}

function extractLpbCoordinates(source) {
  const latitude = getValue(source, [
    "LATITUDE", "LAT", "Y", "Y COORDINATE", "Y_COORDINATE", "KOORDINAT Y", "KORDINAT Y", "LATITUDE GPS", "LATITUDE METER",
  ], ["LATITUDE"]);
  const longitude = getValue(source, [
    "LONGITUDE", "LON", "LONG", "LNG", "X", "X COORDINATE", "X_COORDINATE", "KOORDINAT X", "KORDINAT X", "LONGITUDE GPS", "LONGITUDE METER",
  ], ["LONGITUDE"]);
  const separate = normalizeLpbCoordinatePair(latitude, longitude);
  if (separate) return separate;

  const combined = getValue(source, [
    "KOORDINAT", "KORDINAT", "KOORDINAT GPS", "KORDINAT GPS", "COORDINATE", "COORDINATES", "GPS", "GPS COORDINATE",
  ], ["KOORDINAT", "KORDINAT", "COORDINATE"]);
  return parseLpbCombinedCoordinates(combined);
}

function parseLpbCombinedCoordinates(value) {
  const text = cleanText(value);
  if (!text) return null;
  const values = (text.match(/[+-]?\d+(?:[.,]\d+)?/g) || [])
    .map(normalizeLpbCoordinateNumber)
    .filter((number) => number !== null);
  if (values.length < 2) return null;
  const pointSyntax = /^\s*point\s*\(/i.test(text);
  const first = pointSyntax ? values[1] : values[0];
  const second = pointSyntax ? values[0] : values[1];
  const direct = normalizeLpbCoordinatePair(first, second);
  if (direct) return direct;
  return normalizeLpbCoordinatePair(second, first);
}

function normalizeLpbCoordinatePair(latitudeValue, longitudeValue) {
  const latitude = normalizeLpbCoordinateNumber(latitudeValue);
  const longitude = normalizeLpbCoordinateNumber(longitudeValue);
  if (latitude === null || longitude === null) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  if (latitude === 0 && longitude === 0) return null;
  return { latitude, longitude };
}

function normalizeLpbCoordinateNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  let text = cleanText(value).replace(/\s+/g, "").replace(/[^\d,+\-.]/g, "");
  if (!text) return null;
  const commaIndex = text.lastIndexOf(",");
  const dotIndex = text.lastIndexOf(".");
  if (commaIndex >= 0 && dotIndex >= 0) {
    const decimalSeparator = commaIndex > dotIndex ? "," : ".";
    const thousandsSeparator = decimalSeparator === "," ? /\./g : /,/g;
    text = text.replace(thousandsSeparator, "").replace(decimalSeparator, ".");
  } else if (commaIndex >= 0) {
    text = text.replace(",", ".");
  }
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

function normalizeLpbDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return formatLocalIsoDate(value);
  if (typeof value === "number" || /^\d{5}(?:\.\d+)?$/.test(String(value || "").trim())) {
    const parsed = window.XLSX?.SSF?.parse_date_code?.(Number(value));
    if (parsed?.y && parsed?.m && parsed?.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
    }
  }
  const text = cleanText(value);
  const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]+(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?/);
  if (iso) {
    return `${iso[1]}-${String(iso[2]).padStart(2, "0")}-${String(iso[3]).padStart(2, "0")}`;
  }
  const dmy = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[T\s]+(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?/);
  if (dmy) {
    return `${dmy[3]}-${String(dmy[2]).padStart(2, "0")}-${String(dmy[1]).padStart(2, "0")}`;
  }
  const namedDmy = text.match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})(?:[T\s]+(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?/i);
  if (namedDmy) {
    const month = {
      jan: 1, feb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6,
      jul: 7, aug: 8, agu: 8, sep: 9, oct: 10, okt: 10, nov: 11,
      dec: 12, des: 12,
    }[namedDmy[2].slice(0, 3).toLowerCase()];
    if (month) return `${namedDmy[3]}-${String(month).padStart(2, "0")}-${String(namedDmy[1]).padStart(2, "0")}`;
  }
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? "" : formatLocalIsoDate(date);
}

function formatLocalIsoDate(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}

function handleLpbDateChange(changed) {
  const start = els.lpbStartDateInput?.value || "";
  const end = els.lpbEndDateInput?.value || "";
  if (start && end && start > end) {
    if (changed === "start") {
      state.lpbMonitoring.startDate = start;
      state.lpbMonitoring.endDate = start;
    } else {
      state.lpbMonitoring.startDate = end;
      state.lpbMonitoring.endDate = end;
    }
  } else {
    state.lpbMonitoring.startDate = start;
    state.lpbMonitoring.endDate = end;
  }
  syncLpbControls();
  renderLpbMonitoring();
  scheduleLpbSave();
}

function handleLpbTargetChange() {
  state.lpbMonitoring.targetPerBiller = Math.max(0, Math.round(Number(els.lpbTargetInput?.value || 0)));
  renderLpbMonitoring();
  scheduleLpbSave();
}

function getLpbReportData(startDate = state.lpbMonitoring.startDate, endDate = state.lpbMonitoring.endDate) {
  const previousIds = new Set(state.lpbMonitoring.previousIds || []);
  const latestById = new Map();
  (state.lpbMonitoring.latestRows || []).forEach((row) => {
    const current = latestById.get(row.idpel);
    if (!current || row.readDate > current.readDate) latestById.set(row.idpel, row);
  });
  const uniqueLatest = [...latestById.values()];
  const duplicateRows = uniqueLatest.filter((row) => previousIds.has(row.idpel));
  const mappedUsers = new Set(LPB_PETUGAS.map((item) => item.username.toLowerCase()));
  const eligibleRows = uniqueLatest.filter((row) => !previousIds.has(row.idpel) && mappedUsers.has(row.username));
  const dates = buildLpbDateRange(startDate, endDate);
  const visibleRows = eligibleRows.filter((row) => (!startDate || row.readDate >= startDate) && (!endDate || row.readDate <= endDate));
  const countMap = new Map();
  visibleRows.forEach((row) => {
    const key = `${row.username}|${row.readDate}`;
    countMap.set(key, (countMap.get(key) || 0) + 1);
  });
  const cumulativeStartDate = isIsoDate(endDate) ? `${endDate.slice(0, 7)}-01` : "";
  const cumulativeRows = eligibleRows.filter((row) => (
    (!cumulativeStartDate || row.readDate >= cumulativeStartDate)
    && (!endDate || row.readDate <= endDate)
  ));
  const cumulativeCountMap = new Map();
  cumulativeRows.forEach((row) => {
    cumulativeCountMap.set(row.username, (cumulativeCountMap.get(row.username) || 0) + 1);
  });
  const target = state.lpbMonitoring.targetPerBiller;
  const coordinatorNames = [...new Set(LPB_PETUGAS.map((item) => item.coordinator))];
  const groups = coordinatorNames.map((coordinator) => {
    const rows = LPB_PETUGAS.filter((item) => item.coordinator === coordinator).map((item) => {
      const daily = Object.fromEntries(dates.map((date) => [date, countMap.get(`${item.username}|${date}`) || 0]));
      const realization = cumulativeCountMap.get(item.username) || 0;
      return {
        ...item,
        daily,
        target,
        realization,
        percent: target ? realization / target : 0,
        remaining: target - realization,
      };
    });
    return { coordinator, rows, totals: calculateLpbTotals(rows, dates) };
  });
  const allRows = groups.flatMap((group) => group.rows);
  return {
    dates,
    groups,
    totals: calculateLpbTotals(allRows, dates),
    latestCount: uniqueLatest.length,
    duplicateCount: duplicateRows.length,
    eligibleCount: eligibleRows.length,
    visibleCount: visibleRows.length,
    cumulativeCount: cumulativeRows.length,
    cumulativeStartDate,
    startDate,
    endDate,
  };
}

function buildLpbDateRange(startDate, endDate) {
  if (!isIsoDate(startDate) || !isIsoDate(endDate) || startDate > endDate) return [];
  const dates = [];
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (cursor <= end && dates.length < 31) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function calculateLpbTotals(rows, dates) {
  const daily = Object.fromEntries(dates.map((date) => [date, rows.reduce((sum, row) => sum + Number(row.daily?.[date] || 0), 0)]));
  const target = rows.reduce((sum, row) => sum + Number(row.target || 0), 0);
  const realization = rows.reduce((sum, row) => sum + Number(row.realization || 0), 0);
  return { daily, target, realization, percent: target ? realization / target : 0, remaining: target - realization };
}

function getLpbLowestPerformerUsernames(data, limit = 3) {
  return new Set(data.groups
    .flatMap((group) => group.rows)
    .sort((left, right) => (
      left.realization - right.realization
      || left.biller.localeCompare(right.biller, "id")
    ))
    .slice(0, limit)
    .map((row) => row.username));
}

function getLpbCoordinateAnalysis(rows = state.lpbMonitoring.latestRows) {
  const groupsByCoordinate = new Map();
  (rows || []).forEach((row) => {
    const coordinates = normalizeLpbCoordinatePair(row.latitude, row.longitude);
    if (!coordinates) return;
    const key = `${coordinates.latitude.toFixed(6)},${coordinates.longitude.toFixed(6)}`;
    if (!groupsByCoordinate.has(key)) {
      groupsByCoordinate.set(key, { key, ...coordinates, rows: [] });
    }
    groupsByCoordinate.get(key).rows.push(row);
  });
  const groups = [...groupsByCoordinate.values()]
    .sort((left, right) => left.key.localeCompare(right.key));
  const duplicateGroups = groups
    .filter((group) => group.rows.length > 1)
    .sort((left, right) => right.rows.length - left.rows.length || left.key.localeCompare(right.key));
  const validCount = groups.reduce((total, group) => total + group.rows.length, 0);
  return {
    totalCount: (rows || []).length,
    validCount,
    missingCount: Math.max(0, (rows || []).length - validCount),
    groups,
    duplicateGroups,
  };
}

function setLpbView(view) {
  lpbActiveView = view === "map" ? "map" : "table";
  els.lpbViewButtons.forEach((button) => {
    const active = button.dataset.lpbView === lpbActiveView;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  });
  els.lpbViewPanels.forEach((panel) => {
    panel.hidden = panel.dataset.lpbViewPanel !== lpbActiveView;
  });
  if (lpbActiveView === "map") {
    window.requestAnimationFrame(() => renderLpbCoordinateFeature());
  } else {
    destroyLpbCoordinateMap();
  }
}

function setLpbMapFilter(filter) {
  lpbMapFilter = filter === "duplicates" ? "duplicates" : "all";
  els.lpbMapFilterButtons.forEach((button) => {
    const active = button.dataset.lpbMapFilter === lpbMapFilter;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  if (lpbActiveView === "map") renderLpbCoordinateFeature();
}

function renderLpbCoordinateFeature() {
  if (!els.lpbCoordinateStatus) return;
  const analysis = getLpbCoordinateAnalysis();
  if (els.lpbCoordinateValidCount) els.lpbCoordinateValidCount.textContent = formatNumber(analysis.validCount);
  if (els.lpbCoordinateUniqueCount) els.lpbCoordinateUniqueCount.textContent = formatNumber(analysis.groups.length);
  if (els.lpbCoordinateDuplicateCount) els.lpbCoordinateDuplicateCount.textContent = formatNumber(analysis.duplicateGroups.length);
  if (els.lpbCoordinateMissingCount) els.lpbCoordinateMissingCount.textContent = formatNumber(analysis.missingCount);
  if (els.lpbDuplicateBadge) els.lpbDuplicateBadge.textContent = formatNumber(analysis.duplicateGroups.length);
  if (!analysis.totalCount) {
    els.lpbCoordinateStatus.textContent = "Upload hasil LPB terbaru untuk menampilkan koordinat.";
  } else if (!analysis.validCount) {
    els.lpbCoordinateStatus.textContent = "Data LPB terbaru belum memiliki koordinat yang dapat dibaca.";
  } else {
    const duplicateText = analysis.duplicateGroups.length
      ? `${formatNumber(analysis.duplicateGroups.length)} titik identik ditemukan.`
      : "Tidak ada titik identik.";
    els.lpbCoordinateStatus.textContent = `${formatNumber(analysis.validCount)} dari ${formatNumber(analysis.totalCount)} IDPEL memiliki koordinat. ${duplicateText}`;
  }
  renderLpbDuplicateList(analysis.duplicateGroups);
  if (lpbActiveView === "map") renderLpbCoordinateMap(analysis);
}

function renderLpbDuplicateList(groups) {
  if (!els.lpbDuplicateList) return;
  if (!groups.length) {
    els.lpbDuplicateList.innerHTML = '<p class="lpb-duplicate-empty">Belum ada koordinat identik.</p>';
    return;
  }
  els.lpbDuplicateList.innerHTML = groups.slice(0, 100).map((group) => {
    const customers = group.rows.slice(0, 8).map((row) => {
      const petugas = LPB_PETUGAS.find((item) => item.username.toLowerCase() === row.username);
      const label = petugas?.biller || row.username.toUpperCase();
      return `<li><strong>${escapeHtml(row.idpel)}</strong><span>${escapeHtml(label)}</span></li>`;
    }).join("");
    const remainder = group.rows.length > 8 ? `<p>+${formatNumber(group.rows.length - 8)} IDPEL lainnya</p>` : "";
    return `<article class="lpb-duplicate-item">
      <header>
        <div><strong>${escapeHtml(group.key)}</strong><span>${formatNumber(group.rows.length)} IDPEL</span></div>
        <button type="button" data-lpb-coordinate-key="${escapeHtml(group.key)}" title="Fokus ke titik ini" aria-label="Fokus ke koordinat ${escapeHtml(group.key)}"><i data-lucide="locate-fixed" aria-hidden="true"></i></button>
      </header>
      <ul>${customers}</ul>
      ${remainder}
    </article>`;
  }).join("");
  window.lucide?.createIcons();
}

function renderLpbCoordinateMap(analysis) {
  if (!els.lpbCoordinateMap || !els.lpbCoordinateMapEmpty) return;
  const groups = lpbMapFilter === "duplicates" ? analysis.duplicateGroups : analysis.groups;
  destroyLpbCoordinateMap();
  if (!window.L) {
    showLpbMapEmpty("Peta tidak dapat dimuat. Data koordinat dan deteksi titik identik tetap tersedia.");
    return;
  }
  if (!groups.length) {
    const message = lpbMapFilter === "duplicates"
      ? "Tidak ada koordinat identik pada data LPB terbaru."
      : "Belum ada koordinat yang dapat dipetakan.";
    showLpbMapEmpty(message);
    return;
  }
  els.lpbCoordinateMapEmpty.hidden = true;
  lpbCoordinateMapInstance = window.L.map(els.lpbCoordinateMap, {
    preferCanvas: true,
    zoomControl: true,
  });
  window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(lpbCoordinateMapInstance);
  lpbCoordinateLayer = window.L.layerGroup().addTo(lpbCoordinateMapInstance);
  lpbCoordinateMarkers = new Map();
  groups.forEach((group) => {
    const duplicate = group.rows.length > 1;
    const marker = window.L.circleMarker([group.latitude, group.longitude], {
      radius: duplicate ? 8 : 5,
      color: duplicate ? "#b91c1c" : "#047a86",
      weight: duplicate ? 2.5 : 1.5,
      fillColor: duplicate ? "#ef4444" : "#14b8a6",
      fillOpacity: 0.82,
    });
    marker.bindPopup(buildLpbCoordinatePopup(group));
    marker.addTo(lpbCoordinateLayer);
    lpbCoordinateMarkers.set(group.key, marker);
  });
  if (groups.length === 1) {
    lpbCoordinateMapInstance.setView([groups[0].latitude, groups[0].longitude], 16);
  } else {
    const bounds = window.L.latLngBounds(groups.map((group) => [group.latitude, group.longitude]));
    lpbCoordinateMapInstance.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
  }
  window.setTimeout(() => lpbCoordinateMapInstance?.invalidateSize(), 50);
}

function buildLpbCoordinatePopup(group) {
  const customers = group.rows.slice(0, 8).map((row) => `<li>${escapeHtml(row.idpel)}</li>`).join("");
  const remainder = group.rows.length > 8 ? `<p>+${formatNumber(group.rows.length - 8)} IDPEL lainnya</p>` : "";
  return `<div class="lpb-map-popup"><strong>${group.rows.length > 1 ? "Koordinat identik" : "Lokasi LPB"}</strong><span>${escapeHtml(group.key)}</span><ul>${customers}</ul>${remainder}</div>`;
}

function showLpbMapEmpty(message) {
  if (!els.lpbCoordinateMapEmpty) return;
  els.lpbCoordinateMapEmpty.textContent = message;
  els.lpbCoordinateMapEmpty.hidden = false;
}

function destroyLpbCoordinateMap() {
  if (lpbCoordinateMapInstance) lpbCoordinateMapInstance.remove();
  lpbCoordinateMapInstance = null;
  lpbCoordinateLayer = null;
  lpbCoordinateMarkers = new Map();
  if (els.lpbCoordinateMap) els.lpbCoordinateMap.innerHTML = "";
}

function handleLpbDuplicateFocus(event) {
  const button = event.target.closest("[data-lpb-coordinate-key]");
  if (!button || !lpbCoordinateMapInstance) return;
  const key = button.dataset.lpbCoordinateKey;
  const marker = lpbCoordinateMarkers.get(key);
  const group = getLpbCoordinateAnalysis().groups.find((item) => item.key === key);
  if (!marker || !group) return;
  lpbCoordinateMapInstance.setView([group.latitude, group.longitude], 18);
  marker.openPopup();
}

function renderLpbOverview() {
  if (!els.lpbOverviewPercent) return;
  const month = state.kogolDashboard.selectedMonth;
  const latestDate = (state.lpbMonitoring.latestRows || [])
    .map((row) => row.readDate).filter(isIsoDate).sort().at(-1) || "";
  const sameMonth = latestDate.startsWith(`${month}-`);
  const data = sameMonth ? getLpbReportData(`${month}-01`, latestDate) : null;
  const target = data?.totals.target || 0;
  const realization = data?.totals.realization || 0;
  const available = Boolean(data && target);
  const percent = available ? (realization / target) * 100 : 0;
  const label = available ? `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(percent)}%` : "-";
  const progress = Math.max(0, Math.min(100, percent));
  els.lpbOverviewRealization.textContent = available ? formatNumber(realization) : "-";
  els.lpbOverviewRealizationDetail.textContent = available ? "IDPEL telah selesai" : "IDPEL selesai";
  els.lpbOverviewTarget.textContent = available ? formatNumber(target) : "-";
  els.lpbOverviewRemaining.textContent = available ? formatNumber(Math.max(0, target - realization)) : "-";
  els.lpbOverviewPercent.textContent = label;
  els.lpbOverviewPercentBar.style.width = `${progress}%`;
  els.lpbOverviewPercentageCard.setAttribute("aria-label", available
    ? `Persentase realisasi LPB ${label}`
    : "Persentase realisasi LPB belum tersedia");
  if (!latestDate) {
    els.lpbOverviewStatus.textContent = "Upload LPB bulan terbaru untuk melihat realisasi.";
  } else if (!sameMonth) {
    els.lpbOverviewStatus.textContent = `Belum ada data LPB untuk ${window.SimontokKogolDashboard.formatMonth(month)}. File terbaru bertanggal ${formatShortDate(latestDate)}.`;
  } else if (!target) {
    els.lpbOverviewStatus.textContent = "Atur target bulanan per biller di Monitoring LPB.";
  } else {
    const warning = state.lpbMonitoring.previousIds.length ? "" : " LPB bulan sebelumnya belum diunggah; data hangus belum disaring.";
    els.lpbOverviewStatus.textContent = `Realisasi bersih hingga ${formatShortDate(latestDate)} dari target ${LPB_PETUGAS.length} petugas.${warning}`;
  }
}

function renderLpbMonitoring() {
  if (!els.lpbTableHead || !els.lpbTableBody) return;
  renderLpbOverview();
  const data = getLpbReportData();
  syncLpbControls();
  if (els.lpbLatestCount) els.lpbLatestCount.textContent = formatNumber(data.latestCount);
  if (els.lpbDuplicateCount) els.lpbDuplicateCount.textContent = formatNumber(data.duplicateCount);
  if (els.lpbEligibleCount) els.lpbEligibleCount.textContent = formatNumber(data.eligibleCount);
  if (els.lpbTableDate) els.lpbTableDate.textContent = formatLpbReportDate(data.endDate);
  renderLpbCoordinateFeature();
  const fixedColumns = 7;
  els.lpbTableHead.innerHTML = `
    <tr>
      <th>NO</th><th>BILLER</th><th>KOORD</th><th>TARGET<br />BULANAN</th>
      ${data.dates.map((date) => `<th>${Number(date.slice(-2))}</th>`).join("")}
      <th>REALISASI</th><th>%</th><th>KURANG</th>
    </tr>
  `;
  if (!state.lpbMonitoring.latestRows.length) {
    els.lpbTableBody.innerHTML = `<tr><td class="empty-state" colspan="${fixedColumns + data.dates.length}">Upload file LPB bulan terbaru untuk menampilkan monitoring.</td></tr>`;
    updateLpbUploadStatuses();
    return;
  }
  const lowestPerformerUsernames = getLpbLowestPerformerUsernames(data);
  let body = "";
  data.groups.forEach((group) => {
    group.rows.forEach((row, index) => {
      const achieved = row.percent >= 1;
      const lowestPerformer = lowestPerformerUsernames.has(row.username);
      const rowClasses = [achieved ? "lpb-achieved-row" : "", lowestPerformer ? "lpb-low-performer" : ""].filter(Boolean).join(" ");
      body += `<tr class="${rowClasses}">
        <td>${index + 1}</td>
        <td class="lpb-biller">${escapeHtml(row.biller)}</td>
        ${index === 0 ? `<td class="lpb-coordinator" rowspan="${group.rows.length}">${escapeHtml(group.coordinator)}</td>` : ""}
        <td class="lpb-number">${formatNumber(row.target)}</td>
        ${data.dates.map((date) => `<td class="lpb-number${row.daily[date] ? "" : " lpb-empty-daily"}"${row.daily[date] ? "" : ' title="Belum ada realisasi harian"'}>${row.daily[date] ? formatNumber(row.daily[date]) : ""}</td>`).join("")}
        <td class="lpb-number lpb-realization-cell"${lowestPerformer ? ' title="Tiga realisasi terendah"' : ""}><strong>${formatNumber(row.realization)}</strong></td>
        <td class="lpb-percent${achieved ? " is-achieved" : ""}" style="--lpb-progress:${Math.min(100, Math.round(row.percent * 100))}%">${Math.round(row.percent * 100)}%</td>
        <td class="lpb-number"><strong>${formatNumber(row.remaining)}</strong></td>
      </tr>`;
    });
    body += renderLpbTotalRow(group.totals, data.dates, "TOTAL", "lpb-subtotal-row");
  });
  body += renderLpbTotalRow(data.totals, data.dates, "TOTAL", "lpb-grand-total-row");
  els.lpbTableBody.innerHTML = body;
  updateLpbUploadStatuses();
}

function renderLpbTotalRow(totals, dates, label, className) {
  return `<tr class="${className}">
    <td colspan="3"><strong>${label}</strong></td>
    <td>${formatNumber(totals.target)}</td>
    ${dates.map((date) => `<td>${totals.daily[date] ? formatNumber(totals.daily[date]) : ""}</td>`).join("")}
    <td>${formatNumber(totals.realization)}</td>
    <td>${Math.round(totals.percent * 100)}%</td>
    <td>${formatNumber(totals.remaining)}</td>
  </tr>`;
}

function updateLpbUploadStatuses() {
  setLpbUploadStatus("previous", els.lpbPreviousStatus, state.lpbMonitoring.previousIds.length, "IDPEL bulan sebelumnya");
  setLpbUploadStatus("latest", els.lpbLatestStatus, state.lpbMonitoring.latestRows.length, "IDPEL bulan terbaru");
}

function setLpbUploadStatus(kind, element, count, label) {
  if (!element) return;
  const meta = state.lpbMonitoring.uploadMeta?.[kind] || {};
  const uploadedAt = formatUploadTimestamp(meta.uploadedAt);
  element.innerHTML = count ? `<strong>${formatNumber(count)} ${escapeHtml(label)}</strong>${uploadedAt ? `<span>Terakhir upload: ${escapeHtml(uploadedAt)}</span>` : ""}` : "Belum ada data.";
  element.closest(".lpb-upload-card")?.classList.toggle("loaded", count > 0);
}

function formatLpbReportDate(date) {
  if (!isIsoDate(date)) return "PILIH RENTANG TANGGAL";
  return new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })
    .format(new Date(`${date}T00:00:00`)).toUpperCase();
}

function scheduleLpbSave() {
  window.clearTimeout(state.lpbSaveTimer);
  state.lpbSaveTimer = window.setTimeout(saveLpbDraft, 700);
}

async function saveLpbDraft() {
  await saveStoredData();
  if (!state.supabaseClient || !state.user || state.profile?.role !== "admin") return;
  const cloudPayload = await encodeCloudPayload({
    dil: state.dil,
    awal: state.awal,
    akhir: state.akhir,
    struk: state.struk,
    uploadMeta: state.uploadMeta,
    saldoAkhirRataRata: state.saldoAkhirRataRata,
    dailyPelunasan: state.dailyPelunasan,
    kogolDashboard: state.kogolDashboard,
    comparisonMonitoring: state.comparisonMonitoring,
    lpbMonitoring: state.lpbMonitoring,
  });
  const { error } = await state.supabaseClient.from("monitoring_app_state").upsert({
    id: CLOUD_STATE_ID,
    payload: cloudPayload,
    updated_by: state.user.id,
    updated_at: new Date().toISOString(),
  });
  if (error) setOnlineStatus(`Gagal menyimpan pengaturan Monitoring LPB: ${describeSupabaseError(error)}`);
}

function buildLpbExportRows(data) {
  const rows = [];
  const lowestPerformerUsernames = getLpbLowestPerformerUsernames(data);
  data.groups.forEach((group) => {
    group.rows.forEach((row, index) => rows.push({
      type: "detail",
      no: index + 1,
      biller: row.biller,
      coordinator: index === 0 ? group.coordinator : "",
      coordinatorSpan: index === 0 ? group.rows.length : 0,
      target: row.target,
      daily: row.daily,
      realization: row.realization,
      percent: row.percent,
      remaining: row.remaining,
      lowestPerformer: lowestPerformerUsernames.has(row.username),
    }));
    rows.push({ type: "subtotal", no: "", biller: "TOTAL", coordinator: "", ...group.totals });
  });
  rows.push({ type: "grand", no: "", biller: "TOTAL", coordinator: "", ...data.totals });
  return rows;
}

function getLpbExportCellStyle(row, column) {
  const detail = row.type === "detail";
  const achieved = detail && Number(row.percent || 0) >= 1;
  const lowestPerformer = detail && Boolean(row.lowestPerformer);
  const emptyDaily = detail && Boolean(column.date) && !Number(row.daily?.[column.date] || 0);
  let fill = row.type === "grand" ? "#808080"
    : row.type === "subtotal" ? "#a6a6a6"
      : lowestPerformer ? "#fee2e2"
        : achieved ? "#e2f0d9" : "#ffffff";
  let color = row.type === "grand" ? "#ffffff" : lowestPerformer ? "#991b1b" : "#111111";
  let progress = 0;
  let progressFill = "";

  if (detail && column.key === "coordinator") {
    fill = "#ffffff";
    color = "#111111";
  } else if (emptyDaily) {
    fill = "#fecaca";
    color = "#991b1b";
  } else if (detail && column.key === "percent") {
    if (achieved) {
      fill = "#00b050";
      color = "#ffffff";
    } else if (lowestPerformer) {
      fill = "#fecaca";
      color = "#991b1b";
    } else {
      fill = "#ffffff";
      progress = Math.max(0, Math.min(1, Number(row.percent || 0)));
      progressFill = "#63be7b";
    }
  }

  return {
    fill,
    color,
    progress,
    progressFill,
    bold: row.type !== "detail" || ["biller", "realization", "percent", "remaining"].includes(column.key),
  };
}

function exportLpbExcel() {
  const data = getLpbReportData();
  if (!state.lpbMonitoring.latestRows.length) {
    alert("Upload LPB bulan terbaru terlebih dahulu.");
    return;
  }
  startProgress("Download Excel LPB", "Menyusun tabel Monitoring LPB...");
  const headers = ["NO", "BILLER", "KOORD", "TARGET BULANAN", ...data.dates.map((date) => Number(date.slice(-2))), "REALISASI", "%", "KURANG"];
  const exportRows = buildLpbExportRows(data);
  const exportColumns = [
    { key: "no" }, { key: "biller" }, { key: "coordinator" }, { key: "target" },
    ...data.dates.map((date) => ({ key: date, date })),
    { key: "realization" }, { key: "percent" }, { key: "remaining" },
  ];
  const matrix = [
    ["MONITORING LPB ULP SABAK"],
    [formatLpbReportDate(data.endDate)],
    [],
    headers,
    ...exportRows.map((row) => [
      row.no,
      row.biller,
      row.coordinator,
      row.target,
      ...data.dates.map((date) => row.daily?.[date] || ""),
      row.realization,
      row.percent,
      row.remaining,
    ]),
  ];
  const worksheet = XLSX.utils.aoa_to_sheet(matrix);
  const lastColumn = headers.length - 1;
  worksheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastColumn } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastColumn } },
  ];
  let coordinatorStartRow = 4;
  data.groups.forEach((group) => {
    worksheet["!merges"].push({
      s: { r: coordinatorStartRow, c: 2 },
      e: { r: coordinatorStartRow + group.rows.length - 1, c: 2 },
    });
    coordinatorStartRow += group.rows.length + 1;
  });
  worksheet["!cols"] = [
    { wch: 6 }, { wch: 24 }, { wch: 18 }, { wch: 14 },
    ...data.dates.map(() => ({ wch: 6 })),
    { wch: 12 }, { wch: 9 }, { wch: 12 },
  ];
  applyWorksheetTableBorders(worksheet);
  const range = XLSX.utils.decode_range(worksheet["!ref"]);
  for (let row = range.s.r; row <= range.e.r; row += 1) {
    for (let col = range.s.c; col <= range.e.c; col += 1) {
      const ref = XLSX.utils.encode_cell({ r: row, c: col });
      if (!worksheet[ref]) worksheet[ref] = { t: "s", v: "" };
      const exportRow = exportRows[row - 4];
      const cellStyle = exportRow ? getLpbExportCellStyle(exportRow, exportColumns[col]) : null;
      const fill = row <= 1 ? "FFFFFFFF"
        : row === 3 ? "FF92D050"
          : `FF${(cellStyle?.fill || "#ffffff").slice(1).toUpperCase()}`;
      worksheet[ref].s = {
        ...(worksheet[ref].s || {}),
        font: {
          name: "Arial",
          sz: row <= 1 ? 14 : 10,
          bold: row <= 3 || Boolean(cellStyle?.bold),
          color: cellStyle ? { rgb: `FF${cellStyle.color.slice(1).toUpperCase()}` } : undefined,
        },
        alignment: { horizontal: col === 1 ? "left" : "center", vertical: "center", wrapText: true },
        fill: { fgColor: { rgb: fill } },
      };
    }
  }
  const percentColumn = headers.length - 2;
  for (let row = 4; row < matrix.length; row += 1) {
    const ref = XLSX.utils.encode_cell({ r: row, c: percentColumn });
    if (worksheet[ref]) worksheet[ref].z = "0%";
  }
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Monitoring LPB");
  const suffix = data.endDate || new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `monitoring-lpb-${suffix}.xlsx`);
  finishProgress("Download Excel Monitoring LPB selesai.");
}

function exportLpbJpg() {
  const data = getLpbReportData();
  if (!state.lpbMonitoring.latestRows.length) {
    alert("Upload LPB bulan terbaru terlebih dahulu.");
    return;
  }
  startProgress("Download JPG LPB", "Menggambar tabel Monitoring LPB...");
  const rows = buildLpbExportRows(data);
  const columns = [
    { key: "no", label: "NO", width: 48, align: "center" },
    { key: "biller", label: "BILLER", width: 190, align: "left" },
    { key: "coordinator", label: "KOORD", width: 150, align: "center" },
    { key: "target", label: "TARGET BULANAN", width: 124, align: "center" },
    ...data.dates.map((date) => ({ key: date, label: String(Number(date.slice(-2))), width: 50, align: "center", date })),
    { key: "realization", label: "REALISASI", width: 92, align: "center" },
    { key: "percent", label: "%", width: 72, align: "center" },
    { key: "remaining", label: "KURANG", width: 88, align: "center" },
  ];
  const scale = 2;
  const margin = 12;
  const titleHeight = 72;
  const headerHeight = 44;
  const rowHeight = 30;
  const width = columns.reduce((sum, column) => sum + column.width, 0) + margin * 2;
  const height = titleHeight + headerHeight + rows.length * rowHeight + margin;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#111111";
  ctx.textAlign = "center";
  ctx.font = "700 20px Arial";
  ctx.fillText("MONITORING LPB ULP SABAK", width / 2, 27);
  ctx.font = "700 15px Arial";
  ctx.fillText(formatLpbReportDate(data.endDate), width / 2, 52);
  let x = margin;
  columns.forEach((column) => {
    drawCell(ctx, x, titleHeight, column.width, headerHeight, column.label, {
      fill: "#92d050", bold: true, align: "center", borderColor: "#111111", fontSize: 12,
    });
    x += column.width;
  });
  let y = titleHeight + headerHeight;
  rows.forEach((row) => {
    x = margin;
    columns.forEach((column) => {
      let value = row[column.key];
      if (column.date) value = row.daily?.[column.date] || "";
      if (column.key === "percent") value = `${Math.round(Number(row.percent || 0) * 100)}%`;
      if (["target", "realization", "remaining"].includes(column.key)) value = formatNumber(value);
      if (column.key === "coordinator" && row.type === "detail" && !row.coordinatorSpan) {
        x += column.width;
        return;
      }
      const cellHeight = column.key === "coordinator" && row.coordinatorSpan
        ? rowHeight * row.coordinatorSpan
        : rowHeight;
      const cellStyle = getLpbExportCellStyle(row, column);
      drawCell(ctx, x, y, column.width, cellHeight, value ?? "", {
        ...cellStyle,
        align: column.align,
        borderColor: "#111111",
        fontSize: 12,
      });
      x += column.width;
    });
    y += rowHeight;
  });
  const link = document.createElement("a");
  const suffix = data.endDate || new Date().toISOString().slice(0, 10);
  link.download = `monitoring-lpb-${suffix}.jpg`;
  link.href = canvas.toDataURL("image/jpeg", 0.95);
  link.click();
  finishProgress("Download JPG Monitoring LPB selesai.");
}

function recompute() {
  const dilMap = buildDilMap(state.dil);
  const awalGrouped = groupSaldoByPetugas(state.awal, dilMap, "saldo awal");
  const akhirGrouped = groupSaldoByPetugas(state.akhir, dilMap, "saldo akhir");
  const petugasNames = new Set([...awalGrouped.keys(), ...akhirGrouped.keys(), ...dilMap.petugasNames]);
  const report = [];

  for (const petugas of petugasNames) {
    const awal = awalGrouped.get(petugas) || emptySide();
    const akhir = akhirGrouped.get(petugas) || emptySide();
    const pelunasanPel = awal.count - akhir.count;
    const pelunasanRupiah = awal.rupiah - akhir.rupiah;
    report.push({
      petugas,
      awalId: awal.count,
      awalRupiah: awal.rupiah,
      akhirId: akhir.count,
      akhirRupiah: akhir.rupiah,
      pelunasanPel,
      pelunasanRupiah,
      persenPel: percentage(pelunasanPel, awal.count),
      persenTagihan: percentage(pelunasanRupiah, awal.rupiah),
    });
  }

  state.report = report.filter((row) => row.awalId || row.akhirId);
  state.totals = computeTotals(state.report);
  state.remainingByPetugas = buildRemainingByPetugas(akhirGrouped);
  state.anomalies = [
    ...dilMap.anomalies,
    ...awalGrouped.anomalies,
    ...akhirGrouped.anomalies,
    ...findGrowthAnomalies(state.report),
  ];

  updateFileStatuses();
  render();
  renderDailyPelunasanTable();
  renderComparisonMonitoring();
}

function buildDilMap(rows) {
  const byId = new Map();
  const petugasNames = new Set();
  const anomalies = [];

  for (const row of rows) {
    const petugas = row.petugas || "PETUGAS KOSONG";
    if (!row.petugas) {
      anomalies.push({
        type: "DIL petugas kosong",
        message: `IDPEL ${row.idpel} tidak memiliki nama petugas.`,
      });
    }
    if (byId.has(row.idpel)) {
      anomalies.push({
        type: "DIL duplikat",
        message: `IDPEL ${row.idpel} muncul lebih dari satu kali di DIL.`,
      });
    }
    byId.set(row.idpel, { ...row, petugas });
    petugasNames.add(petugas);
  }

  return { byId, petugasNames, anomalies };
}

function groupSaldoByPetugas(rows, dilMap, label, options = {}) {
  const grouped = new Map();
  const seen = new Set();
  const duplicates = new Set();
  const anomalies = [];

  for (const row of rows) {
    if (seen.has(row.idpel)) duplicates.add(row.idpel);
    seen.add(row.idpel);

    const dil = dilMap.byId.get(row.idpel);
    const dilPetugas = options.allowDirectPetugas ? resolvePerformancePetugas(dil?.petugas) : dil?.petugas;
    const directPetugas = options.allowDirectPetugas ? resolvePerformancePetugas(row.petugas) : "";
    if (!dilPetugas && !directPetugas) {
      const sourcePetugas = cleanText(row.petugas);
      anomalies.push({
        type: `IDPEL ${label} di luar 17 biller`,
        ignored: true,
        message: sourcePetugas
          ? `IDPEL ${row.idpel} (${row.nama || "tanpa nama"}) diabaikan karena nilai "${sourcePetugas}" bukan nama salah satu dari 17 biller dan IDPEL tidak ada di DIL.`
          : `IDPEL ${row.idpel} (${row.nama || "tanpa nama"}) diabaikan karena tidak ada di DIL.`,
      });
      continue;
    }

    const petugas = directPetugas || dilPetugas;
    const current = grouped.get(petugas) || emptySide();
    current.ids.add(row.idpel);
    current.rupiah += row.rupiah;
    current.count = current.ids.size;
    const existingDetail = current.rowMap.get(row.idpel);
    if (existingDetail) {
      existingDetail.rptag += row.rupiah;
      existingDetail.lembar += row.lembar;
    } else {
      current.rowMap.set(row.idpel, {
        idpel: row.idpel,
        nama: row.nama || dil?.nama || "",
        tarif: row.tarif,
        daya: row.daya,
        alamat: row.alamat,
        lembar: row.lembar,
        kolok: dil?.kolok || row.kolok || "",
        koked: dil?.koked || row.koked || "",
        rptag: row.rupiah,
        kogol: row.kogol,
        petugas,
      });
    }
    grouped.set(petugas, current);
  }

  for (const idpel of duplicates) {
    anomalies.push({
      type: `IDPEL duplikat di ${label}`,
      message: `IDPEL ${idpel} muncul lebih dari satu kali. Nilainya dijumlahkan, jumlah pelanggan tetap dihitung satu.`,
    });
  }

  grouped.anomalies = anomalies;
  return grouped;
}

function buildRemainingByPetugas(akhirGrouped) {
  const details = new Map();
  for (const [petugas, value] of akhirGrouped.entries()) {
    details.set(petugas, sortRemainingRows([...value.rowMap.values()]));
  }
  return details;
}

function findGrowthAnomalies(report) {
  return report
    .filter((row) => row.akhirRupiah > row.awalRupiah || row.akhirId > row.awalId)
    .map((row) => ({
      type: "Saldo akhir naik",
      message: `${row.petugas}: saldo akhir lebih besar dari saldo awal pada IDPEL atau rupiah.`,
    }));
}

function computeTotals(rows) {
  const totals = rows.reduce((acc, row) => {
    acc.awalId += row.awalId;
    acc.awalRupiah += row.awalRupiah;
    acc.akhirId += row.akhirId;
    acc.akhirRupiah += row.akhirRupiah;
    acc.pelunasanPel += row.pelunasanPel;
    acc.pelunasanRupiah += row.pelunasanRupiah;
    return acc;
  }, emptyTotals());

  totals.persenPel = percentage(totals.pelunasanPel, totals.awalId);
  totals.persenTagihan = percentage(totals.pelunasanRupiah, totals.awalRupiah);
  return totals;
}

function render() {
  renderOverviewDashboard();
  if (state.profile?.role === "petugas") return;
  renderAdminHeader();
  const rows = getVisibleRows();
  const lowPerformerNames = getLowPerformerNames(state.report);

  els.tableBody.innerHTML = rows.length
    ? rows.map((row, index) => renderRow(row, index + 1, lowPerformerNames)).join("")
    : `<tr><td class="empty-state" colspan="10">Belum ada data yang cocok.</td></tr>`;

  els.tableFoot.innerHTML = state.report.length ? renderTotals(state.totals) : "";
  els.exportButton.disabled = state.report.length === 0;
  if (els.exportJpgButton) els.exportJpgButton.disabled = state.report.length === 0;
  if (els.metricAwal) els.metricAwal.textContent = formatRupiah(state.totals.awalRupiah);
  if (els.metricAkhir) els.metricAkhir.textContent = formatRupiah(state.totals.akhirRupiah);
  if (els.metricPelunasan) els.metricPelunasan.textContent = formatRupiah(state.totals.pelunasanRupiah);
  if (els.metricPersen) els.metricPersen.textContent = formatPercent(state.totals.persenTagihan);
  renderAnomalies();
  if (state.invoiceMode === "batch") renderInvoiceBatchControls();
}

function renderOverviewDashboard() {
  debtPerformanceController.syncContext();
  kogolDashboardController.syncContext();
  const petugasMode = state.profile?.role === "petugas";
  renderOverviewOfficerList(petugasMode);
  renderOverviewDataStatus();
}

function renderOverviewOfficerList(petugasMode) {
  if (!els.overviewOfficerList) return;
  if (petugasMode) {
    const total = state.petugasRows.reduce((sum, row) => sum + Number(row.rptag || 0), 0);
    els.overviewOfficerList.innerHTML = `
      <div class="overview-officer-head"><span>#</span><span>Petugas</span><span>Sisa tagihan</span><span>Pelanggan</span></div>
      <button class="overview-officer-row" type="button" data-overview-petugas="${escapeHtml(state.profile?.petugas || "")}">
        <span class="overview-officer-rank">1</span>
        <span class="overview-officer-name"><strong>${escapeHtml(state.profile?.petugas || "Petugas")}</strong><small>Daftar pelanggan akun ini</small></span>
        <span class="overview-officer-balance">${formatRupiah(total)}</span>
        <span class="overview-officer-score"><strong>${formatNumber(state.petugasRows.length)}</strong></span>
      </button>
    `;
    return;
  }

  const rows = [...state.report]
    .filter((row) => row.awalRupiah > 0)
    .sort((a, b) => a.persenTagihan - b.persenTagihan || b.akhirRupiah - a.akhirRupiah)
    .slice(0, 6);
  els.overviewOfficerList.innerHTML = rows.length
    ? `
      <div class="overview-officer-head"><span>#</span><span>Petugas</span><span>Sisa tagihan</span><span>Pencapaian</span></div>
      ${rows.map((row, index) => `
        <button class="overview-officer-row" type="button" data-overview-petugas="${escapeHtml(row.petugas)}">
          <span class="overview-officer-rank">${index + 1}</span>
          <span class="overview-officer-name"><strong>${escapeHtml(row.petugas)}</strong><small>${formatNumber(row.akhirId)} IDPEL tersisa</small></span>
          <span class="overview-officer-balance">${formatRupiah(row.akhirRupiah)}</span>
          <span class="overview-officer-score">
            <i class="overview-officer-meter"><b style="width:${Math.max(0, Math.min(100, row.persenTagihan || 0))}%"></b></i>
            <strong>${formatPercent(row.persenTagihan)}</strong>
          </span>
        </button>
      `).join("")}
      <div class="overview-performance-legend"><span><i class="is-priority"></i>Di bawah 60%: prioritas</span><span><i class="is-warning"></i>60–79%: perlu dorongan</span></div>
    `
    : '<p class="overview-empty">Belum ada data petugas. Upload DIL, saldo awal, dan saldo akhir terlebih dahulu.</p>';
}

function renderOverviewDataStatus() {
  setOverviewDataStatus(els.overviewDilStatus, "dil", state.dil.length);
  setOverviewDataStatus(els.overviewAwalStatus, "awal", state.awal.length);
  setOverviewDataStatus(els.overviewAkhirStatus, "akhir", state.akhir.length);
}

function setOverviewDataStatus(element, kind, count) {
  if (!element) return;
  const timestamp = formatDateTime(state.uploadMeta?.[kind]?.uploadedAt);
  element.innerHTML = count
    ? `${formatNumber(count)} baris${timestamp && timestamp !== "-" ? `<small>${escapeHtml(timestamp)}</small>` : ""}`
    : "Belum tersedia";
  element.closest(".overview-status-row")?.classList.toggle("is-ready", count > 0);
}

function handleOverviewOfficerClick(event) {
  const button = event.target.closest("[data-overview-petugas]");
  if (!button) return;
  if (state.profile?.role !== "petugas" && els.searchInput) {
    els.searchInput.value = button.dataset.overviewPetugas || "";
    render();
  }
  switchTab("laporan");
  if (state.profile?.role === "admin") openCurrentKogol0Detail({ showDashboardBack: true });
}

function getLowPerformerNames(rows) {
  return new Set(
    [...rows]
      .filter((row) => row.awalRupiah > 0)
      .sort((a, b) => a.persenTagihan - b.persenTagihan)
      .slice(0, 5)
      .map((row) => row.petugas)
  );
}

function getVisibleRows() {
  const query = els.searchInput.value.trim().toUpperCase();
  const sort = els.sortSelect.value;

  return [...state.report]
    .filter((row) => !query || row.petugas.includes(query))
    .sort((a, b) => {
      if (sort === "persenAsc") return a.persenTagihan - b.persenTagihan;
      if (sort === "persenDesc") return b.persenTagihan - a.persenTagihan;
      if (sort === "tagihanDesc") return b.akhirRupiah - a.akhirRupiah;
      if (sort === "awalDesc") return b.awalRupiah - a.awalRupiah;
      if (sort === "nameAsc") return a.petugas.localeCompare(b.petugas);
      return b.akhirRupiah - a.akhirRupiah;
    });
}

function renderRow(row, number, lowPerformerNames) {
  const performanceClass = isFullyCleared(row)
    ? "perfect-performer"
    : lowPerformerNames.has(row.petugas)
    ? "low-performer"
    : row.persenTagihan < 85
      ? "medium-performer"
      : "good-performer";

  return `
    <tr class="${performanceClass}">
      <td>${number}</td>
      <td class="name-cell">${escapeHtml(row.petugas)}</td>
      <td>${formatNumber(row.awalId)}</td>
      <td>${formatRupiah(row.awalRupiah)}</td>
      <td>${renderAkhirCountButton(row)}</td>
      <td>${formatRupiah(row.akhirRupiah)}</td>
      <td>${formatNumber(row.pelunasanPel)}</td>
      <td>${formatRupiah(row.pelunasanRupiah)}</td>
      <td class="percent-cell">${renderPercentMeter(row.persenPel)}</td>
      <td class="percent-cell">${renderPercentMeter(row.persenTagihan)}</td>
    </tr>
  `;
}

function isFullyCleared(row) {
  return row.awalId > 0 && row.awalRupiah > 0 && row.akhirId === 0 && row.akhirRupiah === 0;
}

function renderTotals(totals) {
  return `
    <tr>
      <td colspan="2">TOTAL</td>
      <td>${formatNumber(totals.awalId)}</td>
      <td>${formatRupiah(totals.awalRupiah)}</td>
      <td>${renderTotalAkhirButton(totals)}</td>
      <td>${formatRupiah(totals.akhirRupiah)}</td>
      <td>${formatNumber(totals.pelunasanPel)}</td>
      <td>${formatRupiah(totals.pelunasanRupiah)}</td>
      <td class="percent-cell">${renderPercentMeter(totals.persenPel)}</td>
      <td class="percent-cell">${renderPercentMeter(totals.persenTagihan)}</td>
    </tr>
  `;
}

function renderAkhirCountButton(row) {
  if (!row.akhirId) return "0";
  return `
    <button class="count-button" type="button" data-export-petugas="${escapeHtml(row.petugas)}">
      ${formatNumber(row.akhirId)}
    </button>
  `;
}

function renderTotalAkhirButton(totals) {
  if (!totals.akhirId) return "0";
  return `
    <button class="count-button" type="button" data-export-total="true">
      ${formatNumber(totals.akhirId)}
    </button>
  `;
}

function renderPercentMeter(value) {
  const display = formatPercent(value);
  const width = Math.max(0, Math.min(100, Math.round(value || 0)));
  return `
    <div class="percent-meter" style="--value: ${width}%">
      <div class="percent-fill"></div>
      <span>${display}</span>
    </div>
  `;
}

function renderAnomalies() {
  els.anomalyCount.textContent = state.anomalies.length;
  els.anomalyList.innerHTML = state.anomalies.length
    ? state.anomalies.slice(0, 250).map((item) => `
      <div class="anomaly-item">
        <strong>${escapeHtml(item.type)}</strong>
        <span>${escapeHtml(item.message)}</span>
      </div>
    `).join("")
    : `<div class="anomaly-item"><strong>Aman</strong><span>Belum ada anomali terdeteksi.</span></div>`;
}

function handleCountClick(event) {
  const button = event.target.closest(".count-button");
  if (!button) return;

  if (button.dataset.exportTotal) {
    openTotalExportModal();
    return;
  }

  const petugas = button.dataset.exportPetugas;
  if (petugas) openPetugasExportModal(petugas);
}

function openPetugasExportModal(petugas) {
  const rows = getRemainingRows(petugas);
  const missing = countMissingDetailRows(rows);
  state.pendingExport = { type: "single", petugas };
  els.exportModalTitle.textContent = "Export Pelanggan Tersisa";
  els.exportModalSubtitle.textContent = `${petugas} - ${formatNumber(rows.length)} pelanggan tersisa.`;
  els.exportModalBody.innerHTML = `
    <div class="anomaly-item">
      <strong>${escapeHtml(petugas)}</strong>
      <span>File Excel akan berisi NO, IDPEL, NAMA, TARIF, DAYA, ALAMAT, LEMBAR, KOLOK, KOKED, dan RPTAG.</span>
    </div>
    ${missing ? `
      <div class="anomaly-item warning-item">
        <strong>Detail belum lengkap</strong>
        <span>${formatNumber(missing)} baris masih kosong pada TARIF/DAYA/ALAMAT/LEMBAR/KOLOK/KOKED. Upload ulang DIL dan saldo akhir setelah revisi ini.</span>
      </div>
    ` : ""}
  `;
  els.exportModal.hidden = false;
}

function openTotalExportModal() {
  const choices = [...state.remainingByPetugas.entries()]
    .filter(([, rows]) => rows.length)
    .sort(([a], [b]) => a.localeCompare(b));

  state.pendingExport = { type: "multiple" };
  els.exportModalTitle.textContent = "Export Per Petugas";
  els.exportModalSubtitle.textContent = "Pilih ALL untuk satu file semua petugas, atau pilih petugas untuk file terpisah.";
  els.exportModalBody.innerHTML = choices.length
    ? `
      <div class="choice-list">
        <div class="choice-row all-choice">
          <label>
            <input type="checkbox" name="exportAllPetugas" value="ALL" />
            ALL - Semua petugas dalam 1 file
          </label>
          <span>${formatNumber(choices.reduce((sum, [, rows]) => sum + rows.length, 0))} pelanggan</span>
        </div>
        ${choices.map(([petugas, rows]) => `
          <div class="choice-row">
            <label>
              <input type="checkbox" name="petugasExport" value="${escapeHtml(petugas)}" checked />
              ${escapeHtml(petugas)}
            </label>
            <span>${formatNumber(rows.length)} pelanggan</span>
          </div>
        `).join("")}
      </div>
    `
    : `<div class="anomaly-item"><strong>Tidak ada data</strong><span>Saldo akhir pelanggan tersisa masih kosong.</span></div>`;
  els.exportModal.hidden = false;
}

function closeExportModal() {
  els.exportModal.hidden = true;
  state.pendingExport = null;
}

function confirmPendingExport() {
  if (!state.pendingExport) return;

  if (state.pendingExport.type === "single") {
    exportRemainingForPetugas(state.pendingExport.petugas);
    closeExportModal();
    return;
  }

  const exportAll = els.exportModalBody.querySelector('input[name="exportAllPetugas"]')?.checked;
  if (exportAll) {
    exportRemainingAllPetugas();
    closeExportModal();
    return;
  }

  const selected = [...els.exportModalBody.querySelectorAll('input[name="petugasExport"]:checked')]
    .map((input) => input.value);

  if (!selected.length) {
    alert("Pilih minimal satu petugas untuk diexport.");
    return;
  }

  for (const petugas of selected) {
    exportRemainingForPetugas(petugas);
  }
  closeExportModal();
}

function getRemainingRows(petugas) {
  return state.remainingByPetugas.get(petugas) || [];
}

function countMissingDetailRows(rows) {
  return rows.filter((row) => !row.tarif || !row.daya || !row.alamat || !row.lembar || !row.kolok || !row.koked).length;
}

function exportRemainingForPetugas(petugas) {
  const rows = getRemainingRows(petugas);
  const tableRows = [
    [`PELANGGAN TERSISA - ${petugas}`],
    [new Intl.DateTimeFormat("id-ID", {
      weekday: "long",
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(new Date()).toUpperCase()],
    [],
    ["NO", "IDPEL", "NAMA", "TARIF", "DAYA", "ALAMAT", "LEMBAR", "KOLOK", "KOKED", "RPTAG"],
    ...rows.map((row, index) => [
      index + 1,
      row.idpel,
      row.nama,
      row.tarif,
      row.daya,
      row.alamat,
      row.lembar,
      row.kolok,
      row.koked,
      row.rptag,
    ]),
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(tableRows);
  worksheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } },
  ];
  worksheet["!cols"] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 28 },
    { wch: 10 },
    { wch: 10 },
    { wch: 40 },
    { wch: 10 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
  ];

  for (let row = 5; row <= tableRows.length; row += 1) {
    const cell = worksheet[XLSX.utils.encode_cell({ r: row - 1, c: 9 })];
    if (cell) cell.z = '"Rp"#,##0';
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Pelanggan Tersisa");
  XLSX.writeFile(workbook, `pelanggan-tersisa-${slugify(petugas)}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function exportRemainingAllPetugas() {
  const entries = [...state.remainingByPetugas.entries()]
    .filter(([, rows]) => rows.length)
    .sort(([a], [b]) => a.localeCompare(b));

  const rows = entries.flatMap(([petugas, petugasRows]) =>
    petugasRows.map((row) => ({ ...row, petugas }))
  );

  const tableRows = [
    ["PELANGGAN TERSISA - SEMUA PETUGAS"],
    [new Intl.DateTimeFormat("id-ID", {
      weekday: "long",
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(new Date()).toUpperCase()],
    [],
    ["NO", "PETUGAS", "IDPEL", "NAMA", "TARIF", "DAYA", "ALAMAT", "LEMBAR", "KOLOK", "KOKED", "RPTAG"],
    ...rows.map((row, index) => [
      index + 1,
      row.petugas,
      row.idpel,
      row.nama,
      row.tarif,
      row.daya,
      row.alamat,
      row.lembar,
      row.kolok,
      row.koked,
      row.rptag,
    ]),
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(tableRows);
  worksheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 10 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 10 } },
  ];
  worksheet["!cols"] = [
    { wch: 6 },
    { wch: 22 },
    { wch: 16 },
    { wch: 28 },
    { wch: 10 },
    { wch: 10 },
    { wch: 40 },
    { wch: 10 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
  ];

  for (let row = 5; row <= tableRows.length; row += 1) {
    const cell = worksheet[XLSX.utils.encode_cell({ r: row - 1, c: 10 })];
    if (cell) cell.z = '"Rp"#,##0';
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Semua Petugas");
  XLSX.writeFile(workbook, `pelanggan-tersisa-semua-petugas-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function exportReport() {
  startProgress("Export Excel", "Menyiapkan workbook laporan...");
  const rows = getVisibleRows();
  const title = "MONITORING SALDO TUNGGAKAN";
  const date = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date()).toUpperCase();

  const tableRows = [
    [title],
    [date],
    [],
    [
      "NO",
      "BILLER",
      "SALDO AWAL",
      "",
      "SALDO AKHIR",
      "",
      "PELUNASAN TOTAL",
      "",
      "PELUNASAN TAGIHAN (%)",
      "",
    ],
    ["", "", "ID PEL", "RP TAGIHAN", "ID PEL", "RP TAGIHAN", "PEL", "TAGIHAN", "PEL", "TAGIHAN"],
    ...rows.map((row, index) => [
      index + 1,
      row.petugas,
      row.awalId,
      row.awalRupiah,
      row.akhirId,
      row.akhirRupiah,
      row.pelunasanPel,
      row.pelunasanRupiah,
      row.persenPel / 100,
      row.persenTagihan / 100,
    ]),
    [
      "",
      "TOTAL",
      state.totals.awalId,
      state.totals.awalRupiah,
      state.totals.akhirId,
      state.totals.akhirRupiah,
      state.totals.pelunasanPel,
      state.totals.pelunasanRupiah,
      state.totals.persenPel / 100,
      state.totals.persenTagihan / 100,
    ],
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(tableRows);
  worksheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } },
    { s: { r: 3, c: 0 }, e: { r: 4, c: 0 } },
    { s: { r: 3, c: 1 }, e: { r: 4, c: 1 } },
    { s: { r: 3, c: 2 }, e: { r: 3, c: 3 } },
    { s: { r: 3, c: 4 }, e: { r: 3, c: 5 } },
    { s: { r: 3, c: 6 }, e: { r: 3, c: 7 } },
    { s: { r: 3, c: 8 }, e: { r: 3, c: 9 } },
  ];
  worksheet["!cols"] = [
    { wch: 6 },
    { wch: 24 },
    { wch: 12 },
    { wch: 18 },
    { wch: 12 },
    { wch: 18 },
    { wch: 12 },
    { wch: 18 },
    { wch: 12 },
    { wch: 12 },
  ];

  applyExportFormats(worksheet, tableRows.length);
  updateProgress(70, "Menyusun file Excel...");
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Monitoring");
  updateProgress(90, "Mengunduh file Excel...");
  XLSX.writeFile(workbook, `monitoring-saldo-tunggakan-${new Date().toISOString().slice(0, 10)}.xlsx`);
  finishProgress("Export Excel selesai.");
}

function exportReportJpg() {
  const rows = getVisibleRows();
  if (!rows.length) {
    alert("Belum ada data laporan untuk didownload.");
    return;
  }

  startProgress("Download JPG", "Menggambar laporan ke gambar...");
  const title = "LAPORAN MONITORING SALDO TUNGGAKAN";
  const date = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date()).toUpperCase();
  const lowPerformerNames = getLowPerformerNames(state.report);
  const exportRows = rows.map((row, index) => ({
    no: index + 1,
    biller: row.petugas,
    awalId: formatNumber(row.awalId),
    awalRp: formatRupiah(row.awalRupiah),
    akhirId: formatNumber(row.akhirId),
    akhirRp: formatRupiah(row.akhirRupiah),
    pelunasanPel: formatNumber(row.pelunasanPel),
    pelunasanRp: formatRupiah(row.pelunasanRupiah),
    persenPel: Math.round(row.persenPel),
    persenTagihan: Math.round(row.persenTagihan),
    danger: lowPerformerNames.has(row.petugas),
  }));
  exportRows.push({
    no: "",
    biller: "TOTAL",
    awalId: formatNumber(state.totals.awalId),
    awalRp: formatRupiah(state.totals.awalRupiah),
    akhirId: formatNumber(state.totals.akhirId),
    akhirRp: formatRupiah(state.totals.akhirRupiah),
    pelunasanPel: formatNumber(state.totals.pelunasanPel),
    pelunasanRp: formatRupiah(state.totals.pelunasanRupiah),
    persenPel: Math.round(state.totals.persenPel),
    persenTagihan: Math.round(state.totals.persenTagihan),
    total: true,
  });

  const scale = 2;
  const columns = [
    { key: "no", label: "NO", width: 54, align: "center" },
    { key: "biller", label: "BILLER", width: 260, align: "left" },
    { key: "awalId", group: "SALDO AWAL", label: "ID PEL", width: 100, align: "center" },
    { key: "awalRp", group: "SALDO AWAL", label: "RP TAGIHAN", width: 210, align: "right" },
    { key: "akhirId", group: "SALDO AKHIR", label: "ID PEL", width: 104, align: "center" },
    { key: "akhirRp", group: "SALDO AKHIR", label: "RP TAGIHAN", width: 194, align: "right" },
    { key: "pelunasanPel", group: "PELUNASAN TOTAL", label: "PEL", width: 100, align: "center" },
    { key: "pelunasanRp", group: "PELUNASAN TOTAL", label: "TAGIHAN", width: 210, align: "right" },
    { key: "persenPel", group: "PELUNASAN TAGIHAN (%)", label: "PEL", width: 160, align: "bar" },
    { key: "persenTagihan", group: "PELUNASAN TAGIHAN (%)", label: "TAGIHAN", width: 160, align: "bar" },
  ];
  const tableWidth = columns.reduce((sum, column) => sum + column.width, 0);
  const margin = 12;
  const titleHeight = 84;
  const groupHeight = 38;
  const headerHeight = 38;
  const rowHeight = 42;
  const width = tableWidth + margin * 2;
  const height = titleHeight + groupHeight + headerHeight + exportRows.length * rowHeight + margin;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  ctx.fillStyle = "#f8fbfd";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#10202f";
  ctx.font = "700 21px Arial";
  ctx.fillText(title, margin, 36);
  ctx.fillStyle = "#52677a";
  ctx.font = "700 14px Arial";
  ctx.fillText(date, margin, 64);

  const startX = margin;
  let y = titleHeight;
  drawCell(ctx, startX, y, columns[0].width, groupHeight + headerHeight, "NO", { fill: "#e9f1f6", bold: true, align: "center" });
  drawCell(ctx, startX + columns[0].width, y, columns[1].width, groupHeight + headerHeight, "BILLER", { fill: "#e9f1f6", bold: true, align: "center" });

  let x = startX + columns[0].width + columns[1].width;
  [
    ["SALDO AWAL", columns[2].width + columns[3].width],
    ["SALDO AKHIR", columns[4].width + columns[5].width],
    ["PELUNASAN TOTAL", columns[6].width + columns[7].width],
    ["PELUNASAN TAGIHAN (%)", columns[8].width + columns[9].width],
  ].forEach(([label, groupWidth]) => {
    drawCell(ctx, x, y, groupWidth, groupHeight, label, { fill: "#e9f1f6", bold: true, align: "center" });
    x += groupWidth;
  });

  x = startX + columns[0].width + columns[1].width;
  columns.slice(2).forEach((column) => {
    drawCell(ctx, x, y + groupHeight, column.width, headerHeight, column.label, { fill: "#e9f1f6", bold: true, align: "center" });
    x += column.width;
  });

  y += groupHeight + headerHeight;
  exportRows.forEach((row, rowIndex) => {
    x = startX;
    const rowFill = row.total ? "#dcecf7" : rowIndex % 2 === 0 ? "#ffffff" : "#f8fbfd";
    columns.forEach((column) => {
      if (column.align === "bar") {
        drawPercentCell(ctx, x, y, column.width, rowHeight, row[column.key], rowFill, row.total, row.danger);
      } else {
        drawCell(ctx, x, y, column.width, rowHeight, row[column.key], {
          fill: rowFill,
          align: column.align,
          bold: row.total || column.key === "biller",
          danger: row.danger && !row.total,
        });
      }
      x += column.width;
    });
    y += rowHeight;
  });

  updateProgress(86, "Mengunduh file JPG...");
  const link = document.createElement("a");
  link.download = `laporan-monitoring-tunggakan-${new Date().toISOString().slice(0, 10)}.jpg`;
  link.href = canvas.toDataURL("image/jpeg", 0.94);
  link.click();
  finishProgress("Download JPG selesai.");
}

function drawCell(ctx, x, y, width, height, value, options = {}) {
  ctx.fillStyle = options.fill || "#ffffff";
  ctx.fillRect(x, y, width, height);
  if (options.progressFill && options.progress > 0) {
    ctx.fillStyle = options.progressFill;
    ctx.fillRect(x, y, width * Math.max(0, Math.min(1, options.progress)), height);
  }
  ctx.strokeStyle = options.borderColor || "#cfdbe5";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);
  ctx.fillStyle = options.color || (options.danger ? "#c1121f" : "#10202f");
  ctx.font = `${options.bold ? "700" : "400"} ${options.fontSize || 14}px Arial`;
  ctx.textBaseline = "middle";
  const text = String(value ?? "");
  const align = options.align || "left";
  if (align === "right") {
    ctx.textAlign = "right";
    ctx.fillText(text, x + width - 10, y + height / 2);
  } else if (align === "center") {
    ctx.textAlign = "center";
    ctx.fillText(text, x + width / 2, y + height / 2);
  } else {
    ctx.textAlign = "left";
    ctx.fillText(text, x + 10, y + height / 2);
  }
}

function drawPercentCell(ctx, x, y, width, height, value, fill, total = false, danger = false) {
  drawCell(ctx, x, y, width, height, "", { fill });
  const percent = Math.max(0, Math.min(100, Number(value) || 0));
  const barX = x + 8;
  const barY = y + 8;
  const barWidth = width - 16;
  const barHeight = height - 16;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, barX, barY, barWidth, barHeight, 5);
  ctx.fill();
  ctx.strokeStyle = "#ccd6df";
  ctx.stroke();
  ctx.fillStyle = total || percent >= 85 ? "#6fc58a" : danger ? "#f0aaa6" : "#f3ce6b";
  roundRect(ctx, barX, barY, (barWidth * percent) / 100, barHeight, 5);
  ctx.fill();
  ctx.fillStyle = danger && !total ? "#c1121f" : "#10202f";
  ctx.font = "700 14px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`${percent}%`, x + width / 2, y + height / 2);
}

function roundRect(ctx, x, y, width, height, radius) {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + safeRadius, y);
  ctx.lineTo(x + width - safeRadius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
  ctx.lineTo(x + width, y + height - safeRadius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - safeRadius, y + height);
  ctx.lineTo(x + safeRadius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
  ctx.lineTo(x, y + safeRadius);
  ctx.quadraticCurveTo(x, y, x + safeRadius, y);
  ctx.closePath();
}

function applyExportFormats(worksheet, rowCount) {
  for (let row = 6; row <= rowCount; row += 1) {
    for (const col of [3, 5, 7]) {
      const cell = worksheet[XLSX.utils.encode_cell({ r: row - 1, c: col })];
      if (cell) cell.z = '"Rp"#,##0';
    }

    for (const col of [8, 9]) {
      const cell = worksheet[XLSX.utils.encode_cell({ r: row - 1, c: col })];
      if (cell) cell.z = "0%";
    }
  }
}

function applyWorksheetTableBorders(worksheet) {
  if (!worksheet["!ref"]) return;
  const range = XLSX.utils.decode_range(worksheet["!ref"]);
  const border = {
    top: { style: "thin", color: { rgb: "FFB7C5D2" } },
    bottom: { style: "thin", color: { rgb: "FFB7C5D2" } },
    left: { style: "thin", color: { rgb: "FFB7C5D2" } },
    right: { style: "thin", color: { rgb: "FFB7C5D2" } },
  };

  for (let row = range.s.r; row <= range.e.r; row += 1) {
    for (let col = range.s.c; col <= range.e.c; col += 1) {
      const ref = XLSX.utils.encode_cell({ r: row, c: col });
      if (!worksheet[ref]) worksheet[ref] = { t: "s", v: "" };
      worksheet[ref].s = {
        ...(worksheet[ref].s || {}),
        border,
        alignment: { vertical: "center", wrapText: true },
      };
      if (row <= 4) {
        worksheet[ref].s.font = { bold: true };
      }
    }
  }
}

async function resetData() {
  const confirmed = confirm("Reset semua data lokal DIL, saldo awal, dan saldo akhir?");
  if (!confirmed) return;
  state.dil = [];
  state.awal = [];
  state.akhir = [];
  state.struk = [];
  state.uploadMeta = {};
  state.dailyPelunasan = emptyDailyPelunasanState();
  state.comparisonMonitoring = emptyComparisonMonitoringState();
  state.lpbMonitoring = emptyLpbMonitoringState();
  await saveStoredData();
  await autoSaveCloudData();
  syncDailyPelunasanControls();
  syncDailyUndoButton();
  syncLpbControls();
  recompute();
  renderLpbMonitoring();
}

function emptyComparisonMonitoringState() {
  const selectedMonth = new Date().toISOString().slice(0, 7);
  return {
    saldoPagi: [],
    saldoSore: [],
    sisaBulanLalu: [],
    selectedMonth,
    selectedDailyAwalDate: `${selectedMonth}-01`,
    selectedDailyAkhirDate: `${selectedMonth}-01`,
    selectedLastMonthDate: `${selectedMonth}-01`,
    dailyAwalSnapshots: {},
    dailyAkhirSnapshots: {},
    lastMonthSnapshots: {},
    labels: {},
    uploadMeta: {},
  };
}

function normalizeComparisonMonitoringState(value) {
  const base = emptyComparisonMonitoringState();
  const source = value || {};
  const selectedMonth = normalizeMonthKey(source.selectedMonth || base.selectedMonth);
  return {
    saldoPagi: Array.isArray(source.saldoPagi) ? source.saldoPagi : [],
    saldoSore: Array.isArray(source.saldoSore) ? source.saldoSore : [],
    sisaBulanLalu: Array.isArray(source.sisaBulanLalu) ? source.sisaBulanLalu : [],
    selectedMonth,
    selectedDailyAwalDate: normalizeDailySelectedDate(source.selectedDailyAwalDate, selectedMonth),
    selectedDailyAkhirDate: normalizeDailySelectedDate(source.selectedDailyAkhirDate, selectedMonth),
    selectedLastMonthDate: normalizeDailySelectedDate(source.selectedLastMonthDate, selectedMonth),
    dailyAwalSnapshots: normalizeComparisonSnapshotMap(source.dailyAwalSnapshots),
    dailyAkhirSnapshots: normalizeComparisonSnapshotMap(source.dailyAkhirSnapshots),
    lastMonthSnapshots: normalizeComparisonSnapshotMap(source.lastMonthSnapshots),
    labels: source.labels || {},
    uploadMeta: normalizeUploadMeta(source.uploadMeta),
  };
}

function normalizeComparisonSnapshotMap(value) {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(Object.entries(value).map(([date, rows]) => [
    date,
    Array.isArray(rows) ? rows : [],
  ]));
}

function syncComparisonControls() {
  state.comparisonMonitoring.selectedMonth = normalizeMonthKey(state.comparisonMonitoring.selectedMonth);
  if (els.comparisonMonthInput) els.comparisonMonthInput.value = state.comparisonMonitoring.selectedMonth;
  renderComparisonDateOptions();
  setComparisonStatus("dailyAwal", "Saldo awal tanggal");
  setComparisonStatus("dailyAkhir", "Saldo akhir tanggal");
  setComparisonStatus("lastMonth", "Saldo bulan lalu");
}

function setComparisonStatus(kind, label) {
  const statusMap = {
    dailyAwal: els.comparisonDailyAwalStatus,
    dailyAkhir: els.comparisonDailyAkhirStatus,
    lastMonth: els.comparisonLastMonthStatus,
  };
  const status = statusMap[kind];
  if (!status) return;
  const date = comparisonSelectedDate(kind);
  const rows = comparisonSnapshotRows(kind, date);
  const uploadedAt = formatUploadTimestamp(state.comparisonMonitoring.uploadMeta?.[kind]?.[date]?.uploadedAt);
  status.innerHTML = rows.length
    ? `<strong>${escapeHtml(label)} ${formatShortDate(date)}: ${formatNumber(rows.length)} baris tersimpan</strong>${uploadedAt ? `<span>Terakhir upload: ${escapeHtml(uploadedAt)}</span>` : ""}`
    : "Belum ada data";
}

function renderComparisonDateOptions() {
  const month = normalizeMonthKey(state.comparisonMonitoring.selectedMonth);
  const days = getDaysInSelectedMonth(month);
  const controls = [
    ["selectedDailyAwalDate", els.comparisonDailyAwalDateSelect, "dailyAwal"],
    ["selectedDailyAkhirDate", els.comparisonDailyAkhirDateSelect, "dailyAkhir"],
    ["selectedLastMonthDate", els.comparisonLastMonthDateSelect, "lastMonth"],
  ];

  for (const [stateKey, select, snapshotKind] of controls) {
    state.comparisonMonitoring[stateKey] = normalizeDailySelectedDate(state.comparisonMonitoring[stateKey], month);
    if (!select) continue;
    const selectedDate = state.comparisonMonitoring[stateKey];
    select.innerHTML = days.map((date) => {
      const day = Number(date.slice(-2));
      const uploaded = comparisonSnapshotRows(snapshotKind, date).length ? " - sudah upload" : "";
      return `<option value="${date}" ${date === selectedDate ? "selected" : ""}>Tanggal ${day}${uploaded}</option>`;
    }).join("");
  }
}

function handleComparisonMonthChange(event) {
  const month = normalizeMonthKey(event.target.value);
  state.comparisonMonitoring.selectedMonth = month;
  state.comparisonMonitoring.selectedDailyAwalDate = `${month}-01`;
  state.comparisonMonitoring.selectedDailyAkhirDate = `${month}-01`;
  state.comparisonMonitoring.selectedLastMonthDate = `${month}-01`;
  syncComparisonControls();
  renderComparisonMonitoringTable();
  scheduleComparisonMonitoringSave();
}

function handleComparisonDateChange(event, stateKey) {
  state.comparisonMonitoring[stateKey] = event.target.value;
  syncComparisonControls();
  renderComparisonMonitoringTable();
  scheduleComparisonMonitoringSave();
}

function comparisonSelectedDate(kind) {
  if (kind === "dailyAwal") return state.comparisonMonitoring.selectedDailyAwalDate;
  if (kind === "dailyAkhir") return state.comparisonMonitoring.selectedDailyAkhirDate;
  return state.comparisonMonitoring.selectedLastMonthDate;
}

function comparisonSnapshotMap(kind) {
  if (kind === "dailyAwal") return state.comparisonMonitoring.dailyAwalSnapshots;
  if (kind === "dailyAkhir") return state.comparisonMonitoring.dailyAkhirSnapshots;
  return state.comparisonMonitoring.lastMonthSnapshots;
}

function comparisonSnapshotRows(kind, date = comparisonSelectedDate(kind)) {
  return comparisonSnapshotMap(kind)?.[date] || [];
}

async function handleComparisonUpload(event, kind) {
  const file = event.target.files?.[0];
  if (!file) return;
  const labels = {
    dailyAwal: "Saldo Awal Tanggal",
    dailyAkhir: "Saldo Akhir Tanggal",
    lastMonth: "Saldo Bulan Lalu",
  };
  const label = labels[kind] || "Data";
  const date = comparisonSelectedDate(kind);
  startProgress(`Upload ${label}`, `Membaca file ${file.name} untuk tanggal ${formatShortDate(date)}...`);
  try {
    const rows = await readWorkbook(file, (percent) => {
      updateProgress(percent * 0.35, `Membaca file ${file.name}...`);
    });
    updateProgress(45, `Memproses ${formatNumber(rows.length)} baris ${label}...`);
    await yieldUi();
    comparisonSnapshotMap(kind)[date] = normalizeSaldo(rows);
    if (!state.comparisonMonitoring.uploadMeta[kind] || typeof state.comparisonMonitoring.uploadMeta[kind] !== "object") {
      state.comparisonMonitoring.uploadMeta[kind] = {};
    }
    state.comparisonMonitoring.uploadMeta[kind][date] = { uploadedAt: new Date().toISOString(), fileName: file.name };
    syncComparisonControls();
    renderComparisonMonitoringTable();
    updateProgress(72, "Menyimpan data perbandingan...");
    await saveComparisonMonitoringDraft();
    finishProgress(`${label} ${formatShortDate(date)} selesai diproses: ${formatNumber(comparisonSnapshotRows(kind, date).length)} baris.`);
  } catch (error) {
    failProgress(`Gagal membaca file ${file.name}: ${error.message}`);
    alert(`Gagal membaca file ${file.name}: ${error.message}`);
  } finally {
    event.target.value = "";
  }
}

function renderComparisonMonitoring() {
  syncComparisonControls();
  renderComparisonMonitoringTable();
}

function calculateComparisonMonitoringRows() {
  const dilMap = buildDilMap(state.dil);
  const awalGrouped = groupSaldoByPetugas(state.awal, dilMap, "saldo awal perbandingan");
  const dailyAwalGrouped = groupSaldoByPetugas(comparisonSnapshotRows("dailyAwal"), dilMap, "saldo awal tanggal");
  const dailyAkhirGrouped = groupSaldoByPetugas(comparisonSnapshotRows("dailyAkhir"), dilMap, "saldo akhir tanggal");
  const lastGrouped = groupSaldoByPetugas(comparisonSnapshotRows("lastMonth"), dilMap, "saldo bulan lalu");
  const names = new Set([...awalGrouped.keys(), ...dailyAwalGrouped.keys(), ...dailyAkhirGrouped.keys(), ...lastGrouped.keys()]);

  return [...names].sort((a, b) => a.localeCompare(b, "id-ID")).map((petugas) => {
    const awal = awalGrouped.get(petugas) || emptySide();
    const dailyAwal = dailyAwalGrouped.get(petugas) || emptySide();
    const dailyAkhir = dailyAkhirGrouped.get(petugas) || emptySide();
    const last = lastGrouped.get(petugas) || emptySide();
    const kolok = Object.fromEntries(COMPARISON_KOLOK_KEYS.map((key) => [key, 0]));
    for (const row of dailyAkhir.rowMap.values()) {
      const key = normalizeComparisonKolok(row.kolok);
      if (Object.prototype.hasOwnProperty.call(kolok, key)) kolok[key] += 1;
    }
    const totalPelunasanId = awal.count - dailyAkhir.count;
    const totalPelunasanRupiah = awal.rupiah - dailyAkhir.rupiah;
    const progressId = last.count - dailyAkhir.count;
    const progressRupiah = last.rupiah - dailyAkhir.rupiah;
    return {
      petugas,
      saldoAwalId: awal.count,
      saldoAwalRupiah: awal.rupiah,
      kolok,
      topKolokKeys: getTopComparisonKolokKeys(kolok),
      totalSisaId: dailyAkhir.count,
      totalSisaRupiah: dailyAkhir.rupiah,
      totalPelunasanId,
      totalPelunasanRupiah,
      kumulatifIdPercent: percentage(totalPelunasanId, awal.count),
      kumulatifRupiahPercent: percentage(totalPelunasanRupiah, awal.rupiah),
      dailyAwalId: dailyAwal.count,
      dailyAwalRupiah: dailyAwal.rupiah,
      dailyAkhirId: dailyAkhir.count,
      dailyAkhirRupiah: dailyAkhir.rupiah,
      lunasId: dailyAwal.count - dailyAkhir.count,
      lunasRupiah: dailyAwal.rupiah - dailyAkhir.rupiah,
      lastId: last.count,
      lastRupiah: last.rupiah,
      progressId,
      progressRupiah,
      progressIdPercent: comparisonProgressPercent(last.count, dailyAkhir.count),
      progressRupiahPercent: comparisonProgressPercent(last.rupiah, dailyAkhir.rupiah),
    };
  }).filter((row) => row.saldoAwalId || row.totalSisaId || row.dailyAwalId || row.dailyAkhirId || row.lastId);
}

function normalizeComparisonKolok(value) {
  const text = cleanText(value).toUpperCase().replace(/[^A-Z0-9]/g, "");
  return text ? text.slice(-1) : "";
}

function getTopComparisonKolokKeys(kolok) {
  return new Set(Object.entries(kolok)
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([key]) => key));
}

function calculateComparisonMonitoringTotals(rows) {
  const totals = {
    saldoAwalId: 0,
    saldoAwalRupiah: 0,
    totalSisaId: 0,
    totalSisaRupiah: 0,
    totalPelunasanId: 0,
    totalPelunasanRupiah: 0,
    dailyAwalId: 0,
    dailyAwalRupiah: 0,
    dailyAkhirId: 0,
    dailyAkhirRupiah: 0,
    lunasId: 0,
    lunasRupiah: 0,
    lastId: 0,
    lastRupiah: 0,
    progressId: 0,
    progressRupiah: 0,
    kolok: Object.fromEntries(COMPARISON_KOLOK_KEYS.map((key) => [key, 0])),
  };
  rows.forEach((row) => {
    totals.saldoAwalId += row.saldoAwalId;
    totals.saldoAwalRupiah += row.saldoAwalRupiah;
    totals.totalSisaId += row.totalSisaId;
    totals.totalSisaRupiah += row.totalSisaRupiah;
    totals.totalPelunasanId += row.totalPelunasanId;
    totals.totalPelunasanRupiah += row.totalPelunasanRupiah;
    totals.dailyAwalId += row.dailyAwalId;
    totals.dailyAwalRupiah += row.dailyAwalRupiah;
    totals.dailyAkhirId += row.dailyAkhirId;
    totals.dailyAkhirRupiah += row.dailyAkhirRupiah;
    totals.lunasId += row.lunasId;
    totals.lunasRupiah += row.lunasRupiah;
    totals.lastId += row.lastId;
    totals.lastRupiah += row.lastRupiah;
    totals.progressId += row.progressId;
    totals.progressRupiah += row.progressRupiah;
    COMPARISON_KOLOK_KEYS.forEach((key) => {
      totals.kolok[key] += row.kolok[key] || 0;
    });
  });
  totals.topKolokKeys = getTopComparisonKolokKeys(totals.kolok);
  totals.kumulatifIdPercent = percentage(totals.totalPelunasanId, totals.saldoAwalId);
  totals.kumulatifRupiahPercent = percentage(totals.totalPelunasanRupiah, totals.saldoAwalRupiah);
  totals.progressIdPercent = comparisonProgressPercent(totals.lastId, totals.totalSisaId);
  totals.progressRupiahPercent = comparisonProgressPercent(totals.lastRupiah, totals.totalSisaRupiah);
  return totals;
}

function comparisonProgressPercent(lastValue, currentValue) {
  if (!currentValue) return lastValue ? 100 : 0;
  return (lastValue / currentValue) * 100;
}

function renderComparisonMonitoringTable() {
  if (!els.comparisonTableHead || !els.comparisonTableBody || !els.comparisonTableFoot) return;
  const labels = comparisonTableLabels();
  const rows = calculateComparisonMonitoringRows();
  const totals = calculateComparisonMonitoringTotals(rows);
  if (els.comparisonTableDate) {
    const uploadedInfo = [
      comparisonSnapshotRows("dailyAwal").length ? `Saldo awal ${formatShortDate(state.comparisonMonitoring.selectedDailyAwalDate)}` : "",
      comparisonSnapshotRows("dailyAkhir").length ? `Saldo akhir ${formatShortDate(state.comparisonMonitoring.selectedDailyAkhirDate)}` : "",
      comparisonSnapshotRows("lastMonth").length ? `Bulan lalu ${formatShortDate(state.comparisonMonitoring.selectedLastMonthDate)}` : "",
    ].filter(Boolean).join(" | ");
    els.comparisonTableDate.textContent = uploadedInfo || "Pilih tanggal dan upload data perbandingan.";
  }
  els.comparisonTableHead.innerHTML = comparisonTableHeaderTemplate(labels);
  if (!rows.length) {
    els.comparisonTableBody.innerHTML = `<tr><td class="empty-state" colspan="30">Upload DIL, Saldo Awal Database, Saldo Awal Tanggal, Saldo Akhir Tanggal, dan Saldo Bulan Lalu untuk menampilkan perbandingan.</td></tr>`;
    els.comparisonTableFoot.innerHTML = "";
    return;
  }
  els.comparisonTableBody.innerHTML = rows.map((row, index) => comparisonTableRowTemplate(row, index + 1)).join("");
  els.comparisonTableFoot.innerHTML = comparisonTotalRowTemplate(totals);
}

function comparisonTableLabels() {
  const dailyAwalDay = Number(state.comparisonMonitoring.selectedDailyAwalDate?.slice(-2) || 1);
  const dailyAkhirDay = Number(state.comparisonMonitoring.selectedDailyAkhirDate?.slice(-2) || 1);
  const lastMonthDay = Number(state.comparisonMonitoring.selectedLastMonthDate?.slice(-2) || 1);
  return {
    saldoAwal: "SALDO AWAL",
    dailyAwal: `SALDO AWAL TGL ${dailyAwalDay}`,
    dailyAkhir: `SALDO AKHIR TGL ${dailyAkhirDay}`,
    lunas: `LUNAS TGL ${dailyAkhirDay}`,
    lastMonth: `SISA BULAN LALU TGL ${lastMonthDay}`,
  };
}

function comparisonTableHeaderTemplate(labels) {
  return `
    <tr>
      <th rowspan="3">NO</th>
      <th rowspan="3">PETUGAS</th>
      <th colspan="2" rowspan="2">${escapeHtml(labels.saldoAwal)}</th>
      <th colspan="14">PELUNASAN KUMULATIF</th>
      <th colspan="6">PELUNASAN HARIAN</th>
      <th colspan="6">PERBANDINGAN DENGAN BULAN LALU</th>
    </tr>
    <tr>
      <th colspan="8">SISA PER KOLOK</th>
      <th colspan="2">TOTAL SISA</th>
      <th colspan="2">TOTAL PELUNASAN</th>
      <th colspan="2">%</th>
      <th colspan="2">${escapeHtml(labels.dailyAwal)}</th>
      <th colspan="2">${escapeHtml(labels.dailyAkhir)}</th>
      <th colspan="2">${escapeHtml(labels.lunas)}</th>
      <th colspan="2">${escapeHtml(labels.lastMonth)}</th>
      <th colspan="2">PROGRES DG BULAN LALU</th>
      <th colspan="2">%</th>
    </tr>
    <tr>
      <th>ID PEL</th><th>RPTAG</th>
      ${COMPARISON_KOLOK_KEYS.map((key) => `<th>${key}</th>`).join("")}
      <th>ID PEL</th><th>RP TAG</th>
      <th>ID PEL</th><th>RP TAG</th>
      <th>ID PEL</th><th>RP TAG</th>
      <th>ID</th><th>RPTAG</th>
      <th>ID</th><th>RPTAG</th>
      <th>ID</th><th>RPTAG</th>
      <th>ID PEL</th><th>RPTAG</th>
      <th>ID PEL</th><th>RPTAG</th>
      <th>ID PEL</th><th>RPTAG</th>
    </tr>
  `;
}

function comparisonTableRowTemplate(row, index) {
  return `
    <tr>
      <td>${index}</td>
      <td class="name-cell">${escapeHtml(row.petugas)}</td>
      <td>${formatNumber(row.saldoAwalId)}</td>
      <td class="rupiah-cell">${formatRupiah(row.saldoAwalRupiah)}</td>
      ${COMPARISON_KOLOK_KEYS.map((key) => `<td class="${row.topKolokKeys?.has(key) ? "kolok-top-value" : ""}">${formatNumber(row.kolok[key] || 0)}</td>`).join("")}
      <td class="total-sisa-cell">${formatNumber(row.totalSisaId)}</td>
      <td class="rupiah-cell total-sisa-cell">${formatRupiah(row.totalSisaRupiah)}</td>
      <td>${formatSignedNumber(row.totalPelunasanId)}</td>
      <td class="rupiah-cell">${formatSignedRupiah(row.totalPelunasanRupiah)}</td>
      <td class="percent-cell">${renderComparisonScale(row.kumulatifIdPercent)}</td>
      <td class="percent-cell">${renderComparisonScale(row.kumulatifRupiahPercent)}</td>
      <td>${formatNumber(row.dailyAwalId)}</td>
      <td class="rupiah-cell">${formatRupiah(row.dailyAwalRupiah)}</td>
      <td>${formatNumber(row.dailyAkhirId)}</td>
      <td class="rupiah-cell">${formatRupiah(row.dailyAkhirRupiah)}</td>
      <td class="${row.lunasId < 0 ? "negative-value" : ""}">${formatSignedNumber(row.lunasId)}</td>
      <td class="rupiah-cell ${row.lunasRupiah < 0 ? "negative-value" : ""}">${formatSignedRupiah(row.lunasRupiah)}</td>
      <td>${formatNumber(row.lastId)}</td>
      <td class="rupiah-cell last-month-cell">${formatRupiah(row.lastRupiah)}</td>
      <td class="${row.progressId < 0 ? "negative-value" : ""}">${formatSignedNumber(row.progressId)}</td>
      <td class="rupiah-cell ${row.progressRupiah < 0 ? "negative-value" : ""}">${formatSignedRupiah(row.progressRupiah)}</td>
      <td class="${row.progressIdPercent < 0 ? "negative-value" : ""}">${formatSignedPercent(row.progressIdPercent)}</td>
      <td class="${row.progressRupiahPercent < 0 ? "negative-value" : ""}">${formatSignedPercent(row.progressRupiahPercent)}</td>
    </tr>
  `;
}

function comparisonTotalRowTemplate(totals) {
  return `
    <tr class="comparison-total-row">
      <td></td>
      <td>TOTAL</td>
      <td>${formatNumber(totals.saldoAwalId)}</td>
      <td class="rupiah-cell">${formatRupiah(totals.saldoAwalRupiah)}</td>
      ${COMPARISON_KOLOK_KEYS.map((key) => `<td class="${totals.topKolokKeys?.has(key) ? "kolok-top-value" : ""}">${formatNumber(totals.kolok[key] || 0)}</td>`).join("")}
      <td class="total-sisa-cell">${formatNumber(totals.totalSisaId)}</td>
      <td class="rupiah-cell total-sisa-cell">${formatRupiah(totals.totalSisaRupiah)}</td>
      <td>${formatSignedNumber(totals.totalPelunasanId)}</td>
      <td class="rupiah-cell">${formatSignedRupiah(totals.totalPelunasanRupiah)}</td>
      <td>${formatPercent(totals.kumulatifIdPercent)}</td>
      <td>${formatPercent(totals.kumulatifRupiahPercent)}</td>
      <td>${formatNumber(totals.dailyAwalId)}</td>
      <td class="rupiah-cell">${formatRupiah(totals.dailyAwalRupiah)}</td>
      <td>${formatNumber(totals.dailyAkhirId)}</td>
      <td class="rupiah-cell">${formatRupiah(totals.dailyAkhirRupiah)}</td>
      <td class="${totals.lunasId < 0 ? "negative-value" : ""}">${formatSignedNumber(totals.lunasId)}</td>
      <td class="rupiah-cell ${totals.lunasRupiah < 0 ? "negative-value" : ""}">${formatSignedRupiah(totals.lunasRupiah)}</td>
      <td>${formatNumber(totals.lastId)}</td>
      <td class="rupiah-cell last-month-cell">${formatRupiah(totals.lastRupiah)}</td>
      <td class="${totals.progressId < 0 ? "negative-value" : ""}">${formatSignedNumber(totals.progressId)}</td>
      <td class="rupiah-cell ${totals.progressRupiah < 0 ? "negative-value" : ""}">${formatSignedRupiah(totals.progressRupiah)}</td>
      <td class="${totals.progressIdPercent < 0 ? "negative-value" : ""}">${formatSignedPercent(totals.progressIdPercent)}</td>
      <td class="${totals.progressRupiahPercent < 0 ? "negative-value" : ""}">${formatSignedPercent(totals.progressRupiahPercent)}</td>
    </tr>
  `;
}

function renderComparisonScale(value) {
  const percent = Math.round(value || 0);
  const width = Math.max(0, Math.min(100, percent));
  const color = percent >= 85 ? "#63be7b" : percent >= 60 ? "#ffeb84" : "#f8696b";
  return `
    <span class="comparison-scale">
      <span class="comparison-scale-fill" style="width:${width}%; background:${color}"></span>
      <strong>${formatPercent(percent)}</strong>
    </span>
  `;
}

function formatSignedNumber(value) {
  const number = Math.round(value || 0);
  if (number < 0) return `(${formatNumber(Math.abs(number))})`;
  return formatNumber(number);
}

function formatSignedRupiah(value) {
  const number = Math.round(value || 0);
  if (number < 0) return `(Rp ${formatNumber(Math.abs(number))})`;
  return formatRupiah(number);
}

function formatSignedPercent(value) {
  const number = Math.round(value || 0);
  if (number < 0) return `(${Math.abs(number)}%)`;
  return `${number}%`;
}

function getComparisonExportRows() {
  const rows = calculateComparisonMonitoringRows();
  return { rows, totals: calculateComparisonMonitoringTotals(rows), labels: comparisonTableLabels() };
}

function exportComparisonMonitoringExcel() {
  const { rows, totals, labels } = getComparisonExportRows();
  if (!rows.length) {
    alert("Belum ada data Perbandingan Saldo Dengan Bulan Lalu untuk diexport.");
    return;
  }
  startProgress("Download Excel", "Menyiapkan workbook Perbandingan Saldo Dengan Bulan Lalu...");
  const headerTop = ["NO", "PETUGAS", labels.saldoAwal, "", "PELUNASAN KUMULATIF", ...Array(13).fill(""), "PELUNASAN HARIAN", ...Array(5).fill(""), "PERBANDINGAN DENGAN BULAN LALU", ...Array(5).fill("")];
  const headerGroup = ["", "", "", "", "SISA PER KOLOK", ...Array(7).fill(""), "TOTAL SISA", "", "TOTAL PELUNASAN", "", "%", "", labels.dailyAwal, "", labels.dailyAkhir, "", labels.lunas, "", labels.lastMonth, "", "PROGRES DG BULAN LALU", "", "%", ""];
  const headerSub = ["", "", "ID PEL", "RPTAG", ...COMPARISON_KOLOK_KEYS, "ID PEL", "RP TAG", "ID PEL", "RP TAG", "ID PEL", "RP TAG", "ID", "RPTAG", "ID", "RPTAG", "ID", "RPTAG", "ID PEL", "RPTAG", "ID PEL", "RPTAG", "ID PEL", "RPTAG"];
  const dataRows = rows.map((row, index) => comparisonRowToArray(row, index + 1));
  const tableRows = [
    headerTop,
    headerGroup,
    headerSub,
    ...dataRows,
    comparisonRowToArray(totals, "TOTAL", true),
  ];
  const worksheet = XLSX.utils.aoa_to_sheet(tableRows);
  worksheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 1 } },
    { s: { r: 0, c: 2 }, e: { r: 1, c: 3 } },
    { s: { r: 0, c: 4 }, e: { r: 0, c: 17 } },
    { s: { r: 1, c: 4 }, e: { r: 1, c: 11 } },
    { s: { r: 1, c: 12 }, e: { r: 1, c: 13 } },
    { s: { r: 1, c: 14 }, e: { r: 1, c: 15 } },
    { s: { r: 1, c: 16 }, e: { r: 1, c: 17 } },
    { s: { r: 0, c: 18 }, e: { r: 0, c: 23 } },
    { s: { r: 1, c: 18 }, e: { r: 1, c: 19 } },
    { s: { r: 1, c: 20 }, e: { r: 1, c: 21 } },
    { s: { r: 1, c: 22 }, e: { r: 1, c: 23 } },
    { s: { r: 0, c: 24 }, e: { r: 0, c: 29 } },
    { s: { r: 1, c: 24 }, e: { r: 1, c: 25 } },
    { s: { r: 1, c: 26 }, e: { r: 1, c: 27 } },
    { s: { r: 1, c: 28 }, e: { r: 1, c: 29 } },
  ];
  worksheet["!cols"] = [
    { wch: 5 }, { wch: 23 }, { wch: 9 }, { wch: 18 },
    ...COMPARISON_KOLOK_KEYS.map(() => ({ wch: 7 })),
    { wch: 9 }, { wch: 18 }, { wch: 11 }, { wch: 18 }, { wch: 9 }, { wch: 12 },
    { wch: 9 }, { wch: 18 }, { wch: 9 }, { wch: 18 }, { wch: 9 }, { wch: 18 },
    { wch: 9 }, { wch: 18 }, { wch: 10 }, { wch: 18 }, { wch: 9 }, { wch: 12 },
  ];
  styleComparisonWorksheet(worksheet, rows.length);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Perbandingan");
  XLSX.writeFile(workbook, `perbandingan-saldo-dengan-bulan-lalu-${new Date().toISOString().slice(0, 10)}.xlsx`);
  finishProgress("Download Excel Perbandingan Saldo selesai.");
}

function comparisonRowToArray(row, number, total = false) {
  return [
    total ? "" : number,
    total ? "TOTAL" : row.petugas,
    row.saldoAwalId,
    row.saldoAwalRupiah,
    ...COMPARISON_KOLOK_KEYS.map((key) => row.kolok[key] || 0),
    row.totalSisaId,
    row.totalSisaRupiah,
    row.totalPelunasanId,
    row.totalPelunasanRupiah,
    Math.round(row.kumulatifIdPercent || 0) / 100,
    Math.round(row.kumulatifRupiahPercent || 0) / 100,
    row.dailyAwalId,
    row.dailyAwalRupiah,
    row.dailyAkhirId,
    row.dailyAkhirRupiah,
    row.lunasId,
    row.lunasRupiah,
    row.lastId,
    row.lastRupiah,
    row.progressId,
    row.progressRupiah,
    Math.round(row.progressIdPercent || 0) / 100,
    Math.round(row.progressRupiahPercent || 0) / 100,
  ];
}

function styleComparisonWorksheet(worksheet, dataRowCount) {
  applyWorksheetTableBorders(worksheet);
  const range = XLSX.utils.decode_range(worksheet["!ref"]);
  const totalRowIndex = 3 + dataRowCount;
  const rupiahCols = [3, 13, 15, 19, 21, 23, 25, 27];
  const percentCols = [16, 17, 28, 29];
  const headerFill = "FFFFFF00";
  const totalSisaFill = "FFDAAB99";
  const lastMonthFill = "FFFAA41C";
  const totalFill = "FFD9D9D9";

  for (let row = range.s.r; row <= range.e.r; row += 1) {
    for (let col = range.s.c; col <= range.e.c; col += 1) {
      const ref = XLSX.utils.encode_cell({ r: row, c: col });
      if (!worksheet[ref]) worksheet[ref] = { t: "s", v: "" };
      worksheet[ref].s = {
        ...(worksheet[ref].s || {}),
        font: { name: "Consolas", sz: 11, bold: row < 3 || row === totalRowIndex },
        alignment: { horizontal: col === 1 ? "left" : "center", vertical: "center", wrapText: true },
        border: {
          top: { style: "thin", color: { rgb: "FF000000" } },
          bottom: { style: "thin", color: { rgb: "FF000000" } },
          left: { style: "thin", color: { rgb: "FF000000" } },
          right: { style: "thin", color: { rgb: "FF000000" } },
        },
      };
      if (row < 3) worksheet[ref].s.fill = { fgColor: { rgb: headerFill } };
      if ([12, 13].includes(col)) worksheet[ref].s.fill = { fgColor: { rgb: totalSisaFill } };
      if ([24, 25].includes(col)) worksheet[ref].s.fill = { fgColor: { rgb: lastMonthFill } };
      if (row === totalRowIndex) worksheet[ref].s.fill = { fgColor: { rgb: totalFill } };
      if (rupiahCols.includes(col)) worksheet[ref].z = '"Rp" #,##0;("Rp" #,##0);"-"';
      if (percentCols.includes(col)) worksheet[ref].z = '0%;(0%)';
      if ((col === 26 || col === 27 || col === 28 || col === 29) && Number(worksheet[ref].v) < 0) {
        worksheet[ref].s.font = { ...(worksheet[ref].s.font || {}), color: { rgb: "FFFF0000" } };
      }
    }
  }
}

function exportComparisonMonitoringJpg() {
  const { rows, totals, labels } = getComparisonExportRows();
  if (!rows.length) {
    alert("Belum ada data Perbandingan Saldo Dengan Bulan Lalu untuk didownload.");
    return;
  }
  startProgress("Download JPG", "Menggambar tabel Perbandingan Saldo Dengan Bulan Lalu...");
  const exportRows = [...rows, { ...totals, petugas: "TOTAL", total: true }];
  const columns = comparisonCanvasColumns();
  const scale = 2;
  const margin = 12;
  const rowHeight = 26;
  const groupHeight = 26;
  const headerHeight = 26;
  const subHeaderHeight = 26;
  const titleHeight = 58;
  const width = columns.reduce((sum, column) => sum + column.width, 0) + margin * 2;
  const height = titleHeight + groupHeight + headerHeight + subHeaderHeight + exportRows.length * rowHeight + margin;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#000";
  ctx.font = "700 18px Consolas, monospace";
  ctx.fillText("PERBANDINGAN SALDO DENGAN BULAN LALU", margin, 28);
  ctx.font = "700 12px Consolas, monospace";
  ctx.fillText(new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }).format(new Date()).toUpperCase(), margin, 48);
  drawComparisonCanvasHeader(ctx, columns, labels, margin, titleHeight, groupHeight, headerHeight, subHeaderHeight);
  let y = titleHeight + groupHeight + headerHeight + subHeaderHeight;
  exportRows.forEach((row, index) => {
    let x = margin;
    const fill = row.total ? "#d9d9d9" : "#ffffff";
    columns.forEach((column) => {
      const value = column.key === "no" ? (row.total ? "" : index + 1) : getComparisonCanvasValue(row, column);
      drawComparisonCell(ctx, x, y, column.width, rowHeight, value, {
        fill,
        align: column.align,
        bold: row.total || column.key === "petugas",
        danger: comparisonCanvasDanger(row, column),
        red: column.key.startsWith("kolok.") && row.topKolokKeys?.has(column.key.split(".")[1]),
      });
      x += column.width;
    });
    y += rowHeight;
  });
  const link = document.createElement("a");
  link.download = `perbandingan-saldo-dengan-bulan-lalu-${new Date().toISOString().slice(0, 10)}.jpg`;
  link.href = canvas.toDataURL("image/jpeg", 0.94);
  link.click();
  finishProgress("Download JPG Perbandingan Saldo selesai.");
}

function comparisonCanvasColumns() {
  return [
    { key: "no", width: 42, align: "center" },
    { key: "petugas", width: 170, align: "left" },
    { key: "saldoAwalId", width: 72, align: "center" },
    { key: "saldoAwalRupiah", width: 135, align: "right", rupiah: true },
    ...COMPARISON_KOLOK_KEYS.map((key) => ({ key: `kolok.${key}`, width: 42, align: "center" })),
    { key: "totalSisaId", width: 72, align: "center" },
    { key: "totalSisaRupiah", width: 135, align: "right", rupiah: true },
    { key: "totalPelunasanId", width: 82, align: "center", signed: true },
    { key: "totalPelunasanRupiah", width: 135, align: "right", rupiah: true, signed: true },
    { key: "kumulatifIdPercent", width: 72, align: "center", percent: true },
    { key: "kumulatifRupiahPercent", width: 82, align: "center", percent: true },
    { key: "dailyAwalId", width: 72, align: "center" },
    { key: "dailyAwalRupiah", width: 135, align: "right", rupiah: true },
    { key: "dailyAkhirId", width: 72, align: "center" },
    { key: "dailyAkhirRupiah", width: 135, align: "right", rupiah: true },
    { key: "lunasId", width: 72, align: "center", signed: true },
    { key: "lunasRupiah", width: 135, align: "right", rupiah: true, signed: true },
    { key: "lastId", width: 72, align: "center" },
    { key: "lastRupiah", width: 135, align: "right", rupiah: true },
    { key: "progressId", width: 72, align: "center", signed: true },
    { key: "progressRupiah", width: 135, align: "right", rupiah: true, signed: true },
    { key: "progressIdPercent", width: 72, align: "center", percent: true, signed: true },
    { key: "progressRupiahPercent", width: 82, align: "center", percent: true, signed: true },
  ];
}

function drawComparisonCanvasHeader(ctx, columns, labels, startX, y, groupHeight, headerHeight, subHeaderHeight) {
  const xAt = (index) => startX + columns.slice(0, index).reduce((sum, column) => sum + column.width, 0);
  const widthAt = (start, end) => columns.slice(start, end + 1).reduce((sum, column) => sum + column.width, 0);
  const fullHeaderHeight = groupHeight + headerHeight + subHeaderHeight;
  const yellow = "#ffff00";
  const totalSisa = "#daab99";
  const lastMonth = "#faa41c";

  drawComparisonCell(ctx, xAt(0), y, columns[0].width, fullHeaderHeight, "NO", { fill: yellow, bold: true, align: "center" });
  drawComparisonCell(ctx, xAt(1), y, columns[1].width, fullHeaderHeight, "PETUGAS", { fill: yellow, bold: true, align: "center" });
  drawComparisonCell(ctx, xAt(2), y, widthAt(2, 3), groupHeight + headerHeight, labels.saldoAwal, { fill: yellow, bold: true, align: "center" });

  drawComparisonCell(ctx, xAt(4), y, widthAt(4, 17), groupHeight, "PELUNASAN KUMULATIF", { fill: yellow, bold: true, align: "center" });
  drawComparisonCell(ctx, xAt(18), y, widthAt(18, 23), groupHeight, "PELUNASAN HARIAN", { fill: yellow, bold: true, align: "center" });
  drawComparisonCell(ctx, xAt(24), y, widthAt(24, 29), groupHeight, "PERBANDINGAN DENGAN BULAN LALU", { fill: yellow, bold: true, align: "center" });

  [
    ["SISA PER KOLOK", 4, 11, yellow],
    ["TOTAL SISA", 12, 13, totalSisa],
    ["TOTAL PELUNASAN", 14, 15, yellow],
    ["%", 16, 17, yellow],
    [labels.dailyAwal, 18, 19, yellow],
    [labels.dailyAkhir, 20, 21, yellow],
    [labels.lunas, 22, 23, yellow],
    [labels.lastMonth, 24, 25, lastMonth],
    ["PROGRES DG BULAN LALU", 26, 27, yellow],
    ["%", 28, 29, yellow],
  ].forEach(([label, start, end, fill]) => {
    drawComparisonCell(ctx, xAt(start), y + groupHeight, widthAt(start, end), headerHeight, label, { fill, bold: true, align: "center" });
  });

  const subLabels = [
    "ID PEL", "RPTAG",
    ...COMPARISON_KOLOK_KEYS,
    "ID PEL", "RP TAG",
    "ID PEL", "RP TAG",
    "ID PEL", "RP TAG",
    "ID", "RPTAG",
    "ID", "RPTAG",
    "ID", "RPTAG",
    "ID PEL", "RPTAG",
    "ID PEL", "RPTAG",
    "ID PEL", "RPTAG",
  ];
  subLabels.forEach((label, index) => {
    const columnIndex = index + 2;
    let fill = yellow;
    if (columnIndex === 12 || columnIndex === 13) fill = totalSisa;
    if (columnIndex === 24 || columnIndex === 25) fill = lastMonth;
    drawComparisonCell(ctx, xAt(columnIndex), y + groupHeight + headerHeight, columns[columnIndex].width, subHeaderHeight, label, { fill, bold: true, align: "center" });
  });
}

function getComparisonCanvasValue(row, column) {
  if (column.key.startsWith("kolok.")) return formatNumber(row.kolok[column.key.split(".")[1]] || 0);
  const value = row[column.key];
  if (column.percent) return column.signed ? formatSignedPercent(value) : formatPercent(value);
  if (column.rupiah) return column.signed ? formatSignedRupiah(value) : formatRupiah(value || 0);
  if (column.signed) return formatSignedNumber(value);
  return typeof value === "string" ? value : formatNumber(value || 0);
}

function comparisonCanvasDanger(row, column) {
  return Boolean(column.signed && Number(row[column.key]) < 0);
}

function drawComparisonCell(ctx, x, y, width, height, value, options = {}) {
  ctx.fillStyle = options.fill || "#ffffff";
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);
  ctx.fillStyle = options.danger || options.red ? "#ff0000" : "#000000";
  ctx.font = `${options.bold ? "700" : "400"} 12px Consolas, monospace`;
  ctx.textBaseline = "middle";
  const text = String(value ?? "");
  const align = options.align || "left";
  if (align === "right") {
    ctx.textAlign = "right";
    ctx.fillText(text, x + width - 5, y + height / 2);
  } else if (align === "center") {
    ctx.textAlign = "center";
    ctx.fillText(text, x + width / 2, y + height / 2);
  } else {
    ctx.textAlign = "left";
    ctx.fillText(text, x + 5, y + height / 2);
  }
}

function scheduleComparisonMonitoringSave() {
  window.clearTimeout(state.comparisonMonitoringSaveTimer);
  state.comparisonMonitoringSaveTimer = window.setTimeout(saveComparisonMonitoringDraft, 900);
}

async function saveComparisonMonitoringDraft() {
  await saveStoredData();
  if (!state.supabaseClient || !state.user || state.profile?.role !== "admin") return;
  const cloudPayload = await encodeCloudPayload({
    dil: state.dil,
    awal: state.awal,
    akhir: state.akhir,
    struk: state.struk,
    uploadMeta: state.uploadMeta,
    saldoAkhirRataRata: state.saldoAkhirRataRata,
    dailyPelunasan: state.dailyPelunasan,
    comparisonMonitoring: state.comparisonMonitoring,
    lpbMonitoring: state.lpbMonitoring,
  });
  const { error } = await state.supabaseClient
    .from("monitoring_app_state")
    .upsert({
      id: CLOUD_STATE_ID,
      payload: cloudPayload,
      updated_by: state.user.id,
      updated_at: new Date().toISOString(),
    });
  if (error) {
    setOnlineStatus(`Gagal simpan Perbandingan Saldo Dengan Bulan Lalu: ${error.message}`);
    return;
  }
  setOnlineStatus(`Perbandingan Saldo Dengan Bulan Lalu tersimpan online: ${formatDateTime(new Date().toISOString())}.`);
}

function emptyKogolDashboardState() {
  const selectedMonth = window.SimontokKogolDashboard.wibMonth();
  return {
    selectedMonth,
    uploads: {},
  };
}

function normalizeKogolDashboardState(value) {
  const base = emptyKogolDashboardState();
  const source = value || {};
  const selectedMonth = normalizeMonthKey(source.selectedMonth || base.selectedMonth);
  const uploads = {};
  Object.entries(source.uploads || {}).forEach(([key, item]) => {
    if (!/^(kogol[034](awal|akhir))$/.test(key) || !item?.uploadedAt) return;
    uploads[key] = { uploadedAt: item.uploadedAt, fileName: item.fileName || "", month: item.month || "" };
  });
  return { selectedMonth, uploads };
}

function initializeKogolDashboardControls() {
  state.kogolDashboard = normalizeKogolDashboardState(state.kogolDashboard);
  renderKogolDashboardControls();
}

function renderKogolDashboardControls() {
  if (!els.kogolMonthInput) return;
  const month = normalizeMonthKey(state.kogolDashboard.selectedMonth);
  state.kogolDashboard.selectedMonth = month;
  els.kogolMonthInput.value = month;
  if (els.lpbDashboardMonth) els.lpbDashboardMonth.value = month;
  setKogolUploadStatus();
  renderLpbOverview();
}

function syncKogolDashboardMonth(month) {
  const normalized = normalizeMonthKey(month);
  if (state.kogolDashboard.selectedMonth === normalized) return;
  state.kogolDashboard.selectedMonth = normalized;
  renderKogolDashboardControls();
  scheduleKogolDashboardSave();
}

function handleKogolMonthChange(event) {
  const month = normalizeMonthKey(event.target.value);
  state.kogolDashboard.selectedMonth = month;
  renderKogolDashboardControls();
  kogolDashboardController.setMonth(month);
  scheduleKogolDashboardSave();
}

async function saveKogolSnapshot(date, snapshots, fileName, uploadKey, receiptCustomers = []) {
  const saved = await kogolDashboardController.saveSnapshots(date, snapshots, fileName, receiptCustomers);
  if (!saved) return false;
  state.kogolDashboard.uploads[uploadKey] = { uploadedAt: new Date().toISOString(), fileName, month: date.slice(0, 7) };
  if (uploadKey.endsWith("akhir") && state.kogolDashboard.selectedMonth !== date.slice(0, 7)) {
    state.kogolDashboard.selectedMonth = date.slice(0, 7);
    kogolDashboardController.setMonth(state.kogolDashboard.selectedMonth);
  }
  await saveKogolDashboardDraft();
  renderKogolDashboardControls();
  return true;
}

function isKogolZero(row) {
  const value = cleanText(row?.kogol).toUpperCase().replace(/[^A-Z0-9]/g, "");
  return value === "0" || value === "KOGOL0" || value === "K0";
}

function summarizeKogolRows(rows) {
  const uniqueCustomers = new Map();
  for (const row of rows || []) {
    const idpel = normalizeId(row?.idpel);
    if (!idpel) continue;
    const existing = uniqueCustomers.get(idpel) || 0;
    uniqueCustomers.set(idpel, existing + Math.max(0, Number(row?.rupiah || 0)));
  }
  return {
    saldoId: uniqueCustomers.size,
    saldoRupiah: [...uniqueCustomers.values()].reduce((total, value) => total + value, 0),
  };
}

function getKogolUploadGroupKey(row, kind) {
  if (kind === "kogol4") return "KOGOL_4";
  const satker = getKogol3SatkerValue(row);
  return isKogol3LpjuSatker(satker)
    ? "KOGOL_3_LPJU"
    : "KOGOL_3_PERKANTORAN";
}

function isKogol3LpjuSatker(value) {
  const normalized = normalizeHeader(value);
  return normalized.includes("14032800") || normalized.includes("LPJUMUARASABAK");
}

function getKogol3SatkerValue(row) {
  const direct = cleanText(getValue(
    row,
    ["SATKER_MIV", "SATKER MIV", "NAMA SATKER", "KODE SATKER", "UNIT SATKER"],
    ["SATKERMIV", "SATKER"]
  ));
  if (direct) return direct;

  // Bila header hasil ekspor tidak terbaca, nilai LPJU tetap dapat dikenali
  // dari isi baris tanpa menebak kelompok pelanggan lainnya.
  const marker = Object.values(row || {}).find((value) => isKogol3LpjuSatker(value));
  return cleanText(marker);
}

function describeKogolHeaders(rows) {
  const headers = getKogolUploadHeaders(rows)
    .filter((header) => !/^KOLOM_\d+$/i.test(header))
    .slice(0, 12);
  return headers.length ? ` Header yang terbaca: ${headers.join(", ")}.` : "";
}

function getKogolUploadHeaders(rows) {
  return [...new Set([
    ...((rows && Array.isArray(rows.headers)) ? rows.headers : []),
    ...(rows || []).flatMap((row) => Object.keys(row || {})),
  ])];
}

function hasKogolUploadStructure(rows, kind) {
  const normalizedHeaders = getKogolUploadHeaders(rows).map(normalizeHeader);
  const hasIdpel = normalizedHeaders.some((header) => ["IDPEL", "IDPELANGGAN", "NOIDPEL"].includes(header));
  if (!hasIdpel) return false;
  if (kind !== "kogol3") return true;
  return normalizedHeaders.some((header) => header.includes("SATKER"));
}

function isEmptyKogolClosingBalance(rows, kind, mode) {
  if (mode !== "akhir" || !hasKogolUploadStructure(rows, kind)) return false;
  return !(rows || []).some((row) => normalizeId(getValue(
    row,
    ["IDPEL", "ID PEL", "ID_PEL", "ID PELANGGAN", "NO IDPEL"]
  )));
}

function parseKogolUploadRows(rows, kind) {
  const groups = new Map();
  const hasSatker = hasKogolUploadStructure(rows, kind)
    || (rows || []).some((row) => getKogol3SatkerValue(row).length > 0);
  if (kind === "kogol3" && !hasSatker) {
    throw new Error(
      `Kolom SATKER_MIV atau nilai 14032800 - LPJU MUARA SABAK tidak ditemukan. File Kogol 3 diperlukan untuk memisahkan Perkantoran dan LPJU.${describeKogolHeaders(rows)}`
    );
  }

  for (const row of rows || []) {
    const idpel = normalizeId(getValue(row, ["IDPEL", "ID PEL", "ID_PEL", "ID PELANGGAN", "NO IDPEL"]));
    if (!idpel) continue;
    const rptag = parseCurrency(getValue(row, ["RPTAG", "RP TAG", "RP TAGIHAN", "TAGIHAN"], ["RPTAG"]));
    const rpbk = parseCurrency(getValue(row, ["RPBK", "RP BK", "BIAYA KETERLAMBATAN"], ["RPBK"]));
    const kogolKey = getKogolUploadGroupKey(row, kind);
    const group = groups.get(kogolKey) || new Map();
    group.set(idpel, (group.get(idpel) || 0) + Math.max(0, rptag + rpbk));
    groups.set(kogolKey, group);
  }

  const requiredKeys = kind === "kogol3"
    ? ["KOGOL_3_PERKANTORAN", "KOGOL_3_LPJU"]
    : ["KOGOL_4"];
  return requiredKeys.map((kogolKey) => {
    const customers = groups.get(kogolKey) || new Map();
    return {
      kogolKey,
      saldoId: customers.size,
      saldoRupiah: [...customers.values()].reduce((total, value) => total + value, 0),
    };
  });
}

function parseKogolReceiptRows(rows, kind) {
  const customers = new Map();
  for (const row of rows || []) {
    const idpel = normalizeId(getValue(row, ["IDPEL", "ID PEL", "ID_PEL", "ID PELANGGAN", "NO IDPEL"]));
    if (!/^\d{10,16}$/.test(idpel)) continue;
    const rptag = parseCurrency(getValue(row, ["RPTAG", "RP TAG", "RP TAGIHAN", "TAGIHAN"], ["RPTAG"]));
    const rpbk = parseCurrency(getValue(row, ["RPBK", "RP BK", "BIAYA KETERLAMBATAN"], ["RPBK"]));
    const amount = Math.max(0, Math.round(rptag + rpbk));
    if (!amount) continue;
    const kogolKey = getKogolUploadGroupKey(row, kind);
    const mapKey = `${kogolKey}:${idpel}`;
    const current = customers.get(mapKey) || {
      kogolKey,
      idpel,
      nama: "",
      tarif: "",
      daya: "",
      rptag: 0,
      billingPeriods: [],
      standAwal: "",
      standAkhir: "",
    };
    current.nama ||= cleanText(getValue(row, ["NAMA", "NAMA PELANGGAN", "NAMA PEL"], ["NAMA"])).slice(0, 255);
    current.tarif ||= cleanText(getValue(row, ["TARIF", "TARIP"], ["TARIF"])).slice(0, 64);
    current.daya ||= cleanText(getValue(row, ["DAYA"], ["DAYA"])).slice(0, 64);
    current.standAwal ||= cleanText(getValue(row, ["STANDAWAL", "STAND AWAL", "STAND_AWAL"])).slice(0, 64);
    current.standAkhir ||= cleanText(getValue(row, ["STANDAKHIR", "STAND AKHIR", "STAND_AKHIR"])).slice(0, 64);
    current.rptag += amount;
    customers.set(mapKey, current);
  }
  return [...customers.values()];
}

async function handleKogolUpload(event, kind, mode) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!ensureAdmin()) {
    event.target.value = "";
    return;
  }
  const selectedDate = mode === "awal" ? `${state.kogolDashboard.selectedMonth}-01` : window.SimontokKogolDashboard.wibDate();
  const title = `Upload Saldo ${mode === "awal" ? "Awal" : "Akhir"} ${kind === "kogol3" ? "Kogol 3" : "Kogol 4"}`;
  try {
    if (mode === "akhir" && selectedDate.endsWith("-01")) {
      throw new Error("Saldo akhir tanggal 1 belum dapat disimpan karena bertabrakan dengan baseline bulan ini.");
    }
    startProgress(title, `Membaca file ${file.name} untuk ${formatShortDate(selectedDate)}...`);
    const rows = await readWorkbook(file, (percent) => updateProgress(percent * 0.45, `Membaca file ${file.name}...`));
    updateProgress(52, "Memisahkan saldo per kelompok Kogol...");
    await yieldUi();
    const snapshots = parseKogolUploadRows(rows, kind);
    const emptyClosingBalance = isEmptyKogolClosingBalance(rows, kind, mode);
    if (!snapshots.some((snapshot) => snapshot.saldoId > 0) && !emptyClosingBalance) {
      throw new Error("Tidak ada IDPEL yang dapat dibaca pada file ini.");
    }
    const receiptCustomers = mode === "akhir" ? parseKogolReceiptRows(rows, kind) : [];
    updateProgress(75, mode === "akhir"
      ? "Menyimpan dashboard dan detail pelanggan untuk cetak struk..."
      : "Menyimpan snapshot dashboard Kogol...");
    const saved = await saveKogolSnapshot(selectedDate, snapshots, file.name, `${kind}${mode}`, receiptCustomers);
    if (!saved) throw new Error("Snapshot Kogol belum tersimpan.");
    const total = snapshots.reduce((sum, snapshot) => sum + snapshot.saldoId, 0);
    const receiptNote = mode === "akhir" ? " Detail pelanggan juga tersedia di web cetak struk." : "";
    finishProgress(`${title} tersimpan: ${formatNumber(total)} IDPEL pada ${formatShortDate(selectedDate)}.${receiptNote}`);
  } catch (error) {
    failProgress(`Gagal ${title.toLowerCase()}: ${error.message}`);
    alert(`Gagal ${title.toLowerCase()}: ${error.message}`);
  } finally {
    event.target.value = "";
  }
}

function setKogolUploadStatus(message = "") {
  if (!els.kogolUploadStatus) return;
  if (message) {
    els.kogolUploadStatus.textContent = message;
    return;
  }
  const uploads = state.kogolDashboard.uploads || {};
  const currentMonth = state.kogolDashboard.selectedMonth;
  const serverReady = kogolSnapshotCache.loaded && kogolSnapshotCache.month === currentMonth;
  const fileGroups = [
    { key: "kogol3awal", id: "kogol3AwalStatus", groups: ["KOGOL_3_PERKANTORAN", "KOGOL_3_LPJU"], opening: true },
    { key: "kogol3akhir", id: "kogol3Status", groups: ["KOGOL_3_PERKANTORAN", "KOGOL_3_LPJU"], opening: false },
    { key: "kogol4awal", id: "kogol4AwalStatus", groups: ["KOGOL_4"], opening: true },
    { key: "kogol4akhir", id: "kogol4Status", groups: ["KOGOL_4"], opening: false },
  ];
  let readyCount = 0;
  for (const group of fileGroups) {
    const status = document.getElementById(group.id);
    if (!status) continue;
    const snapshots = serverReady
      ? kogolSnapshotCache.rows.filter((row) => group.groups.includes(row.kogolKey)
        && (group.opening ? row.snapshotDate === `${currentMonth}-01` : row.snapshotDate !== `${currentMonth}-01`))
      : [];
    const latest = snapshots.sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate)
      || String(a.uploadedAt || "").localeCompare(String(b.uploadedAt || ""))).at(-1);
    const local = !serverReady && uploads[group.key]?.month === currentMonth ? uploads[group.key] : null;
    const fileName = latest?.sourceFile
      || snapshots.find((row) => row.snapshotDate === latest?.snapshotDate && row.sourceFile)?.sourceFile
      || local?.fileName;
    const present = Boolean(latest || local);
    if (present) readyCount += 1;
    status.closest(".upload-panel")?.classList.toggle("loaded", present);
    status.innerHTML = present
      ? `<strong>File tersimpan${fileName ? `: ${escapeHtml(fileName)}` : ""}</strong><span>Terakhir upload: ${escapeHtml(formatUploadTimestamp(latest?.uploadedAt || local?.uploadedAt))}</span>`
      : "Belum ada file.";
  }
  els.kogolUploadStatus.textContent = `${readyCount} dari 4 file Kogol 3/4 tersimpan pada ${window.SimontokKogolDashboard.formatMonth(currentMonth)}. Saldo akhir mengikuti tanggal upload (WIB).`;
}

function scheduleKogolDashboardSave() {
  window.clearTimeout(state.kogolDashboardSaveTimer);
  state.kogolDashboardSaveTimer = window.setTimeout(saveKogolDashboardDraft, 650);
}

async function saveKogolDashboardDraft() {
  await saveStoredData();
}

function initializeDailyPelunasanControls() {
  if (!state.dailyPelunasan?.selectedMonth) {
    state.dailyPelunasan = normalizeDailyPelunasanState(state.dailyPelunasan);
  }
  syncDailyPelunasanControls();
}

function syncDailyPelunasanControls() {
  if (els.dailyMonthInput) els.dailyMonthInput.value = state.dailyPelunasan.selectedMonth;
  renderDailyDateOptions();
}

function renderDailyDateOptions() {
  if (!els.dailyDateSelect) return;
  const month = normalizeMonthKey(state.dailyPelunasan.selectedMonth);
  const days = getDaysInSelectedMonth(month);
  const selectedDate = normalizeDailySelectedDate(state.dailyPelunasan.selectedDate, month);
  state.dailyPelunasan.selectedMonth = month;
  state.dailyPelunasan.selectedDate = selectedDate;
  els.dailyDateSelect.innerHTML = days.map((date) => {
    const day = Number(date.slice(-2));
    const uploaded = state.dailyPelunasan.snapshots?.[date] ? " - sudah upload" : "";
    return `<option value="${date}" ${date === selectedDate ? "selected" : ""}>Tanggal ${day}${uploaded}</option>`;
  }).join("");
}

function handleDailyMonthChange(event) {
  state.dailyPelunasan.selectedMonth = normalizeMonthKey(event.target.value);
  state.dailyPelunasan.selectedDate = `${state.dailyPelunasan.selectedMonth}-01`;
  renderDailyDateOptions();
  syncDailyUndoButton();
  renderDailyPelunasanTable();
  scheduleDailyPelunasanSave();
}

function handleDailyDateChange(event) {
  state.dailyPelunasan.selectedDate = event.target.value;
  syncDailyUndoButton();
  scheduleDailyPelunasanSave();
}

async function handleDailySaldoUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const date = state.dailyPelunasan.selectedDate;
  startProgress("Upload Saldo Harian", `Membaca file ${file.name} untuk tanggal ${formatShortDate(date)}...`);
  try {
    const rows = await readWorkbook(file, (percent) => {
      updateProgress(percent * 0.35, `Membaca file ${file.name}...`);
    });
    updateProgress(44, "Memproses file tunggakan harian...");
    await yieldUi();
    const normalizedRows = normalizeSaldo(rows);
    if (!normalizedRows.length) {
      throw new Error("File tidak berisi kolom IDPEL dan RPTAG yang dapat dibaca.");
    }
    const snapshot = buildDailyPelunasanSnapshot(normalizedRows);
    if (!Object.keys(snapshot.petugas).length) {
      throw new Error("Petugas tidak dapat dipetakan. Upload DIL terlebih dahulu atau gunakan file yang memiliki kolom PETUGAS/BILLER.");
    }
    updateProgress(62, "Menyiapkan snapshot saldo harian...");
    updateProgress(72, "Menyimpan saldo harian khusus dashboard...");
    const dashboardSaved = await debtPerformanceController.saveSnapshot(date, snapshot, file.name);
    if (!dashboardSaved) {
      throw new Error("Database dashboard belum berhasil diperbarui. Pastikan migrasi saldo harian sudah diterapkan lalu upload ulang tanggal ini.");
    }
    state.dailyPelunasan.snapshots[date] = snapshot;
    renderDailyDateOptions();
    renderDailyPelunasanTable();
    syncDailyUndoButton();
    updateProgress(84, "Menyimpan detail laporan harian...");
    await saveDailyPelunasanDraft();
    const ignoredNote = snapshot.ignoredRows
      ? ` ${formatNumber(snapshot.ignoredRows)} baris di luar 17 biller diabaikan.`
      : "";
    finishProgress(`Saldo harian performa ${formatShortDate(date)} tersimpan: ${formatNumber(snapshot.total.akhirId)} IDPEL.${ignoredNote}`);
  } catch (error) {
    failProgress(`Gagal upload saldo harian: ${error.message}`);
    alert(`Gagal upload saldo harian: ${error.message}`);
  } finally {
    event.target.value = "";
  }
}

function buildDailyOpeningSnapshotFromMonitoring() {
  const petugas = {};
  let akhirId = 0;
  let akhirRupiah = 0;

  for (const row of state.report || []) {
    const name = resolvePerformancePetugas(row.petugas);
    if (!name) continue;
    const value = petugas[name] || { akhirId: 0, akhirRupiah: 0, customers: {} };
    value.akhirId += Math.max(0, Number(row.awalId || 0));
    value.akhirRupiah += Math.max(0, Number(row.awalRupiah || 0));
    petugas[name] = value;
  }

  for (const value of Object.values(petugas)) {
    akhirId += value.akhirId;
    akhirRupiah += value.akhirRupiah;
  }

  return {
    uploadedAt: new Date().toISOString(),
    petugas,
    total: { akhirId, akhirRupiah },
    ignoredRows: 0,
  };
}

async function seedDailyOpeningFromMonitoring() {
  const month = normalizeMonthKey(state.dailyPelunasan.selectedMonth);
  const date = `${month}-01`;
  const snapshot = buildDailyOpeningSnapshotFromMonitoring();
  if (!Object.keys(snapshot.petugas).length || snapshot.total.akhirId <= 0) {
    alert("Saldo Awal Monitoring belum tersedia. Upload DIL dan Saldo Awal terlebih dahulu.");
    return;
  }

  const hasExistingBaseline = Boolean(state.dailyPelunasan.snapshots?.[date]);
  const confirmed = confirm(
    `${hasExistingBaseline ? "Ganti" : "Simpan"} saldo awal Monitoring sebagai baseline ${formatShortDate(date)}? Data tunggakan aplikasi tidak akan diubah.`
  );
  if (!confirmed) return;

  startProgress("Saldo Awal Dashboard", `Menyiapkan baseline ${formatShortDate(date)} dari Monitoring Tunggakan...`);
  try {
    updateProgress(45, "Menyimpan baseline saldo awal ke dashboard...");
    const saved = await debtPerformanceController.saveSnapshot(date, snapshot, `Saldo Awal Monitoring ${month}`);
    if (!saved) throw new Error("Database dashboard belum berhasil diperbarui.");

    state.dailyPelunasan.snapshots[date] = snapshot;
    renderDailyDateOptions();
    renderDailyPelunasanTable();
    syncDailyUndoButton();
    updateProgress(82, "Menyimpan baseline di browser...");
    await saveDailyPelunasanDraft();
    finishProgress(`Saldo awal Monitoring ${formatShortDate(date)} tersimpan sebagai baseline dashboard.`);
  } catch (error) {
    failProgress(`Gagal menyimpan saldo awal dashboard: ${error.message}`);
    alert(`Gagal menyimpan saldo awal dashboard: ${error.message}`);
  }
}

async function undoDailyPelunasanUpload() {
  const date = state.dailyPelunasan.selectedDate;
  if (!date || !state.dailyPelunasan.snapshots?.[date]) return;

  const label = formatShortDate(date);
  const confirmed = confirm(`Hapus upload saldo harian untuk tanggal ${label}?`);
  if (!confirmed) return;

  startProgress("Undo Upload Harian", `Menghapus data tanggal ${label}...`);
  updateProgress(30, "Menghapus snapshot dashboard...");
  const dashboardDeleted = await debtPerformanceController.deleteSnapshot(date);
  if (!dashboardDeleted) {
    failProgress("Snapshot dashboard gagal dihapus. Data lokal tidak diubah.");
    return;
  }
  delete state.dailyPelunasan.snapshots[date];
  updateProgress(50, "Menyimpan hasil undo...");
  await saveStoredData();
  renderDailyDateOptions();
  renderDailyPelunasanTable();
  syncDailyUndoButton();
  updateProgress(75, "Sinkronisasi online otomatis...");
  await saveDailyPelunasanDraft();
  finishProgress(`Upload tanggal ${label} berhasil dihapus.`);
}

function syncDailyUndoButton() {
  if (!els.undoDailyUploadButton) return;
  const date = state.dailyPelunasan.selectedDate;
  const hasSnapshot = Boolean(date && state.dailyPelunasan.snapshots?.[date]);
  els.undoDailyUploadButton.disabled = !hasSnapshot;
  if (hasSnapshot) {
    els.undoDailyUploadButton.textContent = `Undo ${formatShortDate(date)}`;
  } else {
    els.undoDailyUploadButton.textContent = "Undo Tanggal Dipilih";
  }
}

function buildDailyPelunasanSnapshot(rows) {
  const dilMap = buildDilMap(state.dil);
  const grouped = groupSaldoByPetugas(rows, dilMap, "saldo harian performa", { allowDirectPetugas: true });
  const petugas = {};
  let akhirId = 0;
  let akhirRupiah = 0;

  for (const [name, group] of grouped.entries()) {
    petugas[name] = {
      akhirId: group.count,
      akhirRupiah: group.rupiah,
      customers: Object.fromEntries([...group.rowMap.entries()].map(([idpel, row]) => [idpel, {
        idpel,
        nama: row.nama || "",
        rptag: row.rptag || 0,
      }])),
    };
    akhirId += group.count;
    akhirRupiah += group.rupiah;
  }

  return {
    uploadedAt: new Date().toISOString(),
    petugas,
    total: { akhirId, akhirRupiah },
    ignoredRows: grouped.anomalies.filter((item) => item.ignored).length,
  };
}

function renderDailyPelunasanTable() {
  if (!els.dailyTableHead || !els.dailyTableBody) return;

  const month = normalizeMonthKey(state.dailyPelunasan.selectedMonth);
  const days = getDaysInSelectedMonth(month);
  const uploadedDates = days.filter((date) => state.dailyPelunasan.snapshots?.[date]);
  if (els.dailyTableDate) {
    const dateLabel = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(new Date(`${month}-01T00:00:00`));
    els.dailyTableDate.textContent = `${dateLabel.toUpperCase()} - ${formatNumber(uploadedDates.length)} tanggal sudah upload`;
  }

  els.dailyTableHead.innerHTML = `
    <tr>
      <th rowspan="2">No</th>
      <th rowspan="2">Petugas</th>
      <th colspan="2">Saldo Awal</th>
      ${days.map((date) => `<th class="daily-day ${state.dailyPelunasan.snapshots?.[date] ? "daily-uploaded-day" : ""}" colspan="2">${Number(date.slice(-2))}</th>`).join("")}
    </tr>
    <tr>
      <th>IDPEL</th>
      <th>RPTAG</th>
      ${days.map((date) => `
        <th class="daily-sub ${state.dailyPelunasan.snapshots?.[date] ? "daily-uploaded-day" : ""}">IDPEL</th>
        <th class="daily-sub ${state.dailyPelunasan.snapshots?.[date] ? "daily-uploaded-day" : ""}">RP TAGIHAN</th>
      `).join("")}
    </tr>
  `;

  const rows = calculateDailyPelunasanRows(days);
  if (!rows.length) {
    els.dailyTableBody.innerHTML = `<tr><td class="empty-state" colspan="${4 + (days.length * 2)}">Belum ada data. Upload file tunggakan harian pertama.</td></tr>`;
    setDailyStatus("Upload file tunggakan harian pertama untuk membuat baseline bulan ini.");
    return;
  }

  const totals = calculateDailyPelunasanTotals(rows, days);
  els.dailyTableBody.innerHTML = rows.map((row, index) => `
    <tr>
      <td>${index + 1}</td>
      <td class="name-cell">${escapeHtml(row.petugas)}</td>
      <td>${formatNumber(row.awalId)}</td>
      <td>${formatRupiah(row.awalRupiah)}</td>
      ${days.map((date) => renderDailyPelunasanCell(row.daily[date], date)).join("")}
    </tr>
  `).join("") + `
    <tr class="daily-total-row">
      <td colspan="2">TOTAL</td>
      <td>${formatNumber(totals.awalId)}</td>
      <td>${formatRupiah(totals.awalRupiah)}</td>
      ${days.map((date) => renderDailyPelunasanCell(totals.daily[date], date, { clickable: true })).join("")}
    </tr>
  `;
  setDailyStatus(uploadedDates.length
    ? `Snapshot dashboard tersimpan pada tanggal: ${uploadedDates.map((date) => Number(date.slice(-2))).join(", ")}. Upload ulang tanggal yang sama akan mengganti data lama.`
    : "Pilih tanggal lalu upload file tunggakan harian. Upload ulang tanggal yang sama akan mengganti snapshot dashboard.");
}

function calculateDailyPelunasanTotals(rows, days) {
  const totals = {
    awalId: 0,
    awalRupiah: 0,
    daily: {},
  };

  for (const row of rows) {
    totals.awalId += row.awalId || 0;
    totals.awalRupiah += row.awalRupiah || 0;
    for (const date of days) {
      if (!row.daily[date]) continue;
      if (!totals.daily[date]) totals.daily[date] = { pelId: 0, pelRupiah: 0 };
      totals.daily[date].pelId += row.daily[date].pelId || 0;
      totals.daily[date].pelRupiah += row.daily[date].pelRupiah || 0;
    }
  }

  return totals;
}

function calculateDailyPelunasanRows(days) {
  const baseline = buildDailyPelunasanBaseline();
  const petugasNames = new Set(baseline.keys());
  for (const date of days) {
    const snapshot = state.dailyPelunasan.snapshots?.[date];
    if (!snapshot) continue;
    Object.keys(snapshot.petugas || {}).forEach((petugas) => petugasNames.add(petugas));
  }

  return [...petugasNames].sort((a, b) => a.localeCompare(b, "id-ID")).map((petugas) => {
    const awal = baseline.get(petugas) || { akhirId: 0, akhirRupiah: 0 };
    let previous = { akhirId: awal.akhirId, akhirRupiah: awal.akhirRupiah, customers: awal.customers || {} };
    const daily = {};

    for (const date of days) {
      const snapshot = state.dailyPelunasan.snapshots?.[date];
      if (!snapshot) continue;
      const current = snapshot.petugas?.[petugas] || { akhirId: 0, akhirRupiah: 0, customers: {} };
      const paidCustomers = snapshotHasCustomerDetails(snapshot)
        ? getDailyPaidCustomers(previous.customers, current.customers)
        : [];
      daily[date] = {
        pelId: previous.akhirId - current.akhirId,
        pelRupiah: previous.akhirRupiah - current.akhirRupiah,
        paidCustomers,
      };
      previous = current;
    }

    return {
      petugas,
      awalId: awal.akhirId,
      awalRupiah: awal.akhirRupiah,
      daily,
    };
  }).filter((row) => row.awalId || row.awalRupiah || Object.keys(row.daily).length);
}

function buildDailyPelunasanBaseline() {
  const baseline = new Map();
  const month = normalizeMonthKey(state.dailyPelunasan.selectedMonth);
  const firstDate = Object.keys(state.dailyPelunasan.snapshots || {})
    .filter((date) => date.startsWith(`${month}-`))
    .sort()[0];
  const firstSnapshot = firstDate ? state.dailyPelunasan.snapshots[firstDate] : null;
  for (const [petugas, group] of Object.entries(firstSnapshot?.petugas || {})) {
    baseline.set(petugas, {
      akhirId: Number(group.akhirId || 0),
      akhirRupiah: Number(group.akhirRupiah || 0),
      customers: group.customers || {},
    });
  }
  return baseline;
}

function getDailyPaidCustomers(previousCustomers = {}, currentCustomers = {}) {
  if (!previousCustomers || !currentCustomers) return [];
  return Object.entries(previousCustomers)
    .filter(([idpel]) => !currentCustomers?.[idpel])
    .map(([idpel, row]) => ({
      idpel,
      nama: row.nama || "",
      rptag: row.rptag || 0,
    }));
}

function snapshotHasCustomerDetails(snapshot) {
  return Object.values(snapshot?.petugas || {}).some((row) => row && row.customers);
}

function renderDailyPelunasanCell(value, date, options = {}) {
  const uploaded = state.dailyPelunasan.snapshots?.[date];
  if (!uploaded) return `<td class="daily-day-cell"></td><td class="daily-day-cell"></td>`;
  const negative = (value?.pelId || 0) < 0 || (value?.pelRupiah || 0) < 0;
  const detailAttrs = options.clickable ? `data-daily-detail-date="${date}" title="Download detail pelanggan lunas ${formatShortDate(date)}"` : "";
  const idContent = options.clickable
    ? `<button class="count-button daily-detail-button" type="button" ${detailAttrs}>${formatNumber(value?.pelId || 0)}</button>`
    : formatNumber(value?.pelId || 0);
  const rupiahContent = options.clickable
    ? `<button class="count-button daily-detail-button" type="button" ${detailAttrs}>${formatRupiah(value?.pelRupiah || 0)}</button>`
    : formatRupiah(value?.pelRupiah || 0);
  return `
    <td class="daily-day-cell ${negative ? "negative-value" : ""}">${idContent}</td>
    <td class="daily-day-cell daily-rupiah ${negative ? "negative-value" : ""}">${rupiahContent}</td>
  `;
}

function handleDailyDetailClick(event) {
  const button = event.target.closest("[data-daily-detail-date]");
  if (!button) return;
  exportDailyPaidCustomerDetail(button.dataset.dailyDetailDate);
}

function getDailyPelunasanExportData() {
  const month = normalizeMonthKey(state.dailyPelunasan.selectedMonth);
  const days = getDaysInSelectedMonth(month);
  const rows = calculateDailyPelunasanRows(days);
  const dateLabel = new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
  }).format(new Date(`${month}-01T00:00:00`));
  return { month, days, rows, dateLabel };
}

function exportDailyPelunasanExcel() {
  const { month, days, rows, dateLabel } = getDailyPelunasanExportData();
  if (!rows.length) {
    alert("Belum ada data Pelunasan Harian untuk diexport.");
    return;
  }

  startProgress("Export Excel", "Menyiapkan workbook Pelunasan Harian...");
  const totalColumns = 4 + (days.length * 2);
  const title = "MONITORING PELUNASAN HARIAN";
  const totals = calculateDailyPelunasanTotals(rows, days);
  const headerGroup = ["NO", "PETUGAS", "SALDO AWAL", "", ...days.flatMap((date) => [Number(date.slice(-2)), ""])];
  const headerSub = ["", "", "IDPEL", "RP TAGIHAN", ...days.flatMap(() => ["IDPEL", "RP TAGIHAN"])];
  const tableRows = [
    [title],
    [dateLabel.toUpperCase()],
    [],
    headerGroup,
    headerSub,
    ...rows.map((row, index) => [
      index + 1,
      row.petugas,
      row.awalId,
      row.awalRupiah,
      ...days.flatMap((date) => {
        const uploaded = state.dailyPelunasan.snapshots?.[date];
        const daily = row.daily[date];
        return uploaded ? [daily?.pelId || 0, daily?.pelRupiah || 0] : ["", ""];
      }),
    ]),
    [
      "",
      "TOTAL",
      totals.awalId,
      totals.awalRupiah,
      ...days.flatMap((date) => {
        const uploaded = state.dailyPelunasan.snapshots?.[date];
        const daily = totals.daily[date];
        return uploaded ? [daily?.pelId || 0, daily?.pelRupiah || 0] : ["", ""];
      }),
    ],
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(tableRows);
  worksheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: totalColumns - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: totalColumns - 1 } },
    { s: { r: 3, c: 0 }, e: { r: 4, c: 0 } },
    { s: { r: 3, c: 1 }, e: { r: 4, c: 1 } },
    { s: { r: 3, c: 2 }, e: { r: 3, c: 3 } },
    ...days.map((_, index) => {
      const col = 4 + (index * 2);
      return { s: { r: 3, c: col }, e: { r: 3, c: col + 1 } };
    }),
  ];
  worksheet["!cols"] = [
    { wch: 6 },
    { wch: 24 },
    { wch: 10 },
    { wch: 18 },
    ...days.flatMap(() => [{ wch: 9 }, { wch: 18 }]),
  ];

  for (let rowIndex = 6; rowIndex <= tableRows.length; rowIndex += 1) {
    const saldoAwalCell = worksheet[XLSX.utils.encode_cell({ r: rowIndex - 1, c: 3 })];
    if (saldoAwalCell) saldoAwalCell.z = '"Rp"#,##0';
    days.forEach((_, dayIndex) => {
      const rupiahCol = 5 + (dayIndex * 2);
      const cell = worksheet[XLSX.utils.encode_cell({ r: rowIndex - 1, c: rupiahCol })];
      if (cell) cell.z = '"Rp"#,##0';
    });
  }
  applyWorksheetTableBorders(worksheet);

  updateProgress(80, "Mengunduh file Excel...");
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Pelunasan Harian");
  days.forEach((date) => {
    if (!state.dailyPelunasan.snapshots?.[date]) return;
    const detailRows = buildDailyPaidCustomerDetailRows([date], rows);
    const detailWorksheet = createDailyPaidCustomerDetailWorksheet(date, detailRows, days);
    XLSX.utils.book_append_sheet(workbook, detailWorksheet, dailyDetailSheetName(date));
  });
  XLSX.writeFile(workbook, `pelunasan-harian-${month}.xlsx`);
  finishProgress("Export Excel Pelunasan Harian selesai.");
}

function buildDailyPaidCustomerDetailRows(days, rows) {
  return days.flatMap((date) => rows.flatMap((row) => {
    const paidCustomers = row.daily[date]?.paidCustomers || [];
    return paidCustomers.map((customer) => ({
      date,
      petugas: row.petugas,
      idpel: customer.idpel,
      nama: customer.nama,
      rptag: customer.rptag,
    }));
  }));
}

function exportDailyPaidCustomerDetail(date) {
  const { days, rows } = getDailyPelunasanExportData();
  if (!state.dailyPelunasan.snapshots?.[date]) {
    alert("Tanggal ini belum punya upload saldo akhir.");
    return;
  }

  const detailRows = buildDailyPaidCustomerDetailRows([date], rows);
  if (!detailRows.length) {
    alert("Detail pelanggan lunas belum tersedia untuk tanggal ini. Upload ulang saldo harian tanggal ini dengan versi web terbaru agar detail IDPEL tersimpan.");
    return;
  }

  startProgress("Export Detail IDPEL", `Menyiapkan detail pelanggan lunas ${formatShortDate(date)}...`);
  const worksheet = createDailyPaidCustomerDetailWorksheet(date, detailRows, days);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, dailyDetailSheetName(date));
  XLSX.writeFile(workbook, `detail-pelunasan-${date}.xlsx`);
  finishProgress("Export detail pelanggan lunas selesai.");
}

function createDailyPaidCustomerDetailWorksheet(date, detailRows, days) {
  const previousDate = findPreviousDailySnapshotDate(date, days);
  const tableRows = [
    [`DETAIL PELANGGAN LUNAS ${formatShortDate(date).toUpperCase()}`],
    [`Pembanding: ${previousDate ? formatShortDate(previousDate) : "Saldo Awal"}`],
    [],
    ["NO", "TANGGAL", "PETUGAS", "IDPEL", "NAMA", "RP TAGIHAN"],
    ...detailRows.map((row, index) => [
      index + 1,
      row.date,
      row.petugas,
      row.idpel,
      row.nama,
      row.rptag,
    ]),
    ["", "", "TOTAL", detailRows.length, "", detailRows.reduce((sum, row) => sum + Number(row.rptag || 0), 0)],
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(tableRows);
  worksheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 5 } },
  ];
  worksheet["!cols"] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 24 },
    { wch: 16 },
    { wch: 32 },
    { wch: 18 },
  ];
  for (let rowIndex = 5; rowIndex <= tableRows.length; rowIndex += 1) {
    const cell = worksheet[XLSX.utils.encode_cell({ r: rowIndex - 1, c: 5 })];
    if (cell) cell.z = '"Rp"#,##0';
  }
  applyWorksheetTableBorders(worksheet);
  return worksheet;
}

function dailyDetailSheetName(date) {
  const [year, month, day] = date.split("-");
  return `Pelanggan ${day}-${month}-${year}`;
}

function findPreviousDailySnapshotDate(date, days) {
  const index = days.indexOf(date);
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    if (state.dailyPelunasan.snapshots?.[days[cursor]]) return days[cursor];
  }
  return "";
}

function exportDailyPelunasanJpg() {
  const { month, days, rows, dateLabel } = getDailyPelunasanExportData();
  if (!rows.length) {
    alert("Belum ada data Pelunasan Harian untuk didownload.");
    return;
  }

  startProgress("Download JPG", "Menggambar Pelunasan Harian ke gambar...");
  const totals = calculateDailyPelunasanTotals(rows, days);
  const exportRows = [
    ...rows,
    {
      petugas: "TOTAL",
      awalId: totals.awalId,
      awalRupiah: totals.awalRupiah,
      daily: totals.daily,
      total: true,
    },
  ];
  const scale = 2;
  const columns = [
    { key: "no", label: "NO", width: 54, align: "center" },
    { key: "petugas", label: "PETUGAS", width: 230, align: "left" },
    { key: "awalId", group: "SALDO AWAL", label: "IDPEL", width: 78, align: "center" },
    { key: "awalRupiah", group: "SALDO AWAL", label: "RP TAGIHAN", width: 155, align: "right" },
    ...days.flatMap((date) => [
      { key: `${date}:id`, group: Number(date.slice(-2)), label: "IDPEL", width: 72, align: "center", date },
      { key: `${date}:rp`, group: Number(date.slice(-2)), label: "RP TAGIHAN", width: 145, align: "right", date },
    ]),
  ];
  const tableWidth = columns.reduce((sum, column) => sum + column.width, 0);
  const margin = 12;
  const titleHeight = 84;
  const groupHeight = 36;
  const headerHeight = 36;
  const rowHeight = 38;
  const width = tableWidth + margin * 2;
  const height = titleHeight + groupHeight + headerHeight + exportRows.length * rowHeight + margin;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  ctx.fillStyle = "#f8fbfd";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#10202f";
  ctx.font = "700 21px Arial";
  ctx.fillText("MONITORING PELUNASAN HARIAN", margin, 36);
  ctx.fillStyle = "#52677a";
  ctx.font = "700 14px Arial";
  ctx.fillText(dateLabel.toUpperCase(), margin, 64);

  const startX = margin;
  let y = titleHeight;
  drawCell(ctx, startX, y, columns[0].width, groupHeight + headerHeight, "NO", { fill: "#e9f1f6", bold: true, align: "center" });
  drawCell(ctx, startX + columns[0].width, y, columns[1].width, groupHeight + headerHeight, "PETUGAS", { fill: "#e9f1f6", bold: true, align: "center" });

  let x = startX + columns[0].width + columns[1].width;
  drawCell(ctx, x, y, columns[2].width + columns[3].width, groupHeight, "SALDO AWAL", { fill: "#e9f1f6", bold: true, align: "center" });
  x += columns[2].width + columns[3].width;
  days.forEach((date) => {
    const uploaded = state.dailyPelunasan.snapshots?.[date];
    drawCell(ctx, x, y, columns[4].width + columns[5].width, groupHeight, Number(date.slice(-2)), {
      fill: uploaded ? "#fff7d1" : "#e9f1f6",
      bold: true,
      align: "center",
    });
    x += columns[4].width + columns[5].width;
  });

  x = startX + columns[0].width + columns[1].width;
  columns.slice(2).forEach((column) => {
    const fill = column.date && state.dailyPelunasan.snapshots?.[column.date] ? "#fff7d1" : "#e9f1f6";
    drawCell(ctx, x, y + groupHeight, column.width, headerHeight, column.label, { fill, bold: true, align: "center" });
    x += column.width;
  });

  y += groupHeight + headerHeight;
  exportRows.forEach((row, rowIndex) => {
    const rowFill = row.total ? "#dcecf7" : rowIndex % 2 === 0 ? "#ffffff" : "#f8fbfd";
    x = startX;
    columns.forEach((column) => {
      let value = "";
      let danger = false;
      if (column.key === "no") value = row.total ? "" : rowIndex + 1;
      else if (column.key === "petugas") value = row.petugas;
      else if (column.key === "awalId") value = formatNumber(row.awalId);
      else if (column.key === "awalRupiah") value = formatRupiah(row.awalRupiah);
      else if (column.date && state.dailyPelunasan.snapshots?.[column.date]) {
        const daily = row.daily[column.date] || { pelId: 0, pelRupiah: 0 };
        if (column.key.endsWith(":id")) value = formatNumber(daily.pelId || 0);
        if (column.key.endsWith(":rp")) value = formatRupiah(daily.pelRupiah || 0);
        danger = (daily.pelId || 0) < 0 || (daily.pelRupiah || 0) < 0;
      }
      drawCell(ctx, x, y, column.width, rowHeight, value, {
        fill: rowFill,
        align: column.align,
        danger,
        bold: row.total || column.key === "petugas",
      });
      x += column.width;
    });
    y += rowHeight;
  });

  updateProgress(88, "Mengunduh file JPG...");
  const link = document.createElement("a");
  link.download = `pelunasan-harian-${month}.jpg`;
  link.href = canvas.toDataURL("image/jpeg", 0.94);
  link.click();
  finishProgress("Download JPG Pelunasan Harian selesai.");
}

function getDaysInSelectedMonth(monthKey) {
  const [year, month] = normalizeMonthKey(monthKey).split("-").map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return Array.from({ length: lastDay }, (_, index) => `${year}-${String(month).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`);
}

function normalizeMonthKey(value) {
  const fallback = getCurrentMonthKey();
  return /^\d{4}-\d{2}$/.test(String(value || "")) ? value : fallback;
}

function normalizeDailySelectedDate(value, monthKey) {
  const days = getDaysInSelectedMonth(monthKey);
  return days.includes(value) ? value : days[0];
}

function emptyDailyPelunasanState() {
  const selectedMonth = getCurrentMonthKey();
  return {
    selectedMonth,
    selectedDate: `${selectedMonth}-01`,
    snapshots: {},
  };
}

function normalizeDailyPelunasanState(value) {
  const base = emptyDailyPelunasanState();
  const source = value || {};
  const selectedMonth = normalizeMonthKey(source.selectedMonth || base.selectedMonth);
  return {
    selectedMonth,
    selectedDate: normalizeDailySelectedDate(source.selectedDate, selectedMonth),
    snapshots: source.snapshots && typeof source.snapshots === "object" ? source.snapshots : {},
  };
}

function scheduleDailyPelunasanSave() {
  window.clearTimeout(state.dailyPelunasanSaveTimer);
  state.dailyPelunasanSaveTimer = window.setTimeout(saveDailyPelunasanDraft, 900);
}

async function saveDailyPelunasanDraft() {
  await saveStoredData();
  if (!state.supabaseClient || !state.user || state.profile?.role !== "admin") return false;

  const cloudPayload = await encodeCloudPayload({
    dil: state.dil,
    awal: state.awal,
    akhir: state.akhir,
    struk: state.struk,
    uploadMeta: state.uploadMeta,
    saldoAkhirRataRata: state.saldoAkhirRataRata,
    dailyPelunasan: state.dailyPelunasan,
    comparisonMonitoring: state.comparisonMonitoring,
    lpbMonitoring: state.lpbMonitoring,
  });
  const { error } = await state.supabaseClient
    .from("monitoring_app_state")
    .upsert({
      id: CLOUD_STATE_ID,
      payload: cloudPayload,
      updated_by: state.user.id,
      updated_at: new Date().toISOString(),
    });

  if (error) {
    setOnlineStatus(`Gagal simpan Pelunasan Harian: ${error.message}`);
    return false;
  }

  setOnlineStatus(`Pelunasan Harian tersimpan online: ${formatDateTime(new Date().toISOString())}.`);
  return true;
}

function setDailyStatus(message) {
  if (els.dailyStatus) els.dailyStatus.textContent = message;
}

function getCurrentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function renderSaldoAverageInputs() {
  if (!els.saldoAverageAwalFields || !els.saldoAverageAkhirFields) return;

  els.saldoAverageAwalFields.innerHTML = SALDO_AVERAGE_FIELDS.map((field) => saldoAverageFieldTemplate("awal", field)).join("");
  els.saldoAverageAkhirFields.innerHTML = SALDO_AVERAGE_FIELDS.map((field) => saldoAverageFieldTemplate("akhir", field)).join("");
}

function saldoAverageFieldTemplate(group, field) {
  const id = `saldo-average-${group}-${field.key}`;
  return `
    <div class="saldo-average-field">
      <label for="${id}">${field.label}</label>
      <input id="${id}" type="text" inputmode="numeric" autocomplete="off" placeholder="0" data-saldo-average-input="${group}:${field.key}" />
    </div>
  `;
}

function renderSaldoAverage() {
  syncSaldoAverageInputs();
  updateSaldoAverageOutputs();
  renderSaldoEisSource();
}

function formatSaldoEisPreview(value) {
  return Number.isFinite(Number(value)) ? formatReportRupiah(Number(value)) : "Belum dibaca";
}

function setSaldoEisImportStatus(message, status = "idle") {
  if (els.saldoEisMessage) els.saldoEisMessage.textContent = message;
  if (!els.saldoEisStatusBadge) return;
  const labels = {
    idle: "Belum diuji",
    ready: "Siap diterapkan",
    success: "Sudah diterapkan",
    error: "Periksa data",
  };
  els.saldoEisStatusBadge.textContent = labels[status] || labels.idle;
  els.saldoEisStatusBadge.dataset.status = status;
}

function renderSaldoEisPreview(result) {
  const values = result?.ok ? result.values : null;
  if (els.saldoEisKogol0) els.saldoEisKogol0.textContent = formatSaldoEisPreview(values?.kogol0Berjalan);
  if (els.saldoEisKogol3) els.saldoEisKogol3.textContent = formatSaldoEisPreview(values?.kogol3Perkantoran);
  if (els.saldoEisKogol4) els.saldoEisKogol4.textContent = formatSaldoEisPreview(values?.kogol4);
  if (els.applySaldoEisButton) els.applySaldoEisButton.disabled = !result?.ok;
}

function parseSaldoEisPaste() {
  const parser = window.MonalisaEisSaldo;
  if (!parser?.parse) {
    setSaldoEisImportStatus("Parser EIS tidak dapat dimuat. Muat ulang halaman lalu coba lagi.", "error");
    return;
  }

  const result = parser.parse(els.saldoEisPasteInput?.value || "");
  state.eisSaldoPreview = result.ok ? result : null;
  renderSaldoEisPreview(result);
  if (!result.ok) {
    setSaldoEisImportStatus(result.errors.join(" "), "error");
    return;
  }

  setSaldoEisImportStatus("Kogol 0, 3, dan 4 berhasil dibaca. Periksa nilainya sebelum diterapkan.", "ready");
}

function resetSaldoEisImport() {
  state.eisSaldoPreview = null;
  if (els.saldoEisPasteInput) els.saldoEisPasteInput.value = "";
  renderSaldoEisPreview(null);
  setSaldoEisImportStatus("Tempel hasil tabel EIS untuk memulai pengujian.", "idle");
}

function applySaldoEisPreview() {
  const preview = state.eisSaldoPreview;
  if (!preview?.ok) {
    setSaldoEisImportStatus("Baca dan validasi data EIS terlebih dahulu.", "error");
    return;
  }

  state.saldoAkhirRataRata.akhir = { ...preview.values };
  state.saldoAkhirRataRata.source = {
    method: "eis-manual-paste",
    unit: "14390",
    importedAt: new Date().toISOString(),
  };
  renderSaldoAverage();
  scheduleSaldoAverageSave();
  setSaldoEisImportStatus("Data EIS sudah diterapkan sebagai Saldo Akhir dan disimpan sebagai draf.", "success");
}

function renderSaldoEisSource() {
  const source = state.saldoAkhirRataRata?.source;
  if (!source?.importedAt || state.eisSaldoPreview) return;
  setSaldoEisImportStatus(`Impor EIS terakhir: ${formatDateTime(source.importedAt)} · Unit ${source.unit || "14390"}.`, "success");
}

function syncSaldoAverageInputs() {
  document.querySelectorAll("[data-saldo-average-input]").forEach((input) => {
    const [group, key] = input.dataset.saldoAverageInput.split(":");
    const value = state.saldoAkhirRataRata?.[group]?.[key] || 0;
    input.value = value ? formatIntegerInput(value) : "";
  });
  if (els.saldoAverageTarget) {
    const target = state.saldoAkhirRataRata?.target || 0;
    els.saldoAverageTarget.value = target ? formatIntegerInput(target) : "";
  }
}

function handleSaldoAverageInput(event) {
  const target = event.target;
  if (!target) return;

  if (target.dataset.saldoAverageInput) {
    const [group, key] = target.dataset.saldoAverageInput.split(":");
    state.saldoAkhirRataRata[group][key] = parseFlexibleRupiah(target.value);
  } else if (target === els.saldoAverageTarget) {
    state.saldoAkhirRataRata.target = parseFlexibleRupiah(target.value);
  }

  updateSaldoAverageOutputs();
  scheduleSaldoAverageSave();
}

function useEndingSaldoAsBeginning() {
  for (const field of SALDO_AVERAGE_FIELDS) {
    state.saldoAkhirRataRata.awal[field.key] = Number(state.saldoAkhirRataRata.akhir[field.key] || 0);
  }
  renderSaldoAverage();
  scheduleSaldoAverageSave();
  setSaldoAverageCopyStatus("Saldo akhir sudah dijadikan saldo awal.");
}

function updateSaldoAverageOutputs() {
  const report = calculateSaldoAverageReport();
  if (els.saldoAverageAwalTotal) els.saldoAverageAwalTotal.textContent = formatReportRupiah(report.saldoAwal);
  if (els.saldoAverageAkhirTotal) els.saldoAverageAkhirTotal.textContent = formatReportRupiah(report.saldoAkhir);
  if (els.saldoAverageCurrent) els.saldoAverageCurrent.textContent = formatReportRupiah(report.saldoSaatIni);
  if (els.saldoAverageGap) els.saldoAverageGap.textContent = formatReportRupiah(report.gapTarget);
  if (els.saldoAverageReportText) els.saldoAverageReportText.value = renderSaldoAverageReportText(report);
}

function calculateSaldoAverageReport() {
  const data = normalizeSaldoAverageState(state.saldoAkhirRataRata);
  const awal = data.awal;
  const akhir = data.akhir;
  const realisasiKogol4 = awal.kogol4 - akhir.kogol4;
  const realisasi = {
    kogol0Berjalan: awal.kogol0Berjalan - akhir.kogol0Berjalan,
    kogol0Tunggakan: awal.kogol0Tunggakan - akhir.kogol0Tunggakan,
    kogol3Perkantoran: awal.kogol3Perkantoran - akhir.kogol3Perkantoran + realisasiKogol4,
    kogol3Pju: awal.kogol3Pju - akhir.kogol3Pju,
    kogol4: realisasiKogol4,
  };
  const saldoAwal = sumSaldoAverageGroup(awal);
  const saldoAkhir = sumSaldoAverageGroup(akhir);
  const totalRealisasi = realisasi.kogol0Berjalan
    + realisasi.kogol0Tunggakan
    + realisasi.kogol3Perkantoran
    + realisasi.kogol3Pju;
  const saldoSaatIni = saldoAwal - totalRealisasi;

  return {
    saldoAwal,
    saldoAkhir,
    target: data.target,
    realisasi,
    totalRealisasi,
    saldoSaatIni,
    gapTarget: saldoSaatIni - data.target,
  };
}

function renderSaldoAverageReportText(report) {
  return [
    "*LAPORAN HARIAN ULP MUARA SABAK*",
    `*${formatLongIndonesianDate(new Date())}*`,
    "",
    `Saldo Awal : ${formatReportRupiah(report.saldoAwal)}`,
    `Target Saldo Akhir : ${formatReportRupiah(report.target)}`,
    "",
    `Realisasi Lunas Harian Kogol 0 Berjalan : ${formatReportRupiah(report.realisasi.kogol0Berjalan)}`,
    `Realisasi Lunas Harian Kogol 0 Tunggakan : ${formatReportRupiah(report.realisasi.kogol0Tunggakan)}`,
    `Realisasi Lunas Harian Kogol 3 Perkantoran : ${formatReportRupiah(report.realisasi.kogol3Perkantoran)}`,
    `Realisasi Lunas Harian Kogol 3 PJU : ${formatReportRupiah(report.realisasi.kogol3Pju)}`,
    `Total Realisasi Lunas Harian : ${formatReportRupiah(report.totalRealisasi)}`,
    "",
    `Saldo saat ini : ${formatReportRupiah(report.saldoSaatIni)}`,
    "",
    `GAP Terhadap Target : ${formatReportRupiah(report.gapTarget)}`,
  ].join("\n");
}

async function copySaldoAverageReport() {
  const text = els.saldoAverageReportText?.value || "";
  if (!text) return;

  try {
    await navigator.clipboard.writeText(text);
    setSaldoAverageCopyStatus("Laporan berhasil dicopy.");
  } catch (error) {
    els.saldoAverageReportText?.select();
    document.execCommand("copy");
    setSaldoAverageCopyStatus("Laporan dicopy lewat seleksi textbox.");
  }
}

async function testSaldoAverageWhatsApp() {
  const text = els.saldoAverageReportText?.value || "";
  if (!text) {
    setSaldoAverageCopyStatus("Laporan belum tersedia untuk diuji.", 5000);
    return;
  }

  const report = calculateSaldoAverageReport();
  if (report.saldoAwal <= 0) {
    setSaldoAverageCopyStatus("Isi Saldo Awal terlebih dahulu sebelum menguji WhatsApp.", 5000);
    return;
  }
  if (report.saldoAkhir <= 0) {
    setSaldoAverageCopyStatus("Saldo Akhir belum valid. Terapkan data EIS terlebih dahulu.", 5000);
    return;
  }

  const whatsappWindow = window.open("https://web.whatsapp.com/", "_blank", "noopener,noreferrer");
  try {
    await navigator.clipboard.writeText(text);
    setSaldoAverageCopyStatus("Laporan disalin. Pilih grup uji di WhatsApp lalu paste dan kirim.", 8000);
  } catch (error) {
    els.saldoAverageReportText?.select();
    document.execCommand("copy");
    setSaldoAverageCopyStatus("Laporan disalin lewat textbox. Pilih grup uji lalu paste dan kirim.", 8000);
  }
  if (!whatsappWindow) setSaldoAverageCopyStatus("Popup diblokir. Izinkan popup lalu klik Uji WhatsApp lagi.", 8000);
}

function setSaldoAverageCopyStatus(message, duration = 1800) {
  if (!els.saldoAverageCopyStatus) return;
  els.saldoAverageCopyStatus.textContent = message;
  window.setTimeout(() => {
    if (els.saldoAverageCopyStatus) {
      els.saldoAverageCopyStatus.textContent = "Angka boleh diketik pakai koma, titik, atau tanpa pemisah.";
    }
  }, duration);
}

function scheduleSaldoAverageSave() {
  window.clearTimeout(state.saldoAverageSaveTimer);
  state.saldoAverageSaveTimer = window.setTimeout(saveSaldoAverageDraft, 900);
}

async function saveSaldoAverageDraft() {
  await saveStoredData();
  if (!state.supabaseClient || !state.user || state.profile?.role !== "admin") return;

  const cloudData = {
    dil: state.dil,
    awal: state.awal,
    akhir: state.akhir,
    struk: state.struk,
    uploadMeta: state.uploadMeta,
    saldoAkhirRataRata: state.saldoAkhirRataRata,
    dailyPelunasan: state.dailyPelunasan,
    comparisonMonitoring: state.comparisonMonitoring,
    lpbMonitoring: state.lpbMonitoring,
  };
  const cloudPayload = encodeLightweightCloudPayload(cloudData);
  let error = null;
  try {
    const result = await state.supabaseClient
      .from("monitoring_app_state")
      .upsert({
        id: CLOUD_STATE_ID,
        payload: cloudPayload,
        updated_by: state.user.id,
        updated_at: new Date().toISOString(),
      });
    error = result.error;
  } catch (caughtError) {
    error = caughtError;
  }

  if (error) {
    setOnlineStatus(`Gagal simpan Saldo Akhir Rata Rata: ${describeSupabaseError(error)}`);
    return;
  }

  setOnlineStatus(`Saldo Akhir Rata Rata tersimpan online: ${formatDateTime(new Date().toISOString())}.`);
}

function emptySaldoAverageState() {
  return {
    awal: emptySaldoAverageGroup(),
    akhir: emptySaldoAverageGroup(),
    target: 0,
    source: null,
  };
}

function emptySaldoAverageGroup() {
  return Object.fromEntries(SALDO_AVERAGE_FIELDS.map((field) => [field.key, 0]));
}

function normalizeSaldoAverageState(value) {
  const normalized = emptySaldoAverageState();
  const source = value || {};
  for (const group of ["awal", "akhir"]) {
    for (const field of SALDO_AVERAGE_FIELDS) {
      normalized[group][field.key] = Number(source[group]?.[field.key] || 0);
    }
  }
  normalized.target = Number(source.target || 0);
  normalized.source = source.source && typeof source.source === "object"
    ? {
      method: String(source.source.method || ""),
      unit: String(source.source.unit || "14390"),
      importedAt: String(source.source.importedAt || ""),
    }
    : null;
  return normalized;
}

function sumSaldoAverageGroup(group) {
  return SALDO_AVERAGE_FIELDS.reduce((total, field) => total + Number(group[field.key] || 0), 0);
}

function getValue(row, candidates, containsCandidates = []) {
  const normalized = Object.fromEntries(
    Object.entries(row).map(([key, value]) => [normalizeHeader(key), value])
  );

  for (const candidate of candidates) {
    const value = normalized[normalizeHeader(candidate)];
    if (value !== undefined && value !== null && String(value).trim() !== "") return value;
  }

  for (const candidate of containsCandidates) {
    const candidateHeader = normalizeHeader(candidate);
    const entry = Object.entries(row).find(([key, value]) => {
      const header = normalizeHeader(key);
      return header.includes(candidateHeader) && value !== undefined && value !== null && String(value).trim() !== "";
    });
    if (entry) return entry[1];
  }

  return "";
}

function normalizeHeader(value) {
  return String(value).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function normalizeId(value) {
  return String(value ?? "").trim().replace(/\s+/g, "");
}

function cleanText(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

function parseCurrency(value) {
  if (typeof value === "number") return value;
  let cleaned = String(value ?? "")
    .replace(/Rp/gi, "")
    .replace(/\s/g, "");

  cleaned = cleaned.replace(/([.,])\d{1,2}$/, "");
  const parsed = Number(cleaned.replace(/[^\d-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseFlexibleRupiah(value) {
  if (typeof value === "number") return value;
  const text = String(value ?? "").trim();
  const negative = text.startsWith("-");
  const digits = text.replace(/[^\d]/g, "");
  if (!digits) return 0;
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? (negative ? -parsed : parsed) : 0;
}

function sortRemainingRows(rows) {
  return [...rows].sort((a, b) => {
    const kolok = compareCode(a.kolok, b.kolok);
    if (kolok !== 0) return kolok;
    return compareCode(a.koked, b.koked);
  });
}

function compareCode(a, b) {
  return String(a || "").localeCompare(String(b || ""), "id-ID", {
    numeric: true,
    sensitivity: "base",
  });
}

function slugify(value) {
  return String(value || "petugas")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function percentage(value, base) {
  if (!base) return 0;
  return (value / base) * 100;
}

function emptySide() {
  return { ids: new Set(), count: 0, rupiah: 0, rowMap: new Map() };
}

function emptyTotals() {
  return {
    awalId: 0,
    awalRupiah: 0,
    akhirId: 0,
    akhirRupiah: 0,
    pelunasanPel: 0,
    pelunasanRupiah: 0,
    persenPel: 0,
    persenTagihan: 0,
  };
}

function formatRupiah(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value || 0);
}

function formatReportRupiah(value) {
  return `Rp ${formatIntegerInput(value)}`;
}

function formatIntegerInput(value) {
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 0,
  }).format(value || 0);
}

function formatNumber(value) {
  return new Intl.NumberFormat("id-ID").format(value || 0);
}

function formatPercent(value) {
  return `${Math.round(value || 0)}%`;
}

function formatDateTime(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatShortDate(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

function formatLongIndonesianDate(value) {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(value);
}

function premiumStatusLabel(status) {
  if (status === "approved") return "Disetujui";
  if (status === "rejected") return "Ditolak";
  return "Menunggu ACC";
}

function premiumPackageAmount(packageCode) {
  if (["P1", "P2", "P3", "SIMONTOK_PREMIUM", "BILLMAN_PRO"].includes(packageCode)) return 50000;
  return 0;
}

function premiumPackageLabel(packageCode) {
  if (packageCode === "BILLMAN_PRO") return "BILLMAN PRO";
  if (["P1", "P2", "P3", "SIMONTOK_PREMIUM"].includes(packageCode)) return "MONALISA PREMIUM";
  return packageCode === "FREE" ? "FREE" : "-";
}

function addDaysDateString(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return formatLocalIsoDate(next);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function updateFileStatuses() {
  setStatus("dil", state.dil.length, "DIL");
  setStatus("awal", state.awal.length, "Saldo awal");
  setStatus("akhir", state.akhir.length, "Saldo akhir");
  setStandStatus("standAwal", "standAwal", "Stand awal");
  setStandStatus("standAkhir", "standAkhir", "Stand akhir");
}

function setStandStatus(kind, field, label) {
  const count = state.struk.filter((row) => cleanText(row[field]) !== "").length;
  const status = els[`${kind}Status`];
  const card = status?.closest(".upload-panel");
  if (!status) return;
  const meta = state.uploadMeta?.[kind] || state.uploadMeta?.struk || {};
  const uploadedAt = formatUploadTimestamp(meta.uploadedAt);
  status.innerHTML = count
    ? `
      <strong>${escapeHtml(label)}: ${formatNumber(count)} IDPEL tersimpan</strong>
      ${uploadedAt ? `<span>Terakhir upload: ${escapeHtml(uploadedAt)}</span>` : ""}
    `
    : "Belum ada data";
  card?.classList.toggle("loaded", count > 0);
}

function setStatus(kind, count, label) {
  const status = els[`${kind}Status`];
  const card = document.querySelector(`[data-file-card="${kind}"]`) || status?.closest(".upload-panel");
  if (!status) return;
  const meta = state.uploadMeta?.[kind] || {};
  const uploadedAt = formatUploadTimestamp(meta.uploadedAt);
  status.innerHTML = count
    ? `
      <strong>${escapeHtml(label)}: ${formatNumber(count)} baris tersimpan</strong>
      ${uploadedAt ? `<span>Terakhir upload: ${escapeHtml(uploadedAt)}</span>` : ""}
    `
    : "Belum ada data";
  card?.classList.toggle("loaded", count > 0);
}

function normalizeUploadMeta(meta = {}) {
  const normalized = {};
  ["dil", "awal", "akhir", "struk", "standAwal", "standAkhir", "saldoPagi", "saldoSore", "sisaBulanLalu"].forEach((key) => {
    const item = meta?.[key];
    if (!item?.uploadedAt) return;
    normalized[key] = {
      uploadedAt: item.uploadedAt,
      fileName: item.fileName || "",
    };
  });
  ["dailyAwal", "dailyAkhir", "lastMonth"].forEach((key) => {
    const snapshots = meta?.[key];
    if (!snapshots || typeof snapshots !== "object") return;
    normalized[key] = {};
    Object.entries(snapshots).forEach(([date, item]) => {
      if (!item?.uploadedAt) return;
      normalized[key][date] = {
        uploadedAt: item.uploadedAt,
        fileName: item.fileName || "",
      };
    });
    if (!Object.keys(normalized[key]).length) delete normalized[key];
  });
  return normalized;
}

function formatUploadTimestamp(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const dateText = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(date);
  const timeText = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date).replace(/\./g, ":");
  return `${dateText}, ${timeText}`;
}

function pollSyncStatus() {
  if (state.activeTab !== "sync-status" || state.profile?.role !== "admin") return;
  if (document.hidden || navigator.onLine === false || Date.now() - syncStatusCheckedAt < 30000) return;
  loadSyncStatus();
}

function setReportDate() {
  renderOverviewDateTime();
  renderOverviewMotivation();
  window.setInterval(renderOverviewDateTime, 1000);
  window.setInterval(pollSyncStatus, 30000);
  document.addEventListener("visibilitychange", pollSyncStatus);
  window.addEventListener("online", pollSyncStatus);
}

function renderOverviewDateTime() {
  const now = new Date();
  const date = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(now);
  const time = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(now).replace(/\./g, ":");
  if (els.reportDate) els.reportDate.textContent = `${date}   ${time}`;
  if (els.tableDate) els.tableDate.textContent = date.toUpperCase();
  const folioDay = document.querySelector("#sidebarFolioDay");
  const folioMonth = document.querySelector("#sidebarFolioMonth");
  const folioYear = document.querySelector("#sidebarFolioYear");
  if (folioDay) folioDay.textContent = String(now.getDate()).padStart(2, "0");
  if (folioMonth) {
    folioMonth.textContent = new Intl.DateTimeFormat("id-ID", { month: "long" }).format(now);
  }
  if (folioYear) folioYear.textContent = String(now.getFullYear());
}

function renderOverviewMotivation() {
  if (!els.overviewQuote) return;
  const now = new Date();
  const dateKey = Number(`${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`);
  const index = (dateKey * 7 + now.getDay()) % WORK_MOTIVATION_QUOTES.length;
  els.overviewQuote.textContent = WORK_MOTIVATION_QUOTES[index];
}

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getStoredData() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).get("data");
    request.onsuccess = () => resolve(request.result || {});
    request.onerror = () => reject(request.error);
  });
}

async function saveStoredData(cloudStamp = null) {
  // Any local edit invalidates the cloud version in the same IndexedDB record.
  storedCloudStamp = cloudStamp;
  const payload = {
    cloudStamp,
    dil: state.dil,
    awal: state.awal,
    akhir: state.akhir,
    struk: state.struk,
    uploadMeta: state.uploadMeta,
    saldoAkhirRataRata: state.saldoAkhirRataRata,
    dailyPelunasan: state.dailyPelunasan,
    kogolDashboard: state.kogolDashboard,
    comparisonMonitoring: state.comparisonMonitoring,
    lpbMonitoring: state.lpbMonitoring,
    savedAt: new Date().toISOString(),
  };

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const request = tx.objectStore(STORE_NAME).put(payload, "data");
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
