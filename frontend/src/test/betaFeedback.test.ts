import { describe, expect, it } from 'vitest'
import { betaFeedbackReport } from '../lib/betaFeedback'

describe('private beta feedback export', () => {
  it('includes only user-provided text and explicitly selected sanitized diagnostics', () => {
    const without = JSON.parse(betaFeedbackReport({ category: 'bug', description: '  Pause did not resume  ' }))
    expect(without).toEqual({ product: 'TalkBuddy', category: 'bug', description: 'Pause did not resume' })
    const withDiagnostics = JSON.parse(betaFeedbackReport({ category: 'performance', description: 'Slow caption', diagnostics: { latencyMs: 1200 } }))
    expect(withDiagnostics.diagnostics).toEqual({ latencyMs: 1200 })
  })

  it('requires a bounded description', () => {
    expect(() => betaFeedbackReport({ category: 'bug', description: '  ' })).toThrow()
    expect(() => betaFeedbackReport({ category: 'bug', description: 'x'.repeat(2001) })).toThrow()
  })
})
