// Run once per scheduler invocation. Keep the service and credentials on the server.
const port = Number(process.env.PORT || 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid PORT')
for (const property of ['harbor', 'pine']) {
  try {
    const response = await fetch(
      'http://127.0.0.1:' + port + '/api/properties/' + property + '/check-updates',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(35000),
      },
    )
    if (!response.ok) throw Error('HTTP ' + response.status)
    const report = await response.json()
    const reviews = report.reviews.length + report.decisions.filter((d) => d.action === 'review').length
    console.log({
      property,
      version: report.version,
      changed: report.changed,
      mode: report.mode,
      updates: report.deliveries.length,
      reviews,
    })
    if (report.mode === 'review' || report.deliveries.some((d) => d.status === 'failed'))
      process.exitCode = 1
  } catch (error) {
    console.error(property, error.message)
    process.exitCode = 1
  }
}
