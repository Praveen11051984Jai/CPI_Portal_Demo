import { useEffect, useState } from 'react';
import api from '../api/client';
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

function computeLivePax(p, bAgentComm, promoType, promoVal, isCancelled, settings) {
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
  const tax = toNum(p.govt_taxes, 0);
  const obc = toNum(p.onboard_credit, 0);

  const princessTotalFare = round2(cruise + tax);
  const finalFare = round2(princessTotalFare + port);

  const totalDue = round2(netCruise + cfw + trfs + pckgs + flight + air + special + port + tax);
  const rawDep = toNum(p.dep_fcd, 0);
  const rawFull = toNum(p.full_paid, 0);
  const dep = rawDep > 0 ? round2(-rawDep) : round2(rawDep);
  const full = rawFull > 0 ? round2(-rawFull) : round2(rawFull);
  const paid = Math.abs(dep + full);
  const balanceDue = round2(totalDue + dep + full);

  const remitCruise = (100 - toNum(settings?.comm_cruise, 25)) / 100;
  const remitCfw = (100 - toNum(settings?.comm_cfw, 10)) / 100;
  const remitAir = (100 - toNum(settings?.comm_air, 5)) / 100;

  const ttlRmt = round2(
    newFare * remitCruise + cfw * remitCfw + pckgs * remitAir + port + trfs + flight + air + special + tax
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
  const [shipFilter, setShipFilter] = useState('all');
  const [selectedCodes, setSelectedCodes] = useState([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [autoImporting, setAutoImporting] = useState(false);
  const [savingFull, setSavingFull] = useState(false);

  // Upload confirmation modal state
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
  const [parsedPreview, setParsedPreview] = useState(null);
  const [parsedPaxItems, setParsedPaxItems] = useState([]);
  const [parsedCancellations, setParsedCancellations] = useState([]);

  // Full Booking Detail & Edit Page state (Page 1 = 'details', Page 2 = 'sheet')
  const [detailPage, setDetailPage] = useState('details');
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
  const [bSheetRoe, setBSheetRoe] = useState(55);

  const isFinance = userRole === 'Finance';
  const isApprover = Boolean(userApprover || userRole === 'Approver' || userRole === 'Super User / Admin');
  const ships = [...new Set(bookings.map((b) => b.ship))];
  const filtered = bookings.filter((b) => {
    if (sourceFilter !== 'all' && b.source !== sourceFilter) return false;
    if (shipFilter !== 'all' && b.ship !== shipFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        b.code.toLowerCase().includes(q) ||
        b.passengers.toLowerCase().includes(q) ||
        b.sheet_name.toLowerCase().includes(q) ||
        b.voyage.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const openManageDetail = async (b, opts = {}) => {
    setEditBooking(b);
    setDetailPage(opts.targetPage || 'details');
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
    const matchedSheet = sheets.find((s) => s.id === b.sheet_id);
    setBSheetRoe(matchedSheet?.roe || 55);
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
      setBNcfPerPax(normalized[0]?.port_expenses ?? 0);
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
    setEditPaxList((prev) => prev.map((p) => ({ ...p, port_expenses: numericNcf })));
  };

  const handleAddBlankPassenger = () => {
    const ncfGuess = toNum(bNcfPerPax, editPaxList[0]?.port_expenses ?? 0);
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
        port_expenses: ncfGuess,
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
      await openManageDetail(data, { targetPage: detailPage });
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Approval failed', 'error');
    }
  };

  const handleSaveAllChanges = async (e, nextTargetPage = null) => {
    e?.preventDefault();
    if (!editBooking) return;
    if (isApprover && k6Modified && !changeReason.trim()) {
      onShowToast('Approver override of Less AGT % (K6) requires a Reason for change.', 'error');
      return;
    }
    setSavingFull(true);
    try {
      const effectiveComm = toNum(bAgentComm, 15);
      const effectiveRoe = Math.max(1, toNum(bSheetRoe, 55));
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
          govt_taxes: toNum(p.govt_taxes, 0),
          dep_fcd: toNum(p.dep_fcd, 0),
          full_paid: toNum(p.full_paid, 0),
          onboard_credit: toNum(p.onboard_credit, 0),
        })),
      };
      const { data } = await api.put(`/api/bookings/${editBooking.code}/full`, payload);
      const targetPage = nextTargetPage || detailPage;
      onShowToast(
        nextTargetPage === 'sheet'
          ? `Saved ${editBooking.code} & opened Excel Calculation Sheet`
          : `Saved all changes for ${editBooking.code} (${data.pax} pax, Total ${formatUsd(data.total_due)})`
      );
      await onRefresh();
      await openManageDetail(data, { targetPage });
    } catch (err) {
      const detail = err.response?.data?.detail;
      const msg = Array.isArray(detail)
        ? detail.map((d) => `${d.loc?.slice(-1)[0] || 'field'}: ${d.msg}`).join('; ')
        : detail || 'Save failed';
      onShowToast(msg, 'error');
    } finally {
      setSavingFull(false);
    }
  };

  // 1-Click PDF Auto-Import
  const handleOneClickPdfAutoCreate = async (file) => {
    if (!file) return;
    setAutoImporting(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('source', nbSource);
      formData.append('sheet_id', nbSheet || 'AUTO');
      formData.append('agent_comm_pct', String(nbAgentComm));
      formData.append('ncf_per_pax', String(nbNcf || 0));
      const { data: created } = await api.post('/api/bookings/auto-import-pdf', formData);
      setUploadOpen(false);
      setNbFile(null);
      setParsedPreview(null);
      onShowToast(`Auto-imported Booking ${created.code} (${created.pax} pax, ${formatUsd(created.total_due)})!`);
      await onRefresh();
      openManageDetail(created);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Could not auto-create; check extracted fields below', 'error');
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
      setParsedPreview(data);
      if (data.code) setNbCode(data.code);
      if (data.cabin) setNbCabin(data.cabin);
      if (data.passengers) setNbPass(data.passengers);
      if (data.pax) setNbPax(data.pax);
      if (data.total_due) setNbDue(data.total_due);
      if (data.amount_received !== undefined) setNbReceived(data.amount_received);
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
      setParsedPreview(null);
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

    const computedRows = editPaxList.map((p) =>
      computeLivePax(p, bAgentComm, bPromoType, bPromoVal, bCancelled, settings)
    );
    const liveRoe = Math.max(1, toNum(bSheetRoe, 55));
    const sumCruise = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.cruise_rate, 0)), 0));
    const sumAdjI = round2(computedRows.reduce((s, r) => s + r.adj_i, 0));
    const sumNewFare = round2(computedRows.reduce((s, r) => s + r.new_fare, 0));
    const sumLessAgt = round2(computedRows.reduce((s, r) => s + r.less_agt, 0));
    const sumNetCruise = round2(computedRows.reduce((s, r) => s + r.net_cruise, 0));
    const sumCfw = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.cfw, 0)), 0));
    const sumTrfs = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.trfs, 0)), 0));
    const sumPckgs = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.pckgs, 0)), 0));
    const sumFlight = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.flight_choice, 0)), 0));
    const sumAir = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.air_fees, 0)), 0));
    const sumSpecial = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.special_services, 0)), 0));
    const sumPort = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.port_expenses, 0)), 0));
    const sumTaxes = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.govt_taxes, 0)), 0));
    const sumDep = round2(computedRows.reduce((s, r) => s + r.dep_neg, 0));
    const sumFull = round2(computedRows.reduce((s, r) => s + r.full_neg, 0));
    const liveTotalDue = round2(computedRows.reduce((s, r) => s + r.total_due, 0));
    const livePaid = round2(computedRows.reduce((s, r) => s + r.paid, 0));
    const liveBalance = round2(computedRows.reduce((s, r) => s + r.balance_due, 0));
    const liveCommFare = round2(computedRows.reduce((s, r) => s + r.comm_fare, 0));
    const liveRmt = round2(computedRows.reduce((s, r) => s + r.ttl_rmt_to_pcla, 0));
    const liveGsa = round2(computedRows.reduce((s, r) => s + r.gsa_rev, 0));
    const liveGsaPhp = round2(liveGsa * liveRoe);
    const livePrincessTotal = round2(computedRows.reduce((s, r) => s + r.princess_total_fare, 0));
    const liveFinalFare = round2(computedRows.reduce((s, r) => s + r.final_fare, 0));
    const liveObc = round2(computedRows.reduce((s, r) => s + r.obc, 0));

    // Optional column non-zero checks (column total / any row non-zero) for Hide 0 Columns toggle
    const hasColI = computedRows.some((r) => Math.abs(r.adj_i) > 0.004);
    const hasCfw = Math.abs(sumCfw) > 0.004 || editPaxList.some((p) => Math.abs(toNum(p.cfw, 0)) > 0.004);
    const hasTrfs = Math.abs(sumTrfs) > 0.004 || editPaxList.some((p) => Math.abs(toNum(p.trfs, 0)) > 0.004);
    const hasPckgs = Math.abs(sumPckgs) > 0.004 || editPaxList.some((p) => Math.abs(toNum(p.pckgs, 0)) > 0.004);
    const hasFlight = Math.abs(sumFlight) > 0.004 || editPaxList.some((p) => Math.abs(toNum(p.flight_choice, 0)) > 0.004);
    const hasAir = Math.abs(sumAir) > 0.004 || editPaxList.some((p) => Math.abs(toNum(p.air_fees, 0)) > 0.004);
    const hasSpecial = Math.abs(sumSpecial) > 0.004 || editPaxList.some((p) => Math.abs(toNum(p.special_services, 0)) > 0.004);
    const hasDep = Math.abs(sumDep) > 0.004 || computedRows.some((r) => Math.abs(r.dep_neg) > 0.004);
    const hasFull = Math.abs(sumFull) > 0.004 || computedRows.some((r) => Math.abs(r.full_neg) > 0.004);

    const showColI = !hideZeroCols || hasColI;
    const showCfw = !hideZeroCols || hasCfw;
    const showTrfs = !hideZeroCols || hasTrfs;
    const showPckgs = !hideZeroCols || hasPckgs;
    const showFlight = !hideZeroCols || hasFlight;
    const showAir = !hideZeroCols || hasAir;
    const showSpecial = !hideZeroCols || hasSpecial;
    const showDep = !hideZeroCols || hasDep;
    const showFull = !hideZeroCols || hasFull;
    const hiddenZeroCount = [hasColI, hasCfw, hasTrfs, hasPckgs, hasFlight, hasAir, hasSpecial, hasDep, hasFull].filter((v) => !v).length;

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
              ← Back to Manage Booking List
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
              Sheet: <strong>{editBooking.sheet_name}</strong> · Handling Agent: <strong>{bHandlingAgent || editBooking.sheet_name}</strong>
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

        {/* 2-Page Workflow Switcher Bar */}
        <div className="bg-white rounded-2xl p-2 border border-slate-200/80 shadow-card flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setDetailPage('details')}
              className={`px-4 py-2 rounded-xl font-bold transition cursor-pointer ${
                detailPage === 'details'
                  ? 'bg-navy-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              1. Booking &amp; Passenger Details
            </button>
            <button
              type="button"
              onClick={() => setDetailPage('sheet')}
              className={`px-4 py-2 rounded-xl font-bold transition cursor-pointer ${
                detailPage === 'sheet'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              2. Excel Calculation Sheet (H–Z + PHP ROE)
            </button>
          </div>
          {!isFinance && detailPage === 'details' && (
            <button
              type="button"
              disabled={savingFull}
              onClick={() => handleSaveAllChanges(null, 'sheet')}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm cursor-pointer disabled:opacity-50"
            >
              {savingFull ? 'Saving...' : 'Save & Open Calculation Sheet →'}
            </button>
          )}
        </div>

        {/* Live Totals Strip */}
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

        {detailPage === 'details' ? (
        <form onSubmit={(e) => handleSaveAllChanges(e, null)} className="space-y-5 text-xs">
          {/* Two-Column Top Layout: Left = BOOKING — CPI VALUES | Right = FROM THE PRINCESS CONFIRMATION */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Card: BOOKING — CPI VALUES */}
            <div className="lg:col-span-7 bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-navy-900">
                  BOOKING — CPI VALUES (Fill Once Parameters)
                </h2>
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
                      onClick={() => handleSaveAllChanges(null, 'sheet')}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      {savingFull ? 'Saving...' : 'Save & Open Calculation Sheet →'}
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Source</label>
                  <select disabled={isFinance} value={bSource} onChange={(e) => setBSource(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="Agent">Agent</option>
                    <option value="Direct">Direct</option>
                    <option value="Lead">Lead</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold mb-1">Handling agent</label>
                  <input disabled={isFinance} value={bHandlingAgent} onChange={(e) => setBHandlingAgent(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl" />
                  {extractedMeta.handling_agent && (
                    <div className="text-[10px] text-slate-400 mt-0.5">PDF: {extractedMeta.handling_agent}</div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Cabin (CPI value wins)</label>
                  <input disabled={isFinance} value={bCabin} onChange={(e) => setBCabin(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl font-semibold" />
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    PDF: {extractedMeta.cabin || editBooking.cabin}
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Stateroom type</label>
                  <input disabled={isFinance} value={bStateroomType} onChange={(e) => setBStateroomType(e.target.value)} placeholder="e.g. BALCONY, MINI SUITE" className="w-full px-2.5 py-2 border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block font-semibold text-sky-800 mb-1">Agent commission % (blank = sheet default)</label>
                  <input
                    disabled={isFinance}
                    type="number"
                    step="0.25"
                    min="0"
                    max="100"
                    placeholder="15"
                    value={bAgentComm}
                    onChange={(e) => handleApplyAgentCommToAllPax(e.target.value)}
                    className="w-full px-2.5 py-2 border border-sky-300 bg-sky-50/40 rounded-xl font-bold text-navy-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-emerald-50/50 border border-emerald-200/80 p-3 rounded-xl">
                <div>
                  <label className="block font-semibold text-emerald-900 mb-1">Promo code</label>
                  <input disabled={isFinance} value={bPromoCode} onChange={(e) => setBPromoCode(e.target.value)} placeholder="e.g. NLW" className="w-full px-2.5 py-1.5 border border-emerald-200 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block font-semibold text-emerald-900 mb-1">Promo discount type</label>
                  <select disabled={isFinance} value={bPromoType} onChange={(e) => setBPromoType(e.target.value)} className="w-full px-2.5 py-1.5 border border-emerald-200 rounded-lg bg-white">
                    <option value="amount">$ USD Off / Pax</option>
                    <option value="percent">% Off Cruise Rate</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-emerald-900 mb-1">Promo value</label>
                  <input disabled={isFinance} type="number" step="0.01" min="0" value={bPromoVal} onChange={(e) => setBPromoVal(e.target.value)} className="w-full px-2.5 py-1.5 border border-emerald-300 rounded-lg bg-white font-bold" />
                </div>
                <div>
                  <label className="block font-semibold text-emerald-900 mb-1">Promo terms</label>
                  <input disabled={isFinance} value={bPromoTerms} onChange={(e) => setBPromoTerms(e.target.value)} className="w-full px-2.5 py-1.5 border border-emerald-200 rounded-lg bg-white" />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Payment Sheet</label>
                  <select disabled={isFinance} value={bSheetId} onChange={(e) => { setBSheetId(e.target.value); const ms = sheets.find((s) => s.id === e.target.value); if (ms?.roe) setBSheetRoe(ms.roe); }} className="w-full px-2 py-1.5 border border-slate-200 rounded-xl bg-white">
                    {sheets.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.voyage})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-sky-800 mb-1">NCF ($ / Pax, R)</label>
                  <input disabled={isFinance} type="number" step="0.01" min="0" placeholder="0" value={bNcfPerPax} onChange={(e) => handleApplyNcfToAllPax(e.target.value)} className="w-full px-2 py-1.5 border border-sky-300 bg-sky-50/40 rounded-xl font-bold" />
                </div>
                <div>
                  <label className="block font-semibold text-amber-800 mb-1">ROE (PHP/USD)</label>
                  <input disabled={isFinance} type="number" step="0.01" min="1" placeholder="55" value={bSheetRoe} onChange={(e) => setBSheetRoe(e.target.value)} className="w-full px-2 py-1.5 border border-amber-300 bg-amber-50/40 rounded-xl font-bold" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status</label>
                  <select disabled={isFinance} value={bStatus} onChange={(e) => setBStatus(e.target.value)} className="w-full px-2 py-1.5 border border-slate-200 rounded-xl bg-white">
                    <option>Open</option>
                    <option>Deposit paid</option>
                    <option>Full payment due soon</option>
                    <option>Approved</option>
                    <option>Pending Re-Approval</option>
                    <option>Fully Paid</option>
                    <option>Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Full Payment Due</label>
                  <input disabled={isFinance} value={bDueDate} onChange={(e) => setBDueDate(e.target.value)} className="w-full px-2 py-1.5 border border-slate-200 rounded-xl" />
                </div>
              </div>

              {isApprover && k6Modified && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-1">
                  <label className="block font-bold text-amber-900">
                    Reason for Less AGT % (K6) Override * (Mandatory for Approver Audit)
                  </label>
                  <input
                    required
                    value={changeReason}
                    onChange={(e) => setChangeReason(e.target.value)}
                    placeholder="Enter reason for commission override (logged with previous_rate, new_rate, changed_by, timestamp)..."
                    className="w-full px-3 py-1.5 border border-amber-300 rounded-lg bg-white"
                  />
                </div>
              )}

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

          {/* Passengers Editable Grid */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-display font-bold text-navy-900">
                  Passengers Editable Grid ({editPaxList.length} Guests)
                </h2>
                <p className="text-[11px] text-slate-500">
                  {isFinance
                    ? 'Personal guest contact fields are masked for Finance role.'
                    : 'Edit all passenger names, contacts, pricing, NCF, and payments together. Grey PDF labels preserve raw extracted values.'}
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
                    className="px-5 py-2 bg-navy-900 hover:bg-navy-800 text-white rounded-xl font-bold shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {savingFull ? 'Saving...' : 'Save changes'}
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
                        {!isFinance && (
                          <label className="inline-flex items-center gap-1 ml-2 px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(p.visa_ready)}
                              onChange={(e) => {
                                const next = [...editPaxList];
                                next[idx] = { ...p, visa_ready: e.target.checked };
                                setEditPaxList(next);
                              }}
                            />
                            Visa ready
                          </label>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px]">
                        {live.promo_discount > 0 && (
                          <span className="text-emerald-700 font-semibold">Promo: -{formatUsd(live.promo_discount)}</span>
                        )}
                        <span>Less AGT: <strong className="text-amber-700">({formatUsd(Math.abs(live.less_agt))})</strong></span>
                        <span>Net Cruise: <strong>{formatUsd(live.net_cruise)}</strong></span>
                        <span>Total Due: <strong className="text-navy-900">{formatUsd(live.total_due)}</strong></span>
                        <span>Balance: <strong className="text-rose-600">{formatUsd(live.balance_due)}</strong></span>
                        <span>TTL RMT: <strong>{formatUsd(live.ttl_rmt_to_pcla)}</strong></span>
                        <span>GSA REV: <strong className="text-emerald-700">{formatUsd(live.gsa_rev)}</strong></span>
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
                        {/* Left/Middle Editable Fields + Pricing */}
                        <div className="xl:col-span-9 space-y-2.5">
                          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500">Title</label>
                              <input
                                value={p.title || ''}
                                onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, title: e.target.value }; setEditPaxList(next); }}
                                placeholder="MR/MS"
                                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                              />
                            </div>
                            <div className="col-span-1 sm:col-span-2">
                              <label className="block text-[10px] font-semibold text-slate-500">Last name</label>
                              <input
                                value={p.last_name || ''}
                                onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, last_name: e.target.value }; setEditPaxList(next); }}
                                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                              />
                              {pdfName && <div className="text-[10px] text-slate-400 mt-0.5 truncate">PDF: {pdfName}</div>}
                            </div>
                            <div className="col-span-2">
                              <label className="block text-[10px] font-semibold text-slate-500">First / middle</label>
                              <input
                                value={p.first_middle_name || ''}
                                onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, first_middle_name: e.target.value }; setEditPaxList(next); }}
                                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500">Date of birth</label>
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
                            <div className="col-span-2 sm:col-span-3">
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

                          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2 bg-white p-2.5 rounded-xl border border-slate-200/80">
                            <div>
                              <label className="block text-[10px] text-slate-500">Base Fare (H)</label>
                              <input type="number" step="0.01" value={p.cruise_rate} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, cruise_rate: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-slate-50" />
                              {p.orig_cruise_rate > 0 && <div className="text-[9px] text-slate-400">PDF: {formatUsd(p.orig_cruise_rate)}</div>}
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500">FCC (I)</label>
                              <input type="number" step="0.01" value={p.fcc_goodwill} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, fcc_goodwill: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-slate-50" />
                            </div>
                            <div>
                              <label className="block text-[10px] text-sky-700 font-semibold">K6 (%)</label>
                              <input type="number" step="0.25" value={p.agent_comm_pct} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, agent_comm_pct: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border border-sky-200 rounded bg-sky-50/40 font-semibold" />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500">CFW (M)</label>
                              <input type="number" step="0.01" value={p.cfw} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, cfw: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-slate-50" />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500">TRFS (N)</label>
                              <input type="number" step="0.01" value={p.trfs || 0} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, trfs: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-slate-50" />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500">PCKGS (O)</label>
                              <input type="number" step="0.01" value={p.pckgs} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, pckgs: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-slate-50" />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500">Special Svc</label>
                              <input type="number" step="0.01" value={p.special_services || 0} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, special_services: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-slate-50" />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500">NCF (R)</label>
                              <input type="number" step="0.01" value={p.port_expenses} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, port_expenses: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-slate-50" />
                              {p.orig_port_expenses > 0 && <div className="text-[9px] text-slate-400">PDF: {formatUsd(p.orig_port_expenses)}</div>}
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500">Taxes+Fees (S)</label>
                              <input type="number" step="0.01" value={p.govt_taxes} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, govt_taxes: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-slate-50" />
                              {p.orig_govt_taxes > 0 && <div className="text-[9px] text-slate-400">PDF: {formatUsd(p.orig_govt_taxes)}</div>}
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500" title="Positive entries auto-negate on save">DEP (U)</label>
                              <input type="number" step="0.01" value={p.dep_fcd} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, dep_fcd: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-slate-50" />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500" title="Positive entries auto-negate on save">FULL (V)</label>
                              <input type="number" step="0.01" value={p.full_paid} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, full_paid: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-slate-50" />
                            </div>
                            <div>
                              <label className="block text-[10px] text-indigo-700 font-semibold">OBC (Info)</label>
                              <input type="number" step="0.01" value={p.onboard_credit || 0} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, onboard_credit: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border border-indigo-200 rounded bg-indigo-50/40" />
                            </div>
                          </div>
                        </div>

                        {/* Right Column: Read-only "From Ticket PDF Breakdown" */}
                        <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl p-3 text-[11px] space-y-1.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-1">
                            Extracted Ticket PDF Breakdown
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Passenger Type</span>
                            <strong className="text-navy-900">{p.age_group || 'Adult'} · #{p.member_number || p.sort_order || idx + 1}</strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Base Fare</span>
                            <strong>{formatUsd(origPax.base_fare ?? p.orig_cruise_rate ?? p.cruise_rate)}</strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Government Taxes &amp; Fees</span>
                            <strong>{formatUsd(origPax.raw_govt_taxes ?? origPax.govt_taxes ?? p.raw_govt_taxes ?? 0)}</strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Required Cruise Fees</span>
                            <strong>{formatUsd(origPax.raw_req_cruise_fees ?? origPax.req_cruise_fees ?? p.raw_req_cruise_fees ?? 0)}</strong>
                          </div>
                          <div className="flex justify-between border-t border-slate-100 pt-1">
                            <span className="text-slate-600 font-semibold">Princess Total Fare</span>
                            <strong className="text-navy-900">{formatUsd(origPax.princess_total_fare ?? p.princess_total_fare ?? live.princess_total_fare)}</strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-indigo-700">Onboard Credit (Info)</span>
                            <strong className="text-indigo-800">{formatUsd(origPax.onboard_credit ?? p.onboard_credit ?? 0)}</strong>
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
                    onClick={() => handleSaveAllChanges(null, 'sheet')}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {savingFull ? 'Saving...' : 'Save & Open Calculation Sheet →'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </form>
        ) : (
        <form onSubmit={(e) => handleSaveAllChanges(e, 'sheet')} className="space-y-4 text-xs">
          {/* Pinned Editable Parameter Bar at Top of Page 2 */}
          <div className="sticky top-0 z-20 bg-white/95 backdrop-blur rounded-2xl p-4 border border-sky-200 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-sky-600 text-white font-bold text-[11px]">
                  EXCEL CALCULATION SHEET · {editBooking.code}
                </span>
                <span className="text-[11px] text-slate-500 font-medium">
                  Category Rates: Cruise {settings?.comm_cruise ?? 25}% / {100 - toNum(settings?.comm_cruise, 25)}% · CFW {settings?.comm_cfw ?? 10}% / {100 - toNum(settings?.comm_cfw, 10)}% · Air &amp; Pckgs {settings?.comm_air ?? 5}% / {100 - toNum(settings?.comm_air, 5)}% · NCF 100%
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setDetailPage('details')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-navy-900 font-semibold cursor-pointer"
                >
                  ← Back to Page 1
                </button>
                <button
                  type="button"
                  onClick={async () => {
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
                  }}
                  className="px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold cursor-pointer"
                >
                  Export Excel (.xlsx)
                </button>
                {!isFinance && (
                  <button
                    type="submit"
                    disabled={savingFull}
                    className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {savingFull ? 'Saving...' : 'Save Calculation Sheet'}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div>
                <label className="block text-[10px] font-bold uppercase text-sky-800 mb-1">Less AGT % (K6)</label>
                <input
                  disabled={isFinance}
                  type="number"
                  step="0.25"
                  min="0"
                  max="100"
                  placeholder="15"
                  value={bAgentComm}
                  onChange={(e) => handleApplyAgentCommToAllPax(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-sky-300 bg-white rounded-lg font-bold text-navy-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-emerald-800 mb-1">Promo Type</label>
                <select
                  disabled={isFinance}
                  value={bPromoType}
                  onChange={(e) => setBPromoType(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-emerald-200 bg-white rounded-lg"
                >
                  <option value="amount">$ USD Off / Pax</option>
                  <option value="percent">% Off Cruise Rate</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-emerald-800 mb-1">Promo Discount ({bPromoCode || 'None'})</label>
                <input
                  disabled={isFinance}
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  value={bPromoVal}
                  onChange={(e) => setBPromoVal(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-emerald-300 bg-white rounded-lg font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-sky-800 mb-1">NCF ($ / Pax, R)</label>
                <input
                  disabled={isFinance}
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  value={bNcfPerPax}
                  onChange={(e) => handleApplyNcfToAllPax(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-sky-300 bg-white rounded-lg font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-amber-800 mb-1">ROE (PHP per USD)</label>
                <input
                  disabled={isFinance}
                  type="number"
                  step="0.01"
                  min="1"
                  placeholder="55"
                  value={bSheetRoe}
                  onChange={(e) => setBSheetRoe(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-amber-300 bg-white rounded-lg font-bold"
                />
              </div>
            </div>

            {isApprover && k6Modified && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center gap-2">
                <label className="font-bold text-amber-900 shrink-0">K6 Override Reason *:</label>
                <input
                  required
                  value={changeReason}
                  onChange={(e) => setChangeReason(e.target.value)}
                  placeholder="Required audit reason when Approver overrides Less AGT % (K6)..."
                  className="flex-1 px-3 py-1 border border-amber-300 rounded-lg bg-white"
                />
              </div>
            )}
          </div>

          {/* Excel Calculation Grid + Hide 0 Columns Toggle */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-display font-bold text-navy-900">
                  Live Web Calculation Grid ({editPaxList.length} Passenger Rows)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Edit cells directly below or adjust top parameters — all Excel columns (H–Z), totals, and PHP ROE update immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHideZeroCols(!hideZeroCols)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-navy-900 font-bold text-xs cursor-pointer"
              >
                {hideZeroCols
                  ? `Show All Columns (${hiddenZeroCount} hidden)`
                  : 'Hide 0 Columns'}
              </button>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 text-[10px] font-bold uppercase text-slate-600">
                    <th className="py-2 px-2 sticky left-0 bg-slate-100 z-10 min-w-[165px]">Passenger</th>
                    <th className="py-2 px-2 text-right">H · Cruise Rate</th>
                    {showColI && <th className="py-2 px-2 text-right">I · FCC/Promo</th>}
                    <th className="py-2 px-2 text-right">J · New Fare</th>
                    <th className="py-2 px-2 text-right text-sky-800">K6 · AGT %</th>
                    <th className="py-2 px-2 text-right text-amber-800">K · Less AGT</th>
                    <th className="py-2 px-2 text-right">L · Net Cruise</th>
                    {showCfw && <th className="py-2 px-2 text-right">M · CFW</th>}
                    {showTrfs && <th className="py-2 px-2 text-right">N · TRFS</th>}
                    {showPckgs && <th className="py-2 px-2 text-right">O · PCKGS</th>}
                    {showFlight && <th className="py-2 px-2 text-right">P · Flight Choice</th>}
                    {showAir && <th className="py-2 px-2 text-right">Q · Air Fees</th>}
                    {showSpecial && <th className="py-2 px-2 text-right">Special Svc</th>}
                    <th className="py-2 px-2 text-right">R · NCF</th>
                    <th className="py-2 px-2 text-right">S · Govt Taxes</th>
                    <th className="py-2 px-2 text-right bg-sky-50 text-navy-900">T · Total Due</th>
                    {showDep && <th className="py-2 px-2 text-right">U · DEP (FCD)</th>}
                    {showFull && <th className="py-2 px-2 text-right">V · FULL</th>}
                    <th className="py-2 px-2 text-right">W · Balance</th>
                    <th className="py-2 px-2 text-right text-indigo-700">OBC (Info)</th>
                    <th className="py-2 px-2 text-right">X · Comm Fare</th>
                    <th className="py-2 px-2 text-right">Y · TTL RMT PC-LA</th>
                    <th className="py-2 px-2 text-right text-emerald-700">Z · GSA REV</th>
                    <th className="py-2 px-2 text-right text-amber-800">GSA REV PHP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {editPaxList.map((p, idx) => {
                    const live = computedRows[idx];
                    const rowKey = p.id || p._tempId || idx;
                    const gsaPhpRow = round2(live.gsa_rev * liveRoe);
                    return (
                      <tr key={rowKey} className="hover:bg-slate-50/80">
                        <td className="py-2 px-2 sticky left-0 bg-white z-10 border-r border-slate-100">
                          <div className="font-bold text-navy-900 truncate max-w-[160px]">{p.full_name}</div>
                          <div className="text-[10px] text-slate-400">#{idx + 1} · {p.age_group || 'Adult'}</div>
                        </td>
                        <td className="py-1.5 px-1.5 text-right">
                          {!isFinance ? (
                            <input type="number" step="0.01" value={p.cruise_rate} onChange={(e) => { const n = [...editPaxList]; n[idx] = { ...p, cruise_rate: e.target.value }; setEditPaxList(n); }} className="w-20 px-1.5 py-1 border border-slate-200 rounded text-right font-medium bg-white" />
                          ) : formatAccUsd(p.cruise_rate)}
                        </td>
                        {showColI && (
                          <td className="py-1.5 px-1.5 text-right">
                            {!isFinance ? (
                              <div className="space-y-0.5">
                                <input type="number" step="0.01" title="FCC / Goodwill" value={p.fcc_goodwill} onChange={(e) => { const n = [...editPaxList]; n[idx] = { ...p, fcc_goodwill: e.target.value }; setEditPaxList(n); }} className="w-16 px-1 py-0.5 border border-slate-200 rounded text-right bg-white" />
                                <div className={`text-[10px] font-semibold ${live.adj_i < 0 ? 'text-rose-600' : 'text-slate-600'}`}>{formatAccUsd(live.adj_i)}</div>
                              </div>
                            ) : (
                              <span className={live.adj_i < 0 ? 'text-rose-600 font-semibold' : ''}>{formatAccUsd(live.adj_i)}</span>
                            )}
                          </td>
                        )}
                        <td className="py-2 px-2 text-right font-semibold">{formatAccUsd(live.new_fare)}</td>
                        <td className="py-1.5 px-1.5 text-right">
                          {!isFinance ? (
                            <input type="number" step="0.25" min="0" max="100" value={p.agent_comm_pct ?? bAgentComm} onChange={(e) => { const n = [...editPaxList]; n[idx] = { ...p, agent_comm_pct: e.target.value }; setEditPaxList(n); }} className="w-14 px-1 py-1 border border-sky-200 rounded text-right font-bold bg-sky-50/40" />
                          ) : `${live.pct}%`}
                        </td>
                        <td className="py-2 px-2 text-right text-amber-700 font-semibold">{formatAccUsd(live.less_agt)}</td>
                        <td className="py-2 px-2 text-right font-semibold">{formatAccUsd(live.net_cruise)}</td>
                        {showCfw && (
                          <td className="py-1.5 px-1.5 text-right">
                            {!isFinance ? <input type="number" step="0.01" value={p.cfw} onChange={(e) => { const n = [...editPaxList]; n[idx] = { ...p, cfw: e.target.value }; setEditPaxList(n); }} className="w-16 px-1 py-1 border border-slate-200 rounded text-right bg-white" /> : formatAccUsd(p.cfw)}
                          </td>
                        )}
                        {showTrfs && (
                          <td className="py-1.5 px-1.5 text-right">
                            {!isFinance ? <input type="number" step="0.01" value={p.trfs || 0} onChange={(e) => { const n = [...editPaxList]; n[idx] = { ...p, trfs: e.target.value }; setEditPaxList(n); }} className="w-16 px-1 py-1 border border-slate-200 rounded text-right bg-white" /> : formatAccUsd(p.trfs)}
                          </td>
                        )}
                        {showPckgs && (
                          <td className="py-1.5 px-1.5 text-right">
                            {!isFinance ? <input type="number" step="0.01" value={p.pckgs} onChange={(e) => { const n = [...editPaxList]; n[idx] = { ...p, pckgs: e.target.value }; setEditPaxList(n); }} className="w-16 px-1 py-1 border border-slate-200 rounded text-right bg-white" /> : formatAccUsd(p.pckgs)}
                          </td>
                        )}
                        {showFlight && (
                          <td className="py-1.5 px-1.5 text-right">
                            {!isFinance ? <input type="number" step="0.01" value={p.flight_choice || 0} onChange={(e) => { const n = [...editPaxList]; n[idx] = { ...p, flight_choice: e.target.value }; setEditPaxList(n); }} className="w-16 px-1 py-1 border border-slate-200 rounded text-right bg-white" /> : formatAccUsd(p.flight_choice)}
                          </td>
                        )}
                        {showAir && (
                          <td className="py-1.5 px-1.5 text-right">
                            {!isFinance ? <input type="number" step="0.01" value={p.air_fees || 0} onChange={(e) => { const n = [...editPaxList]; n[idx] = { ...p, air_fees: e.target.value }; setEditPaxList(n); }} className="w-16 px-1 py-1 border border-slate-200 rounded text-right bg-white" /> : formatAccUsd(p.air_fees)}
                          </td>
                        )}
                        {showSpecial && (
                          <td className="py-1.5 px-1.5 text-right">
                            {!isFinance ? <input type="number" step="0.01" value={p.special_services || 0} onChange={(e) => { const n = [...editPaxList]; n[idx] = { ...p, special_services: e.target.value }; setEditPaxList(n); }} className="w-16 px-1 py-1 border border-slate-200 rounded text-right bg-white" /> : formatAccUsd(p.special_services)}
                          </td>
                        )}
                        <td className="py-1.5 px-1.5 text-right">
                          {!isFinance ? (
                            <input type="number" step="0.01" value={p.port_expenses} onChange={(e) => { const n = [...editPaxList]; n[idx] = { ...p, port_expenses: e.target.value }; setEditPaxList(n); }} className="w-16 px-1 py-1 border border-slate-200 rounded text-right bg-white" />
                          ) : formatAccUsd(p.port_expenses)}
                        </td>
                        <td className="py-1.5 px-1.5 text-right">
                          {!isFinance ? (
                            <input type="number" step="0.01" value={p.govt_taxes} onChange={(e) => { const n = [...editPaxList]; n[idx] = { ...p, govt_taxes: e.target.value }; setEditPaxList(n); }} className="w-16 px-1 py-1 border border-slate-200 rounded text-right bg-white" />
                          ) : formatAccUsd(p.govt_taxes)}
                        </td>
                        <td className="py-2 px-2 text-right font-bold bg-sky-50/70 text-navy-900">{formatAccUsd(live.total_due)}</td>
                        {showDep && (
                          <td className="py-1.5 px-1.5 text-right text-emerald-700">
                            {!isFinance ? (
                              <input type="number" step="0.01" value={p.dep_fcd} onChange={(e) => { const n = [...editPaxList]; n[idx] = { ...p, dep_fcd: e.target.value }; setEditPaxList(n); }} className="w-16 px-1 py-1 border border-slate-200 rounded text-right bg-white" />
                            ) : formatAccUsd(live.dep_neg)}
                          </td>
                        )}
                        {showFull && (
                          <td className="py-1.5 px-1.5 text-right text-emerald-700">
                            {!isFinance ? (
                              <input type="number" step="0.01" value={p.full_paid} onChange={(e) => { const n = [...editPaxList]; n[idx] = { ...p, full_paid: e.target.value }; setEditPaxList(n); }} className="w-16 px-1 py-1 border border-slate-200 rounded text-right bg-white" />
                            ) : formatAccUsd(live.full_neg)}
                          </td>
                        )}
                        <td className={`py-2 px-2 text-right font-bold ${live.balance_due < 0 ? 'text-emerald-700' : 'text-rose-600'}`}>{formatAccUsd(live.balance_due)}</td>
                        <td className="py-2 px-2 text-right text-indigo-700 font-medium">{live.obc > 0 ? formatAccUsd(live.obc) : '—'}</td>
                        <td className="py-2 px-2 text-right text-slate-600">{formatAccUsd(live.comm_fare)}</td>
                        <td className="py-2 px-2 text-right text-slate-600">{formatAccUsd(live.ttl_rmt_to_pcla)}</td>
                        <td className="py-2 px-2 text-right font-bold text-emerald-700">{formatAccUsd(live.gsa_rev)}</td>
                        <td className="py-2 px-2 text-right font-bold text-amber-800">{formatPhpRaw(gsaPhpRow)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-navy-900 text-white font-bold text-[11px]">
                    <td className="py-2.5 px-2 sticky left-0 bg-navy-900 z-10">TOTALS ({editPaxList.length} Pax)</td>
                    <td className="py-2.5 px-2 text-right">{formatAccUsd(sumCruise)}</td>
                    {showColI && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumAdjI)}</td>}
                    <td className="py-2.5 px-2 text-right">{formatAccUsd(sumNewFare)}</td>
                    <td className="py-2.5 px-2 text-right">{bAgentComm === '' ? '15' : bAgentComm}%</td>
                    <td className="py-2.5 px-2 text-right text-amber-300">{formatAccUsd(sumLessAgt)}</td>
                    <td className="py-2.5 px-2 text-right">{formatAccUsd(sumNetCruise)}</td>
                    {showCfw && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumCfw)}</td>}
                    {showTrfs && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumTrfs)}</td>}
                    {showPckgs && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumPckgs)}</td>}
                    {showFlight && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumFlight)}</td>}
                    {showAir && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumAir)}</td>}
                    {showSpecial && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumSpecial)}</td>}
                    <td className="py-2.5 px-2 text-right">{formatAccUsd(sumPort)}</td>
                    <td className="py-2.5 px-2 text-right">{formatAccUsd(sumTaxes)}</td>
                    <td className="py-2.5 px-2 text-right bg-sky-800">{formatAccUsd(liveTotalDue)}</td>
                    {showDep && <td className="py-2.5 px-2 text-right text-emerald-300">{formatAccUsd(sumDep)}</td>}
                    {showFull && <td className="py-2.5 px-2 text-right text-emerald-300">{formatAccUsd(sumFull)}</td>}
                    <td className="py-2.5 px-2 text-right text-amber-200">{formatAccUsd(liveBalance)}</td>
                    <td className="py-2.5 px-2 text-right text-indigo-200">{formatAccUsd(liveObc)}</td>
                    <td className="py-2.5 px-2 text-right">{formatAccUsd(liveCommFare)}</td>
                    <td className="py-2.5 px-2 text-right">{formatAccUsd(liveRmt)}</td>
                    <td className="py-2.5 px-2 text-right text-emerald-300">{formatAccUsd(liveGsa)}</td>
                    <td className="py-2.5 px-2 text-right text-amber-300">{formatPhpRaw(liveGsaPhp)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </form>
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

  // ==================== MANAGE BOOKING LIST TABLE (No Cabin, No Visa Ready) ====================
  return (
    <div className="animate-fade-in space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-navy-900">
            Manage Booking &amp; Confirmations
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {bookings.length} reservations · Click any blue <strong>Booking</strong> number to open Detail &amp; Multi-Passenger Edit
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
                setParsedPreview(null);
                setNbFile(null);
                setUploadOpen(true);
              }}
              className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-sm cursor-pointer"
            >
              + Upload Confirmation PDF
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-card flex flex-wrap gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search booking code, passenger, voyage..."
          className="flex-1 min-w-[200px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none"
        />
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
        >
          <option value="all">All Sources</option>
          <option value="Direct">Direct</option>
          <option value="Lead">Lead</option>
          <option value="Agent">Agent</option>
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
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="py-3 px-3 w-8"></th>
                <th className="py-3 px-3">Booking</th>
                <th className="py-3 px-3">Handling Agent / Sheet</th>
                <th className="py-3 px-3">Voyage / Ship</th>
                <th className="py-3 px-3">Passengers</th>
                <th className="py-3 px-3">Promo / Comm</th>
                <th className="py-3 px-3 text-right">Due / Bal</th>
                <th className="py-3 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((b) => (
                <tr
                  key={b.code}
                  className={`hover:bg-slate-50/80 ${
                    b.cancelled ? 'opacity-65 bg-slate-50' : ''
                  }`}
                >
                  <td className="py-3 px-3">
                    <input
                      type="checkbox"
                      checked={selectedCodes.includes(b.code)}
                      onChange={() => toggleSelectCode(b.code)}
                      className="cursor-pointer"
                    />
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <button
                      onClick={() => openManageDetail(b)}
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
                        onClick={() => openProtectedFile(b.confirmation_pdf_url, (msg) => onShowToast(msg, 'error'))}
                        className="block text-[10px] font-medium text-emerald-600 hover:underline cursor-pointer"
                      >
                        Uploaded PDF ↗
                      </button>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <button
                      onClick={() => onOpenSheet(b.sheet_id)}
                      className="font-medium text-navy-900 hover:text-sky-700 text-left cursor-pointer"
                    >
                      {b.sheet_name}
                    </button>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-mono font-bold text-navy-900">{b.voyage} · {b.sailing}</div>
                    <div className="text-[11px] text-slate-500">{b.ship}</div>
                  </td>
                  <td className="py-3 px-3 text-slate-600 max-w-[240px]">
                    <div>{b.passengers}</div>
                    <div className="text-[10px] text-slate-400">{b.pax} guest(s)</div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-semibold text-navy-900">{b.agent_comm_pct}% Comm</div>
                    <div className="text-[10px] text-emerald-700">
                      {b.promo_code ? `${b.promo_code}${b.promo_discount_value > 0 ? ` (${b.promo_discount_type === 'percent' ? `${b.promo_discount_value}%` : `$${b.promo_discount_value}`})` : ''}` : 'Standard'}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    <div className="font-bold text-navy-900">{formatUsd(b.balance)}</div>
                    <div className="text-[10px] text-slate-400">of {formatUsd(b.total_due)}</div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <StatusBadge status={b.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Upload Confirmation PDF Modal */}
      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} maxWidth="max-w-xl">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-display font-bold text-base text-navy-900">
            Upload Princess Ticket / Confirmation PDF
          </h3>
          <button onClick={() => setUploadOpen(false)} className="text-slate-400 cursor-pointer">✕</button>
        </div>
        <div className="p-5 space-y-4 text-xs">
          <div className="border-2 border-dashed border-sky-300 bg-sky-50/40 rounded-2xl p-4 space-y-3">
            <div>
              <div className="font-bold text-sm text-navy-900">
                Select Princess Booking Confirmation PDF
              </div>
              <div className="text-slate-500 mt-0.5">
                Automatically extracts Booking Code, Agent/Sheet, Voyage, Ship, Cabin, Passengers, Fares, NCF &amp; Payment Received.
              </div>
            </div>
            <input
              type="file"
              accept=".pdf"
              onChange={handleFileChange}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
            />
            {nbFile && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-emerald-700 font-semibold">
                  Extracted: {parsedPreview?.code || nbCode} · {parsedPreview?.voyage} · {parsedPreview?.pax} Pax · {formatUsd(parsedPreview?.total_due || nbDue)}
                </span>
                <button
                  type="button"
                  disabled={autoImporting}
                  onClick={() => handleOneClickPdfAutoCreate(nbFile)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {autoImporting ? 'Importing...' : 'Auto-Create Booking & Edit →'}
                </button>
              </div>
            )}
          </div>

          <form onSubmit={handleCreateBooking} className="space-y-3">
            <div className="text-[11px] font-bold uppercase text-slate-400">
              Or Review / Create Manually
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Booking Code</label>
                <input required value={nbCode} onChange={(e) => setNbCode(e.target.value)} placeholder="e.g. ML5N6J" className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Source</label>
                <select value={nbSource} onChange={(e) => setNbSource(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                  <option value="Agent">Agent</option>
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
                <label className="block font-semibold mb-1">Cabin</label>
                <input required value={nbCabin} onChange={(e) => setNbCabin(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Agent Comm % (K6)</label>
                <input type="number" step="0.25" value={nbAgentComm} onChange={(e) => setNbAgentComm(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-semibold text-amber-800 mb-1">NCF ($ / Pax, R)</label>
                <input type="number" step="0.01" min="0" value={nbNcf} onChange={(e) => setNbNcf(e.target.value)} className="w-full px-3 py-2 border border-amber-200 rounded-xl bg-amber-50/40" />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Passengers (semicolon-separated)</label>
              <input required value={nbPass} onChange={(e) => setNbPass(e.target.value)} placeholder="DOE, JOHN MR; DOE, JANE MS; DOE, KID" className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div className="grid grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold mb-1">Pax</label>
                <input type="number" min="1" required value={nbPax} onChange={(e) => setNbPax(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Total Fare ($)</label>
                <input type="number" step="0.01" required value={nbDue} onChange={(e) => setNbDue(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Paid ($)</label>
                <input type="number" step="0.01" value={nbReceived} onChange={(e) => setNbReceived(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Promo Code</label>
                <input value={nbPromoCode} onChange={(e) => setNbPromoCode(e.target.value)} placeholder="e.g. NLW" className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Promo Discount Type</label>
                <select value={nbPromoType} onChange={(e) => setNbPromoType(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                  <option value="amount">$ USD Off / Pax</option>
                  <option value="percent">% Off Cruise Rate</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Promo Discount Value</label>
                <input type="number" step="0.01" min="0" value={nbPromoVal} onChange={(e) => setNbPromoVal(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Promo Terms</label>
                <input value={nbPromoTerms} onChange={(e) => setNbPromoTerms(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setUploadOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-navy-900 text-white font-semibold cursor-pointer">Create &amp; Edit Booking</button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}
