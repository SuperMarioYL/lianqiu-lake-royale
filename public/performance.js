// Opt in only. Keep a bounded sample window even during long play sessions.
export function createStats(limit = 4096) {
  const marks = {},
    samples = {},
    counts = {},
    resources = {}
  function sample(name, value) {
    const values = (samples[name] ??= [])
    const count = counts[name] ?? 0
    values[count % limit] = value
    counts[name] = count + 1
  }
  function summary() {
    const metrics = {}
    for (const [key, samplesForKey] of Object.entries(samples)) {
      const values = samplesForKey.slice().sort((a, b) => a - b)
      const at = (p) => values[Math.ceil(values.length * p) - 1]
      metrics[key] = {
        n: values.length,
        total: counts[key],
        p50: at(0.5),
        p95: at(0.95),
        p99: at(0.99),
        max: at(1),
        over100: values.filter((x) => x > 100).length,
      }
    }
    return { marks, metrics, resources }
  }
  let previous
  return {
    marks,
    sample,
    summary,
    resources,
    resetWindow() {
      for (const key of Object.keys(samples)) {
        delete samples[key]
        delete counts[key]
      }
      previous = undefined
    },
    mark(name) {
      marks[name] = performance.now()
    },
    frame(time, state) {
      if (state === 'active' && previous !== undefined) sample('frame', time - previous)
      if (state !== 'active') sample(state, 1)
      previous = state === 'active' ? time : undefined
    },
  }
}

export const stats =
  globalThis.location?.search && new URLSearchParams(location.search).has('stats')
    ? (globalThis.lakeStats = createStats())
    : null

if (stats) {
  stats.fixed = new URLSearchParams(location.search).get('fixed') === '1'
  stats.marks.navigation = 0
  stats.marks.entry = performance.getEntriesByName('lake-entry')[0]?.startTime
  if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) stats.sample('longTask', e.duration)
    }).observe({ type: 'longtask', buffered: true })
  }
}

// Sample GPU work for drawWorld only (excluding hands, HUD and the local shadow). Never wait for a GPU result on the CPU.
export function gpuTimer(gl) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  if (!ext) return
  let query,
    frame = 0
  return {
    start() {
      if (query) {
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) this.dispose()
        else if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
          stats.sample('gpu', gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6)
          this.dispose()
        }
      }
      if (query || ++frame % 15) return
      query = gl.createQuery()
      if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
      return query
    },
    stop() {
      gl.endQuery(ext.TIME_ELAPSED_EXT)
    },
    dispose() {
      if (query) gl.deleteQuery(query)
      query = null
    },
  }
}
