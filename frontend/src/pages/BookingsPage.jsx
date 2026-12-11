import { useEffect, useState } from 'react';
import api from '../api/client';
import BookingWizardStep2 from '../components/BookingWizardStep2';
import BookingWizardStep3 from '../components/BookingWizardStep3';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { openProtectedFile } from '../utils/files';
import { formatPhpRaw, formatUsd } from '../utils/format';

const round2 = (n) => Math.round((Number.isFinite(Number(n)) ? Number(n) : 0) * 100) / 100;

const toNum = (v, fallback = 0) => {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const formatAccUsd = (v) => {
  const n = round2(v);
  if (n < -0.004) return `(${formatUsd(Math.abs(n))})`;
  return formatUsd(n);
};

function computeLivePax(p, bAgentComm, promoType, promoVal, isCancelled, settings, overrides = {}) {
  if (isCancelled) {
    const dep = toNum(p.dep_fcd, 0);
    const full = toNum(p.full_paid, 0);
    const depNeg = dep > 0 ? round2(-dep) : round2(dep);
    const fullNeg = full > 0 ? round2(-full) : round2(full);
    const paid = Math.abs(depNeg + fullNeg);
    return {
      promo_discount: 0,
      adj_i: 0,
      new_fare: 0,
      pct: 0,
      less_agt: 0,
      net_cruise: 0,
      princess_total_fare: 0,
      final_fare: 0,
      obc: toNum(p.onboard_credit, 0),
      total_due: 0,
      dep_neg: depNeg,
      full_neg: fullNeg,
      paid,
      balance_due: round2(depNeg + fullNeg),
      comm_fare: 0,
      ttl_rmt_to_pcla: 0,
      gsa_rev: 0,
    };
  }
  const cruise = toNum(p.cruise_rate, 0);
  const pVal = toNum(promoVal, 0);
  let promoDisc = 0;
  if (pVal > 0) {
    promoDisc =
      promoType === 'percent' ? round2(cruise * (pVal / 100)) : round2(pVal);
  }
  const effCruise = Math.max(0, round2(cruise - promoDisc));
  const fcc = toNum(p.fcc_goodwill, 0);
  const adjI = round2(fcc - promoDisc);
  const newFare = Math.max(0, round2(cruise + adjI));
  const rawPct =
    p.agent_comm_pct !== '' && p.agent_comm_pct !== null && p.agent_comm_pct !== undefined
      ? p.agent_comm_pct
      : bAgentComm;
  const pct = toNum(rawPct, 15);
  const lessAgt = round2(-newFare * (pct / 100));
  const netCruise = promoDisc > 0 ? round2(effCruise + lessAgt) : round2(cruise + lessAgt);

  const cfw = toNum(p.cfw, 0);
  const trfs = toNum(p.trfs, 0);
  const pckgs = toNum(p.pckgs, 0);
  const flight = toNum(p.flight_choice, 0);
  const air = toNum(p.air_fees, 0);
  const special = toNum(p.special_services, 0);
  const port = toNum(p.port_expenses, 0);
  const ncf = toNum(p.ncf_amount, 0);
  const tax = toNum(p.govt_taxes, 0);
  const obc = toNum(p.onboard_credit, 0);

  const princessTotalFare = round2(cruise + tax);
  const finalFare = round2(princessTotalFare + port + ncf);

  // T = SUM(L:S) + NCF
  const totalDue = round2(netCruise + cfw + trfs + pckgs + flight + air + special + port + ncf + tax);
  const rawDep = toNum(p.dep_fcd, 0);
  const rawFull = toNum(p.full_paid, 0);
  const dep = rawDep > 0 ? round2(-rawDep) : round2(rawDep);
  const full = rawFull > 0 ? round2(-rawFull) : round2(rawFull);
  const paid = Math.abs(dep + full);
  const balanceDue = round2(totalDue + dep + full);

  const cruiseComm = toNum(overrides.cruiseCommPct, toNum(settings?.comm_cruise, 25));
  const cfwComm = toNum(overrides.cfwCommPct, toNum(settings?.comm_cfw, 10));
  const airComm = toNum(overrides.airCommPct, toNum(settings?.comm_air, 5));
  const ncfComm = toNum(overrides.ncfCommPct, toNum(settings?.comm_ncf, 0));

  const remitCruise = (100 - cruiseComm) / 100;
  const remitCfw = (100 - cfwComm) / 100;
  const remitAir = (100 - airComm) / 100;
  const remitNcf = (100 - ncfComm) / 100;
  const taxZ13 = overrides.taxZ13 && overrides.taxZ13 > 0 ? toNum(overrides.taxZ13, 0) : tax;

  const ttlRmt = round2(
    newFare * remitCruise +
      cfw * remitCfw +
      pckgs * remitAir +
      ncf * remitNcf +
      trfs +
      flight +
      air +
      port +
      special +
      taxZ13
  );
  const gsaRev = round2(totalDue - ttlRmt);

  return {
    promo_discount: promoDisc,
    adj_i: adjI,
    new_fare: newFare,
    pct,
    less_agt: lessAgt,
    net_cruise: netCruise,
    princess_total_fare: princessTotalFare,
    final_fare: finalFare,
    obc,
    total_due: totalDue,
    dep_neg: dep,
    full_neg: full,
    paid,
    balance_due: balanceDue,
    comm_fare: newFare,
    ttl_rmt_to_pcla: ttlRmt,
    gsa_rev: gsaRev,
  };
}

function splitNameFallback(p) {
  if (p.last_name || p.first_middle_name || p.title) {
    return {
      title: p.title || '',
      last_name: p.last_name || '',
      first_middle_name: p.first_middle_name || '',
    };
  }
  const raw = (p.full_name || '').trim();
  if (raw.includes(',')) {
    const [lastPart, rest] = raw.split(',').map((s) => s.trim());
    const tokens = (rest || '').split(/\s+/).filter(Boolean);
    const titles = new Set(['MR', 'MS', 'MRS', 'MISS', 'DR', 'MASTER']);
    const lastTok = tokens[tokens.length - 1]?.toUpperCase();
    if (lastTok && titles.has(lastTok)) {
      return {
        title: lastTok,
        last_name: lastPart,
        first_middle_name: tokens.slice(0, -1).join(' '),
      };
    }
    return { title: '', last_name: lastPart, first_middle_name: rest || '' };
  }
  return { title: '', last_name: raw, first_middle_name: '' };
}

export default function BookingsPage({
  bookings,
  sheets,
  settings,
  search,
  setSearch,
  selectedBookingCode,
  setSelectedBookingCode,
  userRole,
  userApprover,
  onOpenSheet,
  onOpenNewRequest,
  onRefresh,
  onShowToast,
}) {
  const [sourceFilter, setSourceFilter] = useState('all');
  const [agencyFilter, setAgencyFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [shipFilter, setShipFilter] = useState('all');
  const [selectedCodes, setSelectedCodes] = useState([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [autoImporting, setAutoImporting] = useState(false);
  const [savingFull, setSavingFull] = useState(false);

  // Batch & Manual Upload confirmation modal state
  const [batchFiles, setBatchFiles] = useState([]);
  const [batchTravelAgency, setBatchTravelAgency] = useState('');
  const [batchDragActive, setBatchDragActive] = useState(false);
  const [batchResult, setBatchResult] = useState(null);
  const [nbCode, setNbCode] = useState('');
  const [nbSheet, setNbSheet] = useState('AUTO');
  const [nbSource, setNbSource] = useState('Agent');
  const [nbCabin, setNbCabin] = useState('');
  const [nbPass, setNbPass] = useState('');
  const [nbPax, setNbPax] = useState(2);
  const [nbDue, setNbDue] = useState(4800);
  const [nbReceived, setNbReceived] = useState(0);
  const [nbAgentComm, setNbAgentComm] = useState(15);
  const [nbPromoCode, setNbPromoCode] = useState('');
  const [nbPromoType, setNbPromoType] = useState('amount');
  const [nbPromoVal, setNbPromoVal] = useState(0);
  const [nbPromoTerms, setNbPromoTerms] = useState('');
  const [nbNcf, setNbNcf] = useState(0);
  const [nbFile, setNbFile] = useState(null);
  const [parsedPaxItems, setParsedPaxItems] = useState([]);
  const [parsedCancellations, setParsedCancellations] = useState([]);

  // 3-Step Guided Wizard state (wizardStep: 1 = Upload & Verify, 2 = Calculation Sheet, 3 = Preview & Submit)
  const [wizardStep, setWizardStep] = useState(1);
  const [ackVerified, setAckVerified] = useState(false);
  const [submittingWizard, setSubmittingWizard] = useState(false);
  const [hideZeroCols, setHideZeroCols] = useState(true);
  const [editBooking, setEditBooking] = useState(null);
  const [editPaxList, setEditPaxList] = useState([]);
  const [changeLogs, setChangeLogs] = useState([]);
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [bSheetId, setBSheetId] = useState('');
  const [bSource, setBSource] = useState('Agent');
  const [bHandlingAgent, setBHandlingAgent] = useState('');
  const [bVoyage, setBVoyage] = useState('');
  const [bShip, setBShip] = useState('');
  const [bSailing, setBSailing] = useState('');
  const [bCabin, setBCabin] = useState('');
  const [bStateroomType, setBStateroomType] = useState('');
  const [bDueDate, setBDueDate] = useState('');
  const [bStatus, setBStatus] = useState('Open');
  const [bCancelled, setBCancelled] = useState(false);
  const [bAgentComm, setBAgentComm] = useState(15);
  const [origAgentComm, setOrigAgentComm] = useState(15);
  const [origPaxCommMap, setOrigPaxCommMap] = useState({});
  const [changeReason, setChangeReason] = useState('');
  const [bPromoCode, setBPromoCode] = useState('');
  const [bPromoType, setBPromoType] = useState('amount');
  const [bPromoVal, setBPromoVal] = useState(0);
  const [bPromoTerms, setBPromoTerms] = useState('');
  const [bNcfPerPax, setBNcfPerPax] = useState(0);
  const [bNcfMode, setBNcfMode] = useState('per_pax');
  const [bFillFcc, setBFillFcc] = useState(0);
  const [bFillDeposit, setBFillDeposit] = useState(0);
  const [bCruiseCommPct, setBCruiseCommPct] = useState(25);
  const [bCfwCommPct, setBCfwCommPct] = useState(10);
  const [bAirCommPct, setBAirCommPct] = useState(5);
  const [bNcfCommPct, setBNcfCommPct] = useState(0);
  const [bSheetRoe, setBSheetRoe] = useState(55);

  const isFinance = userRole === 'Finance';
  const isApprover = Boolean(userApprover || userRole === 'Approver' || userRole === 'Super User / Admin');
  const ships = [...new Set(bookings.map((b) => b.ship).filter(Boolean))];
  const agencies = [...new Set(bookings.map((b) => b.handling_agent || b.sheet_name).filter(Boolean))];

  const getApprovalBucket = (status) => {
    const s = (status || '').toLowerCase();
    if (s.includes('pending')) return 'pending';
    if (s.includes('rejected')) return 'rejected';
    if (s === 'approved' || s === 'fully paid') return 'approved';
    return 'draft';
  };

  const getDisplayApprovalStatus = (status) => {
    const s = (status || '').toLowerCase();
    if (s === 'approved' || s === 'fully paid') return 'Approved (Sent to Finance)';
    if (s === 'pending approver') return 'Pending Approver';
    if (s === 'pending re-approval') return 'Pending Re-Approval';
    if (s.includes('rejected')) return 'Rejected (Needs Revision)';
    if (s === 'cancelled') return 'Cancelled';
    return 'Draft / Needs Calculation';
  };

  const kpiCounts = {
    total: bookings.length,
    draft: bookings.filter((b) => getApprovalBucket(b.status) === 'draft').length,
    pending: bookings.filter((b) => getApprovalBucket(b.status) === 'pending').length,
    approved: bookings.filter((b) => getApprovalBucket(b.status) === 'approved').length,
    rejected: bookings.filter((b) => getApprovalBucket(b.status) === 'rejected').length,
  };

  const filtered = bookings.filter((b) => {
    const agencyName = b.handling_agent || b.sheet_name || '';
    if (sourceFilter !== 'all' && b.source !== sourceFilter) return false;
    if (agencyFilter !== 'all' && agencyName !== agencyFilter) return false;
    if (shipFilter !== 'all' && b.ship !== shipFilter) return false;
    if (statusFilter !== 'all' && getApprovalBucket(b.status) !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        b.code.toLowerCase().includes(q) ||
        b.passengers.toLowerCase().includes(q) ||
        agencyName.toLowerCase().includes(q) ||
        b.voyage.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const openManageDetail = async (b, opts = {}) => {
    setEditBooking(b);
    setWizardStep(opts.targetStep || 1);
    if (!opts.preserveAck) setAckVerified(false);
    setSelectedBookingCode?.(b.code);
    setBSheetId(b.sheet_id);
    setBSource(b.source);
    setBHandlingAgent(b.handling_agent || b.sheet_name || '');
    setBVoyage(b.voyage);
    setBShip(b.ship);
    setBSailing(b.sailing);
    setBCabin(b.cabin);
    setBStateroomType(b.stateroom_type || (b.cabin || '').split('/')[0].trim());
    setBDueDate(b.due_date);
    setBStatus(b.status);
    setBCancelled(Boolean(b.cancelled));
    setBAgentComm(b.agent_comm_pct ?? 15);
    setOrigAgentComm(b.agent_comm_pct ?? 15);
    setChangeReason('');
    setBPromoCode(b.promo_code || '');
    setBPromoType(b.promo_discount_type || 'amount');
    setBPromoVal(b.promo_discount_value ?? 0);
    setBPromoTerms(b.promo_terms || '');
    setBCruiseCommPct(b.cruise_comm_pct ?? settings?.comm_cruise ?? 25);
    setBCfwCommPct(b.cfw_comm_pct ?? settings?.comm_cfw ?? 10);
    setBAirCommPct(b.air_comm_pct ?? settings?.comm_air ?? 5);
    setBNcfCommPct(b.ncf_comm_pct ?? settings?.comm_ncf ?? 0);
    const matchedSheet = sheets.find((s) => s.id === b.sheet_id);
    setBSheetRoe(opts.roeOverride ?? matchedSheet?.roe ?? 55);
    try {
      const [paxRes, histRes] = await Promise.all([
        api.get(`/api/bookings/${b.code}/passengers`),
        api.get(`/api/bookings/${b.code}/history`),
      ]);
      const normalized = paxRes.data.map((px) => ({
        ...px,
        ...splitNameFallback(px),
      }));
      setEditPaxList(normalized);
      setBNcfPerPax(normalized[0]?.ncf_amount ?? 0);
      setBFillFcc(normalized[0]?.fcc_goodwill ?? 0);
      setBFillDeposit(Math.abs(normalized[0]?.dep_fcd ?? 0));
      const commMap = {};
      normalized.forEach((px) => {
        commMap[px.id] = px.agent_comm_pct;
      });
      setOrigPaxCommMap(commMap);
      setChangeLogs(histRes.data);
    } catch {
      setEditPaxList([]);
      setBNcfPerPax(0);
      setOrigPaxCommMap({});
      setChangeLogs([]);
    }
  };

  useEffect(() => {
    if (!selectedBookingCode) {
      if (editBooking) setEditBooking(null);
      return;
    }
    const found = bookings.find((b) => b.code === selectedBookingCode);
    if (found && editBooking?.code !== found.code) {
      openManageDetail(found);
    }
  }, [selectedBookingCode, bookings]);

  const toggleSelectCode = (code) => {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const downloadConfirmationCopy = async (codes, copyType) => {
    try {
      const res = await api.get('/api/bookings/generate-confirmation-pdf', {
        params: { codes: codes.join(','), copy_type: copyType },
        responseType: 'blob',
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(res.data);
      a.download = `CPI_${codes.join('_')}_${copyType}.pdf`;
      a.click();
      onShowToast(`Generated 2-Page CPI ${copyType} copy PDF!`);
      if (editBooking) {
        const histRes = await api.get(`/api/bookings/${editBooking.code}/history`);
        setChangeLogs(histRes.data);
      }
    } catch {
      onShowToast('Failed to generate confirmation PDF', 'error');
    }
  };

  const handleApplyAgentCommToAllPax = (newPct) => {
    setBAgentComm(newPct);
    const effective = newPct === '' || newPct === null || newPct === undefined ? 15 : toNum(newPct, 15);
    setEditPaxList((prev) => prev.map((p) => ({ ...p, agent_comm_pct: newPct === '' ? '' : effective })));
  };

  const handleApplyNcfToAllPax = (newNcf) => {
    setBNcfPerPax(newNcf);
    const numericNcf = newNcf === '' ? '' : toNum(newNcf, 0);
    const count = Math.max(1, editPaxList.length);
    const perPaxNcf = numericNcf === '' ? '' : bNcfMode === 'total' ? round2(numericNcf / count) : numericNcf;
    setEditPaxList((prev) => prev.map((p) => ({ ...p, ncf_amount: perPaxNcf })));
  };

  const handleApplySharedParamsToAll = () => {
    const count = Math.max(1, editPaxList.length);
    const rawNcf = toNum(bNcfPerPax, 0);
    const perPaxNcf = bNcfMode === 'total' ? round2(rawNcf / count) : rawNcf;
    const commVal = toNum(bAgentComm, 15);
    const fccVal = toNum(bFillFcc, 0);
    const depRaw = toNum(bFillDeposit, 0);
    const depNeg = depRaw > 0 ? round2(-depRaw) : round2(depRaw);
    setEditPaxList((prev) =>
      prev.map((p) => ({
        ...p,
        ncf_amount: perPaxNcf,
        agent_comm_pct: commVal,
        fcc_goodwill: fccVal,
        dep_fcd: depNeg !== 0 ? depNeg : p.dep_fcd,
      }))
    );
    onShowToast(`Applied NCF ($${perPaxNcf}/pax), Less AGT (${commVal}%), FCC & Deposit across all ${editPaxList.length} travelers`);
  };

  const handleAddBlankPassenger = () => {
    const ncfGuess = toNum(editPaxList[0]?.ncf_amount, 0);
    const portGuess = toNum(editPaxList[0]?.port_expenses, 0);
    const taxGuess = toNum(editPaxList[0]?.govt_taxes, 0);
    const rateGuess = toNum(editPaxList[0]?.cruise_rate, 0);
    setEditPaxList((prev) => [
      ...prev,
      {
        id: null,
        _tempId: `tmp-${Date.now()}-${Math.random()}`,
        full_name: `PASSENGER ${prev.length + 1}`,
        title: 'MR',
        last_name: `GUEST ${prev.length + 1}`,
        first_middle_name: 'NEW',
        orig_full_name: '',
        age_group: 'Adult',
        dob: '',
        address: '',
        email: '',
        phone: '',
        member_number: '',
        polar_opt: '',
        stateroom_type: bStateroomType || bCabin,
        visa_ready: false,
        cruise_rate: rateGuess,
        fcc_goodwill: 0,
        agent_comm_pct: bAgentComm === '' ? 15 : toNum(bAgentComm, 15),
        cfw: 0,
        trfs: 0,
        pckgs: 0,
        flight_choice: 0,
        air_fees: 0,
        special_services: 0,
        port_expenses: portGuess,
        ncf_amount: ncfGuess,
        govt_taxes: taxGuess,
        dep_fcd: 0,
        full_paid: 0,
        onboard_credit: 0,
      },
    ]);
  };

  const handleRemovePassenger = (idx) => {
    if (editPaxList.length <= 1) {
      onShowToast('A booking must keep at least 1 passenger', 'info');
      return;
    }
    setEditPaxList((prev) => prev.filter((_, i) => i !== idx));
  };

  const k6Modified =
    toNum(bAgentComm, 15) !== toNum(origAgentComm, 15) ||
    editPaxList.some(
      (p) =>
        p.id &&
        toNum(
          p.agent_comm_pct !== '' && p.agent_comm_pct !== null && p.agent_comm_pct !== undefined
            ? p.agent_comm_pct
            : bAgentComm,
          15
        ) !== toNum(origPaxCommMap[p.id] ?? origAgentComm, 15)
    );

  const handleApproveBooking = async () => {
    if (!editBooking) return;
    try {
      const { data } = await api.post(`/api/bookings/${editBooking.code}/approve`);
      onShowToast(`Booking ${editBooking.code} Approved!`);
      await onRefresh();
      await openManageDetail(data, { targetStep: wizardStep, preserveAck: true });
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Approval failed', 'error');
    }
  };

  const handleSaveAllChanges = async (e, nextStep = null) => {
    e?.preventDefault();
    if (!editBooking) return false;
    if (isApprover && k6Modified && !changeReason.trim()) {
      onShowToast('Approver override of Less AGT % (K6) requires a Reason for change.', 'error');
      return false;
    }
    setSavingFull(true);
    try {
      const effectiveComm = toNum(bAgentComm, 15);
      const effectiveRoe = Math.max(1, toNum(bSheetRoe, 55));
      const ncfComm = toNum(bNcfCommPct, 0);
      const payload = {
        sheet_id: bSheetId,
        source: bSource,
        handling_agent: bHandlingAgent,
        voyage: bVoyage,
        ship: bShip,
        sailing: bSailing,
        cabin: bCabin,
        stateroom_type: bStateroomType,
        due_date: bDueDate,
        status: bStatus,
        cancelled: Boolean(bCancelled),
        agent_comm_pct: effectiveComm,
        cruise_comm_pct: toNum(bCruiseCommPct, 25),
        cfw_comm_pct: toNum(bCfwCommPct, 10),
        air_comm_pct: toNum(bAirCommPct, 5),
        ncf_comm_pct: ncfComm,
        ncf_remit_pct: round2(100 - ncfComm),
        promo_code: bPromoCode || '',
        promo_discount_type: bPromoType || 'amount',
        promo_discount_value: Math.max(0, toNum(bPromoVal, 0)),
        promo_terms: bPromoTerms || '',
        sheet_roe: effectiveRoe,
        change_reason: changeReason.trim() || undefined,
        passengers_list: editPaxList.map((p) => ({
          id: p.id || null,
          full_name: p.full_name || 'PASSENGER',
          title: p.title || '',
          last_name: p.last_name || '',
          first_middle_name: p.first_middle_name || '',
          age_group: p.age_group || 'Adult',
          dob: p.dob || '',
          address: p.address || '',
          email: p.email || '',
          phone: p.phone || '',
          member_number: p.member_number || '',
          polar_opt: p.polar_opt || '',
          stateroom_type: p.stateroom_type || bStateroomType || bCabin,
          visa_ready: Boolean(p.visa_ready),
          cruise_rate: toNum(p.cruise_rate, 0),
          fcc_goodwill: toNum(p.fcc_goodwill, 0),
          agent_comm_pct:
            p.agent_comm_pct === '' || p.agent_comm_pct === null || p.agent_comm_pct === undefined
              ? effectiveComm
              : toNum(p.agent_comm_pct, effectiveComm),
          cfw: toNum(p.cfw, 0),
          trfs: toNum(p.trfs, 0),
          pckgs: toNum(p.pckgs, 0),
          flight_choice: toNum(p.flight_choice, 0),
          air_fees: toNum(p.air_fees, 0),
          special_services: toNum(p.special_services, 0),
          port_expenses: toNum(p.port_expenses, 0),
          ncf_amount: toNum(p.ncf_amount, 0),
          govt_taxes: toNum(p.govt_taxes, 0),
          raw_govt_taxes: toNum(p.raw_govt_taxes, 0),
          raw_req_cruise_fees: toNum(p.raw_req_cruise_fees, 0),
          dep_fcd: toNum(p.dep_fcd, 0),
          full_paid: toNum(p.full_paid, 0),
          onboard_credit: toNum(p.onboard_credit, 0),
        })),
      };
      const { data } = await api.put(`/api/bookings/${editBooking.code}/full`, payload);
      const targetStep = nextStep || wizardStep;
      onShowToast(
        nextStep === 2
          ? `Step 1 verified — opened Calculation Sheet for ${editBooking.code}`
          : nextStep === 3
          ? `Acknowledged Calculation Sheet — ready to Preview & Submit ${editBooking.code}`
          : `Saved all changes for ${editBooking.code} (${data.pax} pax, Total ${formatUsd(data.total_due)})`
      );
      await onRefresh();
      await openManageDetail(data, { targetStep, preserveAck: true, roeOverride: effectiveRoe });
      if (nextStep) {
        document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return true;
    } catch (err) {
      const detail = err.response?.data?.detail;
      const msg = Array.isArray(detail)
        ? detail.map((d) => `${d.loc?.slice(-1)[0] || 'field'}: ${d.msg}`).join('; ')
        : detail || 'Save failed';
      onShowToast(msg, 'error');
      return false;
    } finally {
      setSavingFull(false);
    }
  };

  const handleSubmitWizardBookingAndPayment = async (prPayload) => {
    if (!editBooking) return;
    setSubmittingWizard(true);
    try {
      const savedOk = await handleSaveAllChanges(null, 3);
      if (!savedOk) return;
      await api.post(`/api/bookings/${editBooking.code}/submit-approval`);
      const { data: createdPr } = await api.post('/api/payments/requests', {
        booking_code: editBooking.code,
        type: prPayload.type,
        mode: prPayload.mode,
        column: prPayload.column,
        amount_usd: prPayload.amount_usd,
        amount_scope: 'Per Booking',
        notes: prPayload.notes,
      });
      onShowToast(
        `Submitted ${editBooking.code} (Status: Pending Approver) & Payment Request ${createdPr.id} for review!`
      );
      await onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Submission failed', 'error');
    } finally {
      setSubmittingWizard(false);
    }
  };

  // Multi-PDF Batch Auto-Import
  const appendBatchFiles = (fileList) => {
    const incoming = Array.from(fileList || []).filter((f) =>
      f.name.toLowerCase().endsWith('.pdf')
    );
    if (!incoming.length) {
      onShowToast('Please choose valid .pdf files', 'error');
      return;
    }
    setBatchFiles((prev) => {
      const existingNames = new Set(prev.map((x) => `${x.name}-${x.size}`));
      const unique = incoming.filter((f) => !existingNames.has(`${f.name}-${f.size}`));
      return [...prev, ...unique];
    });
    setBatchResult(null);
  };

  const handleBatchPdfImport = async () => {
    if (!batchFiles.length) return;
    setAutoImporting(true);
    try {
      const formData = new FormData();
      batchFiles.forEach((f) => formData.append('files', f));
      formData.append('source', nbSource);
      formData.append('sheet_id', nbSheet || 'AUTO');
      formData.append('travel_agency', batchTravelAgency.trim());
      formData.append('agent_comm_pct', String(nbAgentComm || 15));
      formData.append('ncf_per_pax', String(nbNcf || 0));
      const { data } = await api.post('/api/bookings/auto-import-batch', formData);
      setBatchResult(data);
      await onRefresh();
      onShowToast(
        `Batch complete: ${data.created_count} booking(s) added${data.failed_count ? `, ${data.failed_count} skipped` : ''}!`,
        data.created_count > 0 ? 'success' : 'error'
      );
      if (data.created_count === 1 && data.failed_count === 0 && data.items?.[0]?.booking) {
        setBatchFiles([]);
      }
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Batch PDF import failed', 'error');
    } finally {
      setAutoImporting(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    setNbFile(file || null);
    if (!file) return;
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { data } = await api.post('/api/bookings/parse-pdf', formData);
      if (data.code) setNbCode(data.code);
      if (data.cabin) setNbCabin(data.cabin);
      if (data.passengers) setNbPass(data.passengers);
      if (data.pax) setNbPax(data.pax);
      if (data.total_due) setNbDue(data.total_due);
      if (data.amount_received !== undefined) setNbReceived(data.amount_received);
      if (data.handling_agent && !batchTravelAgency) setBatchTravelAgency(data.handling_agent);
      if (data.passenger_items) setParsedPaxItems(data.passenger_items);
      if (data.cancellations) setParsedCancellations(data.cancellations);
      onShowToast(`PDF parsed: ${data.code} (${data.pax} pax)`, 'info');
    } catch {
      onShowToast(`PDF attached: ${file.name}`, 'info');
    }
  };

  const handleCreateBooking = async (e) => {
    e.preventDefault();
    try {
      const formData = new FormData();
      formData.append('code', nbCode);
      formData.append('sheet_id', nbSheet || 'AUTO');
      formData.append('travel_agency', batchTravelAgency.trim());
      formData.append('source', nbSource);
      formData.append('cabin', nbCabin);
      formData.append('passengers', nbPass);
      formData.append('pax', String(nbPax));
      formData.append('total_due', String(nbDue));
      formData.append('amount_received', String(nbReceived || 0));
      formData.append('agent_comm_pct', String(nbAgentComm));
      formData.append('promo_code', nbPromoCode);
      formData.append('promo_discount_type', nbPromoType);
      formData.append('promo_discount_value', String(nbPromoVal || 0));
      formData.append('promo_terms', nbPromoTerms);
      formData.append('ncf_per_pax', String(nbNcf || 0));
      formData.append('passenger_items_json', JSON.stringify(parsedPaxItems));
      formData.append('cancellations_json', JSON.stringify(parsedCancellations));
      if (nbFile) {
        formData.append('file', nbFile);
      }
      const { data: created } = await api.post('/api/bookings/upload-confirmation', formData);
      setUploadOpen(false);
      setNbCode('');
      setNbCabin('');
      setNbPass('');
      setNbFile(null);
      setParsedPaxItems([]);
      onShowToast(`Booking ${created.code} created!`);
      await onRefresh();
      openManageDetail(created);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to create booking', 'error');
    }
  };

  // ==================== FULL-PAGE BOOKING DETAIL & EDIT VIEW ====================
  if (editBooking) {
    let extractedMeta = {};
    try {
      extractedMeta = JSON.parse(editBooking.original_extracted_json || '{}');
    } catch {
      extractedMeta = {};
    }
    let cancelList = extractedMeta.cancellations || [];
    if (!cancelList.length) {
      try {
        cancelList = JSON.parse(editBooking.cancellations_json || '[]');
      } catch {
        cancelList = [];
      }
    }
    let itineraryList = extractedMeta.itinerary || [];
    if (!itineraryList.length) {
      try {
        itineraryList = JSON.parse(editBooking.itinerary_json || '[]');
      } catch {
        itineraryList = [];
      }
    }

    const matchedSheetObj = sheets.find((s) => s.id === (bSheetId || editBooking.sheet_id));
    let bankList = [];
    try {
      bankList = JSON.parse(matchedSheetObj?.bank_accounts_json || '[]');
    } catch {
      bankList = [];
    }

    const computedRows = editPaxList.map((p) =>
      computeLivePax(p, bAgentComm, bPromoType, bPromoVal, bCancelled, settings, {
        cruiseCommPct: bCruiseCommPct,
        cfwCommPct: bCfwCommPct,
        airCommPct: bAirCommPct,
        ncfCommPct: bNcfCommPct,
        taxZ13: matchedSheetObj?.govt_tax_roundoff,
      })
    );
    const liveRoe = Math.max(1, toNum(bSheetRoe, 55));
    const liveTotalDue = round2(computedRows.reduce((s, r) => s + r.total_due, 0));
    const livePaid = round2(computedRows.reduce((s, r) => s + r.paid, 0));
    const liveBalance = round2(computedRows.reduce((s, r) => s + r.balance_due, 0));
    const liveRmt = round2(computedRows.reduce((s, r) => s + r.ttl_rmt_to_pcla, 0));
    const liveGsa = round2(computedRows.reduce((s, r) => s + r.gsa_rev, 0));
    const liveGsaPhp = round2(liveGsa * liveRoe);
    const livePrincessTotal = round2(computedRows.reduce((s, r) => s + r.princess_total_fare, 0));
    const liveFinalFare = round2(computedRows.reduce((s, r) => s + r.final_fare, 0));
    const liveObc = round2(computedRows.reduce((s, r) => s + r.obc, 0));

    const handleDownloadSinglePdf = (copyType) => downloadConfirmationCopy([editBooking.code], copyType);
    const handleExportSheetExcel = async () => {
      try {
        const res = await api.get(`/api/dashboard/sheets/${bSheetId}/excel`, { responseType: 'blob' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(res.data);
        a.download = `CPI_Sheet_${bSheetId}.xlsx`;
        a.click();
        onShowToast(`Exported ${bSheetId}.xlsx`);
      } catch {
        onShowToast('Excel export failed', 'error');
      }
    };

    return (
      <div className="animate-fade-in space-y-5">
        {/* Top Action Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-navy-900 text-white p-5 rounded-2xl shadow-card">
          <div>
            <button
              type="button"
              onClick={() => {
                setEditBooking(null);
                setSelectedBookingCode?.(null);
              }}
              className="text-xs font-semibold text-sky-300 hover:text-white mb-2 inline-flex items-center gap-1 cursor-pointer"
            >
              ← Back to Booking Management
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-display font-bold">Booking {editBooking.code}</h1>
              <span className="px-2.5 py-0.5 rounded-lg bg-sky-500/20 text-sky-300 text-xs font-semibold">
                {bVoyage} · {bShip} · {bSailing}
              </span>
              <StatusBadge status={bStatus} />
              {editBooking.owner_agent && (
                <span className="px-2 py-0.5 rounded-lg bg-white/10 text-amber-300 text-[11px] font-mono">
                  Owner: {editBooking.owner_agent}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 mt-1">
              Sheet: <strong>{editBooking.sheet_name}</strong> · Travel Agency: <strong>{bHandlingAgent || editBooking.sheet_name}</strong>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onOpenSheet(editBooking.sheet_id)}
              className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold cursor-pointer"
            >
              Open payment sheet
            </button>
            <button
              type="button"
              disabled={!editBooking.confirmation_pdf_url}
              onClick={() => editBooking.confirmation_pdf_url && openProtectedFile(editBooking.confirmation_pdf_url, (msg) => onShowToast(msg, 'error'))}
              className="px-3 py-2 bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white rounded-xl text-xs font-semibold cursor-pointer"
              title={editBooking.confirmation_pdf_url ? 'Open Original Princess PDF' : 'No original PDF uploaded on this booking'}
            >
              Original PDF
            </button>
            <button
              type="button"
              onClick={() => downloadConfirmationCopy([editBooking.code], 'passenger')}
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold cursor-pointer"
            >
              Passenger copy PDF
            </button>
            <button
              type="button"
              onClick={() => downloadConfirmationCopy([editBooking.code], 'agent')}
              className="px-3 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-semibold cursor-pointer"
            >
              Agent copy PDF
            </button>
            <button
              type="button"
              onClick={() => document.getElementById('change-history-section')?.scrollIntoView({ behavior: 'smooth' })}
              className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold cursor-pointer"
            >
              Change history ({changeLogs.length})
            </button>
            {isApprover && (bStatus === 'Open' || bStatus === 'Pending Re-Approval') && (
              <button
                type="button"
                onClick={handleApproveBooking}
                className="px-3 py-2 bg-emerald-500 hover:bg-emerald-400 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                ✓ Approve Booking
              </button>
            )}
            {!isFinance && (
              <button
                type="button"
                onClick={() => onOpenNewRequest?.(editBooking.sheet_id)}
                className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-navy-950 rounded-xl text-xs font-bold cursor-pointer"
              >
                Payment request
              </button>
            )}
          </div>
        </div>

        {/* 3-Step Guided Wizard Stepper Bar */}
        <div className="bg-white rounded-2xl p-3 border border-slate-200/80 shadow-card flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { step: 1, title: 'Step 1: Booking Confirmation Details', sub: 'Princess PDF Verification' },
              { step: 2, title: 'Step 2: Excel Calculation Sheet', sub: 'Excel Grid & Hide 0 Cols' },
              { step: 3, title: 'Step 3: Preview & Submit', sub: 'Agent/Pax Copy & Log' },
            ].map((item, idx) => (
              <div key={item.step} className="flex items-center gap-2">
                {idx > 0 && <span className="text-slate-300 font-bold">→</span>}
                <button
                  type="button"
                  onClick={() => {
                    if (item.step === 3 && !ackVerified && wizardStep < 3) {
                      onShowToast('Please check the Step 2 acknowledgement box before Step 3.', 'info');
                      setWizardStep(2);
                      return;
                    }
                    setWizardStep(item.step);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-left transition cursor-pointer flex items-center gap-2 ${
                    wizardStep === item.step
                      ? 'bg-navy-900 text-white shadow-sm'
                      : wizardStep > item.step
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                    wizardStep === item.step
                      ? 'bg-sky-500 text-white'
                      : wizardStep > item.step
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 text-slate-700'
                  }`}>
                    {wizardStep > item.step ? '✓' : item.step}
                  </span>
                  <div>
                    <div className="font-bold leading-tight">{item.title}</div>
                    <div className={`text-[10px] ${wizardStep === item.step ? 'text-sky-200' : 'text-slate-400'}`}>{item.sub}</div>
                  </div>
                </button>
              </div>
            ))}
          </div>
          {!isFinance && wizardStep === 1 && (
            <button
              type="button"
              disabled={savingFull}
              onClick={() => handleSaveAllChanges(null, 2)}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm cursor-pointer disabled:opacity-50"
            >
              {savingFull ? 'Saving...' : 'Save & Next: Excel Calculation →'}
            </button>
          )}
        </div>

        {/* Excel Summary Strip (Visible on Step 2 & Step 3 only — kept off Step 1) */}
        {wizardStep !== 1 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-card">
            <div className="text-slate-500">Passengers</div>
            <div className="text-lg font-bold text-navy-900 mt-0.5">{editPaxList.length}</div>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-card">
            <div className="text-slate-500">Princess Total</div>
            <div className="text-base font-bold text-navy-900 mt-0.5">{formatUsd(livePrincessTotal)}</div>
            <div className="text-[10px] text-slate-400">Final (+NCF): {formatUsd(liveFinalFare)}</div>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-card">
            <div className="text-slate-500">Total Due (T)</div>
            <div className="text-lg font-bold text-navy-900 mt-0.5">{formatUsd(liveTotalDue)}</div>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-card">
            <div className="text-slate-500">Paid (U+V)</div>
            <div className="text-lg font-bold text-emerald-600 mt-0.5">{formatUsd(livePaid)}</div>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-card">
            <div className="text-slate-500">Balance (W)</div>
            <div className="text-lg font-bold text-rose-600 mt-0.5">{formatUsd(liveBalance)}</div>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-indigo-200/80 shadow-card">
            <div className="text-indigo-700 font-semibold">OBC (Info Only)</div>
            <div className="text-lg font-bold text-indigo-800 mt-0.5">{formatUsd(liveObc)}</div>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-card">
            <div className="text-slate-500">TTL RMT (Y)</div>
            <div className="text-lg font-bold text-navy-900 mt-0.5">{formatUsd(liveRmt)}</div>
          </div>
          <div className="bg-white p-3.5 rounded-2xl border border-amber-200 shadow-card">
            <div className="text-amber-700 font-semibold">GSA REV (ROE {bSheetRoe})</div>
            <div className="text-base font-bold text-emerald-700 mt-0.5">
              {formatUsd(liveGsa)} <span className="text-[11px] text-amber-700 block">{formatPhpRaw(liveGsaPhp)}</span>
            </div>
          </div>
        </div>
        )}

        {wizardStep === 1 && (
        <form onSubmit={(e) => handleSaveAllChanges(e, null)} className="space-y-5 text-xs">
          {/* Two-Column Top Layout: Left = Booking Confirmation Editable Details | Right = From the Princess Confirmation */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Card: Booking Confirmation Summary (No Excel fields) */}
            <div className="lg:col-span-7 bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-navy-900">
                    Step 1 · Booking Confirmation Summary
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Verify Princess Booking Confirmation details below, then proceed to Step 2 for Excel pricing calculations.
                  </p>
                </div>
                {!isFinance && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={savingFull}
                      className="px-3.5 py-2 bg-navy-900 hover:bg-navy-800 text-white rounded-xl font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      {savingFull ? 'Saving...' : 'Save changes'}
                    </button>
                    <button
                      type="button"
                      disabled={savingFull}
                      onClick={() => handleSaveAllChanges(null, 2)}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      {savingFull ? 'Saving...' : 'Save & Next: Excel Calculation →'}
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Booking Number</label>
                  <div className="px-2.5 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono font-bold text-navy-900">
                    {editBooking.code}
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Source</label>
                  <select disabled={isFinance} value={bSource} onChange={(e) => setBSource(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="Agent">Agent</option>
                    <option value="Direct">Direct</option>
                    <option value="Lead">Lead</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold mb-1">Travel Agency</label>
                  <input disabled={isFinance} value={bHandlingAgent} onChange={(e) => setBHandlingAgent(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl" />
                  {extractedMeta.handling_agent && (
                    <div className="text-[10px] text-slate-400 mt-0.5">PDF: {extractedMeta.handling_agent}</div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Voyage / Destination</label>
                  <input disabled={isFinance} value={bVoyage} onChange={(e) => setBVoyage(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl font-mono font-semibold" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Ship</label>
                  <input disabled={isFinance} value={bShip} onChange={(e) => setBShip(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Sailing Date</label>
                  <input disabled={isFinance} value={bSailing} onChange={(e) => setBSailing(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Stateroom / Category (CPI value wins)</label>
                  <input disabled={isFinance} value={bCabin} onChange={(e) => setBCabin(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl font-semibold" />
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    PDF: {extractedMeta.cabin || editBooking.cabin}
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Stateroom Type</label>
                  <input disabled={isFinance} value={bStateroomType} onChange={(e) => setBStateroomType(e.target.value)} placeholder="e.g. BALCONY, MINI SUITE" className="w-full px-2.5 py-2 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Payment Sheet</label>
                  <select disabled={isFinance} value={bSheetId} onChange={(e) => { setBSheetId(e.target.value); const ms = sheets.find((s) => s.id === e.target.value); if (ms?.roe) setBSheetRoe(ms.roe); }} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl bg-white">
                    {sheets.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.voyage})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Total Amount Received</label>
                  <div className="px-2.5 py-2 border border-slate-200 rounded-xl bg-emerald-50/50 font-bold text-emerald-700">
                    {formatUsd(extractedMeta.amount_received ?? editBooking.paid)}
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Final Payment Due Date</label>
                  <input disabled={isFinance} value={bDueDate} onChange={(e) => setBDueDate(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status</label>
                  <select disabled={isFinance} value={bStatus} onChange={(e) => setBStatus(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="Open">Draft / Open</option>
                    <option value="Deposit paid">Deposit paid</option>
                    <option value="Pending Approver">Pending Approver</option>
                    <option value="Approved">Approved</option>
                    <option value="Pending Re-Approval">Pending Re-Approval</option>
                    <option value="Rejected (Needs Revision)">Rejected (Needs Revision)</option>
                    <option value="Fully Paid">Fully Paid</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              {!isFinance && (
                <label className="inline-flex items-center gap-2 font-semibold text-rose-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={bCancelled}
                    onChange={(e) => {
                      setBCancelled(e.target.checked);
                      if (e.target.checked) setBStatus('Cancelled');
                    }}
                  />
                  Booking cancelled (kept on sheet with zero fares and deposits)
                </label>
              )}
            </div>

            {/* Right Card: FROM THE PRINCESS CONFIRMATION (Read-Only Structured Table) */}
            <div className="lg:col-span-5 bg-slate-50 rounded-2xl p-5 border border-slate-200/90 shadow-card space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200 pb-2.5">
                FROM THE PRINCESS CONFIRMATION
              </h2>
              <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
                <table className="w-full text-[11px] border-collapse">
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 w-32 bg-slate-50/70">Booking Ref</td>
                      <td className="py-1.5 px-3 font-mono font-bold text-navy-900">{extractedMeta.booking_code || editBooking.code}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 bg-slate-50/70">Issued</td>
                      <td className="py-1.5 px-3 font-medium text-navy-900">{extractedMeta.issue_date || editBooking.issue_date || '—'}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 bg-slate-50/70">Group</td>
                      <td className="py-1.5 px-3">{extractedMeta.group_code || editBooking.group_code || 'TN0 / Cruise Professionals Inc'}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 bg-slate-50/70">Voyage</td>
                      <td className="py-1.5 px-3 font-mono font-semibold text-navy-900">
                        {extractedMeta.voyage_dest || `${extractedMeta.voyage || editBooking.voyage} · ${editBooking.sailing}`}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 bg-slate-50/70">Ship / registry</td>
                      <td className="py-1.5 px-3">{extractedMeta.ship || editBooking.ship}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 bg-slate-50/70">Embark</td>
                      <td className="py-1.5 px-3">{extractedMeta.embarkation || editBooking.embarkation || editBooking.sailing}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 bg-slate-50/70">Disembark</td>
                      <td className="py-1.5 px-3">{extractedMeta.disembarkation || editBooking.disembarkation || '—'}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 bg-slate-50/70">Stateroom</td>
                      <td className="py-1.5 px-3 font-semibold">{extractedMeta.cabin || editBooking.cabin}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 bg-slate-50/70">Beds · deck · zone</td>
                      <td className="py-1.5 px-3">
                        {[extractedMeta.beds || editBooking.beds, extractedMeta.deck_group || editBooking.deck_group, extractedMeta.ship_zone || editBooking.ship_zone].filter(Boolean).join(' · ') || '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 bg-slate-50/70">Total received</td>
                      <td className="py-1.5 px-3 font-semibold text-emerald-700">
                        {formatUsd(extractedMeta.amount_received ?? editBooking.paid)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 bg-slate-50/70">Payment deadlines</td>
                      <td className="py-1.5 px-3 font-semibold text-amber-800">{extractedMeta.final_payment_due || editBooking.due_date || '—'}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 bg-slate-50/70">Onboard Credit</td>
                      <td className="py-1.5 px-3 font-semibold text-indigo-700">
                        {formatUsd(liveObc)} <span className="text-[10px] font-normal text-slate-400">(Info only)</span>
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 bg-slate-50/70 align-top">Cancellation</td>
                      <td className="py-1.5 px-3">
                        {cancelList.length === 0 ? 'Standard Schedule' : (
                          <ul className="space-y-0.5">
                            {cancelList.slice(0, 4).map((c, ci) => (
                              <li key={ci}>{c.days || c.date}: <strong>{c.fee}</strong></li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-slate-500 bg-slate-50/70 align-top">Itinerary</td>
                      <td className="py-1.5 px-3">
                        {itineraryList.length === 0 ? 'Per Princess voyage schedule' : (
                          <ul className="space-y-0.5 max-h-24 overflow-y-auto">
                            {itineraryList.slice(0, 6).map((it, ii) => (
                              <li key={ii}><span className="font-mono">{it.date}</span> {it.description}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Passengers Confirmation Details Grid (Zero Excel fields on Page 1) */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-display font-bold text-navy-900">
                  Passengers Confirmation Details ({editPaxList.length} Travelers)
                </h2>
                <p className="text-[11px] text-slate-500">
                  {isFinance
                    ? 'Personal guest contact fields are masked for Finance role.'
                    : 'Verify traveler identity and Princess Confirmation fare details from the uploaded PDF. All Excel calculations happen in Step 2.'}
                </p>
              </div>
              {!isFinance && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleAddBlankPassenger}
                    className="px-3.5 py-2 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 rounded-xl font-semibold cursor-pointer"
                  >
                    + Add Passenger
                  </button>
                  <button
                    type="submit"
                    disabled={savingFull}
                    className="px-4 py-2 bg-navy-900 hover:bg-navy-800 text-white rounded-xl font-bold shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {savingFull ? 'Saving...' : 'Save changes'}
                  </button>
                  <button
                    type="button"
                    disabled={savingFull}
                    onClick={() => handleSaveAllChanges(null, 2)}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {savingFull ? 'Saving...' : 'Save & Next: Excel Calculation →'}
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3">
              {editPaxList.map((p, idx) => {
                const live = computedRows[idx];
                const rowKey = p.id || p._tempId || idx;
                const origPax = (extractedMeta.passenger_items || [])[idx] || {};
                const pdfName = p.orig_full_name || origPax.full_name || '';

                return (
                  <div key={rowKey} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-lg bg-navy-900 text-white font-bold text-[11px]">
                          Pax #{idx + 1}
                        </span>
                        <span className="font-bold text-sm text-navy-900">{p.full_name}</span>
                        <span className="px-2 py-0.5 rounded-lg bg-slate-200/70 text-slate-700 text-[10px] font-semibold">
                          {p.age_group || 'Adult'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px]">
                        <span>Total Fare: <strong className="text-navy-900">{formatUsd(live.princess_total_fare)}</strong></span>
                        <span>Onboard Credit (Info): <strong className="text-indigo-700">{formatUsd(toNum(p.onboard_credit, 0))}</strong></span>
                        {!isFinance && (
                          <button
                            type="button"
                            onClick={() => handleRemovePassenger(idx)}
                            className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold cursor-pointer"
                          >
                            Remove Passenger
                          </button>
                        )}
                      </div>
                    </div>

                    {!isFinance && (
                      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
                        {/* Personal & Contact Details */}
                        <div className="xl:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500">Title</label>
                            <input
                              value={p.title || ''}
                              onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, title: e.target.value }; setEditPaxList(next); }}
                              placeholder="MR/MS"
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500">Last Name</label>
                            <input
                              value={p.last_name || ''}
                              onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, last_name: e.target.value }; setEditPaxList(next); }}
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                            />
                            {pdfName && <div className="text-[10px] text-slate-400 mt-0.5 truncate">PDF: {pdfName}</div>}
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[10px] font-semibold text-slate-500">First / Middle Name</label>
                            <input
                              value={p.first_middle_name || ''}
                              onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, first_middle_name: e.target.value }; setEditPaxList(next); }}
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500">Passenger Type</label>
                            <select
                              value={p.age_group || 'Adult'}
                              onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, age_group: e.target.value }; setEditPaxList(next); }}
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                            >
                              <option value="Adult">Adult</option>
                              <option value="Child">Child</option>
                              <option value="Infant">Infant</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500">Date of Birth</label>
                            <input
                              value={p.dob || ''}
                              onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, dob: e.target.value }; setEditPaxList(next); }}
                              placeholder="YYYY-MM-DD"
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500">Phone</label>
                            <input
                              value={p.phone || ''}
                              onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, phone: e.target.value }; setEditPaxList(next); }}
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500">Email</label>
                            <input
                              value={p.email || ''}
                              onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, email: e.target.value }; setEditPaxList(next); }}
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                            />
                          </div>
                          <div className="col-span-2 sm:col-span-4">
                            <label className="block text-[10px] font-semibold text-slate-500">Address</label>
                            <input
                              value={p.address || ''}
                              onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, address: e.target.value }; setEditPaxList(next); }}
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                            />
                          </div>
                        </div>

                        {/* Princess Confirmation Fare Details (Matching PDF Only) */}
                        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">
                            Princess Confirmation Fares (Matching PDF)
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500">Base Fare</label>
                              <input
                                type="number"
                                step="0.01"
                                value={p.cruise_rate}
                                onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, cruise_rate: e.target.value }; setEditPaxList(next); }}
                                className="w-full px-2 py-1 border border-slate-200 rounded-lg bg-white font-semibold"
                              />
                              <div className="text-[9px] text-slate-400 mt-0.5">PDF: {formatUsd(origPax.base_fare ?? p.orig_cruise_rate ?? p.cruise_rate)}</div>
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500">Incl&apos;d Gov&apos;t Taxes &amp; Fees</label>
                              <input
                                type="number"
                                step="0.01"
                                value={p.raw_govt_taxes ?? 0}
                                onChange={(e) => {
                                  const rawTax = e.target.value;
                                  const next = [...editPaxList];
                                  next[idx] = {
                                    ...p,
                                    raw_govt_taxes: rawTax,
                                    govt_taxes: round2(toNum(rawTax, 0) + toNum(p.raw_req_cruise_fees, 0)),
                                  };
                                  setEditPaxList(next);
                                }}
                                className="w-full px-2 py-1 border border-slate-200 rounded-lg bg-white"
                              />
                              <div className="text-[9px] text-slate-400 mt-0.5">PDF: {formatUsd(origPax.raw_govt_taxes ?? p.raw_govt_taxes ?? 0)}</div>
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500">Req&apos;d Cruise Fees &amp; Exp</label>
                              <input
                                type="number"
                                step="0.01"
                                value={p.raw_req_cruise_fees ?? 0}
                                onChange={(e) => {
                                  const rawFee = e.target.value;
                                  const next = [...editPaxList];
                                  next[idx] = {
                                    ...p,
                                    raw_req_cruise_fees: rawFee,
                                    govt_taxes: round2(toNum(p.raw_govt_taxes, 0) + toNum(rawFee, 0)),
                                  };
                                  setEditPaxList(next);
                                }}
                                className="w-full px-2 py-1 border border-slate-200 rounded-lg bg-white"
                              />
                              <div className="text-[9px] text-slate-400 mt-0.5">PDF: {formatUsd(origPax.raw_req_cruise_fees ?? p.raw_req_cruise_fees ?? 0)}</div>
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600">Total Fare</label>
                              <div className="px-2 py-1 border border-slate-200 rounded-lg bg-slate-50 font-bold text-navy-900">
                                {formatUsd(live.princess_total_fare)}
                              </div>
                              <div className="text-[9px] text-slate-400 mt-0.5">PDF: {formatUsd(origPax.princess_total_fare ?? p.princess_total_fare ?? live.princess_total_fare)}</div>
                            </div>
                            <div className="col-span-1 sm:col-span-2">
                              <label className="block text-[10px] font-semibold text-indigo-700">Onboard Credit (Informational Only)</label>
                              <input
                                type="number"
                                step="0.01"
                                value={p.onboard_credit || 0}
                                onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, onboard_credit: e.target.value }; setEditPaxList(next); }}
                                className="w-full px-2 py-1 border border-indigo-200 rounded-lg bg-indigo-50/40 font-semibold text-indigo-900"
                              />
                              <div className="text-[9px] text-indigo-500 mt-0.5">PDF: {formatUsd(origPax.onboard_credit ?? p.onboard_credit ?? 0)} · Not added or deducted</div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap justify-between items-center gap-3 pt-3 border-t border-slate-100">
              <div className="flex items-center gap-3">
                {!isFinance && (
                  <button
                    type="button"
                    onClick={handleAddBlankPassenger}
                    className="px-4 py-2 bg-white hover:bg-sky-50 text-sky-700 border border-sky-200 rounded-xl font-semibold cursor-pointer"
                  >
                    + Add Passenger
                  </button>
                )}
                <span className="text-[11px] font-medium text-slate-500">
                  Personal data removed 90 days after sailing
                </span>
              </div>
              {!isFinance && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={savingFull}
                    className="px-5 py-2.5 bg-navy-900 hover:bg-navy-800 text-white rounded-xl font-bold shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {savingFull ? 'Saving...' : 'Save changes'}
                  </button>
                  <button
                    type="button"
                    disabled={savingFull}
                    onClick={() => handleSaveAllChanges(null, 2)}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {savingFull ? 'Saving...' : 'Save & Next: Excel Calculation →'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </form>
        )}

        {wizardStep === 2 && (
          <BookingWizardStep2
            editBooking={editBooking}
            editPaxList={editPaxList}
            setEditPaxList={setEditPaxList}
            computedRows={computedRows}
            bAgentComm={bAgentComm}
            handleApplyAgentCommToAllPax={handleApplyAgentCommToAllPax}
            bNcfPerPax={bNcfPerPax}
            handleApplyNcfToAllPax={handleApplyNcfToAllPax}
            bPromoCode={bPromoCode}
            setBPromoCode={setBPromoCode}
            bPromoType={bPromoType}
            setBPromoType={setBPromoType}
            bPromoVal={bPromoVal}
            setBPromoVal={setBPromoVal}
            bFillFcc={bFillFcc}
            setBFillFcc={setBFillFcc}
            bSheetRoe={bSheetRoe}
            setBSheetRoe={setBSheetRoe}
            bCruiseCommPct={bCruiseCommPct}
            setBCruiseCommPct={setBCruiseCommPct}
            bCfwCommPct={bCfwCommPct}
            setBCfwCommPct={setBCfwCommPct}
            bAirCommPct={bAirCommPct}
            setBAirCommPct={setBAirCommPct}
            bNcfCommPct={bNcfCommPct}
            setBNcfCommPct={setBNcfCommPct}
            bCancelled={bCancelled}
            isFinance={isFinance}
            isApprover={isApprover}
            k6Modified={k6Modified}
            changeReason={changeReason}
            setChangeReason={setChangeReason}
            hideZeroCols={hideZeroCols}
            setHideZeroCols={setHideZeroCols}
            ackVerified={ackVerified}
            setAckVerified={setAckVerified}
            savingFull={savingFull}
            settings={settings}
            onApplyAllRows={handleApplySharedParamsToAll}
            onPrevStep={() => setWizardStep(1)}
            onSaveOnly={() => handleSaveAllChanges(null, 2)}
            onAckAndNext={() => handleSaveAllChanges(null, 3)}
            onExportExcel={handleExportSheetExcel}
          />
        )}

        {wizardStep === 3 && (
          <BookingWizardStep3
            editBooking={editBooking}
            editPaxList={editPaxList}
            computedRows={computedRows}
            bAgentComm={bAgentComm}
            bPromoCode={bPromoCode}
            bSheetRoe={bSheetRoe}
            bHandlingAgent={bHandlingAgent}
            bCabin={bCabin}
            bStateroomType={bStateroomType}
            bDueDate={bDueDate}
            cancelList={cancelList}
            bankList={bankList}
            changeLogs={changeLogs}
            settings={settings}
            isFinance={isFinance}
            submittingWizard={submittingWizard}
            onPrevStep={() => setWizardStep(2)}
            onDownloadPdf={handleDownloadSinglePdf}
            onExportExcel={handleExportSheetExcel}
            onSubmitBookingAndPayment={handleSubmitWizardBookingAndPayment}
          />
        )}

        {/* Granular Change History & Audit Log (#change-history-section) */}
        <div id="change-history-section" className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-display font-bold text-navy-900">
                Change History &amp; Financial Audit Trail
              </h2>
              <p className="text-[11px] text-slate-500">
                Every field/cell edit, passenger update, K6 override, and Agent/Passenger Copy PDF export is logged with immutable PDF baseline values.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSnapshots(!showSnapshots)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-navy-900 font-semibold cursor-pointer"
            >
              {showSnapshots ? 'Hide Immutable V0.1 Snapshots' : 'Inspect Immutable V0.1 Snapshots'}
            </button>
          </div>
          {showSnapshots && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div>
                <div className="font-bold text-navy-900 mb-1">1. Original Extracted (Immutable)</div>
                <pre className="text-[10px] bg-white p-2 rounded border max-h-48 overflow-auto">
                  {editBooking.original_extracted_json || '{}'}
                </pre>
              </div>
              <div>
                <div className="font-bold text-navy-900 mb-1">2. Corrected Values + NCF</div>
                <pre className="text-[10px] bg-white p-2 rounded border max-h-48 overflow-auto">
                  {editBooking.corrected_values_json || '{}'}
                </pre>
              </div>
              <div>
                <div className="font-bold text-navy-900 mb-1">3. Calculation Snapshot (H–Z + ROE)</div>
                <pre className="text-[10px] bg-white p-2 rounded border max-h-48 overflow-auto">
                  {editBooking.calculation_snapshot_json || '{}'}
                </pre>
              </div>
            </div>
          )}
          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                  <th className="py-2.5 px-3">When</th>
                  <th className="py-2.5 px-3">Who</th>
                  <th className="py-2.5 px-3">What</th>
                  <th className="py-2.5 px-3">Original (PDF)</th>
                  <th className="py-2.5 px-3">Old value</th>
                  <th className="py-2.5 px-3">New value</th>
                  <th className="py-2.5 px-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {changeLogs.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="py-6 text-center text-slate-400">No change history recorded yet.</td>
                  </tr>
                ) : (
                  changeLogs.map((cl) => (
                    <tr key={cl.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 whitespace-nowrap font-mono text-slate-500">{cl.changed_at}</td>
                      <td className="py-2 px-3 whitespace-nowrap font-semibold text-navy-900">{cl.changed_by}</td>
                      <td className="py-2 px-3 font-bold text-sky-800">{cl.field_name}</td>
                      <td className="py-2 px-3 text-slate-400">{cl.orig_pdf_value || '—'}</td>
                      <td className="py-2 px-3 text-rose-600 line-through">{cl.old_value || '—'}</td>
                      <td className="py-2 px-3 text-emerald-700 font-semibold">{cl.new_value || '—'}</td>
                      <td className="py-2 px-3 text-slate-600">{cl.reason || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ==================== OPERATIONAL BOOKING MANAGEMENT DASHBOARD (Zero Financial Figures) ====================
  return (
    <div className="animate-fade-in space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-navy-900">
            Booking Management
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Operational booking dashboard · Upload single or batch Princess Confirmation PDFs and process the 3-Step Excel Wizard
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {selectedCodes.length > 0 && (
            <>
              <button
                onClick={() => downloadConfirmationCopy(selectedCodes, 'agent')}
                className="px-3.5 py-2 bg-white border border-sky-300 text-sky-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Agent Copy PDF ({selectedCodes.length})
              </button>
              <button
                onClick={() => downloadConfirmationCopy(selectedCodes, 'passenger')}
                className="px-3.5 py-2 bg-white border border-emerald-300 text-emerald-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Passenger Copy PDF ({selectedCodes.length})
              </button>
            </>
          )}
          {!isFinance && (
            <button
              onClick={() => {
                setNbSheet('AUTO');
                setBatchFiles([]);
                setBatchTravelAgency('');
                setBatchResult(null);
                setNbFile(null);
                setUploadOpen(true);
              }}
              className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-sm cursor-pointer"
            >
              + Upload Confirmation PDF(s)
            </button>
          )}
        </div>
      </div>

      {/* 5 Operational Booking Status Cards (Zero Money Figures) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { key: 'all', label: 'Total Bookings', count: kpiCounts.total, ring: 'border-slate-200/80', text: 'text-navy-900', pill: 'bg-slate-100 text-slate-700' },
          { key: 'draft', label: 'Draft / Needs Calculation', count: kpiCounts.draft, ring: 'border-sky-200/80', text: 'text-sky-700', pill: 'bg-sky-50 text-sky-700' },
          { key: 'pending', label: 'Pending Approver', count: kpiCounts.pending, ring: 'border-amber-200/80', text: 'text-amber-700', pill: 'bg-amber-50 text-amber-700' },
          { key: 'approved', label: 'Approved (Sent to Finance)', count: kpiCounts.approved, ring: 'border-emerald-200/80', text: 'text-emerald-700', pill: 'bg-emerald-50 text-emerald-700' },
          { key: 'rejected', label: 'Rejected (Needs Revision)', count: kpiCounts.rejected, ring: 'border-rose-200/80', text: 'text-rose-700', pill: 'bg-rose-50 text-rose-700' },
        ].map((card) => {
          const active = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setStatusFilter(active && card.key !== 'all' ? 'all' : card.key)}
              className={`text-left bg-white rounded-2xl p-4 border shadow-card transition cursor-pointer ${
                active ? 'ring-2 ring-sky-500 border-sky-400' : `${card.ring} hover:border-sky-300`
              }`}
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 leading-tight">
                {card.label}
              </div>
              <div className={`text-2xl font-display font-extrabold mt-2 ${card.text}`}>
                {card.count}
              </div>
              <div className="mt-1.5">
                <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${card.pill}`}>
                  {active ? 'Filter active' : 'Click to filter'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Operational Filters */}
      <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-card flex flex-wrap gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search booking #, travel agency, passenger, voyage..."
          className="flex-1 min-w-[220px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none"
        />
        <select
          value={agencyFilter}
          onChange={(e) => setAgencyFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
        >
          <option value="all">All Travel Agencies</option>
          {agencies.map((ag) => (
            <option key={ag} value={ag}>{ag}</option>
          ))}
        </select>
        <select
          value={shipFilter}
          onChange={(e) => setShipFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
        >
          <option value="all">All Ships</option>
          {ships.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
        >
          <option value="all">All Sources</option>
          <option value="Direct">Direct</option>
          <option value="Lead">Lead</option>
          <option value="Agent">Travel Agency / Agent</option>
        </select>
      </div>

      {/* Operational Booking List Table (Zero Money Figures, No Cabin/Visa) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="py-3 px-3 w-8"></th>
                <th className="py-3 px-3">Booking #</th>
                <th className="py-3 px-3">Travel Agency</th>
                <th className="py-3 px-3">Voyage &amp; Ship</th>
                <th className="py-3 px-3">Sailing Date</th>
                <th className="py-3 px-3">Passengers</th>
                <th className="py-3 px-3">Approval Status</th>
                <th className="py-3 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-10 text-center text-slate-400">
                    No bookings match the selected filters.
                  </td>
                </tr>
              ) : (
                filtered.map((b) => {
                  const travelAgency = b.handling_agent || b.sheet_name;
                  const approvalLabel = getDisplayApprovalStatus(b.status);
                  return (
                    <tr
                      key={b.code}
                      onClick={() => openManageDetail(b)}
                      className={`hover:bg-sky-50/40 cursor-pointer transition ${
                        b.cancelled ? 'opacity-65 bg-slate-50' : ''
                      }`}
                    >
                      <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedCodes.includes(b.code)}
                          onChange={() => toggleSelectCode(b.code)}
                          className="cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openManageDetail(b);
                          }}
                          className="font-bold text-sm text-sky-700 hover:underline cursor-pointer"
                        >
                          {b.code}
                        </button>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {b.source}
                          {b.cancelled && <span className="ml-1 text-rose-600 font-semibold">· Cancelled</span>}
                        </div>
                        {b.confirmation_pdf_url && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openProtectedFile(b.confirmation_pdf_url, (msg) => onShowToast(msg, 'error'));
                            }}
                            className="block text-[10px] font-medium text-emerald-600 hover:underline cursor-pointer"
                          >
                            Uploaded PDF ↗
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-navy-900">{travelAgency}</div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenSheet(b.sheet_id);
                          }}
                          className="text-[10px] text-sky-700 hover:underline cursor-pointer"
                        >
                          Sheet: {b.sheet_name}
                        </button>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-navy-900">{b.voyage}</div>
                        <div className="text-[11px] text-slate-500">{b.ship}</div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap font-medium text-slate-700">
                        {b.sailing}
                      </td>
                      <td className="py-3 px-3 text-slate-600 max-w-[260px]">
                        <div className="truncate font-medium text-navy-900">{b.passengers}</div>
                        <div className="text-[10px] text-slate-400">{b.pax} guest(s)</div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <StatusBadge status={approvalLabel} />
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openManageDetail(b)}
                          className="px-3 py-1.5 rounded-xl bg-navy-900 hover:bg-sky-700 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Edit / Calculate →
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Multi-PDF Batch Confirmation Upload Modal */}
      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} maxWidth="max-w-2xl">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-base text-navy-900">
              Upload Princess Booking Confirmation PDF(s)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Select or drag-and-drop single or multiple Princess PDFs at once to parse all bookings cleanly.
            </p>
          </div>
          <button onClick={() => setUploadOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">✕</button>
        </div>
        <div className="p-5 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
          {/* Optional Batch Travel Agency + Defaults */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-navy-900 mb-1">
                Travel Agency (Optional — applies to entire batch)
              </label>
              <input
                value={batchTravelAgency}
                onChange={(e) => setBatchTravelAgency(e.target.value)}
                placeholder="Leave blank to auto-detect Travel Agency from each PDF"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-navy-900 mb-1">Default Agent Comm %</label>
              <input
                type="number"
                step="0.25"
                value={nbAgentComm}
                onChange={(e) => setNbAgentComm(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              />
            </div>
          </div>

          {/* Drag-and-Drop Multi-PDF Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setBatchDragActive(true);
            }}
            onDragLeave={() => setBatchDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setBatchDragActive(false);
              appendBatchFiles(e.dataTransfer.files);
            }}
            className={`border-2 border-dashed rounded-2xl p-5 text-center space-y-3 transition ${
              batchDragActive ? 'border-sky-600 bg-sky-50' : 'border-sky-300 bg-sky-50/40'
            }`}
          >
            <div>
              <div className="font-bold text-sm text-navy-900">
                Drag &amp; Drop Multiple Princess Confirmation PDFs Here
              </div>
              <div className="text-slate-500 mt-0.5">
                Auto-extracts Booking #, Travel Agency, Voyage, Ship, Sailing Date, Passengers, Fares, Taxes &amp; Deposit Received
              </div>
            </div>
            <input
              type="file"
              accept=".pdf"
              multiple
              onChange={(e) => appendBatchFiles(e.target.files)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white cursor-pointer"
            />

            {batchFiles.length > 0 && (
              <div className="text-left space-y-2 pt-2 border-t border-sky-200/70">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-navy-900">
                    Selected Queue ({batchFiles.length} PDF{batchFiles.length > 1 ? 's' : ''})
                  </span>
                  <button
                    type="button"
                    onClick={() => setBatchFiles([])}
                    className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear queue
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {batchFiles.map((f, idx) => (
                    <span
                      key={`${f.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-navy-900"
                    >
                      {f.name}
                      <button
                        type="button"
                        onClick={() => setBatchFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    disabled={autoImporting}
                    onClick={handleBatchPdfImport}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {autoImporting
                      ? `Parsing ${batchFiles.length} PDF(s)...`
                      : `Upload & Parse ${batchFiles.length} PDF(s) →`}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Batch Upload Result Summary */}
          {batchResult && (
            <div className="border border-emerald-200 bg-emerald-50/40 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="font-bold text-navy-900 text-sm">
                  Batch Import Result: {batchResult.created_count} Ready
                  {batchResult.failed_count > 0 ? ` · ${batchResult.failed_count} Skipped` : ''}
                </div>
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="px-3 py-1 rounded-lg bg-navy-900 text-white font-semibold text-[11px] cursor-pointer"
                >
                  Done &amp; View List
                </button>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-50 border-b text-[10px] font-bold uppercase text-slate-500">
                      <th className="py-2 px-3">Booking #</th>
                      <th className="py-2 px-3">Travel Agency</th>
                      <th className="py-2 px-3 text-center">Passengers</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {batchResult.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-3 font-mono font-bold text-sky-700">
                          {item.booking_code || item.filename}
                        </td>
                        <td className="py-2 px-3 font-medium text-navy-900">{item.travel_agency}</td>
                        <td className="py-2 px-3 text-center font-semibold">{item.pax_count}</td>
                        <td className="py-2 px-3">
                          {item.status === 'Ready' ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                              Status: Ready
                            </span>
                          ) : (
                            <span className="text-rose-600 font-medium">{item.error || 'Error'}</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right">
                          {item.booking && (
                            <button
                              type="button"
                              onClick={() => {
                                setUploadOpen(false);
                                openManageDetail(item.booking);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-sky-600 text-white font-semibold cursor-pointer"
                            >
                              Open Wizard →
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Optional Single Manual / Fallback Entry */}
          <details className="border border-slate-200 rounded-xl p-3 bg-slate-50/50">
            <summary className="font-bold text-slate-600 cursor-pointer select-none">
              Or Create / Review Single Booking Manually
            </summary>
            <form onSubmit={handleCreateBooking} className="space-y-3 pt-3">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Booking #</label>
                  <input required value={nbCode} onChange={(e) => setNbCode(e.target.value)} placeholder="e.g. ML5N6J" className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Source</label>
                  <select value={nbSource} onChange={(e) => setNbSource(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="Agent">Travel Agency / Agent</option>
                    <option value="Direct">Direct</option>
                    <option value="Lead">Lead</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Sheet</label>
                  <select value={nbSheet} onChange={(e) => setNbSheet(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="AUTO">Auto-Match / Create from PDF</option>
                    {sheets.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Single PDF (Optional)</label>
                  <input type="file" accept=".pdf" onChange={handleFileChange} className="w-full px-2 py-1.5 border border-slate-200 rounded-xl bg-white" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Cabin</label>
                  <input required value={nbCabin} onChange={(e) => setNbCabin(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                </div>
                <div>
                  <label className="block font-semibold text-amber-800 mb-1">NCF ($ / Pax, R)</label>
                  <input type="number" step="0.01" min="0" value={nbNcf} onChange={(e) => setNbNcf(e.target.value)} className="w-full px-3 py-2 border border-amber-200 rounded-xl bg-amber-50/40" />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Passengers (semicolon-separated)</label>
                <input required value={nbPass} onChange={(e) => setNbPass(e.target.value)} placeholder="DOE, JOHN MR; DOE, JANE MS" className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
              </div>
              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Pax</label>
                  <input type="number" min="1" required value={nbPax} onChange={(e) => setNbPax(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Total Fare ($)</label>
                  <input type="number" step="0.01" required value={nbDue} onChange={(e) => setNbDue(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Paid ($)</label>
                  <input type="number" step="0.01" value={nbReceived} onChange={(e) => setNbReceived(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Promo Code</label>
                  <input value={nbPromoCode} onChange={(e) => setNbPromoCode(e.target.value)} placeholder="e.g. NLW" className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Promo Type</label>
                  <select value={nbPromoType} onChange={(e) => setNbPromoType(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="amount">$ USD Off / Pax</option>
                    <option value="percent">% Off Cruise Rate</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Promo Value</label>
                  <input type="number" step="0.01" min="0" value={nbPromoVal} onChange={(e) => setNbPromoVal(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Promo Terms</label>
                  <input value={nbPromoTerms} onChange={(e) => setNbPromoTerms(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="submit" className="px-4 py-2 rounded-xl bg-navy-900 text-white font-semibold cursor-pointer">Create &amp; Edit Booking</button>
              </div>
            </form>
          </details>
        </div>
      </Modal>
    </div>
  );
}
