// Made-up API answers for looking at the signed-in pages without a backend or an account.
const at = minutes => new Date(Date.UTC(2026, 11, 29, 10, minutes)).toISOString()
const user = { id: 'preview-user', name: 'Asha Rao', email: 'asha@example.invalid', is_active: true, email_verified: false, created_at: at(0) }
let preferences = { source_language: 'auto', target_language: 'hi', speech_rate: 1, save_history_enabled: true }
const sessions = [['Supplier call', 'de', 'en'], ['Weekly review', 'en', 'hi'], ['Delivery questions', 'es', 'en']]
  .map(([title, source_language, target_language], index) => ({ id: `session-${index}`, title, source_language, target_language, started_at: at(index), ended_at: at(index + 30) }))
const messages = [['Der Liefertermin ist jetzt der 14. März.', 'The delivery date is now 14 March.'], ['Wer informiert das Lager?', 'Who will tell the warehouse?']]
  .map(([original_text, translated_text], index) => ({ id: `message-${index}`, original_text, translated_text, detected_language: 'de', created_at: at(index) }))
const terms = [['Lager', 'warehouse', 'de', 'en'], ['Bracket L2', 'Bracket L2', null, null]]
  .map(([source_term, preferred_translation, source_language, target_language], index) => ({ id: `term-${index}`, source_term, preferred_translation, source_language, target_language, case_sensitive: false, created_at: at(0), updated_at: at(0) }))
let picture = null
let groqKey = null
const page = items => ({ total: items.length, limit: 50, offset: 0, items })

export function mockApi({ url, method, postData }) {
  const { pathname } = new URL(url, 'http://127.0.0.1')
  const ok = body => ({ status: 200, body })
  if (pathname === '/api/health') return ok({ status: 'ok' })
  if (pathname === '/api/auth/me' || pathname === '/api/auth/login') return ok(user)
  if (pathname === '/api/auth/forgot-password' || pathname === '/api/auth/reset-password') return ok({ message: 'ok' })
  if (pathname === '/api/auth/logout') return ok({ message: 'Signed out' })
  if (pathname === '/api/profile/groq-key') {
    if (method === 'PUT') {
      const key = JSON.parse(postData).api_key
      if (!key.startsWith('gsk_')) return { status: 422, body: { detail: "This doesn't look like a Groq key. Groq keys start with gsk_." } }
      groqKey = key.slice(-4)
    }
    if (method === 'DELETE') groqKey = null
    return ok({ available: true, last4: groqKey, free_use_percent: groqKey ? null : 42 })
  }
  if (pathname === '/api/profile/picture') {
    if (method === 'PUT') picture = JSON.parse(postData).image
    if (method === 'DELETE') picture = null
    return ok({ image: picture })
  }
  if (pathname === '/api/preferences') {
    if (method === 'PATCH') preferences = { ...preferences, ...JSON.parse(postData) }
    return ok(preferences)
  }
  if (pathname === '/api/history' && method === 'GET') return ok(page(sessions))
  const session = sessions.find(({ id }) => pathname === `/api/history/${id}`)
  if (session && method === 'GET') return ok({ session, messages: page(messages) })
  if (pathname === '/api/glossary' && method === 'GET') return ok(page(terms))
  if (pathname === '/api/ai/translate') return ok({ original_text: JSON.parse(postData).text, translated_text: 'क्या हम मीटिंग गुरुवार को रख सकते हैं?', target_language: 'hi' })
  if (pathname === '/api/desktop/status') return ok({ available: false, state: 'disconnected', source: null, source_language: null, target: null, capture_active: false })
  return { status: 503, body: { detail: 'Not available in this preview.' } }
}
