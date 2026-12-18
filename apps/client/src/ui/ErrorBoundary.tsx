import { Component, type ReactNode } from "react";

/** Is WebGL available at all? (Very old browsers, disabled GPU, some remote desktops.) */
export function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function FatalScreen({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="loading-screen fatal">
      <img className="loading-mascot" src="/assets/ui/noot.png" alt="Noot Noot, the event mascot" width={132} height={132} />
      <div>{title}</div>
      {detail && <div className="loading-detail">{detail}</div>}
      <button className="link-button" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  );
}

/** Catches render errors in the 3D scene, so a bug shows a message instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("[app] render error", error);
  }

  render() {
    if (this.state.error) return <FatalScreen title="Something went wrong" detail={this.state.error.message} />;
    return this.props.children;
  }
}
