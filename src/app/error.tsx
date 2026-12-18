'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="route-message"><h1>The workspace could not load</h1><p>Try again. Your saved browser draft is kept separately from this page.</p><button className="button primary" onClick={reset}>Try again</button></main>;
}
