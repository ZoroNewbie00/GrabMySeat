export function ScreenCurve({ label = "ALL EYES THIS WAY" }) {
  return (
    <div className="px-2 pt-2" role="presentation">
      <p className="pb-2 text-center text-meta uppercase tracking-[0.2em] text-inkSubtle">{label}</p>
      <div className="gms-screen-arch">
        <span className="gms-screen-glow" />
      </div>
    </div>
  )
}

export default ScreenCurve