export type FeedbackCategory = 'bug' | 'accuracy' | 'performance' | 'suggestion'

export interface BetaFeedback {
  category: FeedbackCategory
  description: string
  diagnostics?: object
}

/** Local export only. The user reviews it before sharing through an approved channel. */
export function betaFeedbackReport(input: BetaFeedback): string {
  const description = input.description.trim()
  if (!description || description.length > 2000) throw new Error('Describe the issue in 1–2000 characters.')
  return JSON.stringify({
    product: 'TalkBuddy',
    category: input.category,
    description,
    ...(input.diagnostics ? { diagnostics: input.diagnostics } : {}),
  }, null, 2) + '\n'
}
