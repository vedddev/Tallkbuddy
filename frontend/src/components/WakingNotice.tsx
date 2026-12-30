import { useServerWake } from '../lib/serverWake'

/** Explains a long first wait. The live region stays mounted so screen readers announce the change. */
export function WakingNotice() {
  const state = useServerWake()
  return <div role="status" className="waking-region">
    {state !== 'awake' && <div className="waking-notice">
      <span className="waking-bars" aria-hidden="true"><i /><i /><i /><i /></span>
      <div><p className="text-sm font-semibold">{state === 'slow' ? 'Still waking up' : 'Waking up TalkBuddy…'}</p>
        <p className="mt-0.5 text-xs leading-5 text-muted">{state === 'slow' ? 'This is taking longer than usual. Keep waiting, or reload the page.' : 'The server rests when nobody is using it. This can take up to a minute.'}</p></div>
    </div>}
  </div>
}
