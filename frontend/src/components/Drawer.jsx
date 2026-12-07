export default function Drawer({ open, onClose, children }) {
  if (!open) return null;

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 bg-navy-950/50 backdrop-blur-xs z-50 transition-opacity"
      />
      <div className="fixed inset-y-0 right-0 w-full max-w-2xl bg-white shadow-2xl z-50 flex flex-col animate-fade-in">
        {children}
      </div>
    </>
  );
}
