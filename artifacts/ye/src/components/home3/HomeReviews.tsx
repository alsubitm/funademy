'use client';

import type { PublicReview } from '@/lib/owner-reviews';

/**
 * Parents' reviews on the home page. Shown only when the owner switches it on
 * in the owner panel (home.showReviews) and at least one review is published.
 */
export function HomeReviews({ lang, reviews }: { lang: 'ar' | 'en'; reviews: PublicReview[] }) {
  if (reviews.length === 0) return null;
  const ar = lang === 'ar';
  return (
    <section id="reviews" className="sec section-wrap" aria-labelledby="reviews-title" data-testid="section-reviews">
      <div style={{ textAlign: 'center', marginBottom: 28 }}>
        <p className="eyebrow">{ar ? 'آراء الأهالي' : 'PARENTS SAY'}</p>
        <h2 id="reviews-title">{ar ? 'تجارب عائلات فناديمي' : 'What FunAdemy families say'}</h2>
      </div>
      <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))' }}>
        {reviews.map((r) => (
          <li key={r.id} data-testid={`review-${r.id}`}
            style={{ background: '#fff', border: '2px solid #101A38', borderRadius: 24, padding: 22, boxShadow: '6px 6px 0 #101A38' }}>
            <div aria-label={ar ? `${r.stars} من ٥ نجوم` : `${r.stars} out of 5 stars`} style={{ color: '#FFB800', fontSize: 18, letterSpacing: 2 }}>
              {'★'.repeat(r.stars)}<span style={{ color: '#DFE5F2' }}>{'★'.repeat(5 - r.stars)}</span>
            </div>
            <blockquote style={{ margin: '12px 0', fontSize: 17, lineHeight: 1.7, color: '#101A38' }}>«{r.quote}»</blockquote>
            <p style={{ margin: 0, fontWeight: 800, color: '#101A38' }}>{r.name}</p>
            <p style={{ margin: 0, fontSize: 14, color: '#5F6B92' }}>{[r.program, r.area].filter(Boolean).join(' · ')}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
