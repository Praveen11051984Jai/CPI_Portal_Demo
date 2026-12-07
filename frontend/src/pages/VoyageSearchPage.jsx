import { useEffect, useState } from 'react';
import api from '../api/client';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { formatUsd } from '../utils/format';

export default function VoyageSearchPage({ onShowToast }) {
  const [cabins, setCabins] = useState([]);
  const [search, setSearch] = useState('');
  const [shipFilter, setShipFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [minBerths, setMinBerths] = useState('');
  const [addOpen, setAddOpen] = useState(false);

  const [voyage, setVoyage] = useState('Y722');
  const [ship, setShip] = useState('Sky Princess');
  const [destination, setDestination] = useState('7 Days Europe - North Cape');
  const [sailingDate, setSailingDate] = useState('10 Jul 2027');
  const [cabinNumber, setCabinNumber] = useState('');
  const [category, setCategory] = useState('BALCONY BA');
  const [deck, setDeck] = useState('Middle');
  const [zone, setZone] = useState('Mid-Ship');
  const [maxBerths, setMaxBerths] = useState(2);
  const [baseFare, setBaseFare] = useState(2100);
  const [ncfUsd, setNcfUsd] = useState(203);
  const [taxesUsd, setTaxesUsd] = useState(132);

  const fetchCabins = async () => {
    try {
      const { data } = await api.get('/api/voyages/cabins', {
        params: {
          search: search || undefined,
          ship: shipFilter !== 'all' ? shipFilter : undefined,
          category: catFilter !== 'all' ? catFilter : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
          min_berths: minBerths ? Number(minBerths) : undefined,
        },
      });
      setCabins(data);
    } catch {
      onShowToast?.('Failed to load cabin inventory', 'error');
    }
  };

  useEffect(() => {
    fetchCabins();
  }, [search, shipFilter, catFilter, statusFilter, minBerths]);

  const ships = [...new Set(cabins.map((c) => c.ship))];
  const categories = [...new Set(cabins.map((c) => c.category))];

  const handleStatusChange = async (id, nextStatus) => {
    try {
      await api.patch(`/api/voyages/cabins/${id}/status`, { status: nextStatus });
      onShowToast?.(`Cabin status set to ${nextStatus}`);
      fetchCabins();
    } catch (err) {
      onShowToast?.(err.response?.data?.detail || 'Update failed', 'error');
    }
  };

  const handleAddCabin = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/voyages/cabins', {
        voyage: voyage.toUpperCase(),
        ship,
        destination,
        sailing_date: sailingDate,
        cabin_number: cabinNumber.toUpperCase(),
        category,
        deck,
        zone,
        max_berths: Number(maxBerths),
        base_fare_usd: Number(baseFare),
        ncf_usd: Number(ncfUsd),
        taxes_usd: Number(taxesUsd),
      });
      setAddOpen(false);
      setCabinNumber('');
      onShowToast?.('Voyage cabin added to inventory');
      fetchCabins();
    } catch (err) {
      onShowToast?.(err.response?.data?.detail || 'Failed to add cabin', 'error');
    }
  };

  return (
    <div className="animate-fade-in space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-navy-900">
            Voyage Availability &amp; Cabin Search
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Search sailings, stateroom availability, berths, base fares &amp; NCF for Booking/Reservation Team
          </p>
        </div>
        <button
          onClick={() => setAddOpen(true)}
          className="px-4 py-2.5 bg-navy-900 hover:bg-navy-800 text-white rounded-xl text-xs font-semibold cursor-pointer"
        >
          + Add Cabin Availability
        </button>
      </div>

      <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-card flex flex-wrap gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search voyage, destination, cabin #..."
          className="flex-1 min-w-[180px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none"
        />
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
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
        >
          <option value="all">All Statuses</option>
          <option value="Available">Available</option>
          <option value="Hold">Hold</option>
          <option value="Booked">Booked</option>
        </select>
        <input
          type="number"
          min="1"
          max="6"
          value={minBerths}
          onChange={(e) => setMinBerths(e.target.value)}
          placeholder="Min Berths"
          className="w-24 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
        />
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
              <th className="py-3 px-4">Voyage · Ship</th>
              <th className="py-3 px-4">Sailing &amp; Itinerary</th>
              <th className="py-3 px-4">Cabin · Category</th>
              <th className="py-3 px-3 text-center">Berths</th>
              <th className="py-3 px-4 text-right">Base Fare</th>
              <th className="py-3 px-4 text-right">NCF + Taxes</th>
              <th className="py-3 px-4 text-right">Est. Per Pax</th>
              <th className="py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {cabins.length === 0 ? (
              <tr>
                <td colSpan="8" className="py-10 text-center text-slate-400">
                  No matching cabins found.
                </td>
              </tr>
            ) : (
              cabins.map((c) => {
                const estTotal = c.base_fare_usd + c.ncf_usd + c.taxes_usd;
                return (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-mono font-bold text-sky-700">{c.voyage}</div>
                      <div className="text-xs text-slate-600">{c.ship}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-navy-900">{c.sailing_date}</div>
                      <div className="text-xs text-slate-500 max-w-xs truncate">{c.destination}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-navy-900">{c.cabin_number} · {c.category}</div>
                      <div className="text-[11px] text-slate-500">{c.deck} · {c.zone}</div>
                    </td>
                    <td className="py-3 px-3 text-center font-semibold">{c.max_berths}</td>
                    <td className="py-3 px-4 text-right">{formatUsd(c.base_fare_usd)}</td>
                    <td className="py-3 px-4 text-right text-slate-600">{formatUsd(c.ncf_usd + c.taxes_usd)}</td>
                    <td className="py-3 px-4 text-right font-bold text-navy-900">{formatUsd(estTotal)}</td>
                    <td className="py-3 px-4">
                      <select
                        value={c.status}
                        onChange={(e) => handleStatusChange(c.id, e.target.value)}
                        className="px-2 py-1 rounded-lg border border-slate-200 text-xs font-semibold bg-white cursor-pointer"
                      >
                        <option value="Available">Available</option>
                        <option value="Hold">Hold</option>
                        <option value="Booked">Booked</option>
                      </select>
                      <div className="mt-1">
                        <StatusBadge status={c.status === 'Available' ? 'Active' : c.status === 'Hold' ? 'Pending' : 'Cancelled'} />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)}>
        <div className="p-5 border-b border-slate-100 flex justify-between">
          <h3 className="font-display font-bold text-base text-navy-900">
            Add Voyage Cabin Inventory
          </h3>
          <button onClick={() => setAddOpen(false)} className="cursor-pointer">
            ✕
          </button>
        </div>
        <form onSubmit={handleAddCabin} className="p-5 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Voyage Code</label>
              <input required value={voyage} onChange={(e) => setVoyage(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Ship</label>
              <input required value={ship} onChange={(e) => setShip(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Sailing Date</label>
              <input required value={sailingDate} onChange={(e) => setSailingDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Destination</label>
              <input required value={destination} onChange={(e) => setDestination(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Cabin #</label>
              <input required value={cabinNumber} onChange={(e) => setCabinNumber(e.target.value)} placeholder="A410" className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Category</label>
              <input required value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Max Berths</label>
              <input type="number" min="1" max="6" value={maxBerths} onChange={(e) => setMaxBerths(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Base Fare ($)</label>
              <input type="number" value={baseFare} onChange={(e) => setBaseFare(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block font-semibold mb-1">NCF ($)</label>
              <input type="number" value={ncfUsd} onChange={(e) => setNcfUsd(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Taxes ($)</label>
              <input type="number" value={taxesUsd} onChange={(e) => setTaxesUsd(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className="px-4 py-2 border rounded-xl cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 bg-navy-900 text-white rounded-xl font-semibold cursor-pointer">Save Cabin</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
