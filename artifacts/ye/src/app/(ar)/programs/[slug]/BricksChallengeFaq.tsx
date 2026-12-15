import Link from 'next/link';
import { arabicDigits } from '@/lib/constants';
import { offerNumbers } from '@/lib/offer-copy';
import { getSiteSettings } from '@/lib/site-settings';

export async function BricksChallengeFaq() {
  const { priceSar, kitSar, siblingPct } = offerNumbers(await getSiteSettings());
  const discount = siblingPct > 0 ? `، وللإخوة خصم ${arabicDigits(siblingPct)}٪ على رسوم الحصص` : '';
  const faq = [
    {
      q: 'كيف يبني طفلي نموذجاً في حصة أونلاين؟',
      a: 'الحصة مباشرة على Google Meet مع مدرّب ومجموعة لا تزيد عن ٨ أطفال. يبني طفلك بالطقم الذي بين يديه خطوة بخطوة، ثم يعرض نموذجه على المدرّب والمجموعة.',
    },
    {
      q: 'هل نحتاج شراء مكعبات أو قطع؟',
      a: 'لا. الطقم الهندسي الخاص بالبرنامج يصلكم مع سمسا، وسعره مشمول في رسوم الشهر الأول.',
    },
    {
      q: 'كم سعر الدورة؟',
      a: `${arabicDigits(priceSar)} ريال شهرياً شاملة الضريبة. الشهر الأول ${arabicDigits(priceSar + kitSar)} ريال لأنه يشمل الطقم والتوصيل${discount}.`,
    },
    {
      q: 'هل تُسترد الرسوم إذا لم يناسب البرنامج طفلي؟',
      a: 'نعم. تُسترد رسوم الحصص كاملة خلال ٧ أيام من الدفع أو قبل أول حصة لطفلك، أيهما أبعد. رسوم الطقم تُسترد عند إعادته كاملاً وبحالة جيدة.',
    },
    {
      q: 'ماذا بعد Bricks Challenge؟',
      a: 'Galileo Technic (٧–١٠ سنوات) بآليات أكثر تطوراً، أو AlgoPlay (٦–١٠ سنوات) لبداية البرمجة.',
    },
  ];
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  };
  return (
    <div className="prog-content guide" style={{ marginTop: 32 }}>
      <h3>أسئلة الأهالي عن Bricks Challenge</h3>
      <div className="guide-faq">
        {faq.map(({ q, a }) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a.split(/(Galileo Technic|AlgoPlay)/).map(part => {
              if (part === 'Galileo Technic') return <Link key={part} href="/programs/galileo-technic">{part}</Link>;
              if (part === 'AlgoPlay') return <Link key={part} href="/programs/algoplay">{part}</Link>;
              return part;
            })}</p>
          </details>
        ))}
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
    </div>
  );
}
