import { Component, type ReactNode } from 'react'

interface Props { children: ReactNode; route: string }
interface State { failed: boolean }

/** Prevent a rendering failure from leaving a blank authenticated workspace. */
export class WorkspaceErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State { return { failed: true } }

  componentDidUpdate(previous: Props) {
    if (previous.route !== this.props.route && this.state.failed) this.setState({ failed: false })
  }

  render() {
    if (this.state.failed) return <div role="alert" className="mx-auto max-w-xl p-8 text-foreground">
      <h1 className="text-xl font-semibold">This workspace could not be displayed</h1>
      <p className="mt-3 text-sm text-muted">Reload the page. If the problem continues, use Help Center after signing in again.</p>
      <button type="button" className="btn-primary mt-5" onClick={() => window.location.reload()}>Reload workspace</button>
    </div>
    return this.props.children
  }
}
