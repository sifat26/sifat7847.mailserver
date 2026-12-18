import Link from 'next/link';

export default function NotFound() {
  return <main className="route-message"><span className="eyebrow">MAILMARK STUDIO</span><h1>Page not found</h1><p>This address does not point to a document or workspace.</p><Link className="button primary" href="/">Open your workspace</Link></main>;
}
