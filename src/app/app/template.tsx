/** Re-keyed by Next.js on every section change, so each staff screen eases in instead of snapping. */
export default function StaffTemplate({ children }: { children: React.ReactNode }) {
  return <div className="animate-page">{children}</div>;
}
