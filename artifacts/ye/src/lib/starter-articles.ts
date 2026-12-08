/**
 * The blog's first articles (Dec 2026): answers to the questions Saudi parents
 * search for (research in the 8 Dec SEO round). Added once by
 * lib/starter-articles-seed.ts; after that they live in the database and staff
 * edit or unpublish them from the admin panel like any other post.
 *
 * Format: ArticleBody's safe markdown subset (## headings, - / 1. lists,
 * **bold**, [links](/path)). Facts only from the programme catalogue and owner
 * decisions; no prices (they change in the owner panel; pages link to them).
 * Never the LEGO trademark.
 */
export type StarterArticle = {
  slug: string;
  coverEmoji: string;
  titleAr: string; titleEn: string;
  excerptAr: string; excerptEn: string; // also the Google description (≤ 160)
  contentAr: string; contentEn: string;
};

export const STARTER_ARTICLES: StarterArticle[] = [
  {
    slug: 'best-age-to-start-coding',
    coverEmoji: '🧩',
    titleAr: 'في أي عمر يبدأ طفلك تعلّم البرمجة؟ دليل الأهالي حسب العمر',
    titleEn: 'What Age Should Kids Start Coding? A Parent’s Guide by Age',
    excerptAr: 'لا يوجد عمر «متأخر» لتعلّم البرمجة، لكن لكل عمر طريقة تناسبه. دليل مبسّط للأهالي من ٤ إلى ١٨ سنة: ماذا يتعلم الطفل، وكيف تبدأون.',
    excerptEn: 'There is no “too late” for coding, but each age has its own way in. A simple guide for parents from age 4 to 18: what children learn and how to start.',
    contentAr: `يسألنا كثير من الأهالي: «هل طفلي صغير على البرمجة؟» أو «فات الوقت عليه؟». الجواب المريح: لا يوجد عمر متأخر، ولا يوجد عمر صغير جداً، بشرط أن تكون الطريقة مناسبة لعمره. البرمجة في البداية ليست كتابة أوامر معقدة، بل طريقة تفكير: أن يرتب الطفل خطوات، ويتوقع النتيجة، ويصلح الخطأ.

## الجواب المختصر

- **من ٤ سنوات:** ألعاب تسلسل وأنماط ومنطق، بعيداً عن الشاشة أغلب الوقت.
- **من ٦ سنوات:** البرمجة بالكتل وأوامر الروبوتات على الشاشة.
- **من ٩ سنوات:** مشاريع روبوتات بحساسات ومنطق أعمق.
- **من ١٣ سنة:** كتابة كود حقيقي بمتغيرات ودوال ومشاريع كاملة.

## من ٤ إلى ٦ سنوات: التفكير قبل الشاشة

في هذا العمر يتعلم الطفل أساس البرمجة دون أن يسميها برمجة: يرتب صور قصة بالترتيب الصحيح، ويكمل نمطاً من الألوان، ويحرك شخصية خطوة يميناً وخطوتين للأمام حتى تصل للهدف. هذه الأنشطة تبني «التفكير الحاسوبي» الذي يحتاجه لاحقاً.

المهم أن تكون الحصة قصيرة وتفاعلية، وأن يكون في يده شيء يلمسه ويبنيه. في برنامج [Smartivo](/programs/smartivo) لعمر ٤–٦ سنوات يتعلم الصغار هذه الأساسيات بألغاز التسلسل والأنماط والألعاب المنطقية في حصة مباشرة مدتها ٤٥ دقيقة مع مجموعة صغيرة.

## من ٦ إلى ٩ سنوات: البرمجة بالكتل

هنا يصبح الطفل جاهزاً لـ«البرمجة بالكتل»: يسحب أوامر جاهزة ويركبها مثل قطع البازل. يتعرف على التكرار (افعل هذا ٤ مرات) والشروط (إذا وصلت للجدار، استدر)، ويتعلم أهم مهارة على الإطلاق: البحث عن الخطأ وإصلاحه بنفسه.

في برنامج [AlgoPlay](/programs/algoplay) لعمر ٦–١٠ سنوات يبرمج الأطفال روبوتات على الشاشة بالحلقات والشروط، وهي خطوة ممتعة بين البناء والبرمجة.

## من ٩ إلى ١٢ سنة: الروبوتات والمشاريع

في هذا العمر يستمتع الطفل بالتحدي الأكبر: مشروع يشتغل فعلاً. يتعلم كيف «يحس» الروبوت بما حوله عبر الحساسات، وكيف يكتب منطقاً أذكى يجعله يقرر ويتصرف. برنامج [RoboToys](/programs/robotoys) لعمر ٩–١٢ سنة مبني على مشاريع روبوتات أعمق تمهّد للكود المكتوب.

## من ١٣ سنة فما فوق: الكود الحقيقي

اليافع يستطيع الانتقال من الكتل إلى كتابة الكود: المتغيرات والدوال وتقسيم المشكلة الكبيرة إلى أجزاء. في برنامج [AlgoC](/programs/algoc) لعمر ١٣–١٨ سنة ينهي الطالب كل فصل بمشروع برمجي يعرضه أمام المجموعة.

## علامات أن طفلك جاهز للبدء

- يحب الألغاز والتركيب والأسئلة من نوع «كيف يشتغل هذا؟».
- يستطيع التركيز على نشاط ممتع لمدة ١٥–٢٠ دقيقة.
- يستمتع بتجربة الشيء أكثر من مرة حتى ينجح.

ولا يحتاج أي خبرة سابقة: كل برنامج جيد يبدأ من الأساس المناسب لعمره.

## نصائح للأهالي

1. ابدؤوا باللعب، لا بالدروس الطويلة.
2. اجعلوا وقت الشاشة وقت صنع، لا وقت مشاهدة فقط.
3. احتفلوا بالمحاولة والخطأ، فالبرمجة كلها تجربة وتصحيح.
4. اختاروا حصصاً مباشرة بمجموعات صغيرة ومدرّب يتابع طفلكم بالاسم.

## كيف تبدأون معنا؟

أسهل بداية هي [حصة تجريبية مجانية أونلاين](/book): يختار طفلك البرنامج المناسب لعمره ويجرب الحصة مع مدرّب حقيقي، بدون أي التزام. ولمعرفة المسار كاملاً اقرأوا صفحة [البرمجة للأطفال](/coding-for-kids).`,
    contentEn: `Many parents ask us, “Is my child too young for coding?” or “Is it too late?”. The reassuring answer: there is no age that is too late, and none that is too early — as long as the method fits the age. At first, coding is not about writing complicated commands. It is a way of thinking: putting steps in order, predicting what will happen and fixing mistakes.

## The short answer

- **From age 4:** sequencing, pattern and logic games, mostly away from the screen.
- **From age 6:** block coding and commanding robots on screen.
- **From age 9:** robotics projects with sensors and deeper logic.
- **From age 13:** writing real code with variables, functions and full projects.

## Ages 4–6: thinking before the screen

At this age children learn the basis of coding without calling it coding: putting a story’s pictures in order, completing a colour pattern, moving a character one step right and two forward to reach a goal. These activities build the “computational thinking” they need later.

What matters is a short, interactive class with something in their hands to touch and build. In [Smartivo](/en/programs/smartivo) (ages 4–6) little ones learn these foundations through sequencing, pattern and logic games in a 45-minute live class with a small group.

## Ages 6–9: block coding

Now children are ready for block coding: they drag ready-made commands and snap them together like puzzle pieces. They meet repetition (“do this 4 times”) and conditions (“if you reach the wall, turn”), and learn the most important skill of all — finding a bug and fixing it themselves.

In [AlgoPlay](/en/programs/algoplay) (ages 6–10) children program on-screen robots with loops and conditions — a fun bridge between building and coding.

## Ages 9–12: robotics and projects

At this age children love the bigger challenge: a project that really works. They learn how a robot “senses” what is around it and how to write smarter logic that makes it decide and act. [RoboToys](/en/programs/robotoys) (ages 9–12) is built on deeper robotics projects that prepare them for written code.

## Ages 13 and up: real code

Teens can move from blocks to written code: variables, functions and breaking a big problem into parts. In [AlgoC](/en/programs/algoc) (ages 13–18) students finish each term with a coding project they present to the group.

## Signs your child is ready

- They love puzzles, building and “how does this work?” questions.
- They can focus on an enjoyable activity for 15–20 minutes.
- They enjoy trying something again until it works.

No previous experience is needed: every good programme starts from the right foundation for its age.

## Tips for parents

1. Start with play, not long lessons.
2. Make screen time making time, not just watching time.
3. Celebrate trying and mistakes — coding is all testing and fixing.
4. Choose live classes with small groups and a tutor who knows your child by name.

## How to start with us

The easiest start is a [free live online trial class](/en/book): your child tries the programme that fits their age with a real tutor, with no commitment. For the whole path, read [coding for kids](/en/coding-for-kids).`,
  },
  {
    slug: 'benefits-of-coding-for-kids',
    coverEmoji: '💡',
    titleAr: 'فوائد تعلّم البرمجة للأطفال: ٧ مهارات تبقى معهم',
    titleEn: 'Benefits of Coding for Kids: 7 Skills That Last',
    excerptAr: 'هل البرمجة مفيدة للأطفال حتى لو لم يصبحوا مبرمجين؟ نعم. سبع مهارات يكتسبها طفلك من البرمجة تنفعه في المدرسة والحياة، ونصائح لتجعلوا الفائدة حقيقية.',
    excerptEn: 'Is coding useful for kids who won’t become programmers? Yes. Seven skills children gain from coding that help at school and in life.',
    contentAr: `«هل يحتاج طفلي البرمجة إذا كان لن يصبح مبرمجاً؟» سؤال منطقي. والجواب أن قيمة البرمجة للأطفال لا تكمن في الوظيفة المستقبلية فقط، بل في طريقة التفكير والمهارات التي يكتسبها الطفل وهو يبني ويجرب. هذه سبع مهارات تبقى معه مهما اختار في المستقبل.

## ١. تقسيم المشكلة الكبيرة

الكمبيوتر لا يفهم «ارسم بيتاً»، لكنه يفهم «ارسم مربعاً، ثم مثلثاً فوقه». هكذا يتعلم الطفل أن يقسم أي مهمة كبيرة إلى خطوات صغيرة واضحة، وهي مهارة تنفعه في حل مسائل الرياضيات وتنظيم مذاكرته.

## ٢. الصبر وتقبّل الخطأ

نادراً ما يشتغل البرنامج من أول مرة. يتعلم الطفل أن الخطأ ليس فشلاً بل معلومة: يبحث عن السبب، ويصلحه، ويجرب من جديد. هذا يبني صبراً وثقة بالنفس.

## ٣. التفكير المنطقي

«إذا حدث كذا، افعل كذا». الشروط والتكرار في البرمجة تدرّب الطفل على التفكير المنظم وتوقع النتائج قبل أن تحدث.

## ٤. الإبداع

البرمجة أداة للتعبير: قصة متحركة، لعبة صغيرة، روبوت يتحرك بطريقته. الطفل يتحول من مستخدم للتقنية إلى صانع لها.

## ٥. الرياضيات بشكل ملموس

الزوايا والأعداد والقياس والإحداثيات تصبح أشياء يراها الطفل تتحرك أمامه، فيفهمها أعمق من الحفظ.

## ٦. التواصل والعمل مع الآخرين

حين يشرح الطفل لمجموعته كيف يعمل مشروعه، أو يساعد زميلاً في إيجاد الخطأ، يتعلم أن يعبّر عن فكرته بوضوح ويستمع للآخرين.

## ٧. الثقة: «أنا سويتها!»

لا شيء يعادل لحظة يرى فيها الطفل شيئاً صنعه بنفسه يشتغل. هذه اللحظة تصنع الفضول للمزيد، وهي قلب ما نعمله في FunAdemy.

## وماذا عن المستقبل؟

التقنية والذكاء الاصطناعي جزء من حياة أطفالنا اليوم، وفهم طريقة عملها من الداخل يجعلهم أكثر وعياً وأقل خوفاً منها. ومن يحب البرمجة منهم سيجد أساساً قوياً لتخصصات الهندسة والتقنية لاحقاً.

## كيف تجعلون الفائدة حقيقية؟

- اختاروا تعلماً **مباشراً** وتفاعلياً، لا فيديوهات يتفرج عليها الطفل وحده.
- اجعلوا في يده شيئاً يبنيه ويجربه، لا الشاشة فقط.
- اسألوه بعد كل حصة: «ماذا صنعت اليوم؟ وما الخطأ الذي أصلحته؟».
- استمروا: المهارة تنمو مع الوقت، حصة في الأسبوع أفضل من دورة مكثفة تنتهي وتُنسى.

## ابدأوا بتجربة مجانية

في FunAdemy يتعلم الأطفال من ٤ إلى ١٨ سنة البرمجة والروبوتات والهندسة في حصص مباشرة أونلاين مع مدرّب ومجموعة صغيرة وطقم هندسي يوصل للبيت. [احجزوا حصة تجريبية مجانية](/book) أو اطلعوا على [مسار البرمجة حسب العمر](/coding-for-kids).`,
    contentEn: `“Does my child need coding if they won’t become a programmer?” is a fair question. The value of coding for children is not only a future job — it is the way of thinking and the skills they build while making and testing. Here are seven skills that stay with them, whatever they choose later.

## 1. Breaking big problems down

A computer does not understand “draw a house”, but it understands “draw a square, then a triangle on top”. Children learn to break any big task into small, clear steps — a skill that helps with maths problems and with organising their studies.

## 2. Patience with mistakes

A program rarely works the first time. Children learn that a mistake is not failure but information: they look for the cause, fix it and try again. That builds patience and self-confidence.

## 3. Logical thinking

“If this happens, do that.” Conditions and loops train children to think in an organised way and to predict results before they happen.

## 4. Creativity

Coding is a way to express ideas: an animated story, a small game, a robot that moves its own way. Children move from using technology to making it.

## 5. Maths you can see

Angles, numbers, measurement and coordinates become things that move in front of them, so they understand them more deeply than by memorising.

## 6. Communication and teamwork

When a child explains to their group how their project works, or helps a classmate find a bug, they learn to express ideas clearly and to listen.

## 7. Confidence: “I made it!”

Nothing matches the moment a child sees something they built themselves actually work. That moment creates curiosity for more — and it is the heart of what we do at FunAdemy.

## What about the future?

Technology and AI are part of our children’s lives, and understanding how they work from the inside makes children more aware and less afraid of them. Those who love coding will also have a strong base for engineering and technology studies later.

## How to make the benefits real

- Choose **live**, interactive learning — not videos watched alone.
- Give them something to build and test with their hands, not only a screen.
- Ask after each class: “What did you make today? What bug did you fix?”
- Keep going: the skill grows over time. One class a week beats an intensive course that ends and is forgotten.

## Start with a free trial

At FunAdemy, children aged 4–18 learn coding, robotics and engineering in live online classes with a tutor, a small group and an engineering kit delivered home. [Book a free trial class](/en/book) or see [the coding path by age](/en/coding-for-kids).`,
  },
  {
    slug: 'what-is-scratch',
    coverEmoji: '🐱',
    titleAr: 'ما هو سكراتش؟ دليل الأهالي لأشهر أداة برمجة مجانية للأطفال',
    titleEn: 'What Is Scratch? A Parent’s Guide to the Free Coding Tool for Kids',
    excerptAr: 'سكراتش أداة مجانية لتعليم الأطفال البرمجة بالكتل. ما هو؟ ولأي عمر؟ وكيف يبدأ طفلك بأمان؟ وهل يكفي وحده؟ إجابات مبسطة للأهالي.',
    excerptEn: 'Scratch is a free tool that teaches children block coding. What is it, which ages is it for, how can your child start safely, and is it enough on its own?',
    contentAr: `إذا بحثتم عن تعليم البرمجة للأطفال فغالباً مرّ عليكم اسم «سكراتش» (Scratch). إليكم ما يحتاج الأهالي معرفته عنه باختصار.

## ما هو سكراتش؟

سكراتش لغة وأداة برمجة مجانية طوّرتها مجموعة في مختبر الوسائط بمعهد ماساتشوستس للتقنية (MIT). بدلاً من كتابة الأوامر، يسحب الطفل «كتلاً» ملونة ويركّبها مثل قطع البازل ليصنع قصصاً متحركة وألعاباً ورسوماً. وواجهته متوفرة بالعربية.

## لأي عمر؟

- **سكراتش** مصمم أساساً للأعمار من ٨ إلى ١٦ سنة، ويستخدمه من هم أكبر أيضاً.
- **سكراتش جونيور (ScratchJr)** نسخة أبسط على التابلت للأعمار من ٥ إلى ٧ سنوات.

## ماذا يتعلم الطفل منه؟

نفس الأفكار الأساسية في كل لغات البرمجة: التسلسل (الأوامر بالترتيب)، والتكرار، والشروط («إذا... إذن»)، والمتغيرات مثل عدّاد النقاط في لعبة. والأهم: يتعلم أن يجرب ويكتشف الخطأ ويصلحه.

## كيف يبدأ طفلك بأمان؟

1. ادخلوا الموقع الرسمي [scratch.mit.edu](https://scratch.mit.edu) أو استخدموا تطبيق سكراتش جونيور للصغار.
2. يمكن البرمجة دون إنشاء حساب، وإذا أنشأتم حساباً فليكن بإشراف ولي الأمر.
3. علّموا طفلكم ألا يشارك اسمه الكامل أو صوره أو أي معلومات شخصية عند نشر مشاريعه في مجتمع سكراتش.
4. اجلسوا معه في أول مشروع: قطة تتحرك وتقول «مرحباً» تكفي كبداية ممتعة.

## هل يكفي سكراتش وحده؟

سكراتش بداية ممتازة ومجانية، لكن كثيراً من الأطفال يتوقفون بعد المشاريع الأولى لأنهم لا يعرفون «ماذا أصنع الآن؟» أو يعلقون عند خطأ لا يفهمونه. هنا يصنع الفرق:

- **مدرّب** يقترح التحدي التالي ويساعد عند التعثر.
- **مسار** يتدرج حسب العمر من الكتل إلى الروبوتات ثم الكود المكتوب.
- **مشاريع ملموسة** يبنيها الطفل بيديه، لا الشاشة فقط.
- **مجموعة** يتعلم معها ويعرض عليها ما صنعه.

## وأين FunAdemy من هذا؟

في برامجنا يتعلم الأطفال الأفكار نفسها (التسلسل والتكرار والشروط) في حصص مباشرة أونلاين مع مدرّب ومجموعة صغيرة، ومع طقم هندسي يوصل للبيت ليبنوا ويبرمجوا. من [Smartivo](/programs/smartivo) للصغار، إلى [AlgoPlay](/programs/algoplay) والروبوتات، حتى [AlgoC](/programs/algoc) للكود الحقيقي.

جربوا [حصة تجريبية مجانية](/book)، أو اقرؤوا [في أي عمر يبدأ الطفل البرمجة؟](/blog/best-age-to-start-coding).`,
    contentEn: `If you have searched for coding for kids, you have probably come across “Scratch”. Here is what parents need to know about it, in short.

## What is Scratch?

Scratch is a free coding language and tool developed by a group at the MIT Media Lab. Instead of typing commands, children drag colourful “blocks” and snap them together like puzzle pieces to make animated stories, games and art. Its interface is available in Arabic too.

## Which ages is it for?

- **Scratch** is designed mainly for ages 8 to 16, and older users enjoy it as well.
- **ScratchJr** is a simpler tablet version for ages 5 to 7.

## What do children learn from it?

The same core ideas as every programming language: sequence (commands in order), repetition, conditions (“if… then”) and variables, such as a game’s score counter. Most importantly, they learn to test, find the bug and fix it.

## How can your child start safely?

1. Use the official site, [scratch.mit.edu](https://scratch.mit.edu), or the ScratchJr app for younger children.
2. Children can code without an account; if you create one, do it with a parent’s supervision.
3. Teach your child never to share their full name, photos or personal details when publishing projects in the Scratch community.
4. Sit with them for the first project: a cat that moves and says “Hello” is a fun start.

## Is Scratch enough on its own?

Scratch is an excellent, free start, but many children stop after the first projects because they don’t know “what to make next”, or get stuck on a bug they don’t understand. This is where it makes a difference to have:

- **a tutor** who suggests the next challenge and helps when they are stuck;
- **a path** that grows with age, from blocks to robotics to written code;
- **hands-on projects** they build with their hands, not only on screen;
- **a group** to learn with and show their work to.

## Where does FunAdemy fit?

In our programmes children learn the same ideas — sequence, repetition and conditions — in live online classes with a tutor and a small group, plus an engineering kit delivered home so they can build and program. From [Smartivo](/en/programs/smartivo) for little ones, to [AlgoPlay](/en/programs/algoplay) and robotics, up to [AlgoC](/en/programs/algoc) for real code.

Try a [free trial class](/en/book), or read [what age kids should start coding](/en/blog/best-age-to-start-coding).`,
  },
  {
    slug: 'online-vs-in-person-classes-for-kids',
    coverEmoji: '💻',
    titleAr: 'الحصص الأونلاين أم الحضورية للأطفال؟ مقارنة صادقة للأهالي',
    titleEn: 'Online or In-Person Classes for Kids? An Honest Comparison',
    excerptAr: 'هل يتعلم الطفل فعلاً في حصة أونلاين؟ مقارنة صادقة بين الحصص الأونلاين والحضورية، وقائمة أسئلة تكشف لكم الحصة الأونلاين الجيدة قبل التسجيل.',
    excerptEn: 'Do children really learn online? An honest comparison of online and in-person classes, and five questions that reveal a good online class.',
    contentAr: `بعد سنوات من التعليم عن بعد، صار كثير من الأهالي يتحفظون على كلمة «أونلاين». وهذا مفهوم، فليست كل الحصص الأونلاين متساوية. في هذا المقال نقارن بصراحة، ونعطيكم أسئلة بسيطة تعرفون بها الحصة الجيدة.

## أين تتفوق الحصص الأونلاين؟

- **بدون مشاوير:** لا زحمة ولا انتظار في السيارة، والوقت الذي يضيع في الطريق يصير وقت راحة للعائلة.
- **من أي مدينة:** نفس البرنامج ونفس المستوى سواء كنتم في الرياض أو جدة أو أبها أو أي مدينة أخرى.
- **انتظام أكثر:** لا يلغي الحصة جو ممطر أو ظرف بسيط، فيستمر الطفل أسبوعاً بعد أسبوع.
- **راحة الطفل:** بعض الأطفال، خصوصاً الخجولين، يشاركون أكثر من بيتهم.

## وأين تتفوق الحصص الحضورية؟

- **الحضور الجسدي:** للأطفال الصغار جداً الذين يحتاجون مساعدة مباشرة في أيديهم.
- **اللقاء الاجتماعي وجهاً لوجه** مع أطفال آخرين.
- **البعد عن الشاشة** كلياً أثناء الحصة.

## الفرق الحقيقي: ليس «أين» بل «كيف»

الحصة الأونلاين الضعيفة فيديو يتفرج عليه الطفل وحده. أما الحصة الأونلاين الجيدة فهي حصة **مباشرة** يرى فيها المدرّب كل طفل ويكلمه، في **مجموعة صغيرة**، وفي يد الطفل **شيء يبنيه**. هنا تختفي أغلب عيوب الأونلاين.

## ٥ أسئلة قبل أن تسجلوا في أي حصة أونلاين

1. هل الحصة مباشرة مع مدرّب، أم فيديو مسجّل؟
2. كم عدد الأطفال في المجموعة؟ (كلما قلّ العدد زاد اهتمام المدرّب بطفلكم)
3. هل يبني الطفل شيئاً بيديه، أم يتفرج فقط؟
4. هل مدة الحصة مناسبة لعمره؟
5. هل يمكن تجربة حصة قبل الدفع؟

## كيف صممنا حصص FunAdemy؟

حصصنا في البرمجة والروبوتات والهندسة أونلاين ومباشرة لكل مدن المملكة: مجموعات لا تزيد عن ٨ أطفال، ومدة تبدأ من ٤٥ دقيقة للصغار حتى ٩٠ دقيقة لليافعين، وطقم هندسي يوصل لبيتكم مع سمسا ليبني الطفل ويجرب بيديه أثناء الحصة.

## نصائح لبيئة البيت

- مكان هادئ وطاولة يضع عليها الطفل الطقم.
- جهاز بشاشة مناسبة (يُفضّل لابتوب أو تابلت) واتصال إنترنت ثابت.
- وجود أحد الوالدين قريباً في الحصص الأولى للصغار.
- اسألوه بعد الحصة عن مشروعه، فالحماس ينتقل للبيت كله.

اقرؤوا المزيد في صفحة [الدورات الأونلاين للأطفال](/online-classes-for-kids)، أو جربوا بأنفسكم مع [حصة تجريبية مجانية](/book).`,
    contentEn: `After years of distance learning, many parents are wary of the word “online”. That is understandable — not all online classes are equal. In this article we compare honestly, and give you simple questions that reveal a good class.

## Where online classes win

- **No school run:** no traffic and no waiting in the car — time lost on the road becomes family time.
- **Any city:** the same programme at the same level, whether you live in Riyadh, Jeddah, Abha or anywhere else.
- **More consistency:** rain or a small hiccup doesn’t cancel the class, so children keep going week after week.
- **Comfort:** some children, especially shy ones, take part more from home.

## Where in-person classes win

- **Physical presence:** for very young children who need direct, hands-on help.
- **Meeting other children** face to face.
- **No screen at all** during the class.

## The real difference: not “where” but “how”

A weak online class is a video a child watches alone. A good online class is **live**, the tutor sees and talks to every child, the group is **small**, and the child has **something to build** in their hands. That removes most of the downsides of online learning.

## 5 questions before you enrol in any online class

1. Is the class live with a tutor, or a recorded video?
2. How many children are in the group? (The fewer, the more attention your child gets.)
3. Does your child build something with their hands, or only watch?
4. Is the class length right for their age?
5. Can you try a class before paying?

## How we designed FunAdemy’s classes

Our coding, robotics and engineering classes are live online for every city in Saudi Arabia: groups of at most 8 children, lengths from 45 minutes for the youngest to 90 minutes for teens, and an engineering kit delivered to your home by SMSA so your child builds and tests with their hands during class.

## Tips for the home setup

- A quiet spot and a table for the kit.
- A device with a decent screen (a laptop or tablet is best) and a stable internet connection.
- A parent nearby for the first classes with younger children.
- Ask about their project after class — the excitement spreads to the whole house.

Read more on [online classes for kids](/en/online-classes-for-kids), or see for yourself with a [free trial class](/en/book).`,
  },
  {
    slug: 'what-is-stem-for-kids',
    coverEmoji: '🔬',
    titleAr: 'ما هو ستيم (STEM) للأطفال؟ ولماذا يهتم به الأهالي؟',
    titleEn: 'What Is STEM for Kids, and Why Does It Matter?',
    excerptAr: 'ستيم يجمع العلوم والتقنية والهندسة والرياضيات في تعلّم بالمشاريع. ما معناه للأطفال؟ ولماذا يهم؟ مع أنشطة بسيطة تجربونها في البيت هذا الأسبوع.',
    excerptEn: 'STEM brings science, technology, engineering and maths together through projects. What it means for kids, and simple activities to try at home.',
    contentAr: `تسمعون كثيراً كلمة «ستيم» في المدارس والإعلانات. فما المقصود بها؟ وكيف تنفع طفلكم؟

## ما معنى STEM؟

ستيم اختصار لأربعة مجالات بالإنجليزية: **العلوم (Science)**، و**التقنية (Technology)**، و**الهندسة (Engineering)**، و**الرياضيات (Mathematics)**. وأحياناً يُكتب STEAM بإضافة **الفنون (Art)** لأن التصميم والإبداع جزء من كل مشروع.

الفكرة ليست أربع مواد منفصلة، بل أن يتعلمها الطفل **معاً من خلال مشروع**: يبني جسراً فيفهم القوى (علوم)، ويقيس ويحسب (رياضيات)، ويصمم ويجرب (هندسة)، وقد يبرمج حركة (تقنية).

## لماذا يهتم الأهالي بستيم؟

- **يفهم بدل أن يحفظ:** حين يرى الطفل الترس يدير ترساً آخر، يفهم نسبة السرعة أكثر من أي شرح.
- **يحل مشكلات حقيقية:** كل مشروع سؤال: كيف أجعل هذا يتحرك؟ لماذا سقط؟
- **يبني الثقة:** «أنا صنعت هذا» شعور يدفعه لتحديات أكبر.
- **يستعد للمستقبل:** تولي رؤية المملكة ٢٠٣٠ اهتماماً كبيراً بتنمية القدرات البشرية ومهارات المستقبل، وستيم في قلب هذه المهارات.

## ستيم حسب العمر

- **من ٤ إلى ٦ سنوات:** قصص وبناء نماذج بسيطة وأول مفاهيم العلوم، كما في برنامج [Big Builders](/programs/big-builders).
- **من ٦ إلى ١٠ سنوات:** تروس ورافعات ونماذج تتحرك بمحركات حقيقية، كما في [Bricks Challenge](/programs/bricks-challenge)، ثم آلات أعقد في [Galileo Technic](/programs/galileo-technic).
- **من ٦ سنوات وما فوق:** البرمجة والروبوتات في [مسار البرمجة](/coding-for-kids).

## ٤ أنشطة ستيم تجربونها في البيت هذا الأسبوع

1. **جسر الورق:** تحدّوا طفلكم أن يبني جسراً من ورقة واحدة بين كتابين يحمل أكبر عدد من العملات. جربوا طي الورقة بأشكال مختلفة وقارنوا.
2. **منحدر الكرة:** اصنعوا منحدراً من كرتون، وغيّروا ارتفاعه، وقيسوا كم تبعد الكرة في كل مرة.
3. **ما الذي يطفو؟** اجمعوا أشياء من البيت، واطلبوا منه أن يتوقع قبل أن يجرب، ثم ناقشوا لماذا.
4. **روبوت الأوامر:** يكتب الطفل خطوات («خطوتان للأمام، استدر يميناً») ليوصلكم من الصالة إلى المطبخ، وأنتم تنفذون حرفياً. سيضحك كثيراً وهو يكتشف «الأخطاء البرمجية»!

## كيف تستمر المتعة؟

الأنشطة المنزلية بداية رائعة، والاستمرار يحتاج مساراً يتدرج مع عمر الطفل. في FunAdemy يتعلم الأطفال من ٤ إلى ١٨ سنة الهندسة والبرمجة والروبوتات في حصص مباشرة أونلاين مع مدرّب، وطقم هندسي يوصل للبيت. [احجزوا حصة تجريبية مجانية](/book) أو [تصفحوا البرامج](/programs).`,
    contentEn: `You hear the word “STEM” a lot in schools and adverts. What does it mean, and how does it help your child?

## What does STEM mean?

STEM stands for **Science**, **Technology**, **Engineering** and **Mathematics**. Sometimes it is written STEAM, adding **Art**, because design and creativity are part of every project.

The idea is not four separate subjects, but learning them **together through a project**: a child builds a bridge and understands forces (science), measures and calculates (maths), designs and tests (engineering), and may program a movement (technology).

## Why do parents care about STEM?

- **Understanding, not memorising:** when a child sees one gear turn another, they understand speed ratios better than any explanation.
- **Solving real problems:** every project is a question — how do I make this move? Why did it fall?
- **Confidence:** “I made this” is a feeling that pushes them to bigger challenges.
- **Ready for the future:** Saudi Vision 2030 puts strong emphasis on developing human capabilities and future skills, and STEM sits at the heart of them.

## STEM by age

- **Ages 4–6:** stories, simple models and first science concepts, as in [Big Builders](/en/programs/big-builders).
- **Ages 6–10:** gears, levers and models that move with real motors, as in [Bricks Challenge](/en/programs/bricks-challenge), then more complex machines in [Galileo Technic](/en/programs/galileo-technic).
- **Age 6 and up:** coding and robotics in [the coding path](/en/coding-for-kids).

## 4 STEM activities to try at home this week

1. **Paper bridge:** challenge your child to build a bridge from one sheet of paper between two books that holds as many coins as possible. Try folding it different ways and compare.
2. **Ball ramp:** make a ramp from cardboard, change its height, and measure how far the ball rolls each time.
3. **What floats?** Collect objects from around the house, ask them to predict before testing, then talk about why.
4. **Command robot:** your child writes steps (“two steps forward, turn right”) to guide you from the living room to the kitchen, and you follow them literally. They will laugh a lot discovering the “bugs”!

## How to keep the fun going

Home activities are a great start; keeping going needs a path that grows with your child. At FunAdemy, children aged 4–18 learn engineering, coding and robotics in live online classes with a tutor and an engineering kit delivered home. [Book a free trial class](/en/book) or [browse the programmes](/en/programs).`,
  },
];
