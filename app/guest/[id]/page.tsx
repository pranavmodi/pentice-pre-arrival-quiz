'use client'
import { use, useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronLeft, RefreshCw } from 'lucide-react'
import { api, Architecture, Brand } from '../../shared'
import { buildings, percent, type GuestView } from '../../../lib/model'

export default function Guest({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [data, setData] = useState<GuestView | null>(null)
  const [index, setIndex] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(false)
  async function start(retake = false) {
    setBusy(true)
    setError('')
    try {
      const a = await api<GuestView>('attempts', { reservation: id, retake })
      setData(a)
      const next = a.answers.findIndex((ids) => !ids.length)
      setIndex(next === -1 ? a.answers.length - 1 : next)
      window.scrollTo(0, 0)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void start()
  }, [id])
  async function choose(value: number) {
    if (!data || saving) return
    const ids = data.answers[index]
    const selected = !data.questions[index].multiple
      ? [value]
      : ids.includes(value)
        ? ids.filter((k) => k !== value)
        : [...ids, value]
    setSaving(true)
    setError('')
    try {
      setData(
        await api<GuestView>(
          'attempts/' + data.id + '/answers',
          { index, selected, revision: data.revision },
          'PUT',
        ),
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  async function next() {
    if (!data || saving) return
    if (index < data.questions.length - 1) {
      setIndex(index + 1)
      return
    }
    setSaving(true)
    setError('')
    try {
      setData(await api<GuestView>('attempts/' + data.id + '/submit', { revision: data.revision }))
      window.scrollTo(0, 0)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  const q = data?.questions[index]
  const result = data?.result
  return (
    <div className="guestShell">
      <header className="row between">
        <Brand />
        <a href="/" className="row">
          <ArrowLeft size={16} /> Front desk
        </a>
      </header>
      <main className="quizWrap">
        {error && (
          <p role="alert">
            {error} <button onClick={() => start()}>Reload</button>
          </p>
        )}
        {busy ? (
          <div className="loading">
            <RefreshCw className="spin" size={25} />
            <h2>Preparing your quiz…</h2>
            <p>Checking the latest house rules.</p>
          </div>
        ) : (
          data &&
          q && (
            <div className="quizBox panel">
              <div className={'residence ' + data.guest.property}>
                <Architecture property={data.guest.property} />
                <div>
                  <div className="eyebrow">Pre-arrival quiz</div>
                  <h1>{buildings[data.guest.property]}</h1>
                  <span>
                    {data.guest.name} · Unit {data.guest.unit}
                  </span>
                </div>
              </div>
              {result ? (
                <div className="quizBody">
                  <div className="row between">
                    <div className="eyebrow">Attempt {data.number} complete</div>
                    <strong className="grade">{percent(result.score)}</strong>
                  </div>
                  <h2>
                    {result.passed ? 'Enjoy your stay, ' : 'A few things to remember, '}
                    {data.guest.name.split(' ')[0]}!
                  </h2>
                  <p>
                    {data.questions.length - result.misses.length} of {data.questions.length} fully correct
                    · {result.score.toFixed(2)} / 4 weighted points
                  </p>
                  <p>
                    {result.misses.length
                      ? 'Review the rules below before you arrive. Your check-in is unaffected.'
                      : 'You got every question right. We look forward to welcoming you.'}
                  </p>
                  {result.misses.map((i) => (
                    <div className="issue" key={i}>
                      <b>{data.review![i].topic}</b>
                      <p>{data.review![i].explanation}</p>
                      <details>
                        <summary>Review answer</summary>
                        <p>{data.questions[i].prompt}</p>
                        <p>
                          <b>Your choices</b>{' '}
                          {data.answers[i].map((j) => data.questions[i].options[j]).join(' · ') || 'None'}
                        </p>
                        <p>
                          <b>Correct choices</b>{' '}
                          {data.review![i].correct.map((j) => data.questions[i].options[j]).join(' · ')}
                        </p>
                        <blockquote>{data.review![i].evidence}</blockquote>
                      </details>
                    </div>
                  ))}
                  <button className="button primary" onClick={() => start(true)}>
                    <RefreshCw size={16} />
                    Retake quiz
                  </button>
                </div>
              ) : (
                <div className="quizBody">
                  <div className="row between">
                    <b>
                      Question {index + 1} of {data.questions.length}
                    </b>
                    <small aria-live="polite">
                      {saving ? 'Saving…' : data.revision > 0 ? 'Progress saved' : ''}
                    </small>
                  </div>
                  <div className="progress">
                    {data.questions.map((_, i) => (
                      <div key={i} className={i <= index ? 'on' : ''} />
                    ))}
                  </div>
                  <h2 aria-live="polite">{q.prompt}</h2>
                  <p>{q.multiple ? 'Select all that apply.' : 'Choose one answer.'}</p>
                  <div className="choices">
                    {q.options.map((answer, k) => (
                      <button
                        key={k}
                        className="option"
                        aria-pressed={data.answers[index].includes(k)}
                        onClick={() => choose(k)}
                        disabled={saving}
                      >
                        <span className={q.multiple ? 'box' : 'radio'}>
                          {data.answers[index].includes(k) && <Check size={15} />}
                        </span>
                        {answer}
                      </button>
                    ))}
                  </div>
                  <div className="row between">
                    <button
                      className="textLink"
                      disabled={saving || index === 0}
                      onClick={() => setIndex(index - 1)}
                    >
                      <ChevronLeft size={17} />
                      Back
                    </button>
                    <button
                      className="button primary"
                      disabled={saving || !data.answers[index].length}
                      onClick={next}
                    >
                      {index === data.questions.length - 1 ? (
                        <>
                          Submit quiz
                          <CheckCircle2 size={17} />
                        </>
                      ) : (
                        <>
                          Next question
                          <ArrowRight size={17} />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        )}
        <p className="guestFoot">Demo reservation · Progress saves automatically</p>
      </main>
    </div>
  )
}
