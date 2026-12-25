/** The small spinner on a service button while its page loads. */
export function LoadingIndicator({ label }: { label: string }) {
  return <span className="pip-load-indicator" role="status" aria-label={label} />;
}
