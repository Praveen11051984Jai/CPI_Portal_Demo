export default function ToastContainer({ toasts }) {
  const styles = {
    success: 'bg-navy-900 text-white border-emerald-400',
    error: 'bg-rose-600 text-white border-rose-300',
    info: 'bg-slate-800 text-white border-sky-400',
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl border-l-4 text-xs sm:text-sm font-medium animate-fade-in ${
            styles[t.type] || styles.success
          }`}
        >
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}
