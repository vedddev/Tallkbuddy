import { useState } from 'react'
import { useOnboarding } from '../contexts/OnboardingContext'
import { Button, Dialog } from './ui/Primitives'

const steps = [
  { title: 'Welcome to TalkBuddy', text: 'Choose a workspace from the sidebar. Nothing records or sends audio until you start a session.' },
  { title: 'Set your languages', text: 'Choose default source and target languages in Settings. Speech can auto-detect its source language.' },
  { title: 'Translate text', text: 'Use Text Translator to translate typed text. Sending a request uses the configured AI provider.' },
  { title: 'Interpret your microphone', text: 'Open Microphone and press Start to request permission. Headphones can reduce playback feedback.' },
  { title: 'Listen to a browser tab', text: 'Live Meeting asks you to share a tab with audio. Translated speech plays locally and is not broadcast into a call.' },
  { title: 'Use the Windows helper', text: 'Native Desktop Mode requires a separately installed Windows helper. Pair it from Live Meeting using your account, then approve capture explicitly. System audio may include several applications and is captions only. Desktop Chrome and Edge on Windows are the supported beta browsers.' },
  { title: 'Control your privacy', text: 'History saving is off by default. You can enable it in Settings and opt in for each session.' },
  { title: 'Explore Meeting Intelligence', text: 'Transfer finalized captions explicitly, then request a summary or ask a transcript-grounded question. Reports remain in page memory.' },
] as const

export function OnboardingTour() {
  const { open, finish } = useOnboarding()
  const [index, setIndex] = useState(0)
  const close = () => { finish(); setIndex(0) }
  return <Dialog open={open} title={steps[index].title} onClose={close} actions={<>
    <Button type="button" variant="secondary" onClick={close}>Skip onboarding</Button>
    {index > 0 && <Button type="button" onClick={() => setIndex(index - 1)}>Back</Button>}
    <Button type="button" variant="primary" onClick={() => index === steps.length - 1 ? close() : setIndex(index + 1)}>{index === steps.length - 1 ? 'Finish' : 'Continue'}</Button>
  </>}>
    <p className="leading-6">{steps[index].text}</p>
    <p className="mt-5 text-xs" aria-label={`Step ${index + 1} of ${steps.length}`}>Step {index + 1} of {steps.length}</p>
    <div className="mt-2 flex gap-1" aria-hidden="true">{steps.map((step, position) => <span key={step.title} className={`h-1 flex-1 rounded-full ${position <= index ? 'bg-accent' : 'bg-raised'}`} />)}</div>
  </Dialog>
}
