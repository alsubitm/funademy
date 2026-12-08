/**
 * Search landing pages ("guides") for what Saudi parents type into Google:
 * coding for kids, robotics courses for kids, online classes for kids.
 * Arabic first, English under /en. Facts come from the programme catalogue
 * (prisma/seed.ts), the owner's decisions (online only, kit by SMSA, groups of
 * up to 8, refund rule) and the owner-panel offer settings (prices, start date)
 * — never hard-coded prices. Client-safe content; rendered by GuidePage.
 */
import type { FieldId } from '@/lib/catalog';
import type { OfferNumbers } from '@/lib/offer-copy';
import { formatOfferDate } from '@/lib/offer-copy';
import { arabicDigits } from '@/lib/constants';

export const GUIDE_SLUGS = ['coding-for-kids', 'robotics-for-kids', 'online-classes-for-kids'] as const;
export type GuideSlug = (typeof GUIDE_SLUGS)[number];
type Lang = 'ar' | 'en';

export type GuideCopy = {
  title: string; // Google title (the layout template adds « | FunAdemy»)
  description: string; // Google description (≤ 160 characters)
  kick: string;
  h1: string;
  intro: string;
  whyTitle: string;
  why: { title: string; body: string }[];
  programsTitle: string;
  programsIntro: string;
  faq: (offer: OfferNumbers) => { q: string; a: string }[];
  breadcrumb: string;
};

export type Guide = {
  /** Programmes listed on the page, in catalogue order (slugs). */
  programs: string[];
  /** Catalogue fields used when a listed programme is missing from the DB. */
  fields: FieldId[];
  ar: GuideCopy;
  en: GuideCopy;
};

/** Prices as written on the page, from the owner-panel offer settings. */
export function priceFacts(o: OfferNumbers, lang: Lang) {
  const first = o.priceSar + o.kitSar;
  if (lang === 'ar') {
    const n = (v: number) => arabicDigits(v);
    return {
      monthly: `${n(o.priceSar)} ريال شهرياً للطفل شاملة الضريبة`,
      first: `الشهر الأول ${n(first)} ريال ويشمل الطقم الهندسي وتوصيله`,
      sibling: o.siblingPct > 0 ? `خصم ${n(o.siblingPct)}٪ للإخوة على رسوم الحصص` : '',
      start: `تبدأ الدورات ${formatOfferDate(o.startIso, 'ar')}`,
      faqAnswer: `${n(o.priceSar)} ريال شهرياً للطفل شاملة ضريبة القيمة المضافة. الشهر الأول ${n(first)} ريال لأنه يشمل الطقم الهندسي وتوصيله مع سمسا (مرة واحدة لكل طفل في كل برنامج)${o.siblingPct > 0 ? `، وللإخوة خصم ${n(o.siblingPct)}٪ على رسوم الحصص` : ''}. الحصة التجريبية مجانية.`,
    };
  }
  const n = (v: number) => v.toLocaleString('en-US');
  return {
    monthly: `${n(o.priceSar)} SAR per child per month, VAT included`,
    first: `First month ${n(first)} SAR, including the engineering kit and delivery`,
    sibling: o.siblingPct > 0 ? `${n(o.siblingPct)}% sibling discount on class fees` : '',
    start: `Classes start ${formatOfferDate(o.startIso, 'en')}`,
    faqAnswer: `${n(o.priceSar)} SAR per child per month, VAT included. The first month is ${n(first)} SAR because it includes the engineering kit and SMSA delivery (once per child per programme)${o.siblingPct > 0 ? `, and siblings get ${n(o.siblingPct)}% off class fees` : ''}. The trial class is free.`,
  };
}

const TRIAL_AR = { q: 'هل الحصة التجريبية مجانية فعلاً؟', a: 'نعم، حصة تجريبية مجانية أونلاين ومباشرة مع مدرّب، بدون أي التزام. اختر البرنامج والموعد، وأكّد رقم جوالك، ويصلك رابط الحصة.' };
const TRIAL_EN = { q: 'Is the trial class really free?', a: 'Yes. It is a free, live online trial class with a tutor and no commitment. Choose a programme and a time, confirm your phone number, and you receive the class link.' };

export const GUIDES: Record<GuideSlug, Guide> = {
  'coding-for-kids': {
    programs: ['smartivo', 'algoplay', 'robotoys', 'algoc'],
    fields: ['code'],
    ar: {
      title: 'برمجة للأطفال أونلاين في السعودية: دورات مباشرة من عمر ٤',
      description: 'دورات برمجة للأطفال من ٤ إلى ١٨ سنة: حصص مباشرة أونلاين مع مدرّب حقيقي ومجموعات صغيرة، من الألغاز المنطقية إلى كتابة الكود. احجز حصة تجريبية مجانية.',
      kick: 'CODING FOR KIDS',
      h1: 'برمجة للأطفال أونلاين في كل مدن السعودية',
      intro: 'يتعلم طفلك البرمجة خطوة بخطوة مع مدرّب حقيقي في حصص مباشرة أونلاين: يبدأ الصغار من ٤ سنوات بألغاز التسلسل والمنطق، ثم البرمجة بالكتل وبرمجة الروبوتات، حتى يكتب اليافعون كوداً حقيقياً. مجموعات صغيرة لا تزيد عن ٨ أطفال، وطقم هندسي يوصل لبيتك.',
      whyTitle: 'لماذا يتعلم طفلك البرمجة؟',
      why: [
        { title: 'يفكّر خطوة بخطوة', body: 'البرمجة تعلّمه تقسيم المشكلة الكبيرة إلى خطوات صغيرة واضحة، وهذه مهارة تفيده في الرياضيات والدراسة كلها.' },
        { title: 'يتعلم من الخطأ', body: 'يجرّب ويكتشف الخطأ ويصلحه بنفسه حتى يشتغل البرنامج، فيكبر صبره وثقته بنفسه.' },
        { title: 'من مستخدم إلى صانع', body: 'بدل أن يكتفي باستخدام التطبيقات والألعاب، يصنع مشاريعه ويبرمج الروبوت ليتحرك ويقرر.' },
        { title: 'مهارة للمستقبل', body: 'التفكير الحاسوبي أساس لتخصصات الهندسة والتقنية والذكاء الاصطناعي، ويبدأ بناؤه مبكراً باللعب.' },
      ],
      programsTitle: 'مسار البرمجة حسب عمر طفلك',
      programsIntro: 'كل برنامج يبدأ من الأساس المناسب لعمره، وينتقل الطفل للبرنامج التالي كلما كبر:',
      faq: (o) => [
        { q: 'من أي عمر يبدأ الطفل تعلّم البرمجة؟', a: 'يمكن أن يبدأ من ٤ سنوات. في Smartivo (٤–٦ سنوات) يتعلم الصغار أساسيات التفكير البرمجي بألغاز التسلسل والأنماط والألعاب المنطقية، وفي AlgoPlay (٦–١٠ سنوات) يبرمجون روبوتات على الشاشة بالحلقات والشروط، ثم مشاريع روبوتات أعمق في RoboToys (٩–١٢ سنة)، وفي AlgoC (١٣–١٨ سنة) ينتقل اليافعون من الكتل إلى كتابة كود حقيقي.' },
        { q: 'هل يحتاج طفلي خبرة سابقة في البرمجة؟', a: 'لا. كل برنامج يبدأ من الأساس المناسب لعمره، والحصة التجريبية المجانية تساعدنا نختار معكم البرنامج الأنسب لطفلك.' },
        { q: 'هل تعلّم البرمجة أونلاين مفيد للأطفال الصغار؟', a: 'نعم إذا كانت الحصة مباشرة وتفاعلية. مجموعاتنا لا تزيد عن ٨ أطفال، وحصة الصغار ٤٥ دقيقة فقط، والمدرّب يتابع كل طفل بالاسم، والطقم بين يديه فيتعلم بالبناء واللمس وليس بالمشاهدة فقط.' },
        { q: 'كم سعر دورة البرمجة للأطفال؟', a: priceFacts(o, 'ar').faqAnswer },
        { q: 'ماذا يحتاج طفلي لحضور الحصة؟', a: 'جهاز متصل بالإنترنت للحصة المباشرة عبر Google Meet (يُفضّل لابتوب أو تابلت)، ومكان هادئ، والطقم الهندسي الذي نرسله لكم مع سمسا.' },
        TRIAL_AR,
      ],
      breadcrumb: 'برمجة للأطفال',
    },
    en: {
      title: 'Coding for Kids Online in Saudi Arabia, from Age 4',
      description: 'Coding classes for kids aged 4–18: live online lessons with a real tutor in small groups, from logic puzzles to writing real code. Book a free trial class.',
      kick: 'CODING FOR KIDS',
      h1: 'Coding for kids, live online across Saudi Arabia',
      intro: 'Your child learns to code step by step with a real tutor in live online classes. Little ones start at 4 with sequencing and logic puzzles, then move on to block coding and programming robots, until teens write real code. Small groups of up to 8 children, and an engineering kit delivered to your home.',
      whyTitle: 'Why should your child learn to code?',
      why: [
        { title: 'Thinks step by step', body: 'Coding teaches children to break a big problem into small, clear steps — a skill that helps in maths and every subject.' },
        { title: 'Learns from mistakes', body: 'They test, find the bug and fix it themselves until the program works, which builds patience and confidence.' },
        { title: 'From user to maker', body: 'Instead of only using apps and games, they create their own projects and program a robot to move and decide.' },
        { title: 'A skill for the future', body: 'Computational thinking is the base of engineering, technology and AI careers, and it starts early, through play.' },
      ],
      programsTitle: 'The coding path by age',
      programsIntro: 'Each programme starts from the right foundation for its age, and children move up as they grow:',
      faq: (o) => [
        { q: 'At what age can a child start learning to code?', a: 'From age 4. In Smartivo (ages 4–6) little ones learn computational thinking through sequencing, pattern and logic games; in AlgoPlay (6–10) they program on-screen robots with loops and conditions; RoboToys (9–12) adds deeper robotics projects; and in AlgoC (13–18) teens move from blocks to real written code.' },
        { q: 'Does my child need any coding experience?', a: 'No. Every programme starts from the right foundation for its age, and the free trial class helps us choose the best programme with you.' },
        { q: 'Does online coding really work for young children?', a: 'Yes, when the class is live and interactive. Our groups have at most 8 children, classes for the youngest last only 45 minutes, the tutor follows each child by name, and the kit is in their hands, so they learn by building, not just watching.' },
        { q: 'How much do coding classes for kids cost?', a: priceFacts(o, 'en').faqAnswer },
        { q: 'What does my child need for class?', a: 'A device with internet for the live class on Google Meet (a laptop or tablet is best), a quiet spot, and the engineering kit we send you by SMSA.' },
        TRIAL_EN,
      ],
      breadcrumb: 'Coding for kids',
    },
  },
  'robotics-for-kids': {
    programs: ['algoplay', 'robotoys', 'algoc', 'bricks-challenge'],
    fields: ['code', 'mech'],
    ar: {
      title: 'دورة روبوت للأطفال أونلاين: يصمم الروبوت ويبرمجه بنفسه',
      description: 'دورات روبوتات للأطفال من ٦ إلى ١٨ سنة: يبني طفلك الروبوت ويبرمجه في حصص مباشرة أونلاين مع مدرّب حقيقي ومجموعات صغيرة. احجز حصة تجريبية مجانية.',
      kick: 'ROBOTICS FOR KIDS',
      h1: 'دورات روبوت للأطفال أونلاين',
      intro: 'في دوراتنا لا يكتفي طفلك بمشاهدة الروبوت، بل يتعلم كيف يتحرك ويقرر ويبرمجه بنفسه: يبدأ من ٦ سنوات ببرمجة روبوتات على الشاشة، ثم ينتقل إلى مشاريع روبوتات بحساسات ومنطق أذكى، حتى يبرمج اليافعون مشاريعهم بكود حقيقي. حصص مباشرة أونلاين مع مدرّب، من أي مدينة في المملكة.',
      whyTitle: 'ماذا يتعلم طفلك في دورة الروبوت؟',
      why: [
        { title: 'الحركة والمحركات', body: 'كيف تحرّك المحركات والتروس الآلة، ولماذا تختلف السرعة والقوة حسب التصميم.' },
        { title: 'الحساسات واتخاذ القرار', body: 'كيف «يحس» الروبوت بما حوله، وكيف تجعله الأوامر يقرر ماذا يفعل.' },
        { title: 'البرمجة بالحلقات والشروط', body: 'يكتب سلاسل أوامر ويكررها ويضع الشروط، ثم يجرب ويصحح حتى ينجح.' },
        { title: 'حل المشكلات', body: 'كل حصة تحدٍّ جديد يعمل عليه حتى يشتغل، فيتعلم الصبر والتفكير المنظم والعمل مع الفريق.' },
      ],
      programsTitle: 'برامج الروبوت والهندسة حسب العمر',
      programsIntro: 'اختر البرنامج المناسب لعمر طفلك واهتمامه:',
      faq: (o) => [
        { q: 'هل دورة الروبوت مناسبة لطفل عمره ٦ سنوات؟', a: 'نعم. في AlgoPlay (٦–١٠ سنوات) يبرمج الأطفال روبوتات على الشاشة بالحلقات والشروط ويصححون أخطاءهم بأنفسهم، وهي بداية ممتعة قبل مشاريع الروبوت الأعمق في RoboToys من ٩ سنوات.' },
        { q: 'ما الفرق بين لعبة روبوت ودورة روبوت؟', a: 'لعبة الروبوت جاهزة يحركها الطفل بالريموت. أما في الدورة فيتعلم كيف يُصمَّم الروبوت ويُبرمَج: كيف تعمل المحركات والحساسات، وكيف يكتب الأوامر التي تجعل الروبوت يتحرك ويقرر.' },
        { q: 'هل نحتاج شراء روبوت أو قطع؟', a: 'لا تحتاجون شراء شيء من خارج الدورة. الطقم الهندسي الخاص بالبرنامج يصلكم مع سمسا، وسعره مشمول في رسوم الشهر الأول.' },
        { q: 'كيف يتعلم الطفل الروبوت أونلاين؟', a: 'الحصة مباشرة على Google Meet مع مدرّب ومجموعة لا تزيد عن ٨ أطفال. يبني الطفل بالطقم الذي بين يديه ويبرمج على الشاشة، ويعرض ما صنعه على المدرّب والمجموعة.' },
        { q: 'كم سعر دورة الروبوت للأطفال؟', a: priceFacts(o, 'ar').faqAnswer },
        TRIAL_AR,
      ],
      breadcrumb: 'روبوت للأطفال',
    },
    en: {
      title: 'Robotics Classes for Kids Online in Saudi Arabia',
      description: 'Robotics classes for kids aged 6–18: your child builds and programs robots in live online lessons with a real tutor in small groups. Book a free trial class.',
      kick: 'ROBOTICS FOR KIDS',
      h1: 'Robotics classes for kids, live online',
      intro: 'In our classes your child does not just watch a robot — they learn how it moves and decides, and program it themselves. They start at 6 by programming on-screen robots, move on to robotics projects with sensors and smarter logic, and teens program their projects in real code. Live online classes with a tutor, from any city in Saudi Arabia.',
      whyTitle: 'What does your child learn in a robotics class?',
      why: [
        { title: 'Motion and motors', body: 'How motors and gears drive a machine, and why speed and power change with the design.' },
        { title: 'Sensors and decisions', body: 'How a robot “senses” what is around it, and how commands make it decide what to do.' },
        { title: 'Loops and conditions', body: 'They chain and repeat commands and add conditions, then test and fix until it works.' },
        { title: 'Problem solving', body: 'Every class is a new challenge to get working, which builds patience, structured thinking and teamwork.' },
      ],
      programsTitle: 'Robotics and engineering programmes by age',
      programsIntro: 'Choose the programme that fits your child’s age and interests:',
      faq: (o) => [
        { q: 'Is robotics suitable for a 6-year-old?', a: 'Yes. In AlgoPlay (ages 6–10) children program on-screen robots with loops and conditions and debug their own solutions — a fun start before the deeper robotics projects in RoboToys from age 9.' },
        { q: 'What is the difference between a robot toy and a robotics class?', a: 'A robot toy is ready-made and driven with a remote. In a class your child learns how a robot is designed and programmed: how motors and sensors work, and how to write the commands that make it move and decide.' },
        { q: 'Do we need to buy a robot or parts?', a: 'No. The programme’s engineering kit is delivered to you by SMSA, and its price is included in the first month.' },
        { q: 'How can a child learn robotics online?', a: 'Classes are live on Google Meet with a tutor and a group of at most 8 children. Your child builds with the kit in their hands, programs on screen and shows the result to the tutor and the group.' },
        { q: 'How much do robotics classes for kids cost?', a: priceFacts(o, 'en').faqAnswer },
        TRIAL_EN,
      ],
      breadcrumb: 'Robotics for kids',
    },
  },
  'online-classes-for-kids': {
    programs: ['big-builders', 'smartivo', 'bricks-challenge', 'algoplay', 'galileo-technic', 'robotoys', 'algoc'],
    fields: ['world', 'mech', 'code'],
    ar: {
      title: 'دورات أونلاين للأطفال في السعودية: حصص مباشرة تفاعلية',
      description: 'كيف تكون الحصة الأونلاين مفيدة لطفلك؟ حصص مباشرة في البرمجة والروبوتات والهندسة مع مدرّب حقيقي ومجموعات صغيرة وطقم يوصل لبيتك. للأعمار ٤–١٨ سنة.',
      kick: 'ONLINE CLASSES',
      h1: 'دورات أونلاين للأطفال: تعلّم حقيقي من البيت',
      intro: 'كثير من الأهالي يسألون: هل يستفيد الطفل فعلاً من حصة أونلاين؟ الجواب نعم، إذا كانت الحصة مباشرة وتفاعلية وبين يدي الطفل شيء يبنيه. هكذا صممنا حصص FunAdemy في البرمجة والروبوتات والهندسة للأعمار من ٤ إلى ١٨ سنة، لكل مدن المملكة.',
      whyTitle: 'ما الذي يجعل الحصة الأونلاين ناجحة؟',
      why: [
        { title: 'مباشرة وليست مسجّلة', body: 'المدرّب معهم في نفس اللحظة: يشرح ويسأل ويساعد كل طفل، وليست فيديو يتفرج عليه الطفل وحده.' },
        { title: 'مجموعة صغيرة', body: 'لا تزيد المجموعة عن ٨ أطفال، فيأخذ كل طفل دوره في المشاركة والأسئلة.' },
        { title: 'يدين مشغولة', body: 'يصل لكل طفل طقم هندسي مع سمسا، فيبني ويجرب بيديه أثناء الحصة بدل الجلوس أمام الشاشة فقط.' },
        { title: 'مدة تناسب العمر', body: 'من ٤٥ دقيقة للصغار إلى ٩٠ دقيقة لليافعين، مرة في الأسبوع وفي وقت مسائي بعد المدرسة، بدون مشاوير.' },
      ],
      programsTitle: 'البرامج المتاحة أونلاين',
      programsIntro: 'سبعة برامج في الهندسة والبرمجة والروبوتات، كلها أونلاين مباشرة:',
      faq: (o) => [
        { q: 'هل الحصص الأونلاين مناسبة لطفل عمره ٤ أو ٥ سنوات؟', a: 'نعم. حصص الصغار ٤٥ دقيقة فقط، بمجموعة صغيرة وأنشطة يبنون فيها بأيديهم، والمدرّب يتابع كل طفل. ننصح بوجود أحد الوالدين قريباً في الحصص الأولى.' },
        { q: 'كيف يصل الطقم الهندسي؟', a: 'نرسله مع سمسا لأي مدينة في المملكة، وسعره وتوصيله مشمولان في رسوم الشهر الأول. الطقم مرة واحدة لكل طفل في كل برنامج.' },
        { q: 'كم مرة في الأسبوع؟ ومتى المواعيد؟', a: 'حصة مباشرة واحدة في الأسبوع في وقت مسائي بعد المدرسة. المجموعات والمواعيد الحالية في صفحة التسجيل.' },
        { q: 'كم سعر الدورات الأونلاين للأطفال؟', a: priceFacts(o, 'ar').faqAnswer },
        { q: 'هل يمكن استرداد المبلغ؟', a: 'نعم، تُسترد رسوم الحصص كاملة خلال ٧ أيام من الدفع أو قبل أول حصة لطفلك (أيهما أبعد)، ويُسترد سعر الطقم إذا أُعيد كاملاً وبحالة جيدة. التفاصيل في الشروط والأحكام.' },
        TRIAL_AR,
      ],
      breadcrumb: 'دورات أونلاين للأطفال',
    },
    en: {
      title: 'Online Classes for Kids in Saudi Arabia: Live and Hands-on',
      description: 'How online classes really work for kids: live coding, robotics and engineering lessons with a real tutor, small groups and a kit delivered home. Ages 4–18.',
      kick: 'ONLINE CLASSES',
      h1: 'Online classes for kids: real learning from home',
      intro: 'Many parents ask whether children really learn in an online class. They do — when the class is live and interactive and the child has something in their hands to build. That is how FunAdemy’s coding, robotics and engineering classes for ages 4–18 are designed, for every city in Saudi Arabia.',
      whyTitle: 'What makes an online class work?',
      why: [
        { title: 'Live, not recorded', body: 'The tutor is with them in real time — explaining, asking and helping each child — not a video watched alone.' },
        { title: 'A small group', body: 'Groups have at most 8 children, so everyone gets their turn to take part and ask.' },
        { title: 'Busy hands', body: 'Each child receives an engineering kit by SMSA, so they build and test with their hands during class instead of only watching a screen.' },
        { title: 'Right length for the age', body: 'From 45 minutes for the youngest to 90 minutes for teens, once a week in the evening after school, with no school run.' },
      ],
      programsTitle: 'Programmes available online',
      programsIntro: 'Seven programmes in engineering, coding and robotics, all live online:',
      faq: (o) => [
        { q: 'Do online classes work for a 4- or 5-year-old?', a: 'Yes. Classes for the youngest last just 45 minutes, in a small group with hands-on building, and the tutor follows each child. We suggest a parent stays nearby for the first few classes.' },
        { q: 'How does the kit arrive?', a: 'We send it by SMSA to any city in Saudi Arabia; its price and delivery are included in the first month. One kit per child per programme.' },
        { q: 'How often are classes, and when?', a: 'One live class a week, in the evening after school. Current groups and times are on the enrollment page.' },
        { q: 'How much do online classes for kids cost?', a: priceFacts(o, 'en').faqAnswer },
        { q: 'Can we get a refund?', a: 'Yes. Class fees are refunded in full within 7 days of paying or before your child’s first class (whichever is later), and the kit is refunded if it is returned complete and in good condition. Details are in the Terms.' },
        TRIAL_EN,
      ],
      breadcrumb: 'Online classes for kids',
    },
  },
};

export const isGuideSlug = (s: string): s is GuideSlug => (GUIDE_SLUGS as readonly string[]).includes(s);
