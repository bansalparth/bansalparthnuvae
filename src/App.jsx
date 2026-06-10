import { useState } from 'react'
import logoWhite from './assets/nuvae-logo-white.svg'

const CREDITS_PER_DOLLAR = 10
const MODULES = [
  { id: 'eligibility',      label: 'Eligibility verification',        unit: 'checks',  creditMin: 1,  creditMax: 1,  weight: 4 },
  { id: 'expected_reimb',   label: 'Expected reimbursement analysis', unit: 'claims',  creditMin: 1,  creditMax: 1,  weight: 4 },
  { id: 'underpayment',     label: 'Underpayment detection',          unit: 'claims',  creditMin: 2,  creditMax: 2,  weight: 3.5 },
  { id: 'gov_rate',         label: 'Government rate analysis',        unit: 'claims',  creditMin: 3,  creditMax: 3,  weight: 2.8 },
  { id: 'contract_rate',    label: 'Contract rate analysis',          unit: 'claims',  creditMin: 5,  creditMax: 5,  weight: 3.2 },
  { id: 'std_appeal',       label: 'Standard appeal generation',      unit: 'appeals', creditMin: 10, creditMax: 10, weight: 1.5 },
  { id: 'clinical_appeal',  label: 'Complex clinical appeals',        unit: 'appeals', creditMin: 20, creditMax: 20, weight: 0.6 },
]

const PLANS = [
  {
    name: 'Community', beds: 'Up to 150 beds', price: '$50,000', priceNote: '/ year', featured: false,
    rows: [['Credits / month', '20,000'], ['Credits / year', '240,000'], ['Overage rate', '$0.10/cr'], ['Implementation', '$10,000']],
  },
  {
    name: 'Regional', beds: '150–400 beds', price: '$100,000', priceNote: '/ year', featured: true,
    rows: [['Credits / month', '75,000'], ['Credits / year', '900,000'], ['Overage rate', '$0.08/cr'], ['Implementation', '$20,000']],
  },
  {
    name: 'Enterprise', beds: '400+ beds / systems', price: '$250,000+', priceNote: '/ year', featured: false,
    rows: [['Credits / month', '250,000'], ['Credits / year', '3,000,000'], ['Overage rate', '$0.05/cr'], ['Implementation', '$35,000+']],
  },
]

const CREDIT_GUIDE = [
  ['Eligibility verification', 1, 'High-volume routine check per claim'],
  ['Expected reimbursement analysis', 1, 'Pre-adjudication validation'],
  ['Underpayment detection', 2, 'Post-adjudication variance flag'],
  ['Government rate analysis', 3, 'Medicare / Medicaid fee schedule check'],
  ['Contract rate analysis', 5, 'Payer-specific contract validation'],
  ['Standard appeal generation', 10, 'Automated denial appeal letter'],
  ['Complex clinical appeal', 20, 'Multi-document clinical justification'],
]

const ROI_ROWS = [
  ['Community', '$50,000', '$250K – $1M', '5x – 20x'],
  ['Regional', '$100,000', '$500K – $3M', '5x – 30x'],
  ['Enterprise', '$250,000+', '$2M – $10M+', '8x – 40x'],
]

const CASE_ROWS = [
  ['Eligibility verification', '4,000 checks', 1, '4,000', '5.3%'],
  ['Expected reimbursement analysis', '4,000 claims', 1, '4,000', '5.3%'],
  ['Underpayment detection', '3,500 claims', 2, '7,000', '9.3%'],
  ['Government rate analysis', '2,800 claims', 3, '8,400', '11.2%'],
  ['Contract rate analysis', '3,200 commercial', 5, '16,000', '21.3%'],
  ['Standard appeals', '1,500 appeals', 10, '15,000', '20.0%'],
  ['Complex clinical appeals', '600 appeals', 20, '12,000', '16.0%'],
]

const midpoint = (m) => (m.creditMin + m.creditMax) / 2
const moduleById = Object.fromEntries(MODULES.map((m) => [m.id, m]))
const fmt = (n) => Math.round(n).toLocaleString('en-US')

function sliderMax(mod, totalCredits) {
  return Math.max(0, Math.floor(totalCredits / midpoint(mod)))
}

function totalUsedCredits(active, quantity) {
  let sum = 0
  for (const id of Object.keys(active)) {
    if (active[id]) sum += (quantity[id] || 0) * midpoint(moduleById[id])
  }
  return sum
}

function distributeByWeight({ poolIds, freeBudget, totalCredits }) {
  const result = {}
  if (poolIds.length === 0 || freeBudget <= 0) {
    for (const oid of poolIds) result[oid] = 0
    return result
  }
  const frozen = new Set()
  let budget = freeBudget
  for (let pass = 0; pass < 4; pass++) {
    const remaining = poolIds.filter((oid) => !frozen.has(oid))
    if (remaining.length === 0) break
    const weightSum = remaining.reduce((acc, oid) => acc + moduleById[oid].weight, 0)
    let overflow = false
    for (const oid of remaining) {
      const m = moduleById[oid]
      const share = (m.weight / weightSum) * budget
      const units = Math.max(0, Math.floor(share / midpoint(m)))
      const max = sliderMax(m, totalCredits)
      if (units > max) {
        result[oid] = max
        budget -= max * midpoint(m)
        frozen.add(oid)
        overflow = true
      } else {
        result[oid] = units
      }
    }
    if (!overflow) break
  }
  for (const oid of poolIds) if (result[oid] === undefined) result[oid] = 0
  return result
}

function rebalance({ id, newQty, dollars, active, quantity, locked }) {
  const totalCredits = dollars * CREDITS_PER_DOLLAR
  const mid = midpoint(moduleById[id])
  const nextQuantity = { ...quantity }

  const lockedCredits = MODULES.reduce((acc, m) => {
    if (m.id === id) return acc
    if (!active[m.id] || !locked[m.id]) return acc
    return acc + (quantity[m.id] || 0) * midpoint(m)
  }, 0)

  const poolIds = MODULES
    .map((m) => m.id)
    .filter((oid) => oid !== id && active[oid] && !locked[oid])

  const capSelf = () => {
    const room = totalCredits - lockedCredits
    return Math.max(0, Math.floor(room / mid))
  }

  if (poolIds.length === 0) {
    const fits = newQty * mid + lockedCredits <= totalCredits
    nextQuantity[id] = fits ? newQty : capSelf()
    return nextQuantity
  }

  let budgetForPool = totalCredits - lockedCredits - newQty * mid

  if (budgetForPool < 0) {
    nextQuantity[id] = capSelf()
    for (const oid of poolIds) nextQuantity[oid] = 0
    return nextQuantity
  }

  nextQuantity[id] = newQty

  const baseSum = poolIds.reduce(
    (acc, oid) => acc + (quantity[oid] || 0) * midpoint(moduleById[oid]),
    0,
  )

  if (baseSum <= 0) {
    const dist = distributeByWeight({ poolIds, freeBudget: budgetForPool, totalCredits })
    for (const oid of poolIds) nextQuantity[oid] = dist[oid] ?? 0
    return nextQuantity
  }

  const frozen = new Set()
  for (let pass = 0; pass < 4; pass++) {
    const remaining = poolIds.filter((oid) => !frozen.has(oid))
    if (remaining.length === 0) break

    const liveBase = remaining.reduce(
      (acc, oid) => acc + (quantity[oid] || 0) * midpoint(moduleById[oid]),
      0,
    )
    const weightSum = remaining.reduce((acc, oid) => acc + moduleById[oid].weight, 0)
    let newOverflow = false
    for (const oid of remaining) {
      const m = moduleById[oid]
      const oldCredits = (quantity[oid] || 0) * midpoint(m)
      const share =
        liveBase > 0
          ? (oldCredits / liveBase) * budgetForPool
          : (m.weight / weightSum) * budgetForPool
      const units = Math.max(0, Math.floor(share / midpoint(m)))
      const max = sliderMax(m, totalCredits)
      if (units > max) {
        nextQuantity[oid] = max
        budgetForPool -= max * midpoint(m)
        frozen.add(oid)
        newOverflow = true
      } else {
        nextQuantity[oid] = units
      }
    }
    if (!newOverflow) break
  }

  return nextQuantity
}

function reshapeAfterToggle({ dollars, active, quantity, locked }) {
  const totalCredits = dollars * CREDITS_PER_DOLLAR
  const lockedCredits = MODULES.reduce((acc, m) => {
    if (!active[m.id] || !locked[m.id]) return acc
    return acc + (quantity[m.id] || 0) * midpoint(m)
  }, 0)
  const freeBudget = Math.max(0, totalCredits - lockedCredits)
  const poolIds = MODULES
    .filter((m) => active[m.id] && !locked[m.id])
    .map((m) => m.id)

  const next = { ...quantity }
  for (const m of MODULES) {
    if (!active[m.id]) next[m.id] = 0
  }
  const dist = distributeByWeight({ poolIds, freeBudget, totalCredits })
  for (const oid of poolIds) next[oid] = dist[oid] ?? 0
  return next
}

function computeOverBudget({ active, quantity, locked, dollars }) {
  const totalCredits = dollars * CREDITS_PER_DOLLAR
  const used = totalUsedCredits(active, quantity)
  const result = {}
  if (used <= totalCredits) return result
  const allLocked = MODULES.every((m) => !active[m.id] || locked[m.id])
  if (!allLocked) return result
  const activeIds = MODULES.filter((m) => active[m.id]).map((m) => m.id)
  const fairShare = totalCredits / activeIds.length
  for (const oid of activeIds) {
    const c = (quantity[oid] || 0) * midpoint(moduleById[oid])
    if (c > fairShare) result[oid] = true
  }
  return result
}

function LockIcon({ locked }) {
  return locked ? (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 9.9-1" />
    </svg>
  )
}

function FeatureCheck({ children }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-zinc-300">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4e7af7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" opacity="0.45" />
        <path d="m8.5 12.5 2.5 2.5 4.5-5.5" stroke="#8aa6f9" />
      </svg>
      {children}
    </span>
  )
}

function SectionHeading({ eyebrow, title, children }) {
  return (
    <div className="mb-8">
      <div className="nv-eyebrow mb-3">{eyebrow}</div>
      <h2 className="text-3xl font-extrabold tracking-tight leading-tight">{title}</h2>
      {children && (
        <p className="text-[15px] text-zinc-400 mt-3 max-w-2xl leading-relaxed">{children}</p>
      )}
    </div>
  )
}

function Hero() {
  return (
    <header className="pt-20 pb-20">
      <img src={logoWhite} alt="Nuvae" className="h-8 mb-12" />
      <div className="nv-eyebrow mb-4">AI-powered revenue integrity platform</div>
      <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.04] max-w-3xl">
        Recover more <span className="nv-grad-text">revenue</span>. Reduce denials. Maximize reimbursement.
      </h1>
      <p className="font-mono text-sm text-zinc-400 mt-6 tracking-wide uppercase">
        One platform. Flexible credits. Measurable ROI.
      </p>
      <p className="text-[15px] text-zinc-400 mt-4 max-w-2xl leading-relaxed">
        Nuvae gives every hospital a single subscription covering the full revenue integrity lifecycle.
      </p>
      <div className="flex flex-wrap gap-x-8 gap-y-3 mt-8">
        <FeatureCheck>Identify underpayments</FeatureCheck>
        <FeatureCheck>Automate appeals</FeatureCheck>
        <FeatureCheck>Validate contracts</FeatureCheck>
        <FeatureCheck>Improve denial management</FeatureCheck>
      </div>
    </header>
  )
}

function Plans() {
  return (
    <section className="py-16">
      <SectionHeading eyebrow="Subscription plans" title="Tiered to fit your system.">
        All plans include complete platform access, tiered to best fit your healthcare system's bed capacity.
      </SectionHeading>
      <div className="grid sm:grid-cols-3 gap-4">
        {PLANS.map((p) => (
          <div key={p.name} className={`${p.featured ? 'nv-card-featured' : 'nv-card'} p-6 flex flex-col`}>
            <div className="flex items-center justify-between mb-1">
              <div className="text-lg font-semibold">{p.name}</div>
              {p.featured && <span className="nv-badge">Most popular</span>}
            </div>
            <div className="text-xs text-zinc-500 mb-5">{p.beds}</div>
            <div className="mb-6">
              <span className="font-mono text-3xl font-semibold tracking-tight">{p.price}</span>
              <span className="text-sm text-zinc-500 ml-1.5">{p.priceNote}</span>
            </div>
            <dl className="space-y-3 mt-auto">
              {p.rows.map(([k, v]) => (
                <div key={k} className="flex justify-between text-sm border-t border-zinc-800 pt-3">
                  <dt className="text-zinc-500">{k}</dt>
                  <dd className="font-mono text-zinc-100 tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </section>
  )
}

function CreditGuide() {
  return (
    <section className="py-16">
      <SectionHeading eyebrow="Credit consumption guide" title="One pool of credits. Every module.">
        Nuvae's flexible credit model lets your institution deploy resources dynamically across modules based on your hospital's immediate priorities. Unused credits roll over automatically for 90 days.
      </SectionHeading>
      <div className="nv-card overflow-x-auto">
        <table className="nv-table">
          <thead>
            <tr>
              <th>Activity</th>
              <th style={{ textAlign: 'center' }}>Credits</th>
              <th>Typical use case</th>
            </tr>
          </thead>
          <tbody>
            {CREDIT_GUIDE.map(([activity, credits, useCase]) => (
              <tr key={activity}>
                <td className="font-medium text-zinc-100">{activity}</td>
                <td style={{ textAlign: 'center' }}><span className="nv-chip-credit">{credits}</span></td>
                <td className="text-zinc-500">{useCase}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Roi() {
  return (
    <section className="py-16">
      <SectionHeading eyebrow="Measurable ROI" title="Revenue recovery, not a software expense.">
        Nuvae transforms a standard software expense into an active revenue driver — predictable, scalable financial performance.
      </SectionHeading>
      <div className="nv-card overflow-x-auto">
        <table className="nv-table">
          <thead>
            <tr>
              <th>Subscription plan</th>
              <th className="num" style={{ textAlign: 'right' }}>Annual investment</th>
              <th className="num" style={{ textAlign: 'right' }}>Typical recovery range</th>
              <th className="num" style={{ textAlign: 'right' }}>Expected ROI</th>
            </tr>
          </thead>
          <tbody>
            {ROI_ROWS.map(([plan, invest, recovery, roi]) => (
              <tr key={plan}>
                <td className="font-medium text-zinc-100">{plan}</td>
                <td className="num">{invest}</td>
                <td className="num">{recovery}</td>
                <td className="num font-semibold"><span className="nv-grad-text">{roi}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function CaseStudy() {
  return (
    <section className="py-16">
      <SectionHeading eyebrow="Regional plan allocation" title="A Hospital: credit usage case study.">
        Real-world distribution analysis modeling credit optimization under a standard Regional plan tier.
      </SectionHeading>

      <div className="flex flex-wrap gap-2 mb-8">
        {['250 beds', '~4,000 claims / month', 'Mixed payers — Medicare, Medicaid & commercial'].map((chip) => (
          <span key={chip} className="nv-pill nv-pill-off px-3.5 py-1.5 cursor-default">{chip}</span>
        ))}
      </div>

      <div className="nv-card overflow-x-auto mb-6">
        <table className="nv-table">
          <thead>
            <tr>
              <th>Activity lifecycle module</th>
              <th className="num" style={{ textAlign: 'right' }}>Monthly volume</th>
              <th style={{ textAlign: 'center' }}>Credits / unit</th>
              <th className="num" style={{ textAlign: 'right' }}>Total consumed</th>
              <th className="num" style={{ textAlign: 'right' }}>% of pool</th>
            </tr>
          </thead>
          <tbody>
            {CASE_ROWS.map(([activity, volume, perUnit, total, pct]) => (
              <tr key={activity}>
                <td className="font-medium text-zinc-100">{activity}</td>
                <td className="num">{volume}</td>
                <td style={{ textAlign: 'center' }}><span className="nv-chip-credit">{perUnit}</span></td>
                <td className="num">{total}</td>
                <td className="num text-zinc-400">{pct}</td>
              </tr>
            ))}
            <tr>
              <td className="font-semibold text-zinc-100">Total active utilization</td>
              <td />
              <td />
              <td className="num font-semibold">66,400</td>
              <td className="num font-semibold">88.5%</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="nv-card-featured p-6">
        <div className="flex justify-between items-baseline mb-2">
          <span className="nv-eyebrow">Monthly credits consumed</span>
          <span className="font-mono text-sm text-zinc-300 tabular-nums">66,400 / 75,000</span>
        </div>
        <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
          <div className="h-full rounded-full nv-grad-bar" style={{ width: '88.5%' }} />
        </div>
        <p className="text-xs text-zinc-500 mt-3 leading-relaxed">
          88.5% platform utilization — 8,600 credits (11.5%) safely retained in a reserve buffer that rolls over automatically.
        </p>
      </div>

      <p className="text-[15px] text-zinc-400 mt-10 leading-relaxed">
        Ready to enhance your hospital's revenue integrity lifecycle? Contact your Nuvae representative for a custom quote, or visit us at{' '}
        <a href="https://nuvae.ai" className="text-[#8aa6f9] hover:underline">nuvae.ai</a>.
      </p>
    </section>
  )
}

function Calculator() {
  const [dollars, setDollars] = useState(5000)
  const [dollarText, setDollarText] = useState('5,000')
  const [active, setActive] = useState({})
  const [quantity, setQuantity] = useState({})
  const [locked, setLocked] = useState({})

  const totalCredits = dollars * CREDITS_PER_DOLLAR
  const used = totalUsedCredits(active, quantity)
  const rawPct = totalCredits > 0 ? used / totalCredits : 0
  const barPct = Math.min(1, rawPct)
  const overBudget = computeOverBudget({ active, quantity, locked, dollars })
  const activeModules = MODULES.filter((m) => active[m.id])

  function commitDollars(text) {
    const cleaned = String(text).replace(/[^0-9.]/g, '')
    const n = Math.max(0, Math.floor(Number(cleaned) || 0))
    setDollars(n)
    setDollarText(n.toLocaleString('en-US'))
  }

  function handleToggle(id) {
    const turningOn = !active[id]
    const nextActive = { ...active, [id]: turningOn }
    const nextLocked = turningOn ? locked : { ...locked, [id]: false }
    const nextQuantity = reshapeAfterToggle({
      dollars,
      active: nextActive,
      quantity,
      locked: nextLocked,
    })
    setActive(nextActive)
    setLocked(nextLocked)
    setQuantity(nextQuantity)
  }

  function handleSlider(id, value) {
    const newQty = Number(value)
    const lockedForCalc = { ...locked, [id]: true }
    const next = rebalance({
      id,
      newQty,
      dollars,
      active,
      quantity,
      locked: lockedForCalc,
    })
    setQuantity(next)
    setLocked(lockedForCalc)
  }

  function toggleLock(id) {
    setLocked({ ...locked, [id]: !locked[id] })
  }

  const warnHigh = rawPct > 0.9
  const isOverall = rawPct > 1
  const pctText = Math.round(rawPct * 100)

  return (
    <section className="py-16">
      <SectionHeading eyebrow="Plan calculator" title="Model your own mix.">
        Tune a monthly plan to the work your teams actually do. Lock a module to hold its volume; everything else rebalances.
      </SectionHeading>

      <div className="max-w-2xl">
        <div className="nv-card-featured p-7 mb-8">
          <label className="nv-eyebrow block mb-3">Monthly plan</label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 font-mono text-lg">$</span>
            <input
              type="text"
              inputMode="numeric"
              value={dollarText}
              onChange={(e) => setDollarText(e.target.value)}
              onBlur={(e) => commitDollars(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
              className="nv-input w-full pl-9 pr-4 py-3 text-xl"
            />
          </div>

          <div className="mt-7">
            <div className="flex justify-between items-baseline mb-2">
              <span className="nv-eyebrow">Plan usage</span>
              <span className="font-mono text-sm text-zinc-300 tabular-nums">{pctText}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ${isOverall ? 'bg-[#f06868]' : 'nv-grad-bar'}`}
                style={{ width: `${barPct * 100}%` }}
              />
            </div>
            {warnHigh && (
              <p className={`text-xs mt-3 leading-relaxed ${isOverall ? 'text-[#f06868]' : 'text-[#f5b955]'}`}>
                {isOverall
                  ? 'You are over your monthly plan. Unlock a module or raise the plan to absorb the difference.'
                  : 'Close to the ceiling. Consider raising the plan for breathing room.'}
              </p>
            )}
          </div>
        </div>

        <div className="mb-8">
          <div className="nv-eyebrow mb-4">Modules</div>
          <div className="flex flex-wrap gap-2">
            {MODULES.map((m) => {
              const on = !!active[m.id]
              return (
                <button
                  key={m.id}
                  onClick={() => handleToggle(m.id)}
                  className={`nv-pill px-3.5 py-1.5 ${on ? 'nv-pill-on' : 'nv-pill-off'}`}
                >
                  {m.label}
                </button>
              )
            })}
          </div>
        </div>

        {activeModules.length > 0 && (
          <div className="space-y-3">
            {activeModules.map((m) => {
              const qty = quantity[m.id] || 0
              const max = sliderMax(m, totalCredits)
              const isLocked = !!locked[m.id]
              const isOver = !!overBudget[m.id]
              return (
                <div
                  key={m.id}
                  className={`nv-card p-5 ${isOver ? 'ring-1 ring-[#f06868]/50' : ''}`}
                  style={isOver ? { borderColor: 'rgba(240,104,104,0.55)' } : undefined}
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className="text-[15px] font-medium text-zinc-100">{m.label}</div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-sm text-zinc-100 tabular-nums">
                        {fmt(qty)} <span className="text-zinc-500">{m.unit}</span>
                      </span>
                      <button
                        onClick={() => toggleLock(m.id)}
                        className={`nv-lock p-1.5 ${isLocked ? 'nv-lock-on' : ''}`}
                        aria-label={isLocked ? 'Unlock' : 'Lock'}
                        title={isLocked ? 'Unlock to allow auto-balancing' : 'Lock to hold this volume steady'}
                      >
                        <LockIcon locked={isLocked} />
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={max}
                    value={Math.min(qty, max)}
                    onChange={(e) => handleSlider(m.id, e.target.value)}
                    className="nv-range w-full"
                  />
                  {isOver && (
                    <p className="text-xs text-[#f06868] mt-3 leading-relaxed">
                      This module is over its fair share with everything locked. Unlock another to redistribute.
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {activeModules.length === 0 && (
          <div className="text-center py-12 px-6 border border-dashed border-zinc-800 rounded-2xl">
            <p className="text-sm text-zinc-400">Activate a module above to start shaping your plan.</p>
          </div>
        )}
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="border-t border-zinc-800 py-10 mt-8 flex flex-col sm:flex-row justify-between gap-3">
      <p className="text-xs text-zinc-600">© 2026 Nuvae. All rights reserved. Pricing subject to change.</p>
      <p className="text-xs text-zinc-600 font-mono">nuvae.ai | Revenue Integrity Platform</p>
    </footer>
  )
}

export default function App() {
  return (
    <div className="nv-bg min-h-full w-full flex justify-center px-5">
      <div className="w-full max-w-5xl">
        <Hero />
        <Plans />
        <CreditGuide />
        <Roi />
        <CaseStudy />
        <Calculator />
        <Footer />
      </div>
    </div>
  )
}
