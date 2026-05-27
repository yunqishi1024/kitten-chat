// 全局 ErrorBoundary
// React 组件树中任何子组件 throw 都不会让整页崩白屏 / 触发 reload。
// fallback 提供一个"重试"按钮：清理本地错误状态、重新挂载受影响子树。

import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  /** 渲染发生错误时显示的内容；默认是一个可点击重试的小卡片。*/
  fallback?: (error: Error, reset: () => void) => ReactNode;
  /** 错误上报回调（可选）。默认 console.error。*/
  onError?: (error: Error, info: ErrorInfo) => void;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (this.props.onError) {
      this.props.onError(error, info);
    } else {
      console.error("[ErrorBoundary]", error, info);
    }
  }

  reset = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.fallback) return this.props.fallback(error, this.reset);
    return (
      <div
        style={{
          padding: 16,
          margin: 12,
          borderRadius: 8,
          background: "rgba(220, 38, 38, 0.08)",
          border: "1px solid rgba(220, 38, 38, 0.3)",
          fontSize: 13,
          color: "var(--cedar-text, #333)",
        }}
      >
        <div style={{ fontWeight: 600, marginBottom: 6 }}>
          Something went wrong while rendering this section.
        </div>
        <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 10, fontFamily: "monospace" }}>
          {error.message}
        </div>
        <button
          type="button"
          onClick={this.reset}
          style={{
            padding: "4px 12px",
            borderRadius: 6,
            border: "1px solid rgba(0,0,0,0.15)",
            background: "var(--cedar-bg, #fff)",
            cursor: "pointer",
            fontSize: 12,
          }}
        >
          Retry
        </button>
      </div>
    );
  }
}
