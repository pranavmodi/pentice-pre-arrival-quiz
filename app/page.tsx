'use client'
import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  Building2,
  CalendarDays,
  ChartNoAxesColumn,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Clock3,
  Copy,
  DoorOpen,
  Flag,
  KeyRound,
  Search,
  UsersRound,
  X,
} from 'lucide-react'
import { api, Architecture, Avatar, Brand, Modal } from './shared'
import { buildings, properties, percent, type Arrival, type GuestView, type Status } from '../lib/model'
import { Insights, Setup } from './properties'

const nav = [
  { label: 'Arrivals', Icon: DoorOpen },
  { label: 'Rule insights', Icon: ChartNoAxesColumn },
  { label: 'Quiz setup', Icon: BookOpen },
]
const cards = [
  { label: 'All arrivals', key: 'All', Icon: UsersRound },
  { label: 'Needs review', key: 'Review', Icon: Flag },
  { label: 'Ready', key: 'Ready', Icon: CircleCheck },
  { label: 'Pending', key: 'Pending', Icon: Clock3 },
] as const
function Badge({ status }: { status: Status }) {
  return (
    <span className={'badge ' + status}>
      <i />
      {status === 'Review' ? 'Needs review' : status}
    </span>
  )
}
function GuestLinks({ guest }: { guest: Arrival }) {
  const href = '/guest/' + guest.id
  const [copied, setCopied] = useState('')
  return (
    <div className="row wrap">
      <a className="button primary" href={href}>
        Open guest quiz <ArrowUpRight size={17} />
      </a>
      <button
        className="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(location.origin + href)
            setCopied('Copied')
          } catch {
            setCopied('Copy failed')
          }
          setTimeout(() => setCopied(''), 1800)
        }}
      >
        {copied === 'Copied' ? <Check size={16} /> : <Copy size={16} />}
        {copied || 'Copy link'}
      </button>
    </div>
  )
}
function GuestDetails({ guest, close }: { guest: Arrival; close: () => void }) {
  const [attempt, setAttempt] = useState<GuestView | null>(guest.latest)
  const [err, setErr] = useState('')
  const result = attempt?.result
  return (
    <Modal title="Guest details" close={close}>
      <div className="row identity">
        <Avatar name={guest.name} />
        <div>
          <h2>{guest.name}</h2>
          <p>
            {buildings[guest.property]} · Unit {guest.unit} · {guest.arrival}
          </p>
        </div>
      </div>
      <GuestLinks guest={guest} />
      {guest.open && <p className="notice">Quiz in progress. {guest.progress} answers saved.</p>}
      {!result && !guest.open && <p className="notice">This guest hasn’t started the quiz yet.</p>}
      {err && <p role="alert">{err}</p>}
      {attempt && result && (
        <>
          <div className="row between divider">
            <h3>Quiz result</h3>
            <select
              aria-label="Attempt"
              value={attempt.id}
              onChange={(e) =>
                api<GuestView>('attempts/' + e.target.value)
                  .then(setAttempt)
                  .catch((e) => setErr(e.message))
              }
            >
              {guest.history.map((h, i) => (
                <option key={h.id} value={h.id}>
                  Attempt {i + 1}
                  {i === guest.history.length - 1 ? ' (latest)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="row resultBar">
            <strong>{percent(result.score)}</strong>
            <span>{result.passed ? 'Passed' : 'Below 80%'}</span>
            <Badge status={!result.passed || result.critical ? 'Review' : 'Ready'} />
          </div>
          <h3>Rules to clarify ({result.misses.length})</h3>
          {!result.misses.length && <p>All questions answered correctly.</p>}
          {result.misses.map((i) => {
            const q = attempt.review![i]
            const missed = q.correct.filter((k) => !attempt.answers[i].includes(k))
            const incorrect = attempt.answers[i].filter((k) => !q.correct.includes(k))
            const parking = /parking|garage/i.test(q.topic + ' ' + q.prompt)
            return (
              <section className="issue" key={i}>
                <div className="row between">
                  <b>{q.topic}</b>
                  {q.impact === 'high' && (
                    <span className="high">
                      <Flag size={13} /> High impact
                    </span>
                  )}
                </div>
                <p>{q.prompt}</p>
                {missed.length > 0 && (
                  <p>
                    <b>Missed</b> {missed.map((k) => q.options[k]).join(' · ')}
                  </p>
                )}
                {incorrect.length > 0 && (
                  <p>
                    <b>Incorrect choice</b> {incorrect.map((k) => q.options[k]).join(' · ')}
                  </p>
                )}
                <div className="advice">
                  <strong>
                    {parking
                      ? 'Ask whether the guest is bringing a car.'
                      : 'Clarify this rule with the guest.'}
                  </strong>{' '}
                  {q.explanation}
                </div>
                <details>
                  <summary>View source rule</summary>
                  <blockquote>{q.evidence}</blockquote>
                </details>
              </section>
            )
          })}
          <details className="divider">
            <summary>All questions and scores</summary>
            {attempt.review!.map((q, i) => (
              <section key={i} className="line">
                <b>
                  {i + 1}. {q.prompt}
                </b>
                <p>{attempt.answers[i].map((k) => q.options[k]).join(' · ') || 'No answer'}</p>
                <small>
                  {Number(result.points[i].toFixed(2))} / 4 points · Weight {q.weight}
                </small>
              </section>
            ))}
          </details>
        </>
      )}
    </Modal>
  )
}

export default function Home() {
  const [section, setSection] = useState(0)
  const [guests, setGuests] = useState<Arrival[]>([])
  const [filter, setFilter] = useState<Status | 'All'>('All')
  const [building, setBuilding] = useState('')
  const [search, setSearch] = useState('')
  const [guest, setGuest] = useState<Arrival | null>(null)
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const [date, setDate] = useState('')
  function reload() {
    setDate(
      new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'America/Chicago',
      }),
    )
    api<Arrival[]>('operations/arrivals')
      .then((data) => {
        setGuests(data)
        setError('')
      })
      .catch((e) => setError(e.message))
  }
  useEffect(() => {
    reload()
    window.addEventListener('focus', reload)
    window.addEventListener('pageshow', reload)
    return () => {
      window.removeEventListener('focus', reload)
      window.removeEventListener('pageshow', reload)
    }
  }, [])
  const scoped = guests.filter((a) => !building || a.property === building)
  const visible = scoped.filter(
    (a) =>
      (filter === 'All' || a.status === filter) &&
      (a.name + ' ' + a.unit + ' ' + a.id).toLowerCase().includes(search.toLowerCase().trim()),
  )
  return (
    <div className="shell">
      <aside className="side">
        <Brand />
        <div className="sideLabel">Front desk</div>
        <nav>
          {nav.map(({ label, Icon }, i) => (
            <button
              key={label}
              aria-current={i === section ? 'page' : undefined}
              onClick={() => {
                setSection(i)
                reload()
              }}
            >
              <Icon size={19} />
              {label}
            </button>
          ))}
        </nav>
        <div className="sideBottom">
          <Architecture />
          <div className="user row">
            <span>AM</span>
            <div>
              Alex Morgan<small>Front desk · Demo</small>
            </div>
          </div>
        </div>
      </aside>
      <main className="main">
        <div className="top">
          <div>
            <div className="date">
              <CalendarDays size={16} />
              {date}
            </div>
            <h1>{nav[section].label}</h1>
          </div>
          <button className="button primary" onClick={() => setPreview(true)}>
            <KeyRound size={17} />
            Guest quiz
            <ArrowUpRight size={16} />
          </button>
        </div>
        {error && (
          <p role="alert">
            {error} <button onClick={reload}>Retry</button>
          </p>
        )}
        {section === 0 ? (
          <>
            <div className="cards">
              {cards.map(({ key, label, Icon }) => (
                <button
                  key={key}
                  className={'card ' + key}
                  aria-pressed={filter === key}
                  onClick={() => setFilter(filter === key ? 'All' : key)}
                >
                  <span className="tile">
                    <Icon size={21} />
                  </span>
                  <span>
                    {label}
                    <strong>{scoped.filter((g) => key === 'All' || g.status === key).length}</strong>
                  </span>
                </button>
              ))}
            </div>
            <div className="panel">
              <div className="toolbar">
                <h2>Guest list</h2>
                <div className="search">
                  <Search size={17} />
                  <input
                    aria-label="Find guest"
                    placeholder="Search guest or unit"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {search && (
                    <button aria-label="Clear search" onClick={() => setSearch('')}>
                      <X size={15} />
                    </button>
                  )}
                </div>
                <label className="select">
                  <Building2 size={16} />
                  <select
                    aria-label="Filter by property"
                    value={building}
                    onChange={(e) => setBuilding(e.target.value)}
                  >
                    <option value="">All properties</option>
                    {properties.map((p) => (
                      <option key={p} value={p}>
                        {buildings[p]}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={15} />
                </label>
              </div>
              <div className="tableHead guestRow">
                <span>Guest</span>
                <span>Property</span>
                <span>Check-in</span>
                <span>Quiz score</span>
                <span>Status</span>
                <span />
              </div>
              {visible.map((g) => {
                const result = g.latest?.result
                return (
                  <button key={g.id} className="guestRow entry" onClick={() => setGuest(g)}>
                    <span className="row guestName">
                      <Avatar name={g.name} />
                      <b>{g.name}</b>
                    </span>
                    <span className="property">
                      {buildings[g.property]}
                      <small>Unit {g.unit}</small>
                    </span>
                    <span className="time">{g.arrival}</span>
                    <span className="score">
                      {result ? (
                        <>
                          <span className="bar">
                            <i
                              style={{ width: result.score * 25 + '%' }}
                              className={result.passed ? 'pass' : ''}
                            />
                          </span>
                          {Math.round(result.score * 25)}%
                        </>
                      ) : g.open ? (
                        'In progress'
                      ) : (
                        'Not started'
                      )}
                    </span>
                    <Badge status={g.status} />
                    <ChevronRight className="chev" size={17} />
                  </button>
                )
              })}
              {!visible.length && (
                <div className="empty">
                  {guests.length ? 'No matching guests' : error ? 'Unavailable' : 'Loading arrivals…'}
                  {guests.length > 0 && (
                    <button
                      className="button"
                      onClick={() => {
                        setFilter('All')
                        setBuilding('')
                        setSearch('')
                      }}
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              )}
              <div className="foot">
                Showing {visible.length} of {guests.length} arrivals
              </div>
            </div>
          </>
        ) : section === 1 ? (
          <Insights />
        ) : (
          <Setup />
        )}
      </main>
      {guest && <GuestDetails guest={guest} close={() => setGuest(null)} />}
      {preview && (
        <Modal title="Open guest quiz" close={() => setPreview(false)} small>
          <p>Choose a reservation to open its quiz. Answers are saved to this demo.</p>
          {[...guests]
            .sort((a, b) => Number(!!a.latest) - Number(!!b.latest))
            .map((g) => (
              <a className="guestPick" key={g.id} href={'/guest/' + g.id}>
                <Avatar name={g.name} />
                <span>
                  {g.name}
                  <small>
                    {buildings[g.property]} · {g.unit}
                  </small>
                </span>
                <span>{g.open ? 'Resume' : g.latest ? 'Results' : 'Start'}</span>
                <ChevronRight size={15} />
              </a>
            ))}
        </Modal>
      )}
    </div>
  )
}
