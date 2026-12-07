import { useState } from 'react';
import api from '../api/client';
import Drawer from '../components/Drawer';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { formatPhpRaw } from '../utils/format';

export default function HrPage({
  hrSubTab,
  setHrSubTab,
  employees,
  leaves,
  onboarding,
  selectedEmpId,
  setSelectedEmpId,
  onRefresh,
  onShowToast,
}) {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [addEmpOpen, setAddEmpOpen] = useState(false);
  const [applyLeaveOpen, setApplyLeaveOpen] = useState(false);
  const [payslipEmp, setPayslipEmp] = useState(null);

  // Add employee state
  const [neName, setNeName] = useState('');
  const [neRole, setNeRole] = useState('');
  const [neDept, setNeDept] = useState('Booking & Sales');
  const [neEmail, setNeEmail] = useState('');
  const [neSal, setNeSal] = useState(45000);

  // Apply leave state
  const [lvEmp, setLvEmp] = useState(employees[0]?.id || '');
  const [lvType, setLvType] = useState('Annual');
  const [lvDays, setLvDays] = useState(1);
  const [lvDates, setLvDates] = useState('');
  const [lvReason, setLvReason] = useState('');

  const tabs = [
    { id: 'directory', label: 'Employee Directory' },
    { id: 'attendance', label: 'Attendance & Leave' },
    { id: 'payroll', label: 'Payroll & Commissions' },
    { id: 'policies', label: 'HR Policies & Onboarding' },
  ];

  const activeToday = employees.filter(
    (e) => e.attendance === 'Present' || e.attendance === 'Remote'
  ).length;
  const onLeave = employees.filter((e) => e.attendance === 'On Leave').length;
  const monthlyPayrollPhp = employees.reduce(
    (s, e) => s + (e.base_salary_php + e.comm_php - e.deductions_php),
    0
  );
  const depts = [
    'Executive',
    'Booking & Sales',
    'Reservations',
    'Finance',
    'HR & Admin',
  ];

  const filteredEmps = employees.filter((e) => {
    if (deptFilter !== 'all' && e.dept !== deptFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        e.name.toLowerCase().includes(q) ||
        e.role.toLowerCase().includes(q) ||
        e.dept.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const selectedEmp = employees.find((e) => e.id === selectedEmpId) || null;

  const handleAddEmployee = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/hr/employees', {
        name: neName,
        role: neRole,
        dept: neDept,
        email: neEmail,
        base_salary_php: Number(neSal),
      });
      setAddEmpOpen(false);
      setNeName('');
      setNeRole('');
      setNeEmail('');
      onShowToast(`${neName} added to directory`);
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to add employee', 'error');
    }
  };

  const handleCycleAttendance = async (empId) => {
    try {
      await api.post(`/api/hr/employees/${empId}/cycle-attendance`);
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to update attendance', 'error');
    }
  };

  const handleDecideLeave = async (leaveId, decision) => {
    try {
      await api.post(`/api/hr/leaves/${leaveId}/decide`, { decision });
      onShowToast(`Leave request ${decision.toLowerCase()}`);
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to process leave', 'error');
    }
  };

  const handleApplyLeave = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/hr/leaves', {
        emp_id: lvEmp || employees[0]?.id,
        type: lvType,
        days: Number(lvDays),
        dates: lvDates,
        reason: lvReason,
      });
      setApplyLeaveOpen(false);
      setLvDates('');
      setLvReason('');
      onShowToast('Leave request submitted');
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to apply leave', 'error');
    }
  };

  const handleRunPayrollAll = async () => {
    try {
      await api.post('/api/hr/payroll/run');
      onShowToast('Payroll processed — all employees marked Paid!');
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to run payroll', 'error');
    }
  };

  const handleToggleOnboarding = async (itemId) => {
    try {
      await api.patch(`/api/hr/onboarding/${itemId}/toggle`);
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to toggle item', 'error');
    }
  };

  const downloadPayslip = (emp) => {
    const net = emp.base_salary_php + emp.comm_php - emp.deductions_php;
    const txt = `CRUISE PROFESSIONALS, INC — PAYSLIP (DEC 2026)\nEmployee: ${emp.name}\nDepartment: ${emp.dept}\nBase Salary: ${formatPhpRaw(emp.base_salary_php)}\nCommissions: +${formatPhpRaw(emp.comm_php)}\nDeductions: -${formatPhpRaw(emp.deductions_php)}\nNET PAY: ${formatPhpRaw(net)}\n`;
    const blob = new Blob([txt], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Payslip_${emp.id}.txt`;
    a.click();
    setPayslipEmp(null);
    onShowToast('Payslip downloaded');
  };

  return (
    <div className="animate-fade-in space-y-5">
      <div>
        <h1 className="text-2xl font-display font-bold text-navy-900">
          Employees &amp; HR
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Manage CPI staff directory, daily attendance, leave approvals, PHP payroll &amp; onboarding
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setHrSubTab(t.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              hrSubTab === t.id
                ? 'bg-navy-900 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {hrSubTab === 'directory' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card">
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Total Staff
              </div>
              <div className="text-2xl font-display font-extrabold text-navy-900 mt-1">
                {employees.length}
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card">
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Active Today
              </div>
              <div className="text-2xl font-display font-extrabold text-emerald-600 mt-1">
                {activeToday}
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card">
              <div className="text-xs font-semibold text-slate-500 uppercase">
                On Leave
              </div>
              <div className="text-2xl font-display font-extrabold text-amber-600 mt-1">
                {onLeave}
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card">
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Monthly Payroll (Net)
              </div>
              <div className="text-2xl font-display font-extrabold text-navy-900 mt-1">
                {formatPhpRaw(monthlyPayrollPhp)}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-card flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2 flex-1">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search staff name, role..."
                className="flex-1 min-w-[180px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none"
              />
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
              >
                <option value="all">All Departments</option>
                {depts.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </div>
            <button
              onClick={() => setAddEmpOpen(true)}
              className="px-4 py-2 bg-navy-900 hover:bg-navy-800 text-white rounded-xl text-xs font-semibold cursor-pointer"
            >
              + Add Employee
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredEmps.map((e) => {
              const initials = e.name
                .split(' ')
                .map((w) => w[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();
              return (
                <div
                  key={e.id}
                  className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card hover:shadow-card-hover transition flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-navy-900 to-sky-600 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                        {initials}
                      </div>
                      <div>
                        <div className="font-bold text-sm text-navy-900">
                          {e.name}
                        </div>
                        <div className="text-xs text-slate-500">{e.role}</div>
                        <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-semibold text-slate-600">
                          {e.dept}
                        </span>
                      </div>
                    </div>
                    <StatusBadge status={e.status} />
                  </div>
                  <div className="text-xs text-slate-600 space-y-1 border-t border-slate-100 pt-3">
                    <div>
                      {e.email} · {e.phone}
                    </div>
                    <div className="flex justify-between">
                      <span>Joined: {e.join_date}</span>
                      <strong className="text-navy-900">
                        {formatPhpRaw(e.base_salary_php)}/mo
                      </strong>
                    </div>
                  </div>
                  <button
                    onClick={() => setSelectedEmpId(e.id)}
                    className="w-full py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-navy-900 cursor-pointer"
                  >
                    View Profile
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {hrSubTab === 'attendance' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-sm text-navy-900">
                  Today's Attendance (Dec 06, 2026)
                </h2>
                <p className="text-xs text-slate-500">
                  Click status pill to cycle Present / Remote / On Leave
                </p>
              </div>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {employees.map((e) => (
                <div
                  key={e.id}
                  className="p-3.5 flex items-center justify-between hover:bg-slate-50"
                >
                  <div>
                    <div className="font-bold text-navy-900">{e.name}</div>
                    <div className="text-slate-500">
                      {e.dept} · Check-in: {e.check_in}
                    </div>
                  </div>
                  <button
                    onClick={() => handleCycleAttendance(e.id)}
                    className="cursor-pointer"
                  >
                    <StatusBadge status={e.attendance} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display font-bold text-sm text-navy-900">
                Leave Requests
              </h2>
              <button
                onClick={() => {
                  setLvEmp(employees[0]?.id || '');
                  setApplyLeaveOpen(true);
                }}
                className="px-3 py-1.5 bg-navy-900 text-white rounded-xl text-xs font-semibold cursor-pointer"
              >
                + Apply Leave
              </button>
            </div>
            <div className="divide-y divide-slate-100 text-xs flex-1">
              {leaves.map((l) => (
                <div
                  key={l.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-navy-900">
                      {l.emp_name}{' '}
                      <span className="font-normal text-slate-500">
                        · {l.type} ({l.days}d)
                      </span>
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      {l.dates} — "{l.reason}"
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {l.status === 'Pending' ? (
                      <>
                        <button
                          onClick={() => handleDecideLeave(l.id, 'Approved')}
                          className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg font-semibold cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => handleDecideLeave(l.id, 'Rejected')}
                          className="px-2.5 py-1 bg-rose-50 text-rose-600 border border-rose-200 rounded-lg font-semibold cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    ) : (
                      <StatusBadge status={l.status} />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {hrSubTab === 'payroll' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-slate-600">
              Payroll Cycle: <strong>December 2026 (PHP)</strong>
            </div>
            <button
              onClick={handleRunPayrollAll}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
            >
              Run Payroll / Mark All Paid
            </button>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Dept</th>
                  <th className="py-3 px-4 text-right">Base Salary</th>
                  <th className="py-3 px-4 text-right">Commission</th>
                  <th className="py-3 px-4 text-right">Deductions</th>
                  <th className="py-3 px-4 text-right">Net Pay (PHP)</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Payslip</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((e) => {
                  const net = e.base_salary_php + e.comm_php - e.deductions_php;
                  return (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-bold text-navy-900">
                        {e.name}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{e.dept}</td>
                      <td className="py-3 px-4 text-right">
                        {formatPhpRaw(e.base_salary_php)}
                      </td>
                      <td className="py-3 px-4 text-right text-emerald-600 font-medium">
                        {formatPhpRaw(e.comm_php)}
                      </td>
                      <td className="py-3 px-4 text-right text-rose-600">
                        -{formatPhpRaw(e.deductions_php)}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-navy-900">
                        {formatPhpRaw(net)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={e.payroll_status} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => setPayslipEmp(e)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                        >
                          View Payslip
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {hrSubTab === 'policies' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs sm:text-sm">
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-3">
            <h2 className="font-display font-bold text-base text-navy-900">
              New-Hire Onboarding Checklist
            </h2>
            <div className="space-y-2">
              {onboarding.map((item) => (
                <label
                  key={item.id}
                  className="flex items-center gap-3 p-3 rounded-xl border border-slate-200/80 hover:bg-slate-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={() => handleToggleOnboarding(item.id)}
                    className="rounded text-sky-600"
                  />
                  <span
                    className={
                      item.done
                        ? 'line-through text-slate-400'
                        : 'text-slate-800 font-medium'
                    }
                  >
                    {item.title}
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-3">
            <h2 className="font-display font-bold text-base text-navy-900">
              Company HR Policies
            </h2>
            <details
              open
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80"
            >
              <summary className="font-bold text-navy-900 cursor-pointer">
                Leave Policy (Annual, Sick &amp; Emergency)
              </summary>
              <p className="text-xs text-slate-600 mt-2">
                Regular staff receive 15 Annual Leave days and 10 Sick Leave days per calendar year. Requests require HR or Department Head approval.
              </p>
            </details>
            <details className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <summary className="font-bold text-navy-900 cursor-pointer">
                Sales &amp; Booking Commission Structure
              </summary>
              <p className="text-xs text-slate-600 mt-2">
                Booking &amp; Sales consultants earn tiered commissions on fully settled Princess Cruises bookings, disbursed with monthly PHP payroll.
              </p>
            </details>
            <details className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <summary className="font-bold text-navy-900 cursor-pointer">
                Data Privacy &amp; 90-Day Retention Compliance
              </summary>
              <p className="text-xs text-slate-600 mt-2">
                All staff must adhere to CPI's 90-day post-sailing passenger personal data purge policy and 10-year financial record retention standard.
              </p>
            </details>
          </div>
        </div>
      )}

      {/* Employee Profile Drawer */}
      <Drawer open={Boolean(selectedEmp)} onClose={() => setSelectedEmpId(null)}>
        {selectedEmp && (
          <div className="flex flex-col h-full">
            <div className="p-5 bg-navy-900 text-white flex items-start justify-between">
              <div>
                <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 text-[11px] font-bold">
                  {selectedEmp.id} · {selectedEmp.dept}
                </span>
                <h2 className="text-lg font-display font-bold mt-1.5">
                  {selectedEmp.name}
                </h2>
                <p className="text-xs text-slate-300">{selectedEmp.role}</p>
              </div>
              <button
                onClick={() => setSelectedEmpId(null)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs flex-1 overflow-y-auto">
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Email</span>
                  <strong>{selectedEmp.email}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Phone</span>
                  <strong>{selectedEmp.phone}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Join Date</span>
                  <strong>{selectedEmp.join_date}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Today's Attendance</span>
                  <StatusBadge status={selectedEmp.attendance} />
                </div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2">
                <h3 className="font-bold uppercase text-slate-500">
                  Compensation Summary (PHP)
                </h3>
                <div className="flex justify-between">
                  <span>Base Salary</span>
                  <strong>{formatPhpRaw(selectedEmp.base_salary_php)}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Sales / Booking Commission</span>
                  <strong className="text-emerald-600">
                    + {formatPhpRaw(selectedEmp.comm_php)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>Deductions (Tax/SSS/PhilHealth)</span>
                  <strong className="text-rose-600">
                    - {formatPhpRaw(selectedEmp.deductions_php)}
                  </strong>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-100 text-sm">
                  <strong>Net Monthly Pay</strong>
                  <strong className="text-navy-900">
                    {formatPhpRaw(
                      selectedEmp.base_salary_php +
                        selectedEmp.comm_php -
                        selectedEmp.deductions_php
                    )}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Add Employee Modal */}
      <Modal open={addEmpOpen} onClose={() => setAddEmpOpen(false)}>
        <div className="p-5 border-b border-slate-100 flex justify-between">
          <h3 className="font-display font-bold text-base">Add New Employee</h3>
          <button
            onClick={() => setAddEmpOpen(false)}
            className="cursor-pointer"
          >
            ✕
          </button>
        </div>
        <form onSubmit={handleAddEmployee} className="p-5 space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Full Name</label>
            <input
              required
              value={neName}
              onChange={(e) => setNeName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Role / Title</label>
              <input
                required
                value={neRole}
                onChange={(e) => setNeRole(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Department</label>
              <select
                value={neDept}
                onChange={(e) => setNeDept(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                <option>Booking &amp; Sales</option>
                <option>Reservations</option>
                <option>Finance</option>
                <option>HR &amp; Admin</option>
                <option>Executive</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Email</label>
              <input
                type="email"
                required
                value={neEmail}
                onChange={(e) => setNeEmail(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">
                Base Salary (PHP)
              </label>
              <input
                type="number"
                required
                value={neSal}
                onChange={(e) => setNeSal(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddEmpOpen(false)}
              className="px-4 py-2 border rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-navy-900 text-white rounded-xl font-semibold cursor-pointer"
            >
              Add Employee
            </button>
          </div>
        </form>
      </Modal>

      {/* Apply Leave Modal */}
      <Modal open={applyLeaveOpen} onClose={() => setApplyLeaveOpen(false)}>
        <div className="p-5 border-b border-slate-100 flex justify-between">
          <h3 className="font-display font-bold text-base">Apply for Leave</h3>
          <button
            onClick={() => setApplyLeaveOpen(false)}
            className="cursor-pointer"
          >
            ✕
          </button>
        </div>
        <form onSubmit={handleApplyLeave} className="p-5 space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Employee</label>
            <select
              value={lvEmp}
              onChange={(e) => setLvEmp(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Leave Type</label>
              <select
                value={lvType}
                onChange={(e) => setLvType(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                <option>Annual</option>
                <option>Sick</option>
                <option>Emergency</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Days</label>
              <input
                type="number"
                min="1"
                required
                value={lvDays}
                onChange={(e) => setLvDays(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Dates</label>
            <input
              required
              value={lvDates}
              onChange={(e) => setLvDates(e.target.value)}
              placeholder="e.g. Dec 15 – Dec 16, 2026"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Reason</label>
            <input
              required
              value={lvReason}
              onChange={(e) => setLvReason(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setApplyLeaveOpen(false)}
              className="px-4 py-2 border rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-navy-900 text-white rounded-xl font-semibold cursor-pointer"
            >
              Submit Leave
            </button>
          </div>
        </form>
      </Modal>

      {/* Payslip Modal */}
      <Modal open={Boolean(payslipEmp)} onClose={() => setPayslipEmp(null)}>
        {payslipEmp && (
          <>
            <div className="p-5 bg-navy-900 text-white flex justify-between items-center">
              <div>
                <div className="text-xs text-amber-300 font-bold">
                  CRUISE PROFESSIONALS, INC
                </div>
                <h3 className="font-display font-bold text-base">
                  Payslip · December 2026
                </h3>
              </div>
              <button
                onClick={() => setPayslipEmp(null)}
                className="text-slate-300 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="flex justify-between">
                <span>
                  Employee: <strong>{payslipEmp.name}</strong>
                </span>
                <span>
                  Dept: <strong>{payslipEmp.dept}</strong>
                </span>
              </div>
              <div className="border-t border-slate-200 pt-3 space-y-2">
                <div className="flex justify-between">
                  <span>Basic Monthly Salary</span>
                  <span>{formatPhpRaw(payslipEmp.base_salary_php)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Booking &amp; Sales Commissions</span>
                  <span className="text-emerald-600">
                    + {formatPhpRaw(payslipEmp.comm_php)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Tax / SSS / PhilHealth / Pag-IBIG</span>
                  <span className="text-rose-600">
                    - {formatPhpRaw(payslipEmp.deductions_php)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-navy-900">
                  <span>NET PAY</span>
                  <span>
                    {formatPhpRaw(
                      payslipEmp.base_salary_php +
                        payslipEmp.comm_php -
                        payslipEmp.deductions_php
                    )}
                  </span>
                </div>
              </div>
              <div className="pt-3 flex justify-end">
                <button
                  onClick={() => downloadPayslip(payslipEmp)}
                  className="px-4 py-2 bg-navy-900 text-white rounded-xl font-semibold cursor-pointer"
                >
                  Download Payslip
                </button>
              </div>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
