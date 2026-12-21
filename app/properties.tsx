'use client'
import { useEffect, useState } from 'react'
import { ArrowUpRight, ChevronRight, RefreshCw } from 'lucide-react'
import {
  buildings,
  properties,
  type Metric,
  type Property,
  type Quiz,
  type Strategy,
  type Version,
} from '../lib/model'
import { api, Architecture, Modal } from './shared'

export function Insights() {
  const [rows, setRows] = useState<Metric[]>([])
  const [property, setProperty] = useState('')
  const [error, setError] = useState('')
  const [current, setCurrent] = useState<Metric | null>(null)
  useEffect(() => {
    api<Metric[]>('operations/most-missed')
      .then(setRows)
      .catch((e) => setError(e.message))
  }, [])
  return (
    <>
      <p className="intro">
        See which rules guests miss on their first attempt. A partial answer counts as a miss.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="panel">
        <div className="toolbar">
          <h2>Most missed questions</h2>
          <select aria-label="Property" value={property} onChange={(e) => setProperty(e.target.value)}>
            <option value="">All properties</option>
            {properties.map((p) => (
              <option key={p} value={p}>
                {buildings[p]}
              </option>
            ))}
          </select>
        </div>
        <div className="metric tableHead">
          <span>Rule</span>
          <span>Property</span>
          <span>Missed</span>
          <span>Miss rate</span>
        </div>
        {rows
          .filter((m) => !property || m.property === property)
          .map((m) => (
            <button className="metric entry" key={m.quizId + m.index} onClick={() => setCurrent(m)}>
              <span className="cut">
                <b>{m.topic}</b>
                <small>{m.prompt}</small>
              </span>
              <span>
                {buildings[m.property]}
                <small>Quiz {m.quizId.slice(0, 6)}</small>
              </span>
              <span>
                {m.missed} of {m.total}
              </span>
              <span className="row">
                <span className="bar">
                  <i style={{ width: 100 * m.rate + '%' }} />
                </span>
                {Math.round(m.rate * 100)}%
              </span>
              <ChevronRight size={17} />
            </button>
          ))}
        {!rows.length && <p className="empty">No completed attempts yet.</p>}
      </div>
      {current && (
        <Modal title={current.topic} close={() => setCurrent(null)} small>
          <p>
            {buildings[current.property]} · Quiz {current.quizId.slice(0, 6)}
          </p>
          <h3>{current.prompt}</h3>
          <p>
            {current.missed} of {current.total} guests missed or partially answered this question.
          </p>
          <h3>Source rule</h3>
          <blockquote>{current.evidence}</blockquote>
          <p>
            Check the question and answer key first. If guests keep missing this rule, clarify it in the
            pre-arrival message.
          </p>
          <button className="button" onClick={() => setCurrent(null)}>
            Close
          </button>
        </Modal>
      )}
    </>
  )
}

type SetupInfo = {
  property: Property
  active: Version | null
  configured: boolean
  source: string
  custom: boolean
}
function PropertyPanel({ info }: { info: SetupInfo }) {
  const [active, setActive] = useState(info.active)
  const [strategy, setStrategy] = useState<Strategy>(info.active?.strategy || 'coverage')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  async function load(generate: boolean) {
    setBusy(true)
    setError('')
    try {
      const v = generate
        ? await api<Version>('quizzes', { property: info.property, strategy, force: true })
        : active
      setActive(v)
      if (v) setQuiz(await api<Quiz>('quizzes/' + v.id))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel propertyPanel">
      <div className={'residence ' + info.property}>
        <Architecture property={info.property} />
        <h2>{buildings[info.property]}</h2>
      </div>
      <div className="pad">
        {info.custom ? (
          <span>Using configured Markdown URL</span>
        ) : (
          <a className="textLink" href={info.source} target="_blank" rel="noreferrer">
            View house rules <ArrowUpRight size={15} />
          </a>
        )}
        <div className="line">
          <b>
            {active
              ? active.count + ' questions · ' + (active.mode === 'ai' ? active.model : 'Reviewed fallback')
              : 'No active quiz yet'}
          </b>
          <small>
            {active
              ? 'Version ' +
                active.id.slice(0, 6) +
                ' · ' +
                (active.mode === 'ai' ? active.strategy : 'offline')
              : 'Prepared automatically on the first new attempt.'}
          </small>
        </div>
        <label>
          Question selection
          <select
            disabled={!info.configured || busy}
            value={strategy}
            onChange={(e) => setStrategy(e.target.value as Strategy)}
          >
            <option value="coverage">Across rule sections</option>
            <option value="risk">Prioritize high-impact rules</option>
          </select>
        </label>
        {!info.configured && (
          <p>No model key configured. The reviewed quizzes cover both original files.</p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="row wrap">
          <button className="button primary" disabled={busy} onClick={() => load(true)}>
            <RefreshCw size={16} className={busy ? 'spin' : ''} />
            {busy ? 'Preparing…' : active ? 'Regenerate quiz' : 'Prepare quiz'}
          </button>
          {active && (
            <button className="button" onClick={() => load(false)} disabled={busy}>
              View quiz
            </button>
          )}
        </div>
      </div>
      {quiz && (
        <Modal title={buildings[quiz.property]} close={() => setQuiz(null)}>
          <p>
            {quiz.count} questions ·{' '}
            {quiz.mode === 'ai'
              ? quiz.model + ' · ' + quiz.strategy
              : 'Reviewed fallback for the original rules'}
          </p>
          {quiz.questions.map((q, i) => (
            <div className="line" key={i}>
              <small>
                {q.topic} · {q.impact} impact · Weight {q.weight}
              </small>
              <h3>
                {i + 1}. {q.prompt}
              </h3>
              {q.options.map((o, j) => (
                <p key={j} className={q.correct.includes(j) ? 'rightAnswer' : ''}>
                  {q.correct.includes(j) ? '✓ ' : ''}
                  {o}
                </p>
              ))}
              <details>
                <summary>Source evidence</summary>
                <blockquote>{q.evidence}</blockquote>
              </details>
            </div>
          ))}
        </Modal>
      )}
    </section>
  )
}
export function Setup() {
  const [items, setItems] = useState<SetupInfo[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    api<SetupInfo[]>('quizzes')
      .then(setItems)
      .catch((e) => setError(e.message))
  }, [])
  return (
    <>
      <p className="intro">
        Prepare a quiz from each property’s house rules. Changes apply to new attempts only.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="pair">
        {items.map((item) => (
          <PropertyPanel key={item.property} info={item} />
        ))}
      </div>
    </>
  )
}
